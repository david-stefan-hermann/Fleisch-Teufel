import { addDays, type FoodEntry, type ISODate } from '@ft/shared';
import { useNavigate, useRouter } from '@tanstack/react-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isPageBusy } from '@/app/desktopPlace';
import { useDb } from '@/app/session';
import { useDay } from '@/components/desktop/period';
import type { DiaryFocus } from '@/features/diary/diaryScroll';
import { today } from '@/lib/day';
import { useDayPage } from '../frame/panel';
import { logSearch, usePhoneHref, type Phone } from '../frame/phone';
import { moveBelow } from '../frame/windowEntry';
import { shownEntry } from './entryTarget';

declare module '@tanstack/react-router' {
  interface HistoryState {
    /** The day was paged to: paging on stays the same entry. */
    paged?: boolean;
  }
}

/** "Eintragen": it stays open while the day changes and is for the new one then. */
const isLog = (phone: Phone) => /^\/(photo|add)$/.test(phone.path());

/** Whether a page of the phone's app is about one of these entries: the entry itself or its group. */
const isAbout = (href: string, list: readonly FoodEntry[]) => {
  const id = shownEntry(href);
  return id !== null && list.some((e) => e.id === id || e.groupId === id);
};

/**
 * The day of the diary and the page of the phone's app over its right column, which follow each other: a page that is open
 * stands in `host`, and another day takes "Eintragen" along and closes an entry, which asks about unsaved changes first.
 * A chosen day is an entry of the browser history, paging stays one.
 */
export function usePanelPhone({
  date,
  entries,
  wide,
  onClosed,
}: {
  date: ISODate;
  /** The food of the day. */
  entries: readonly FoodEntry[];
  /** The right column is there; else pages open in a window. */
  wide: boolean;
  onClosed: (focus: DiaryFocus | null) => void;
}) {
  const db = useDb();
  const router = useRouter();
  const navigate = useNavigate();
  const { setDay } = useDay();
  const [host, setHost] = useState<HTMLElement | null>(null);
  useEffect(() => setDay(date), [date, setDay]);

  const latest = useRef({ onClosed });
  useEffect(() => {
    latest.current = { onClosed };
  });
  /** The page that is open; days asked for one after another go one after another. */
  const open = useRef<Phone | null>(null);
  const [days] = useState(() => {
    let turn: Promise<void> = Promise.resolve();
    return (go: () => Promise<void>) => void (turn = turn.then(go, go));
  });
  const shownNow = useCallback(
    () => (router.state.location.search as { date?: ISODate }).date ?? today(),
    [router],
  );
  const goTo = useCallback(
    async (to: ISODate, paging: boolean) => {
      if (to === shownNow()) return;
      const go = () =>
        navigate({
          to: '/',
          search: { date: to === today() ? undefined : to },
          replace: paging && router.state.location.state.paged === true,
          state: { paged: paging },
          resetScroll: false,
          ignoreBlocker: true,
        });
      const phone = open.current;
      if (!phone) return go();
      if (!isLog(phone)) await phone.close();
      const stays = () => !phone.closed();
      if (stays() && !isLog(phone)) return;
      await moveBelow(router, go, stays);
      if (stays()) await phone.move(await logSearch(db, to));
    },
    [db, navigate, router, shownNow],
  );
  const page = useMemo(
    () => ({
      host: wide ? host : null,
      date,
      toDay: (to: ISODate) => days(() => goTo(to, false)),
      step: (dir: -1 | 1) => days(() => goTo(addDays(shownNow(), dir), true)),
      onClosed: (focus: DiaryFocus | null) => latest.current.onClosed(focus),
    }),
    [wide, host, date, days, goTo, shownNow],
  );
  const phone = useDayPage(page);
  useEffect(() => {
    open.current = phone;
  }, [phone]);
  const href = usePhoneHref(phone);
  const shown = href === null ? null : shownEntry(href);
  useFreshPhone(phone, shown, entries.find((e) => e.id === shown)?.updatedAt);
  return {
    setHost,
    toDay: page.toDay,
    step: page.step,
    /** Something is open over the right column. */
    covered: wide && href !== null,
    /** The entry or group that is open. */
    shown,
    /** Closes the page; false when the person keeps editing. */
    close: async () => {
      await phone?.close();
      return !phone || phone.closed();
    },
    /**
     * Before the table changes entries: the page that is open on one of them asks about unsaved changes as when it closes;
     * false when the person keeps editing. Else what to call once the change is written: a page that asked shows the new
     * state then (one without unsaved changes follows by itself, `useFreshPhone`).
     */
    settle: async (list: readonly FoodEntry[]): Promise<(() => void) | false> => {
      const nothing = () => {};
      if (!phone || phone.closed()) return nothing;
      const pages = phone.hrefs();
      if (isAbout(pages.at(-1)!, list)) {
        if (!phone.dirty()) return nothing;
        return (await phone.ask()) && phone.renew;
      }
      // Below the page that shows, a form of the entry may wait with what was typed.
      if (pages.some((href) => isAbout(href, list))) await phone.close();
      return phone.closed() || !phone.hrefs().some((href) => isAbout(href, list)) ? nothing : false;
    },
  };
}

/** How often a page with an open dialog is looked at again. */
const LOOK_MS = 200;

/**
 * An entry that changed while its page is open (in the table, taken back in a toast, by a sync) shows as it is now, unless
 * the page holds something not taken over yet. A dialog on the page (a new portion) is waited for. The page of a group
 * follows its entries by itself (`DiaryGroupPage`).
 */
function useFreshPhone(phone: Phone | null, shown: string | null, version: number | undefined) {
  const last = useRef({ phone, shown, version });
  useEffect(() => {
    const was = last.current;
    last.current = { phone, shown, version };
    if (!phone || shown === null || was.phone !== phone || was.shown !== shown) return;
    if (version === undefined || was.version === undefined || was.version === version) return;
    const look = () => {
      if (isPageBusy(0)) return false;
      if (!phone.dirty() && !phone.closed()) phone.renew();
      return true;
    };
    if (look()) return;
    const timer = setInterval(() => look() && clearInterval(timer), LOOK_MS);
    return () => clearInterval(timer);
  }, [phone, shown, version]);
}
