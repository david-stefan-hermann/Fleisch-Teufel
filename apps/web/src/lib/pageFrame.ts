import { createContext, use, type ReactNode } from 'react';

/** What a `Page` consists of, for a place that draws its head and footer itself. */
export interface PageParts {
  title: ReactNode;
  /** Goes back; null on a page without a back button. */
  onBack: (() => void) | null;
  actions: ReactNode;
  /** Under the title (tabs, a search). */
  headerExtra: ReactNode;
  footer: ReactNode;
  children: ReactNode;
}

/**
 * Draws a `Page` in place of its own head, content and footer: a page of the app in a card of the desktop variant
 * (`components/desktop/PageCard.tsx`). Null everywhere else, so always on a phone.
 */
export const PageFrameContext = createContext<((page: PageParts) => ReactNode) | null>(null);
/** Whether the page stands in a card, beside others that may say the same or change what it shows. */
export const useInPageCard = (): boolean => use(PageFrameContext) !== null;
