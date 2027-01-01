import { createContext, use } from 'react';
import type { DeskData } from './buildDeskData';

/** `undefined` while loading, null without a provider. */
export const DeskContext = createContext<DeskData | undefined | null>(null);

/** The data of the page. Only below a `DeskGate`: there it is always loaded. */
export function useDesk(): DeskData {
  const desk = use(DeskContext);
  if (!desk) throw new Error('useDesk() needs a DeskGate above it');
  return desk;
}
/** For the frame, which stands before the data does: undefined while loading. */
export function useDeskIfLoaded(): DeskData | undefined {
  const desk = use(DeskContext);
  if (desk === null) throw new Error('DeskDataProvider is missing');
  return desk;
}
