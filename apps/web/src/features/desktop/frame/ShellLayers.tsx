import type { ISODate } from '@ft/shared';
import { useNavigate, useRouter, type HistoryLocation } from '@tanstack/react-router';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useDb } from '@/app/session';
import { useAddSheet } from '@/components/AddSheet';
import { startNearClick } from '@/components/desktop/nearClick';
import { startWheels } from '@/components/desktop/wheels';
import { WeightDialog } from '@/features/desktop/shared/WeightDialog';
import { takeDiaryFocus } from '@/features/diary/diaryScroll';
import { useDesktop } from '@/hooks/useDesktop';
import { today } from '@/lib/day';
import { CommandPalette } from './CommandPalette';
import { LogMenu, openLogMenu } from './LogMenu';
import type { DayPage, PanelValue } from './panel';
import { logSearch, logTarget, type Phone } from './phone';
import { PhoneWindow } from './PhoneWindow';
import type { PhoneTarget, ShellApi } from './shellContext';
import { ShortcutsDialog } from './ShortcutsDialog';

export interface ShellLayers {
  /** What `useShell()` returns on every page. */
  api: ShellApi;
  /** The key "E". */
  openLogMenu: () => void;
  /** "Eintragen" at the right end of every page's head. */
  log: ReactNode;
  /** Everything that lies over the page: command palette, phone window, weight dialog, list of keys. */
  layers: ReactNode;
  /** For a page that has a place for phone pages in itself (`useDayPage`). */
  panel: PanelValue;
  /** The diary, while it shows. */
  dayPage: DayPage | null;
}

/**
 * The one window with a page of the phone's app. Opening another one closes the open one first, which asks about unsaved
 * changes; when the person keeps editing, it stays and the new one does not open.
 */
function usePhoneWindow() {
  const [phone, setPhone] = useState<Phone | null>(null);
  const [shown, setShown] = useState<{ nr: number; target: PhoneTarget | null }>({ nr: 0, target: null });
  const [handle] = useState(() => {
    let phone: Phone | null = null;
    /** What takes the place of the open window once it has closed. */
    let next: PhoneTarget | null = null;
    const show = (target: PhoneTarget | null) => setShown(({ nr }) => ({ nr: nr + 1, target }));
    return {
      open: async (target: PhoneTarget) => {
        if (!phone) return show(target);
        // The question about the open one is on the screen already.
        if (next) return;
        next = target;
        await phone.close();
        next = null;
      },
      onClose: () => show(next),
      onStand: (p: Phone | null) => {
        phone = p;
        setPhone(p);
      },
    };
  });
  return { phone, ...shown, ...handle };
}

/**
 * What opens over a page of the desktop variant; `Shell` calls it once. Logging takes the day the page shows (`date` in its
 * address: the diary), else today, and the phone's rule for the meal. In a narrow window, which has the phone's layout, a
 * page of the phone opens as a page.
 */
export function useShellLayers(): ShellLayers {
  const db = useDb();
  const router = useRouter();
  const navigate = useNavigate();
  const addSheet = useAddSheet();
  const desktop = useDesktop();
  const [palette, setPalette] = useState(false);
  const { open: openWindow, phone, onClose, ...phoneWindow } = usePhoneWindow();
  const [dayPage, setDayPage] = useState<DayPage | null>(null);
  const panel = useMemo(() => ({ phone, setDayPage }), [phone]);
  // The diary below goes to another day by itself, and the page over it comes along or closes (`usePanelPhone`). Its own
  // address once more ("Tagebuch" in the navigation) means the day without a page over it.
  const onSamePage = useCallback(
    (next: HistoryLocation) => {
      if (!dayPage || next.pathname !== '/') return false;
      const date = (router.options.parseSearch!(next.search) as { date?: ISODate }).date ?? today();
      if (date === dayPage.date) void phone?.close();
      else dayPage.toDay(date);
      return true;
    },
    [dayPage, phone, router],
  );
  const [weighing, setWeighing] = useState(false);
  const [keys, setKeys] = useState(false);
  useEffect(() => {
    if (!desktop) return;
    const ends = [startNearClick(), startWheels()];
    return () => ends.forEach((end) => end());
  }, [desktop]);

  const { api, logFood } = useMemo(() => {
    const day = () => (router.state.location.search as { date?: ISODate }).date ?? today();
    const openPhone = (t: PhoneTarget) => void (desktop ? openWindow(t) : navigate(t as never));
    const api: ShellApi = {
      openPalette: () => setPalette(true),
      openLog: (query) => void logTarget(db, day(), query).then(openPhone),
      openWeight: () => setWeighing(true),
      openTraining: () =>
        void logSearch(db, day()).then(({ date }) => openPhone({ to: '/exercise', search: { date } })),
      openPhone,
      openShortcuts: () => setKeys(true),
    };
    const logFood = (foodId: string) =>
      void logSearch(db, day()).then((search) =>
        openPhone({ to: '/food/$foodId', params: { foodId }, search }),
      );
    return { api, logFood };
  }, [db, desktop, navigate, openWindow, router]);

  return {
    panel,
    dayPage,
    api,
    // A page without the button in its head (the search beside the navigation) has the phone's sheet.
    openLogMenu: () => void (openLogMenu() || addSheet.open()),
    log: useMemo(() => <LogMenu shell={api} />, [api]),
    layers: (
      <>
        <CommandPalette open={palette} onOpenChange={setPalette} shell={api} logFood={logFood} />
        <PhoneWindow
          {...phoneWindow}
          host={dayPage?.host}
          onSamePage={onSamePage}
          onClose={() => {
            // Before the page is gone and with it what it asked the diary to show.
            const focus = takeDiaryFocus();
            onClose();
            dayPage?.onClosed(focus);
          }}
        />
        <WeightDialog
          entry={weighing ? 'new' : null}
          date={dayPage && dayPage.date < today() ? dayPage.date : undefined}
          onClose={() => setWeighing(false)}
        />
        <ShortcutsDialog open={keys} onClose={() => setKeys(false)} />
      </>
    ),
  };
}
