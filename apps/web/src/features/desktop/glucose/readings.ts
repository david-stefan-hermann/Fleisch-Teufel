/**
 * What the glucose page works out from the readings (pure). It only describes what was measured: no dose, no advice, no
 * verdict on a meal.
 *
 * Sources, read for this on 2026-12-31:
 * - Battelino et al. 2019, "Clinical Targets for Continuous Glucose Monitoring Data Interpretation: Recommendations From
 *   the International Consensus on Time in Range", Diabetes Care 42:1593, doi 10.2337/dci19-0028, table 2: time in range
 *   is "% of readings and time 70-180 mg/dL (3.9-10.0 mmol/L)", below 70 and above 180 mg/dL count apart, glycemic
 *   variability is the coefficient of variation; "recommend 14 days" and "70% of data from 14 days". The range is only
 *   the default: an own one (settings) is the person's choice and has no source.
 * - Bergenstal et al. 2018, "Glucose Management Indicator (GMI)", Diabetes Care 41:2275, doi 10.2337/dc18-1581:
 *   GMI (%) = 3.31 + 0.02392 x mean glucose in mg/dL. It can differ from the HbA1c of a laboratory.
 */
import {
  addDays,
  dateRange,
  mgdlToMmol,
  mmolToMgdl,
  parseISODate,
  type ISODate,
  type Settings,
} from '@ft/shared';
import { firstFrom, type Held } from './history';

/** The range without an own one, mmol/l. */
export const USUAL_LOW = 3.9;
export const USUAL_HIGH = 10;
export interface GlucoseRange {
  mmol: readonly [low: number, high: number];
  /** What the readings are compared with; both limits belong to the range. */
  mgdl: readonly [low: number, high: number];
}
/**
 * The range the page shows and counts: that of the settings, a missing limit the usual one. Two limits that came together
 * from two devices or by an undo can leave no range between them: then the usual one counts.
 */
export function glucoseRangeOf(s: Pick<Settings, 'glucoseLowMmol' | 'glucoseHighMmol'>): GlucoseRange {
  const own = [s.glucoseLowMmol ?? USUAL_LOW, s.glucoseHighMmol ?? USUAL_HIGH] as const;
  const mmol = own[0] < own[1] ? own : ([USUAL_LOW, USUAL_HIGH] as const);
  return { mmol, mgdl: [mmolToMgdl(mmol[0]), mmolToMgdl(mmol[1])] };
}
/** This share of the time must have readings, or a share of the time says nothing. */
export const ENOUGH_COVERED = 0.7;
/** The long-term figures need this many days. */
export const ENOUGH_DAYS = 14;
/** A typical day needs this many days with a reading at that time (an own limit, no source). */
export const PROFILE_DAYS = 5;

const MIN_MS = 60_000;
/** A reading stands for the time until the next one, up to this long (sensors send every 1 to 15 minutes). */
export const HOLD_MIN = 20;
/** Before a longer stretch without readings, and as the last one, it stands for this long. */
const ALONE_MIN = 5;
const DAY_MIN = 1440;

export interface GlucosePoint {
  /** Minutes since the day began (or the meal), as time passed: a day of the clock change has 1380 or 1500. */
  min: number;
  mmol: number;
}
export interface GlucoseReadingAt extends GlucosePoint {
  at: number;
  mgdl: number;
  /** The time it stands for, in minutes. */
  hold: number;
  /** Minutes on the clock since the hour the day begins at, 0 to 1439: the place in an average day. */
  wall: number;
}
export interface GlucoseDay {
  date: ISODate;
  /** The app's day (`dayStartHour`), epoch ms. */
  start: number;
  end: number;
  readings: readonly GlucoseReadingAt[];
}

/** The moment the app's day `date` begins. */
export function dayStartAt(date: ISODate, startHour: number): number {
  const d = parseISODate(date);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), startHour).getTime();
}

function holdOf(times: readonly number[], i: number): number {
  const next = times[i + 1];
  const min = next === undefined ? Infinity : (next - times[i]!) / MIN_MS;
  return min <= HOLD_MIN ? min : ALONE_MIN;
}

/**
 * The place of a moment of `day` in a curve of the clock (`wallPoints`): minutes on the clock since the hour the day
 * begins at. The time passed, except on a day of the clock change.
 */
export function wallMinute(at: number, day: Pick<GlucoseDay, 'start' | 'end'>, startHour: number): number {
  if (day.end - day.start === DAY_MIN * MIN_MS) return Math.floor((at - day.start) / MIN_MS);
  const clock = new Date(at);
  return (clock.getHours() * 60 + clock.getMinutes() - startHour * 60 + DAY_MIN) % DAY_MIN;
}

function dayOf(held: Held, date: ISODate, startHour: number): GlucoseDay {
  const start = dayStartAt(date, startHour);
  const end = dayStartAt(addDays(date, 1), startHour);
  const readings: GlucoseReadingAt[] = [];
  for (let i = firstFrom(held.at, start); i < held.at.length && held.at[i]! < end; i++) {
    const at = held.at[i]!;
    const mgdl = held.mgdl[i]!;
    const min = (at - start) / MIN_MS;
    readings.push({
      at,
      mgdl,
      mmol: mgdlToMmol(mgdl),
      min,
      hold: Math.min(holdOf(held.at, i), (end - at) / MIN_MS),
      wall: wallMinute(at, { start, end }, startHour),
    });
  }
  return { date, start, end, readings };
}

const cut = new WeakMap<Held, Map<string, GlucoseDay>>();
/** The days from `from` to `to` with their readings; days without any have an empty list. */
export function glucoseDays(held: Held, from: ISODate, to: ISODate, startHour: number): GlucoseDay[] {
  let known = cut.get(held);
  if (!known) cut.set(held, (known = new Map()));
  return dateRange(from, to).map((date) => {
    const key = `${date} ${startHour}`;
    let day = known.get(key);
    if (!day) known.set(key, (day = dayOf(held, date, startHour)));
    return day;
  });
}

export interface GlucoseStats {
  /** Of the time with readings, in mmol/l. */
  mean: number;
  low: GlucoseReadingAt;
  high: GlucoseReadingAt;
  /** Share of the time that has readings, 0 to 1. */
  covered: number;
  /** Shares of the time with readings; null while too much of the time has none. Time without readings is in none. */
  range: { in: number; below: number; above: number } | null;
  /** The figures that need `ENOUGH_DAYS`: estimated long-term value (GMI, %) and spread (CV, share). */
  long: { gmi: number; cv: number } | null;
}

/** The figures of these days; null without a reading. `first`: before it there was no sensor, that time does not count. */
export function glucoseStats(
  days: readonly GlucoseDay[],
  { now, first }: { now: number; first: number | null },
  { mgdl: [from, to] }: GlucoseRange,
): GlucoseStats | null {
  let time = 0;
  let sum = 0;
  let squares = 0;
  let below = 0;
  let above = 0;
  let possible = 0;
  let low: GlucoseReadingAt | null = null;
  let high: GlucoseReadingAt | null = null;
  for (const day of days) {
    possible += Math.max(0, Math.min(day.end, now) - Math.max(day.start, first ?? now)) / MIN_MS;
    for (const r of day.readings) {
      time += r.hold;
      sum += r.mgdl * r.hold;
      squares += r.mgdl * r.mgdl * r.hold;
      if (r.mgdl < from) below += r.hold;
      else if (r.mgdl > to) above += r.hold;
      if (!low || r.mgdl < low.mgdl) low = r;
      if (!high || r.mgdl > high.mgdl) high = r;
    }
  }
  if (!low || !high || time <= 0) return null;
  const mean = sum / time;
  const covered = Math.min(1, time / Math.max(possible, time));
  const enough = covered >= ENOUGH_COVERED;
  return {
    mean: mean * 0.0555,
    low,
    high,
    covered,
    range: enough ? { in: (time - below - above) / time, below: below / time, above: above / time } : null,
    long:
      enough && possible >= ENOUGH_DAYS * DAY_MIN
        ? {
            gmi: 3.31 + 0.02392 * mean,
            cv: Math.sqrt(Math.max(0, squares / time - mean * mean)) / mean,
          }
        : null,
  };
}

/** The curve of a day on the clock (`wall`). In the hour that comes twice its readings lie on each other. */
export const wallPoints = (day: GlucoseDay): readonly GlucosePoint[] =>
  day.end - day.start === DAY_MIN * MIN_MS
    ? day.readings
    : [...day.readings].sort((a, b) => a.wall - b.wall).map((r) => ({ min: r.wall, mmol: r.mmol }));

/** One point per `step` minutes, their mean: for lines so many that single readings are not seen. */
export function thinned(points: readonly GlucosePoint[], step: number): GlucosePoint[] {
  const out: GlucosePoint[] = [];
  let slot = -1;
  let n = 0;
  for (const p of points) {
    const s = Math.floor(p.min / step);
    const last = out.at(-1);
    if (s === slot && last) {
      n++;
      last.min += (p.min - last.min) / n;
      last.mmol += (p.mmol - last.mmol) / n;
    } else {
      slot = s;
      n = 1;
      out.push({ min: p.min, mmol: p.mmol });
    }
  }
  return out;
}

export interface ProfilePoint extends GlucosePoint {
  /** 25 and 75 % of the days lie below. */
  lo: number;
  hi: number;
}
const SLOT = 15;
const quantile = (sorted: readonly number[], f: number) => {
  const i = (sorted.length - 1) * f;
  const a = sorted[Math.floor(i)]!;
  return a + (sorted[Math.ceil(i)]! - a) * (i % 1);
};
/** The typical day: per quarter of an hour the median of the days and their middle half; only where enough days have one. */
export function glucoseProfile(days: readonly GlucoseDay[]): ProfilePoint[] {
  const slots = Array.from({ length: DAY_MIN / SLOT }, (): number[] => []);
  for (const day of days) {
    const sum = new Map<number, [total: number, n: number]>();
    for (const r of day.readings) {
      const s = Math.floor(r.wall / SLOT);
      const [total, n] = sum.get(s) ?? [0, 0];
      sum.set(s, [total + r.mmol, n + 1]);
    }
    for (const [s, [total, n]] of sum) slots[s]!.push(total / n);
  }
  return slots.flatMap((list, s) => {
    if (list.length < PROFILE_DAYS) return [];
    list.sort((a, b) => a - b);
    return [
      {
        min: s * SLOT + SLOT / 2,
        mmol: quantile(list, 0.5),
        lo: quantile(list, 0.25),
        hi: quantile(list, 0.75),
      },
    ];
  });
}

/** So long before and after the beginning of a meal its curve is shown, in minutes. */
export const BEFORE = 30;
export const AFTER = 180;
/** A value this near counts as the one of that moment. */
const NEAR = 15;

export interface AfterMeal {
  /** Minutes from its beginning, -30 to 180. */
  points: GlucosePoint[];
  start: number | null;
  /** The highest value since the beginning; null when too much of the time has no readings. */
  peak: GlucosePoint | null;
  /** The value three hours later; null before that. */
  end: number | null;
}
/** The curve around a meal begun at `at`, also past the end of its day. */
export function afterMeal(held: Held, at: number, now: number): AfterMeal {
  const points: GlucosePoint[] = [];
  let covered = 0;
  for (let i = firstFrom(held.at, at - BEFORE * MIN_MS); i < held.at.length; i++) {
    const min = (held.at[i]! - at) / MIN_MS;
    if (min > AFTER) break;
    points.push({ min, mmol: mgdlToMmol(held.mgdl[i]!) });
    if (min >= 0) covered += Math.min(holdOf(held.at, i), AFTER - min);
  }
  const near = (to: number) =>
    points
      .filter((p) => Math.abs(p.min - to) <= NEAR)
      .reduce<GlucosePoint | null>(
        (best, p) => (!best || Math.abs(p.min - to) < Math.abs(best.min - to) ? p : best),
        null,
      )?.mmol ?? null;
  const passed = Math.min(AFTER, (now - at) / MIN_MS);
  const after = points.filter((p) => p.min >= 0);
  return {
    points,
    start: near(0),
    peak:
      after.length && covered >= ENOUGH_COVERED * passed
        ? after.reduce((a, b) => (b.mmol > a.mmol ? b : a))
        : null,
    end: passed >= AFTER ? near(AFTER) : null,
  };
}

/** The upper end of the scale: 14 mmol/l, more when a value or the range lies above. The lower end is always 2 (a sensor ends at 2.2). */
export const topOf = (highest: number, range: GlucoseRange): number =>
  Math.max(14, Math.ceil(Math.max(highest, range.mmol[1]) / 2) * 2);
