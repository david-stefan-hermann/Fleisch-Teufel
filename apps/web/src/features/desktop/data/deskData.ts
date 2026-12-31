/**
 * The data of the desktop pages. How to use it:
 *
 *     <DeskDataProvider>        around the desktop pages (not around phone pages: it reads the whole diary)
 *       <DeskGate>              renders its children only once everything is loaded (`fallback` until then)
 *         <Page />              `const desk = useDesk()`: never undefined, never half loaded
 *
 * - The frame, which stands before the data, takes `useDeskIfLoaded()` (undefined while loading).
 * - `desk` is a new object after every change of the device's records, by whom ever; its functions belong to it. So
 *   `[desk, from, to]` are the right dependencies of a `useMemo`, and no `key` or version is needed to redraw.
 * - A `DailyRow`, a day's entries and a day's meals stay the same objects while nothing changes on that day.
 * - Functions with dates remember their answer as long as `desk` lives: call them in render. Never change what they return.
 * - The shared calculations (`../shared`) take `desk` as their first argument.
 * - An empty account is loaded data: `rows` is today alone, `trend` is empty, the rest answers null, 0 or [].
 */
export {
  buildDeskData,
  type DeskData,
  type DeskInput,
  type EnergyBalance,
  type FoodUse,
  type ForecastDay,
} from './buildDeskData';
export { DeskDataProvider, DeskGate } from './DeskDataProvider';
export { useDesk, useDeskIfLoaded } from './deskContext';
export { daysOf, type DayMap, type DayRecords } from './dayRecords';
export { blocksOf, type Block } from '@/components/desktop/blocks';
