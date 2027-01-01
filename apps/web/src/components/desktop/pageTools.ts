import { createContext, type ReactNode } from 'react';

/** What stands at the right end of every page's head beside the navigation; the frame brings it (`DesktopPageTools`). */
export interface PageToolsValue {
  openSearch: () => void;
  /** "Eintragen". */
  log: ReactNode;
}
export const PageToolsContext = createContext<PageToolsValue | null>(null);
