import { useRouter } from '@tanstack/react-router';
import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { ledByKey } from '@/components/ui/focusReturn';
import type { Month } from '@/lib/calendar';

/**
 * Where the calendar's two pages stand. Both are a list of cards (months, years) whose heights follow from
 * the dates alone, of which only those near the view are filled. A position belongs to an entry of the
 * history: going back finds it, a new visit begins at the shown day (`open`).
 */

/** The card at the head and how far below the head it begins (negative: above it). */
interface Place {
  id: string;
  top: number;
}
const places = new Map<string, Place>();

/**
 * The card a visit was brought to (opened at, "Heute") and the page's position then: as long as the page
 * stands there it is the current one, though the one before it may fill more of the screen.
 */
interface Held {
  id: string;
  y: number;
}
const held = new Map<string, Held>();
/** Px the page may be off its position and still stand there. */
const STILL = 24;

let picked: Month | null = null;
/** "Jahre" goes back to the months: they stand on this month then (null: seen, the next visit is a plain one). */
export function pickMonth(month: Month | null): void {
  picked = month;
}
export const pickedMonth = (): Month | null => picked;
/** For tests: forgets every position. */
export function resetCalendarScroll(): void {
  places.clear();
  held.clear();
  picked = null;
}
/** The lower edge of the sticky head. */
export const headBottom = () => document.querySelector('header')?.getBoundingClientRect().bottom ?? 0;

/** Glides over a short way, jumps over a long one (the cards on it are not filled) and with reduced motion. */
function glide(delta: number): void {
  const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  const far = Math.abs(delta) > 2 * window.innerHeight;
  window.scrollBy({ top: delta, behavior: far || calm ? 'instant' : 'smooth' });
}

export interface CalendarView {
  /** First and last card (index) to fill: those on the screen and within one screen of it. */
  near: readonly [number, number];
  /** The card the page was brought to, once it scrolled on the one in the middle of the screen (index). */
  current: number;
  /** Today is on the screen as a whole. */
  todayInView: boolean;
}

/**
 * @param ids the cards in order
 * @param at the card a new visit opens at
 * @param fresh opens at `at` even when this entry of the history has a position (a month was picked)
 * @param around how many cards before and after it are filled in the first paint
 * @param open how far to scroll on a new visit, measured on the cards that stand
 * @param target what takes the focus on a new visit that a key led to
 * @param todayIn whether today is on the screen
 */
export function useCalendarScroll({
  ids,
  at,
  fresh = false,
  around,
  open,
  target,
  todayIn,
}: {
  ids: readonly string[];
  at: string;
  fresh?: boolean;
  around: readonly [number, number];
  open: (list: HTMLElement) => number;
  target: (list: HTMLElement) => HTMLElement | null;
  todayIn: (list: HTMLElement) => boolean;
}) {
  const router = useRouter();
  const list = useRef<HTMLDivElement>(null);
  // The entry this page was opened with; the location changes before the page goes.
  const [entry] = useState(() => router.latestLocation.state.__TSR_key ?? router.latestLocation.href);
  const [first] = useState(() => (fresh ? at : (places.get(entry)?.id ?? at)));
  const start = Math.max(0, ids.indexOf(first));
  const [view, setView] = useState<CalendarView | null>(null);

  // `ahead`: how far beyond the screen cards are filled, in screens.
  const measure = useCallback(
    (ahead = 1) => {
      const cards = list.current?.children;
      if (!cards?.length) return;
      const head = headBottom();
      const height = window.innerHeight;
      let from = -1;
      let last = -1;
      let current = 0;
      const hold = held.get(entry);
      const standing = hold && Math.abs(window.scrollY - hold.y) <= STILL ? hold.id : null;
      let place: Place | null = null;
      for (let i = 0; i < cards.length; i++) {
        const card = cards[i] as HTMLElement;
        const { top, bottom } = card.getBoundingClientRect();
        if (bottom > head - ahead * height && top < (1 + ahead) * height) {
          if (from < 0) from = i;
          last = i;
        }
        if (standing ? card.dataset.card === standing : top <= (head + height) / 2) current = i;
        if (!place && bottom > head) place = { id: card.dataset.card!, top: top - head };
      }
      const now = router.latestLocation;
      if (place && (now.state.__TSR_key ?? now.href) === entry) places.set(entry, place);
      const todayInView = todayIn(list.current!);
      setView((v) =>
        v &&
        v.near[0] === from &&
        v.near[1] === last &&
        v.current === current &&
        v.todayInView === todayInView
          ? v
          : { near: [from, last], current, todayInView },
      );
    },
    [router, entry, todayIn],
  );

  // Set before the first paint of the cards, and again when cards came before the first one (a new year,
  // older entries from another device): the card at the head stays where it is.
  const settle = useEffectEvent(() => {
    if (!list.current?.children.length) return;
    const place = places.get(entry);
    const card = place && list.current.querySelector(`[data-card="${place.id}"]`);
    const delta = card ? card.getBoundingClientRect().top - headBottom() - place.top : open(list.current);
    window.scrollBy({ top: delta, behavior: 'instant' });
    if (!card) held.set(entry, { id: at, y: window.scrollY });
    if (!card && ledByKey()) target(list.current)?.focus({ preventScroll: true });
    // The first paint fills the screen alone, the neighbours follow in the next frame.
    measure(0);
  });
  const firstId = ids[0];
  useLayoutEffect(() => {
    if (!fresh) return;
    places.delete(entry);
    held.delete(entry);
  }, [fresh, entry]);
  useLayoutEffect(() => {
    settle();
  }, [firstId]);
  // The router sets its own position once a page is rendered, after the cards stand: theirs counts.
  useLayoutEffect(() => router.subscribe('onRendered', () => settle()), [router]);

  useEffect(() => {
    if (!firstId) return;
    const update = () => measure();
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(update);
    });
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [firstId, measure]);

  const shown: CalendarView = view ?? {
    near: [start - around[0], start + around[1]],
    current: start,
    todayInView: false,
  };
  /** Brings the page to a card, `delta` px from here. */
  const bringTo = (id: string, delta: number) => {
    const end = document.documentElement.scrollHeight - window.innerHeight;
    held.set(entry, { id, y: Math.min(end, Math.max(0, window.scrollY + delta)) });
    glide(delta);
    // A jump fills its cards in the same frame.
    measure();
  };
  return { list, view: shown, measure, bringTo };
}
