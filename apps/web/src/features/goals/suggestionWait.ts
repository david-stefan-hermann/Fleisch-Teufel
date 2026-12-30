import type { Expenditure, ISODate } from '@ft/shared';
import { holdNote } from '@/features/more/creatine';
import { fmtDayMonthShort } from '@/lib/format';

/**
 * The line in place of a new kcal target while none may be named (`Expenditure.maySuggest`): when it comes. Null
 * when one may be named, and without a weigh-in to count from.
 */
export function suggestionWait(state: Expenditure, today: ISODate): string | null {
  if (state.hold) return holdNote(state.hold, today, state.suggestFrom);
  if (state.maySuggest || !state.suggestFrom) return null;
  return `Vorschlag für dein Ziel ab ${fmtDayMonthShort(state.suggestFrom)}`;
}
