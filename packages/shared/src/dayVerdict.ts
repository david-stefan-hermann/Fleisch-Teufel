import type { ISODate } from './dates.js';
import type { DailyRow } from './reports.js';

/**
 * The one rule for "im Ziel": what was eaten against the budget (kcal target plus the credited training and
 * steps). Every place that judges a day, a week or an average asks `kcalVerdict`; nothing compares kcal with a
 * budget on its own.
 */
export type KcalVerdict = 'under' | 'ok' | 'over';

/** "Im Ziel" reaches from 95 to 105 % of the budget, both ends included. */
export const TARGET_FROM_PERCENT = 95;
/**
 * Losing weight, less than the budget is what the person wants, so the target begins lower. Not without an end:
 * below 75 % something was most likely not logged, so such a day does not count (`isWholeDay`).
 */
export const LOSING_FROM_PERCENT = 75;
export const TARGET_TO_PERCENT = 105;

export interface VerdictInput {
  eatenKcal: number;
  budgetKcal: number;
  complete: boolean;
  /** Without a goal of the person there is only a stand-in budget (`FALLBACK_TARGET`): no verdict. */
  hasGoal: boolean;
  /** The person's goal is losing weight (`isLosing`): in the target from `LOSING_FROM_PERCENT` on. */
  losing: boolean;
}

/**
 * `over` holds as soon as it is true, also on an incomplete day; `ok` and `under` need the whole day
 * (`isCompleteDay`). Null: no goal, no budget, or a day that cannot be judged yet. Compares the whole kcal the
 * app shows.
 */
export function kcalVerdict(day: VerdictInput): KcalVerdict | null {
  const eaten = Math.round(day.eatenKcal);
  const budget = Math.round(day.budgetKcal);
  if (!day.hasGoal || budget <= 0) return null;
  // In whole numbers: 1.05 times a budget is not exact in floating point.
  if (eaten * 100 > budget * TARGET_TO_PERCENT) return 'over';
  if (!day.complete) return null;
  const from = day.losing ? LOSING_FROM_PERCENT : TARGET_FROM_PERCENT;
  return eaten * 100 < budget * from ? 'under' : 'ok';
}

/**
 * Whether a day counts: in averages, "Vollständige Tage", the weight model and the measured expenditure. It is
 * complete (`isCompleteDay`) and, losing weight, not grey: asks the verdict itself, so the colour and the counting
 * never part. Also a closed day; its verdict stays `under`. Other goals count every complete day.
 */
export function isWholeDay(day: VerdictInput): boolean {
  return day.complete && !(day.losing && kcalVerdict(day) === 'under');
}

/** Excess over the budget up to which a day that is over is "knapp drüber" (1) and "drüber" (2); beyond is 3. */
export const OVER_NEAR = 0.1;
export const OVER_FAR = 0.25;

/** How far over the budget a day is: 1 up to 10 %, 2 up to 25 %, 3 beyond (asked only when `over`). */
export function overLevel(eatenKcal: number, budgetKcal: number): 1 | 2 | 3 {
  const excess = budgetKcal > 0 ? (eatenKcal - budgetKcal) / budgetKcal : Infinity;
  return excess <= OVER_NEAR ? 1 : excess <= OVER_FAR ? 2 : 3;
}

/**
 * A day counts as fully logged when it was closed ("Tag abschließen") or at least this many meals
 * have entries. Days with a single logged meal are most likely half days (the dinner never made it
 * in): they would pull every average down and make a data-based expenditure estimate worthless.
 */
export const MIN_MEALS_COMPLETE = 2;

/**
 * Whether a day can be judged: closed or enough meals (see `MIN_MEALS_COMPLETE`). Whether it also counts is
 * `isWholeDay` (`isCountedDay` for a `DailyRow`). The running day
 * (`today`) counts only once it was closed: at noon two meals are no whole day yet.
 */
export function isCompleteDay(
  r: Pick<DailyRow, 'date' | 'logged' | 'mealsLogged' | 'completed'>,
  opts: { today?: ISODate } = {},
): boolean {
  if (!r.logged) return false;
  if (r.completed) return true;
  return r.date !== opts.today && r.mealsLogged >= MIN_MEALS_COMPLETE;
}
