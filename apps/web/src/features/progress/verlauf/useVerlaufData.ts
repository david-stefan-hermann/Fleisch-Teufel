import {
  addDays,
  exponentialTrend,
  phaseSpan,
  isLosing,
  weeklyKcal,
  type DailyRow,
  type Goal,
  type ISODate,
  type ProgressPhoto,
  type Settings,
  type WeekKcal,
  type WeightEntry,
  type WeightPoint,
} from '@ft/shared';
import { useMemo } from 'react';
import { useGoals, useSettings, useToday, useWeights } from '@/hooks/data';
import { useDiaryDays, useKcalOf, type KcalDays } from '@/hooks/diaryDays';
import { useWeightModel } from '@/hooks/useWeightModel';
import type { VerlaufRange } from '@/app/router';
import { useProgressPhotos } from '../photos/hooks';
import { dayView, forecastChartModel } from '../forecastChart';
import { AHEAD_DAYS } from './verlaufChart';

export { useDailyRows } from '@/hooks/diaryDays';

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
  /** The range the rest belongs to: while another one loads, still the last one. */
  range: VerlaufRange;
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
  /** Whole blocks of seven days back from today (`weeklyKcal`). */
  weeks: WeekKcal[];
  kcal: KcalDays;
  /** Creatine phases as day spans. */
  regions: { from: ISODate; to: ISODate }[];
  /**
   * Today's forecast with its band, on from the trend line and one day past `AHEAD_DAYS` (it runs out of the
   * edge); empty without a model.
   */
  forecast: ForecastPoint[];
}

/**
 * Everything the history view draws for a range: weights and their trend, photos, creatine phases, today's
 * forecast and the kcal per week (diary days of the range). Undefined until the first range is read; then the
 * last one stands until the next is.
 */
export function useVerlaufData(asked: VerlaufRange): VerlaufData | undefined {
  const now = useToday();
  const settings = useSettings();
  const goals = useGoals();
  const weights = useWeights();
  const photos = useProgressPhotos();
  const back = RANGE_DAYS[asked];
  const askedFrom: ISODate | undefined = useMemo(() => {
    if (!weights || !photos) return undefined;
    if (back !== null) return addDays(now, -back + 1);
    const first = [weights[0]?.date, photos[0]?.date].filter((d): d is ISODate => !!d).sort()[0];
    // At least a week: a whole block for the weekly bars.
    const week = addDays(now, -6);
    return first && first < now ? (first < week ? first : week) : addDays(now, -29);
  }, [weights, photos, back, now]);

  const days = useDiaryDays(askedFrom, now, asked);
  const { rows, from, to: today = now, key: range } = days ?? {};
  const model = useWeightModel(true);
  const phases = settings?.waterPhases ?? null;

  const trend = useMemo(() => exponentialTrend(weights ?? []), [weights]);
  const kcal = useKcalOf(rows, today);
  const weeks = useMemo(
    () =>
      rows && settings
        ? weeklyKcal(rows, {
            creditExercise: settings.addExerciseCalories ?? true,
            creditSteps: settings.addStepsCalories !== false,
            losing: isLosing(settings),
            today,
          })
        : [],
    [rows, settings, today],
  );
  const forecast = useMemo(() => {
    if (!model?.models || !from) return [];
    const chart = forecastChartModel({
      models: model.models,
      days: model.days,
      from,
      today,
      aheadDays: AHEAD_DAYS,
      phases: phases ?? [],
      trend,
    });
    if (!chart) return [];
    const view = dayView(chart, chart.dates.length - 1);
    const start = chart.dates[0]!;
    return view.curve.map((p) => ({
      date: addDays(start, p.i),
      kg: p.trend,
      lo: p.lo,
      hi: p.hi,
    }));
  }, [model, from, today, phases, trend]);

  if (!settings || !goals || !weights || !photos || !from || !rows || !range || !kcal) return undefined;
  return {
    today,
    range,
    from,
    settings,
    goals,
    weights,
    trend,
    photos,
    rows,
    weeks,
    kcal,
    regions: (phases ?? []).map(phaseSpan),
    forecast,
  };
}
