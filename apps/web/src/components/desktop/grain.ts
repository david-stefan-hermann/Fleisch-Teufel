/**
 * "Werte je": hour, day, week or month. One rule for all pages: day always exists, hours up to 14 days, weeks from 14
 * days, months from 60 days. The choice lives in `usePeriod().grain` and applies everywhere; what does not suit the
 * period falls to the next one that does. Weeks and months are blocks of 7 and 30 days counted backwards from the end of
 * the period (`blocksOf`), so no column at the edge is cut off. Here is how daily rows and times become the series of a
 * `TimeChart`; what is read comes in as an argument.
 */
import {
  addDays,
  dateRange,
  diffDays,
  get,
  parseISODate,
  type DailyRow,
  type ExerciseEntry,
  type FoodEntry,
  type ISODate,
} from '@ft/shared';
import { blocksOf } from './blocks';

export type Grain = 'hour' | 'day' | 'week' | 'month';
export const GRAIN_LABEL: Record<Grain, string> = {
  hour: 'Stunde',
  day: 'Tag',
  week: 'Woche',
  month: 'Monat',
};
const FROM_DAYS: Record<Grain, number> = { hour: 1, day: 1, week: 14, month: 60 };
/** Hours stay readable for this many days; beyond that the step is not offered. */
const HOUR_DAYS = 14;
const ORDER: readonly Grain[] = ['month', 'week', 'day', 'hour'];

/** The steps a period offers. */
export const grainsFor = (days: number): Grain[] =>
  (['hour', 'day', 'week', 'month'] as const).filter(
    (g) => days >= FROM_DAYS[g] && (g !== 'hour' || days <= HOUR_DAYS),
  );
/**
 * The step that applies: the wished one, else the next that fits (hour: the day); without a wish one that suits the
 * length. "Stunde" applies only when chosen.
 */
export function grainFor(days: number, wish: Grain | null): Grain {
  if (!wish) return days < 45 ? 'day' : 'week';
  const offered = grainsFor(days);
  return ORDER.slice(ORDER.indexOf(wish)).find((g) => offered.includes(g)) ?? 'day';
}

// ---------------------------------------------------------------- keys

/** The key of an hour: `2026-12-15T08`. A day is `2026-12-15`, a week or month the first day of its block. */
export const hourKey = (ms: number, date: ISODate): string =>
  `${date}T${String(new Date(ms).getHours()).padStart(2, '0')}`;
const SIZE = { week: 7, month: 30 } as const;
/** The first and the last day a key stands for. */
export function grainSpan(key: string, grain: Grain): [ISODate, ISODate] {
  const d = key.slice(0, 10);
  return [d, grain === 'week' || grain === 'month' ? addDays(d, SIZE[grain] - 1) : d];
}
/** Whether a key lies wholly outside the period. */
export const isPartial = (key: string, grain: Grain, from: ISODate, to: ISODate): boolean => {
  const [a, b] = grainSpan(key, grain);
  return b < from || a > to;
};

// ---------------------------------------------------------------- series

export type SeriesValues = ReadonlyMap<string, number | null>;
/** What a measure knows per hour; without a time of day (weight, steps) it stays a daily value. */
export type HourSource = (from: ISODate, to: ISODate) => ReadonlyMap<string, number>;

/** The daily rows the series are built from (`useDesk()` fits). */
export interface GrainRows {
  rowsIn: (from: ISODate, to: ISODate) => readonly DailyRow[];
  isComplete: (r: DailyRow) => boolean;
}

export interface GrainSource {
  /** The value of a day. */
  of: (r: DailyRow) => number | null;
  hours?: HourSource;
  /** Week and month as a sum (training minutes) instead of a mean per day. */
  sum?: boolean;
  /** Incomplete days do not count in the mean. */
  onlyComplete?: boolean;
}
/** A series in the chosen step: `{ per, values }` goes straight into a `TimeSeries`. */
export function grainValues(
  grain: Grain,
  from: ISODate,
  to: ISODate,
  { of, hours, sum = false, onlyComplete = false }: GrainSource,
  { rowsIn, isComplete }: GrainRows,
): { per: Grain; values: SeriesValues } {
  if (grain === 'hour' && hours) return { per: 'hour', values: hours(from, to) };
  if (grain === 'hour' || grain === 'day')
    return { per: 'day', values: new Map(rowsIn(from, to).map((r) => [r.date, of(r)])) };
  const total = (l: number[]) => l.reduce((a, b) => a + b, 0);
  return {
    per: grain,
    values: new Map(
      blocksOf(from, to, SIZE[grain]).map((b) => {
        const l = rowsIn(b.from, b.to).flatMap((r) => (onlyComplete && !isComplete(r) ? null : of(r)) ?? []);
        return [b.from, l.length ? total(l) / (sum ? 1 : l.length) : null];
      }),
    ),
  };
}
/** The same series of the period before, laid onto the places of this period (comparison line). */
export function grainBefore(
  grain: Grain,
  period: { from: ISODate; to: ISODate; prev: { from: ISODate; to: ISODate } },
  source: GrainSource,
  rows: GrainRows,
): { per: Grain; values: SeriesValues } {
  const { from, to, prev } = period;
  const { per, values } = grainValues(grain, prev.from, prev.to, source, rows);
  const days = diffDays(from, to) + 1;
  return {
    per,
    values: new Map([...values].map(([k, v]) => [addDays(k.slice(0, 10), days) + k.slice(10), v])),
  };
}
/**
 * The values of a small line without an axis (`Sparkline`): every day up to six weeks, every week beyond that. A period
 * of one week therefore shows seven days, never one or two week columns.
 */
export const sparkValues = (
  from: ISODate,
  to: ISODate,
  source: GrainSource,
  rows: GrainRows,
): (number | null)[] => [
  ...grainValues(diffDays(from, to) < 45 ? 'day' : 'week', from, to, source, rows).values.values(),
];
/** "je Stunde", "je Tag", "Ø am Tag, je Woche", "Summe je Woche": the grey addition in a tile's head. */
export const grainNote = (grain: Grain, sum = false): string =>
  grain === 'hour' || grain === 'day'
    ? `je ${GRAIN_LABEL[grain]}`
    : `${sum ? 'Summe' : 'Ø am Tag,'} je ${GRAIN_LABEL[grain]}`;

// ---------------------------------------------------------------- times of day

const sumByHour = (list: readonly { key: string; value: number }[]) => {
  const out = new Map<string, number>();
  for (const { key, value } of list) if (value) out.set(key, (out.get(key) ?? 0) + value);
  return out;
};
/** What was eaten per hour, by the meal's time: `foodHours(N.kcal, desk)`; without a meal it counts at noon. */
export const foodHours =
  (
    code: string,
    data: {
      entriesOf: (day: ISODate) => readonly FoodEntry[];
      mealsOf: (day: ISODate) => readonly { id: string; eatenAt: number }[];
    },
  ): HourSource =>
  (from, to) =>
    sumByHour(
      dateRange(from, to).flatMap((day) => {
        const eatenAt = new Map(data.mealsOf(day).map((m) => [m.id, m.eatenAt]));
        return data.entriesOf(day).map((e) => ({
          key: hourKey(eatenAt.get(e.diaryMealId ?? '') ?? parseISODate(day).getTime() + 12 * 3_600_000, day),
          value: get(e.nutrients, code),
        }));
      }),
    );
/**
 * From hourly values the standing of the day: what had come together by the end of each hour. So an hour can be compared
 * with a daily goal; alone it would always lie far below. Today the series ends now.
 */
export function runningHours(
  values: SeriesValues,
  from: ISODate,
  to: ISODate,
  { today, now }: { today: ISODate; now: number },
): SeriesValues {
  const out = new Map<string, number | null>();
  const hour = new Date(now).getHours();
  for (const d of dateRange(from, to > today ? today : to)) {
    let sum = 0;
    for (let h = 0; h < 24 && (d < today || h <= hour); h++) {
      const k = `${d}T${String(h).padStart(2, '0')}`;
      sum += values.get(k) ?? 0;
      out.set(k, sum);
    }
  }
  return out;
}
/** Training per hour, optionally only certain sports. */
export const trainingHours =
  (
    field: 'minutes' | 'kcal',
    types: readonly string[] | null,
    data: { exercisesOf: (day: ISODate) => readonly ExerciseEntry[] },
  ): HourSource =>
  (from, to) =>
    sumByHour(
      dateRange(from, to)
        .flatMap((day) => data.exercisesOf(day))
        .filter((e) => e.steps === null && (!types || types.includes(e.typeKey)))
        .map((e) => ({ key: hourKey(e.loggedAt, e.date), value: e[field] })),
    );
