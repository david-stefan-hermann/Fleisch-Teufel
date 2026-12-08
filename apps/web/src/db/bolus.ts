/**
 * The bolus of a diary meal on this device (plan `docs/plans/2026-12-bolus-empfehlung.md`): a tap on a glucose
 * row marks the meal's start, freezes the advice with that row into `diaryMeals.bolus` and sets the meal's time
 * to that moment. No `@/` imports.
 */
import { freezeBolus, type BolusAdvice, type BolusGlucose, type DayMeal, type DiaryMeal } from '@ft/shared';
import type { UserDb } from './dexie';
import { writeMeal } from './diaryMeals';
import { patchRecord } from './write';

/** What "Rückgängig" puts back: the meal's time and bolus before the change. */
export type BolusUndo = Pick<DiaryMeal, 'eatenAt' | 'timeEdited' | 'bolus'>;

/**
 * Marks the meal's start at `now` with the glucose row `glucose`: one transaction writes the meal (a meal without a record gets it now
 * under its id, like a time set by hand), `eatenAt = now`, `timeEdited`, the frozen advice. Returns the
 * state before it for undo.
 */
export async function confirmBolus(
  db: UserDb,
  meal: DayMeal,
  advice: BolusAdvice,
  glucose: BolusGlucose,
  now: number,
): Promise<BolusUndo> {
  return db.transaction('rw', [db.diaryMeals, db.foodEntries, db.outbox], async () => {
    const prev = await db.diaryMeals.get(meal.id);
    const own = prev?.date === meal.date ? prev : undefined;
    const before: BolusUndo = own
      ? { eatenAt: own.eatenAt, timeEdited: own.timeEdited, bolus: own.bolus ?? null }
      : { eatenAt: meal.eatenAt, timeEdited: meal.timeEdited, bolus: null };
    await writeMeal(db, meal, { eatenAt: now, timeEdited: true, bolus: freezeBolus(advice, now, glucose) });
    return before;
  });
}

/** Removes the bolus mark; the time stays. Returns the removed bolus for undo (null: there was none). */
export async function removeBolus(db: UserDb, mealId: string): Promise<DiaryMeal['bolus']> {
  return db.transaction('rw', [db.diaryMeals, db.outbox], async () => {
    const bolus = (await db.diaryMeals.get(mealId))?.bolus ?? null;
    if (bolus) await patchRecord(db, 'diaryMeals', mealId, { bolus: null });
    return bolus;
  });
}

/** Undo: puts back the state `confirmBolus` returned, or a bolus `removeBolus` took. */
export async function restoreBolus(
  db: UserDb,
  meal: DayMeal,
  state: BolusUndo | Pick<BolusUndo, 'bolus'>,
): Promise<void> {
  await writeMeal(db, meal, state);
}
