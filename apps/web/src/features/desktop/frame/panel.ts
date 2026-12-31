import type { ISODate } from '@ft/shared';
import { createContext, use, useLayoutEffect } from 'react';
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
