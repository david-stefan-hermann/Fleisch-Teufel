import {
  addDays,
  kcalTarget,
  KCAL_PER_KG_BODY_WEIGHT,
  type ISODate,
  type KcalClamp,
  type Sex,
} from '@ft/shared';

/** The rates the simulation takes, kg a week. */
export const RATE = { min: 0, max: 1.5 } as const;
/** Slower than this the target weight is never reached in a sensible time. */
const SLOWEST = 0.03;
/** A day further off than this says nothing. */
const FAR_DAYS = 730;
const SHORTEST_DAYS = 84;
const LONGEST_DAYS = 364;
const perWeek = (kcal: number) => (kcal * 7) / KCAL_PER_KG_BODY_WEIGHT;

export interface SimulationInput {
  today: ISODate;
  /** The weight it starts at. */
  kg: number;
  /** -1 losing (and holding), 1 gaining. */
  way: -1 | 1;
  /** kg a week in the direction of `way`, never negative. */
  rate: number;
  need: { kcal: number; uncertaintyKcal: number };
  /** The average kcal target that applies; null without goals. */
  currentKcal: number | null;
  targetKg: number | null;
  sex: Sex | null;
  bmi: number | null;
}
export interface Simulation {
  kcal: number;
  /** The limit that raised the calories (`kcalTarget`). */
  clamped: KcalClamp;
  /** The day the target weight is reached; null when it never is. */
  reached: ISODate | null;
  /** The earliest and latest day within the leeway of the need; `to` null: open. */
  span: { from: ISODate; to: ISODate | null } | null;
  end: ISODate;
  course: ReadonlyMap<ISODate, number>;
  /** The same with the calories that apply now. */
  currentCourse: ReadonlyMap<ISODate, number> | null;
}

/** What a weekly rate would mean, with the limits of every kcal target of the app. Nothing here is saved. */
export function simulate(p: SimulationInput): Simulation {
  const { today, kg, way, need, targetKg } = p;
  const { kcal, clamped } = kcalTarget(need.kcal, way * p.rate, { sex: p.sex, bmi: p.bmi });
  // Where a limit raised the calories the weight moves slower, too.
  const rate = way * perWeek(kcal - need.kcal);
  const left = targetKg === null || way * (targetKg - kg) <= 0 ? null : way * (targetKg - kg);
  const daysAt = (r: number) => (left !== null && r > SLOWEST ? Math.ceil((left / r) * 7) : null);
  const mid = daysAt(rate);
  const off = perWeek(need.uncertaintyKcal);
  const [fast, slow] = [daysAt(rate + off), daysAt(rate - off)];
  const horizon = Math.min(LONGEST_DAYS, Math.max(SHORTEST_DAYS, (mid ?? 0) + 14));
  const courseAt = (r: number) =>
    new Map(
      Array.from({ length: horizon + 1 }, (_, i) => [
        addDays(today, i),
        kg + way * Math.min(left ?? Infinity, (r * i) / 7),
      ]),
    );
  return {
    kcal,
    clamped,
    reached: mid === null ? null : addDays(today, mid),
    span:
      mid === null || fast === null
        ? null
        : { from: addDays(today, fast), to: slow === null || slow > FAR_DAYS ? null : addDays(today, slow) },
    end: addDays(today, horizon),
    course: courseAt(rate),
    currentCourse: p.currentKcal === null ? null : courseAt(way * perWeek(p.currentKcal - need.kcal)),
  };
}
