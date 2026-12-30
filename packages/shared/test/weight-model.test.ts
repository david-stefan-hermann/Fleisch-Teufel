import { describe, expect, it } from 'vitest';
import { addDays, dateRange } from '../src/dates.js';
import { N } from '../src/nutrients.js';
import type { DailyRow } from '../src/reports.js';
import { KCAL_PER_KG_BODY_WEIGHT } from '../src/tdee.js';
import {
  BAND_Z,
  buildWeightModel,
  CHECK_DAYS,
  FIRST_FORECAST_DAYS,
  MODEL_GAP_DAYS,
  MODEL_MAX_DAYS,
  modelDays,
  modelStart,
  type ModelDay,
  type ModelParams,
} from '../src/weightModel.js';

const START = '2026-06-01';

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % 1e9) / 1e9;
  };
}

/** Truth: weight follows (eaten − expenditure) / 7 700; the scale adds water. Everything logged and weighed. */
function simulate(opts: {
  days: number;
  expenditure: number;
  eat: number;
  start?: number;
  seed?: number;
  water?: number;
  logged?: (i: number) => boolean;
  weighed?: (i: number) => boolean;
}): { days: ModelDay[]; truth: number[] } {
  const r = rng(opts.seed ?? 5);
  const g = () => Math.sqrt(-2 * Math.log(Math.max(1e-9, r()))) * Math.cos(2 * Math.PI * r());
  let truth = opts.start ?? 80;
  const out: ModelDay[] = [];
  const truths: number[] = [];
  for (let i = 0; i < opts.days; i++) {
    const eat = opts.eat + g() * 250;
    out.push({
      date: addDays(START, i),
      kg: (opts.weighed?.(i) ?? true) ? Math.round((truth + g() * (opts.water ?? 0.3)) * 10) / 10 : null,
      kcal: (opts.logged?.(i) ?? true) ? eat : null,
    });
    truths.push(truth);
    truth += (eat - opts.expenditure) / KCAL_PER_KG_BODY_WEIGHT;
  }
  return { days: out, truth: truths };
}

const FIXED: ModelParams = { obs: 0.3, ql: 0.02, qb: 5, qg: 0.005 };

describe('buildWeightModel', () => {
  it('learns the maintenance from calories and weigh-ins', () => {
    const { days } = simulate({ days: 150, expenditure: 2500, eat: 2000 });
    const m = buildWeightModel({ days, mode: 'kcal', startMaintenance: 2800 })!;
    expect(m.b.at(-1)!).toBeGreaterThan(2350);
    expect(m.b.at(-1)!).toBeLessThan(2650);
  });

  it('forecasts the level with the eating of the days before', () => {
    const { days, truth } = simulate({ days: 120, expenditure: 2400, eat: 2000, water: 0.2 });
    const m = buildWeightModel({ days, mode: 'kcal', startMaintenance: 2400 })!;
    const d = days[90]!.date;
    const fc = m.forecast(d, 14)!;
    expect(fc).toHaveLength(15);
    expect(fc[0]!.date).toBe(d);
    expect(fc[14]!.date).toBe(addDays(d, 14));
    // About 400 kcal a day under the expenditure: 0,7 kg in two weeks.
    expect(fc[0]!.level - fc[14]!.level).toBeGreaterThan(0.4);
    expect(fc[0]!.level - fc[14]!.level).toBeLessThan(1.1);
    expect(Math.abs(fc[14]!.level - truth[104]!)).toBeLessThan(0.6);
    // The band grows with the distance.
    expect(fc[14]!.levelSd).toBeGreaterThan(fc[1]!.levelSd);
    expect(fc[14]!.obsSd).toBeGreaterThan(fc[14]!.levelSd);
  });

  it('uses only the data up to the forecast day (with fixed parameters)', () => {
    const { days } = simulate({ days: 80, expenditure: 2400, eat: 2100 });
    const changed = days.map((d, i) =>
      i > 50 ? { ...d, kg: d.kg === null ? null : d.kg + 3, kcal: 4000 } : d,
    );
    const a = buildWeightModel({ days, mode: 'kcal', startMaintenance: 2400, params: FIXED })!;
    const b = buildWeightModel({ days: changed, mode: 'kcal', startMaintenance: 2400, params: FIXED })!;
    expect(b.forecast(days[50]!.date, 14)).toEqual(a.forecast(days[50]!.date, 14));
    expect(b.forecast(days[60]!.date, 14)![0]!.level).not.toBeCloseTo(
      a.forecast(days[60]!.date, 14)![0]!.level,
      1,
    );
  });

  it('makes no forecast before three weeks of data or after two weeks without a weigh-in', () => {
    const { days } = simulate({ days: 60, expenditure: 2400, eat: 2100, weighed: (i) => i < 35 });
    const m = buildWeightModel({ days, mode: 'kcal', startMaintenance: 2400, params: FIXED })!;
    expect(m.firstForecast).toBe(addDays(START, FIRST_FORECAST_DAYS));
    expect(m.forecast(addDays(START, FIRST_FORECAST_DAYS - 1), 7)).toBeNull();
    expect(m.forecast(addDays(START, FIRST_FORECAST_DAYS), 7)).not.toBeNull();
    expect(m.forecast(addDays(START, 34 + 14), 7)).not.toBeNull();
    expect(m.forecast(addDays(START, 34 + 15), 7)).toBeNull();
  });

  it('fills a forgotten day with the own average, but not a long gap', () => {
    // Exactly 2 000 kcal logged, maintenance pinned (no drift): a forgotten day moves the level like a logged one.
    const days: ModelDay[] = dateRange(START, addDays(START, 39)).map((date, i) => ({
      date,
      kg: i < 30 ? 80 : null,
      kcal: i === 32 || (i >= 34 && i <= 37) ? null : 2000,
    }));
    const p: ModelParams = { obs: 0.3, ql: 0.01, qb: 0, qg: 0 };
    const m = buildWeightModel({ days, mode: 'kcal', startMaintenance: 2700, params: p })!;
    const per = (m.b[30]! - 2000) / KCAL_PER_KG_BODY_WEIGHT;
    // Day 32 forgotten: same drop as a logged day.
    expect(m.level[33]! - m.level[32]!).toBeCloseTo(-per, 4);
    // Days 34 to 37: a gap, the level stays.
    expect(m.level[36]!).toBeCloseTo(m.level[35]!, 6);
  });

  it('back-tests the band and calibrates it', () => {
    const { days } = simulate({ days: 150, expenditure: 2400, eat: 2100, water: 0.4 });
    const m = buildWeightModel({ days, mode: 'kcal', startMaintenance: 2600 })!;
    const c = m.calibration;
    expect(c.checks).toBeGreaterThan(500);
    expect(c.hitsByDays).toHaveLength(CHECK_DAYS + 1);
    expect(c.hitsByDays[0]).toBeNull();
    const all = c.hitsByDays.slice(1) as number[];
    // Judged by the band each forecast had on its day: 7 to 9 of 10, not 8 of 10 by construction.
    for (const share of [...all, c.hits!]) {
      expect(share).toBeGreaterThan(0.5);
      expect(share).toBeLessThan(1.01);
    }
    expect(Math.min(...all)).toBeLessThanOrEqual(c.hits!);
    expect(Math.max(...all)).toBeGreaterThanOrEqual(c.hits!);
    expect(c.factor).toBeGreaterThan(0.8);
    expect(c.factor).toBeLessThan(2.5);
  });

  it('counts the hits as they were known on the day: later weigh-ins change nothing about them', () => {
    const { days } = simulate({ days: 120, expenditure: 2400, eat: 2100, water: 0.4 });
    // From day 90 on the scale stands on a carpet: only the forecasts it hits miss, those decided before stay.
    const carpet = days.map((d, i) => (i < 90 || d.kg === null ? d : { ...d, kg: d.kg + 4 }));
    const build = (list: ModelDay[]) =>
      buildWeightModel({ days: list, mode: 'kcal', startMaintenance: 2600, params: FIXED })!.calibration;
    const [calm, early, shaken] = [build(days), build(days.slice(0, 90)), build(carpet)];
    const inside = (c: typeof calm) => Math.round(c.hits! * c.checks);
    expect(shaken.checks).toBe(calm.checks);
    expect(inside(shaken)).toBeGreaterThanOrEqual(inside(early));
    expect(shaken.hits!).toBeLessThan(calm.hits!);
  });

  it('uses 1.28 when there is little to check', () => {
    const { days } = simulate({ days: 25, expenditure: 2400, eat: 2100 });
    const m = buildWeightModel({ days, mode: 'kcal', params: FIXED })!;
    expect(m.calibration.factor).toBe(BAND_Z);
  });

  it('without calories follows the weight trend', () => {
    const { days } = simulate({ days: 120, expenditure: 2500, eat: 2000, water: 0.2 });
    const m = buildWeightModel({ days, mode: 'trend' })!;
    const fc = m.forecast(days[100]!.date, 14)!;
    expect(fc[0]!.level - fc[14]!.level).toBeGreaterThan(0.3);
    expect(m.b[100]!).toBeLessThan(0);
  });

  it('needs two weigh-ins', () => {
    expect(buildWeightModel({ days: [{ date: START, kg: 80, kcal: 2000 }], mode: 'kcal' })).toBeNull();
  });
});

describe('modelDays', () => {
  const row = (date: string, kcal: number, over: Partial<DailyRow> = {}): DailyRow => ({
    date,
    logged: true,
    mealsLogged: 3,
    completed: false,
    nutrients: { [N.kcal]: kcal },
    targetKcal: 2000,
    targetProteinG: 120,
    targetFatG: 70,
    targetCarbsG: 200,
    exerciseKcal: 0,
    stepsKcal: 0,
    exerciseMinutes: 0,
    trainings: 0,
    hasGoal: true,
    steps: null,
    distanceM: null,
    weightKg: null,
    ...over,
  });

  it('takes net kcal of complete days and the mean weigh-in of a day', () => {
    const days = modelDays({
      rows: [
        row('2026-06-01', 2200, { exerciseKcal: 300, stepsKcal: 100 }),
        row('2026-06-02', 900, { mealsLogged: 1 }),
        row('2026-06-03', 1500),
      ],
      weights: [
        { date: '2026-06-01', kg: 80 },
        { date: '2026-06-01', kg: 81 },
        { date: '2026-06-03', kg: 79 },
      ],
      from: '2026-06-01',
      to: '2026-06-03',
      credit: { exercise: true, steps: false },
      losing: false,
    });
    expect(days).toEqual([
      { date: '2026-06-01', kg: 80.5, kcal: 2000, trainingKcal: 200 },
      { date: '2026-06-02', kg: null, kcal: null, trainingKcal: 0 },
      // The running day counts only once closed.
      { date: '2026-06-03', kg: 79, kcal: null, trainingKcal: 0 },
    ]);
  });

  it('losing weight, leaves out a day below 75 % of its budget with the credited training, closed or not', () => {
    const kcal = (losing: boolean) =>
      modelDays({
        rows: [
          row('2026-06-01', 1500),
          row('2026-06-02', 1499),
          row('2026-06-03', 1400, { completed: true }),
          // 2 400 kcal of budget: the steps are not credited.
          row('2026-06-04', 1799, { exerciseKcal: 500, stepsKcal: 100 }),
          row('2026-06-05', 1800, { exerciseKcal: 500, stepsKcal: 100 }),
          row('2026-06-06', 900, { hasGoal: false }),
        ],
        weights: [],
        from: '2026-06-01',
        to: '2026-06-07',
        credit: { exercise: true, steps: false },
        losing,
      }).map((d) => d.kcal);
    expect(kcal(true)).toEqual([1500, null, null, null, 1400, 900, null]);
    expect(kcal(false)).toEqual([1500, 1499, 1400, 1399, 1400, 900, null]);
  });
});

describe('modelStart', () => {
  const at = (...dates: string[]) => dates.map((date, i) => ({ date, kg: 80 + i }));
  const TODAY = '2026-12-27';

  it('is the first weigh-in without a gap', () => {
    expect(modelStart(at('2026-10-01', '2026-10-08', '2026-12-01'), TODAY)).toEqual({
      date: '2026-10-01',
      kg: 80,
    });
  });

  it('is the first weigh-in after the last gap', () => {
    const weights = at('2016-11-18', '2017-01-30', '2017-02-05', '2024-08-21', '2026-11-10', '2026-11-12');
    expect(modelStart(weights, TODAY)).toEqual({ date: '2026-11-10', kg: 84 });
  });

  it(`takes ${MODEL_GAP_DAYS} days as no gap, one more as one`, () => {
    const first = '2026-08-01';
    const kept = addDays(first, MODEL_GAP_DAYS);
    const cut = addDays(first, MODEL_GAP_DAYS + 1);
    expect(modelStart(at(first, kept), TODAY)?.date).toBe(first);
    expect(modelStart(at(first, cut), TODAY)?.date).toBe(cut);
  });

  it('takes the weigh-ins in any order and leaves out those after today', () => {
    expect(modelStart(at('2026-12-01', '2016-11-18', '2026-11-10', '2027-06-01'), TODAY)).toEqual({
      date: '2026-11-10',
      kg: 82,
    });
  });

  it('counts only gaps between weigh-ins, not the time since the last one', () => {
    expect(modelStart(at('2026-01-01', '2026-01-08'), TODAY)?.date).toBe('2026-01-01');
  });

  it('looks back a year at most', () => {
    const first = addDays(TODAY, -MODEL_MAX_DAYS);
    expect(
      modelStart(at('2025-11-20', addDays(first, -1), first, '2026-02-01', '2026-03-20'), TODAY)?.date,
    ).toBe(first);
  });

  it('is null without a weigh-in up to today', () => {
    expect(modelStart([], TODAY)).toBeNull();
    expect(modelStart(at('2027-01-01'), TODAY)).toBeNull();
  });
});
