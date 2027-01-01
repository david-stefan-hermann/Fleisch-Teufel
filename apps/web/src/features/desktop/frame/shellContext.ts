import { createContext, use } from 'react';

/** The address of a page of the phone's app, as a `Link` takes it. */
export interface PhoneTarget {
  to: string;
  params?: Record<string, string>;
  search?: Record<string, unknown>;
}

export interface ShellApi {
  openPalette: () => void;
  /** "Essen eintragen"; `query` fills the search field. */
  openLog: (query?: string) => void;
  /** "Gewicht eintragen". */
  openWeight: () => void;
  /** "Training eintragen" on the day that shows. */
  openTraining: () => void;
  /** A page of the phone's app over the current one. */
  openPhone: (target: PhoneTarget) => void;
  openShortcuts: () => void;
}
const nothing = () => {};
export const ShellContext = createContext<ShellApi>({
  openPalette: nothing,
  openLog: nothing,
  openWeight: nothing,
  openTraining: nothing,
  openPhone: nothing,
  openShortcuts: nothing,
});
/** Opens the command palette, the log windows, pages of the phone's app and the list of keys from anywhere. */
export const useShell = () => use(ShellContext);
