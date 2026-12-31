import { useLayoutEffect, useRef } from 'react';
import { takeOverScroll } from '@/lib/scrollPlaces';

/**
 * What the diary should show next: after logging the new row is on the screen. The position itself is kept by the
 * app's scroll memory (`lib/scrollPlaces.ts`).
 */

/** What a logging flow asks the diary to show: the new rows, else the meal they went into. */
export interface DiaryFocus {
  date: string;
  /** Ids of the new entries (or `pending:<localId>` for a waiting analysis), the first one found counts. */
  rows: readonly string[];
  /** The id of the diary meal, when no row is found (yet). */
  mealId?: string;
}

let focus: DiaryFocus | null = null;

/** The next time the diary shows `date`, it scrolls these rows into view (only if they are not). */
export function setDiaryFocus(next: DiaryFocus | null): void {
  focus = next;
}

/** What is asked for, once: the desktop's diary shows it when a page beside its table has closed. */
export function takeDiaryFocus(): DiaryFocus | null {
  const f = focus;
  focus = null;
  return f;
}

function takeFocus(date: string): DiaryFocus | null {
  const f = takeDiaryFocus();
  return f?.date === date ? f : null;
}

const attr = (value: string) => value.replace(/["\\]/g, '\\$&');

/** The element of a focus: the row of an entry, the group row it is part of, else its meal card. */
export function focusElement(f: DiaryFocus): Element | null {
  for (const id of f.rows) {
    const el =
      document.querySelector(`[data-row~="${attr(id)}"]`) ??
      document.querySelector(`[data-rows~="${attr(id)}"]`);
    if (el) return el;
  }
  return f.mealId === undefined ? null : document.querySelector(`[data-meal="${attr(f.mealId)}"]`);
}

/**
 * Scrolls so that the element is on the screen between the sticky header and the tab bar. Nothing
 * moves when it already is. An element higher than that space shows its upper edge.
 */
export function showInDiary(el: Element): void {
  const top = document.querySelector('header')?.getBoundingClientRect().bottom ?? 0;
  const nav = document.querySelector('nav[aria-label="Hauptnavigation"]');
  const bottom = nav ? nav.getBoundingClientRect().top : window.innerHeight;
  const r = el.getBoundingClientRect();
  if (r.top >= top && r.bottom <= bottom) return;
  const by = r.height > bottom - top - 16 ? r.top - top - 8 : r.top + r.height / 2 - (top + bottom) / 2;
  window.scrollTo(0, Math.max(0, window.scrollY + by));
}

/**
 * Shows the rows a logging flow asked for once the day is on the screen (`ready`: everything that changes the height
 * of the cards loaded), from where the diary stood before. Once per mount and day.
 */
export function useDiaryFocus(date: string, ready: boolean): void {
  const applied = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (!ready || applied.current === date) return;
    applied.current = date;
    const f = takeFocus(date);
    const el = f && focusElement(f);
    if (!el) return;
    takeOverScroll();
    showInDiary(el);
  }, [date, ready]);
}
