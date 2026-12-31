import type { ISODate } from '@ft/shared';
import { createContext, use, useEffect, useLayoutEffect } from 'react';
import type { DiaryFocus } from '@/features/diary/diaryScroll';
import type { Phone } from './phone';

/** What the diary, which has a place for phone pages in itself, tells the frame. */
export interface DayPage {
  /** Where a page of the phone's app stands; null: in a window. */
  host: HTMLElement | null;
  /** The day it shows. */
  date: ISODate;
  /** To another day. */
  toDay: (date: ISODate) => void;
  /** One day back or forward (`,` and `.`). */
  step: (dir: -1 | 1) => void;
  /** A phone page has closed; `focus`: what it logged. */
  onClosed: (focus: DiaryFocus | null) => void;
}

export interface PanelValue {
  /** The page of the phone's app that is open. */
  phone: Phone | null;
  setDayPage: (page: DayPage | null) => void;
}
export const PanelContext = createContext<PanelValue>({ phone: null, setDayPage: () => {} });

/** Registers the diary with the frame while it shows; `page` must be memoised. Returns the phone page that is open. */
export function useDayPage(page: DayPage): Phone | null {
  const { phone, setDayPage } = use(PanelContext);
  useLayoutEffect(() => {
    setDayPage(page);
  }, [page, setDayPage]);
  useLayoutEffect(() => () => setDayPage(null), [setDayPage]);
  return phone;
}

type Page = (dir: -1 | 1) => void;
let pager: Page | null = null;

/** The page that shows pages by something of its own (the week plan by weeks) with `,` and `.`. `page` must be memoised. */
export function usePager(page: Page) {
  useEffect(() => {
    pager = page;
    return () => {
      if (pager === page) pager = null;
    };
  }, [page]);
}
/** Pages the page that shows; false when it has no way of its own. */
export function pageBy(dir: -1 | 1): boolean {
  pager?.(dir);
  return pager !== null;
}
