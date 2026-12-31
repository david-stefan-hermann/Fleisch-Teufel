/**
 * How the desktop variant names averages and comparisons, in one place: Ø with what it refers to ("Ø am Tag",
 * "Ø 7 Tage") and "vorherigen 30 Tagen".
 */
/** Mean per day over the header's period. */
export const AVG_DAY = 'Ø am Tag';
/** Moving mean: "Ø 7 Tage". */
export const avgDays = (days: number) => `Ø ${days}\u00a0Tage`;
/** "Kalorien, Ø am Tag"; with another reference "Kalorien, Ø 7 Tage". */
export const ofAvg = (name: string, per: string = AVG_DAY) => `${name}, ${per}`;
/**
 * The period compared with, in two parts: "den" and "vorherigen 30 Tagen", for one day "dem" and "Vortag". It stands
 * once on a page, in the header (`PeriodControls`) or, where the header compares nothing, at the one place with changes
 * (`versusPrev`).
 */
export const prevWords = (days: number): [article: string, name: string] =>
  days === 1 ? ['dem', 'Vortag'] : ['den', `vorherigen ${days}\u00a0Tagen`];
/** "gegenüber den vorherigen 30 Tagen" in one sentence. */
export const versusPrev = (days: number) => `gegenüber ${prevWords(days).join(' ')}`;
/** The period before at a figure, in legend, tooltip and table: "davor 2.429". */
export const BEFORE = 'davor';
