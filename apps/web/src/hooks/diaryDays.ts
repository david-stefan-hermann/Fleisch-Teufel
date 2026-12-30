import {
  dailyBudgets,
  dailyKcal,
  dailyRows,
  isLosing,
  type DailyRow,
  type DayKcal,
  type ISODate,
} from '@ft/shared';
import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo } from 'react';
import { useDb } from '@/app/session';
import { mealRecordsFor } from '@/db/diaryMeals';
import { useGoals, useSettings, useWeights } from '@/hooks/data';

/** The days of a period; `key` says which one the caller had asked for. */
export interface DiaryDays<K> {
  from: ISODate;
  to: ISODate;
  key: K;
  rows: DailyRow[];
}

/**
 * Diary days from `from` to `to` (not after today), live: entries, meals, trainings, notes, weights, goals. While
 * another period loads, the last one stands (with its own `from`, `to` and `key`): draw what the result says, not
 * what was asked for. Undefined until the first one is read (also while `from` is not known yet).
 */
export function useDiaryDays<K = undefined>(
  from: ISODate | undefined,
  to: ISODate,
  key?: K,
): DiaryDays<K | undefined> | undefined {
  const db = useDb();
  const goals = useGoals();
  const weights = useWeights();
  const diary = useLiveQuery(async () => {
    if (!from || from > to) return undefined;
    const [entries, exercises, notes] = await Promise.all([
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
      db.dayNotes
        .where('date')
        .between(from, to, true, true)
        .filter((n) => !n.deleted)
        .toArray(),
    ]);
    const diaryMeals = await mealRecordsFor(db, from, to, entries);
    return { from, to, key, entries, exercises, notes, diaryMeals };
  }, [db, from, to, key]);
  return useMemo(() => {
    if (!diary || !goals || !weights) return undefined;
    const { key: asked, ...days } = diary;
    return { from: diary.from, to: diary.to, key: asked, rows: dailyRows({ ...days, weights, goals }) };
  }, [diary, goals, weights]);
}

/** The same, but never the days of another period: undefined until those of [from, to] are read. */
export function useDailyRows(from: ISODate | undefined, to: ISODate): DailyRow[] | undefined {
  const days = useDiaryDays(from, to);
  return days && days.from === from && days.to === to ? days.rows : undefined;
}

export interface KcalDays {
  /** The logged days with their verdict. */
  days: DayKcal[];
  /** The budget of every day. */
  budgets: { date: ISODate; budget: number }[];
}

/** What a chart draws of the kcal of `rows`, training and steps as the settings credit them. */
export function useKcalOf(rows: readonly DailyRow[] | undefined, today: ISODate): KcalDays | undefined {
  const settings = useSettings();
  return useMemo(() => {
    if (!rows || !settings) return undefined;
    const opts = {
      creditExercise: settings.addExerciseCalories ?? true,
      creditSteps: settings.addStepsCalories !== false,
      losing: isLosing(settings),
      today,
    };
    return { days: dailyKcal(rows, opts), budgets: dailyBudgets(rows, opts) };
  }, [rows, settings, today]);
}
