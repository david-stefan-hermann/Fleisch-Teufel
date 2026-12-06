import {
  dailyRows,
  estimateExpenditure,
  expenditureWindow,
  isBlocked,
  isCompleteDay,
  phaseJump,
  phaseSpan,
  SETTINGS_ID,
  type ExpenditureEstimate,
  type ExpenditureHold,
  type ExpenditureMissing,
  type ISODate,
  type WaterPhase,
} from '@ft/shared';
import { useLiveQuery } from 'dexie-react-hooks';
import { useDb } from '@/app/session';
import { mealRecordsFor } from '@/db/diaryMeals';
import { useToday } from '@/hooks/data';

export interface ExpenditureState {
  estimate: ExpenditureEstimate | null;
  /** Why there is no estimate (null with one). */
  reason: ExpenditureMissing | null;
  /** Complete days and weigh-ins counted in the window (what is still missing when there is no estimate). */
  completeDays: number;
  weighIns: number;
  /** Set while a creatine phase holds the estimate on the day before it. */
  hold: ExpenditureHold | null;
  /** The last day of the window: the day before the phase while held, else `date`. */
  asOf: ISODate;
  /** Phases with days left out inside the window; `offsetKg` is the jump in use (`phaseJump().kg`). */
  excluded: { phase: WaterPhase; offsetKg: number | null; edited: boolean }[];
}

/**
 * The data-based expenditure for the window ending on `date` (`estimateExpenditure` over the last
 * `EXPENDITURE_WINDOW_DAYS` counted diary days, closed days included; the running day only once
 * closed). A creatine phase that has not settled holds it on the day before the phase
 * (`expenditureWindow`). Training and steps count as the settings credit them. Undefined while loading.
 */
export function useExpenditure(date: ISODate): ExpenditureState | undefined {
  const db = useDb();
  const today = useToday();
  return useLiveQuery(async () => {
    const [allWeights, settings] = await Promise.all([
      db.weightEntries.filter((w) => !w.deleted).toArray(),
      db.settings.get(SETTINGS_ID),
    ]);
    const phases = settings?.waterPhases ?? [];
    const window = expenditureWindow({ date, phases, weights: allWeights });
    const { from, to } = window;
    const counted = (d: ISODate) => d >= from && d <= to && !isBlocked(phases, d);
    const [entries, exercises, goals, notes] = await Promise.all([
      db.foodEntries
        .where('date')
        .between(from, to, true, true)
        .filter((e) => !e.deleted)
        .toArray(),
      db.exerciseEntries
        .where('date')
        .between(from, to, true, true)
        .filter((e) => !e.deleted)
        .toArray(),
      db.goals.filter((g) => !g.deleted).toArray(),
      db.dayNotes
        .where('date')
        .between(from, to, true, true)
        .filter((n) => !n.deleted)
        .toArray(),
    ]);
    const diaryMeals = await mealRecordsFor(db, from, to, entries);
    const rows = dailyRows({ from, to, entries, diaryMeals, exercises, weights: allWeights, goals, notes });
    const result = estimateExpenditure({
      rows,
      weights: allWeights,
      creditExercise: settings?.addExerciseCalories !== false,
      creditSteps: settings?.addStepsCalories !== false,
      today,
      phases,
    });
    return {
      estimate: result.value,
      reason: result.reason,
      completeDays: rows.filter((r) => counted(r.date) && isCompleteDay(r, { today })).length,
      weighIns: allWeights.filter((w) => counted(w.date)).length,
      hold: window.hold,
      asOf: to,
      excluded: phases
        .filter((p) => p.start <= to && phaseSpan(p).to >= from)
        .map((p) => {
          const jump = phaseJump(p, phases, allWeights, date);
          return { phase: p, offsetKg: jump.kg, edited: jump.edited };
        }),
    };
  }, [db, date, today]);
}
