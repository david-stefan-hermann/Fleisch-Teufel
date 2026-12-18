import {
  addDays,
  BAND_Z,
  dailyKcal,
  dailyRows,
  exponentialTrend,
  phaseSpan,
  weeklyKcal,
  type DailyRow,
  type DayKcal,
  type Goal,
  type ISODate,
  type ProgressPhoto,
  type Settings,
  type WeekKcal,
  type WeightEntry,
  type WeightPoint,
} from '@ft/shared';
import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo } from 'react';
import { useDb } from '@/app/session';
import { mealRecordsFor } from '@/db/diaryMeals';
import { useGoals, useSettings, useToday, useWeights } from '@/hooks/data';
import { useWeightModel } from '@/hooks/useWeightModel';
import type { VerlaufRange } from '@/app/router';
import { useProgressPhotos } from '../photos/hooks';
import { dayView, forecastChartModel } from '../forecastChart';
import { AHEAD_DAYS } from './verlaufChart';

/** Days a range of the history view goes back (inclusive of today); null = from the first data. */
export const RANGE_DAYS: Record<VerlaufRange, number | null> = {
  '1m': 30,
  '3m': 91,
  '6m': 182,
  '1j': 365,
  alles: null,
};

export const RANGE_LABELS: Record<VerlaufRange, string> = {
  '1m': '1 M',
  '3m': '3 M',
  '6m': '6 M',
  '1j': '1 J',
  alles: 'Alles',
};

/** "letzte 6 Monate" for the chart title. */
export const RANGE_TITLES: Record<VerlaufRange, string> = {
  '1m': 'letzter Monat',
  '3m': 'letzte 3 Monate',
  '6m': 'letzte 6 Monate',
  '1j': 'letztes Jahr',
  alles: 'gesamt',
};

export interface ForecastPoint {
  date: ISODate;
  kg: number;
  lo: number;
  hi: number;
}

export interface VerlaufData {
  today: ISODate;
  /** First day of the range. */
  from: ISODate;
  settings: Settings;
  goals: Goal[];
  /** All weigh-ins, old to new. */
  weights: WeightEntry[];
  /** The trend (`exponentialTrend`) over all weigh-ins. */
  trend: WeightPoint[];
  /** All live photos, old to new. */
  photos: ProgressPhoto[];
  /** Diary days of the range up to today. */
  rows: DailyRow[];
  weeks: WeekKcal[];
  /** Kcal of the logged days of the range (`dailyKcal`). */
  days: DayKcal[];
  /** Creatine phases as day spans. */
  regions: { from: ISODate; to: ISODate }[];
  /** Today's forecast up to `AHEAD_DAYS` with the inner band; empty without a model. */
  forecast: ForecastPoint[];
}

/**
 * Diary days from `from` to `to` (not after today), live: entries, meals, trainings, notes, weights, goals.
 * Undefined while loading (also while `from` is not known yet).
 */
export function useDailyRows(from: ISODate | undefined, to: ISODate): DailyRow[] | undefined {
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
    return { from, to, entries, exercises, notes, diaryMeals };
  }, [db, from, to]);
  return useMemo(() => {
    // useLiveQuery keeps the last result while a new range loads: never hand out days of another range.
    if (!diary || diary.from !== from || diary.to !== to || !goals || !weights) return undefined;
    return dailyRows({
      from: diary.from,
      to: diary.to,
      entries: diary.entries,
      diaryMeals: diary.diaryMeals,
      exercises: diary.exercises,
      weights,
      goals,
      notes: diary.notes,
    });
  }, [diary, from, to, goals, weights]);
}

/**
 * Everything the history view draws for a range: weights and their trend, photos, creatine phases, today's
 * forecast and the kcal per week (diary days of the range). Undefined while loading.
 */
export function useVerlaufData(range: VerlaufRange): VerlaufData | undefined {
  const today = useToday();
  const settings = useSettings();
  const goals = useGoals();
  const weights = useWeights();
  const photos = useProgressPhotos();
  const back = RANGE_DAYS[range];
  const from: ISODate | undefined = useMemo(() => {
    if (!weights || !photos) return undefined;
    if (back !== null) return addDays(today, -back + 1);
    const first = [weights[0]?.date, photos[0]?.date].filter((d): d is ISODate => !!d).sort()[0];
    return first && first < today ? first : addDays(today, -29);
  }, [weights, photos, back, today]);

  const rows = useDailyRows(from, today);
  const model = useWeightModel(true);
  const phases = settings?.waterPhases ?? null;

  const trend = useMemo(() => exponentialTrend(weights ?? []), [weights]);
  const kcal = useMemo(() => {
    if (!rows || !settings) return undefined;
    const opts = {
      creditExercise: settings.addExerciseCalories ?? true,
      creditSteps: settings.addStepsCalories !== false,
      today,
    };
    return { weeks: weeklyKcal(rows, opts), days: dailyKcal(rows, opts) };
  }, [rows, settings, today]);
  const forecast = useMemo(() => {
    if (!model?.models || !from) return [];
    const chart = forecastChartModel({
      models: model.models,
      days: model.days,
      from,
      today,
      aheadDays: AHEAD_DAYS,
      phases: phases ?? [],
    });
    if (!chart) return [];
    const view = dayView(chart, chart.dates.length - 1);
    const start = chart.dates[0]!;
    return view.curve.map((p) => ({
      date: addDays(start, p.i),
      kg: p.show,
      lo: p.level - BAND_Z * p.levelSd,
      hi: p.level + BAND_Z * p.levelSd,
    }));
  }, [model, from, today, phases]);

  if (!settings || !goals || !weights || !photos || !from || !rows || !kcal) return undefined;
  return {
    today,
    from,
    settings,
    goals,
    weights,
    trend,
    photos,
    rows,
    weeks: kcal.weeks,
    days: kcal.days,
    regions: (phases ?? []).map(phaseSpan),
    forecast,
  };
}
