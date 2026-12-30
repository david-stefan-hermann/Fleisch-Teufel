import { describe, expect, it } from 'vitest';
import { addDays, dateRange, diffDays } from '../src/dates.js';
import { estimateExpenditure, expenditureWindow, weekSummary } from '../src/expenditure.js';
import type { WeightPoint } from '../src/forecast.js';
import { N } from '../src/nutrients.js';
import { weightTrend, type DailyRow } from '../src/reports.js';
import type { WaterPhase } from '../src/schemas.js';
import { phaseOffsetKg } from '../src/waterPhases.js';

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % 1e9) / 1e9;
  };
}
const gauss = (r: () => number) => Math.sqrt(-2 * Math.log(r() || 1e-9)) * Math.cos(2 * Math.PI * r());

const TRUE_KCAL = 2500;
const load: WaterPhase = {
  kind: 'creatine_load',
  start: '2026-12-05',
  days: 7,
  bufferDays: 3,
  offsetKg: null,
};

/**
 * Daily rows and weigh-ins from 2026-10-01 to `to`: eaten 1 750 ± 150 kcal, weight follows the
 * energy balance, the scale adds 0.1 kg noise and `water` kg over the first six days of the phase.
 */
function simulate(to: string, opts: { water?: number; seed?: number; weighUntil?: string } = {}) {
  const r = rng(opts.seed ?? 7);
  const water = opts.water ?? 1.2;
  const rows: DailyRow[] = [];
  const weights: WeightPoint[] = [];
  let fat = 90;
  for (const date of dateRange('2026-10-01', to)) {
    const eaten = 1750 + 150 * gauss(r);
    const day = diffDays(load.start, date);
    const w = day < 0 ? 0 : water * Math.min(1, (day + 1) / 6);
    if (!opts.weighUntil || date <= opts.weighUntil) weights.push({ date, kg: fat + w + 0.1 * gauss(r) });
    fat += (eaten - TRUE_KCAL) / 7700;
    rows.push({
      date,
      logged: true,
      mealsLogged: 3,
      completed: false,
      nutrients: { [N.kcal]: eaten },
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
    });
  }
  return { rows, weights };
}

/** The estimate as the app asks it on `date`. */
function estimateOn(date: string, phases: WaterPhase[], data = simulate(date)) {
  const w = expenditureWindow({ date, phases, weights: data.weights });
  const rows = data.rows.filter((x) => x.date >= w.from && x.date <= w.to);
  return { window: w, result: estimateExpenditure({ rows, weights: data.weights, phases }) };
}

describe('expenditure with creatine phases', () => {
  it('without the phase the water reads as eating less than needed', () => {
    for (const date of ['2026-12-18', '2026-12-21']) {
      const { result } = estimateOn(date, []);
      expect(result.value!.kcal).toBeLessThan(TRUE_KCAL - 300);
    }
  });

  it('holds the estimate on the day before the phase until weigh-ins settle', () => {
    const data = simulate('2026-12-31');
    const upTo = (d: string) => ({ ...data, weights: data.weights.filter((w) => w.date <= d) });
    for (const date of ['2026-12-05', '2026-12-08', '2026-12-13', '2026-12-18', '2026-12-21']) {
      const w = expenditureWindow({ date, phases: [load], weights: upTo(date).weights });
      expect(w.to).toBe('2026-12-04');
      expect(w.hold?.phase).toBe(load);
    }
    expect(
      expenditureWindow({ date: '2026-12-18', phases: [load], weights: upTo('2026-12-18').weights }).hold!
        .settle,
    ).toMatchObject({ weighIns: 4, earliest: '2026-12-22' });
    // 22.12.: settled, 28 counted days reach back across the phase.
    const w = expenditureWindow({ date: '2026-12-22', phases: [load], weights: upTo('2026-12-22').weights });
    expect(w).toEqual({ from: '2026-11-15', to: '2026-12-22', hold: null });
  });

  it('estimates across the phase once settled, the jump taken out', () => {
    const { result } = estimateOn('2026-12-22', [load]);
    expect(Math.abs(result.value!.kcal - TRUE_KCAL)).toBeLessThan(150);
    // The estimate names the jump it took out.
    expect(result.value!.jumps[load.start]).toBeGreaterThan(0.9);
    expect(result.value!.jumps[load.start]).toBeLessThan(1.5);
    const data = simulate('2026-12-22');
    const jump = phaseOffsetKg(load, [load], data.weights, '2026-12-22')!;
    expect(jump).toBeGreaterThanOrEqual(0.9);
    expect(jump).toBeLessThanOrEqual(1.5);
  });

  it('a jump set by hand counts instead of the estimate, the hold stays as long', () => {
    const a = estimateOn('2026-12-22', [{ ...load, offsetKg: 1.2 }]).result.value!.kcal;
    const b = estimateOn('2026-12-22', [{ ...load, offsetKg: 1.5 }]).result.value!.kcal;
    expect(b - a).toBeGreaterThanOrEqual(70);
    expect(b - a).toBeLessThanOrEqual(90);
    expect(estimateOn('2026-12-22', [{ ...load, offsetKg: 1.5 }]).result.value!.jumps).toEqual({
      [load.start]: 1.5,
    });
    const data = simulate('2026-12-21');
    for (const offsetKg of [null, 1.5]) {
      const w = expenditureWindow({
        date: '2026-12-21',
        phases: [{ ...load, offsetKg }],
        weights: data.weights,
      });
      expect(w.to).toBe('2026-12-04');
    }
  });

  it('is the same as without phases once the phase left the window', () => {
    const data = simulate('2027-01-30');
    const rows = data.rows.slice(-28);
    expect(estimateExpenditure({ rows, weights: data.weights, phases: [load] }).value!.jumps).toEqual({});
    expect(estimateExpenditure({ rows, weights: data.weights, phases: [load] })).toEqual(
      estimateExpenditure({ rows, weights: data.weights }),
    );
    expect(expenditureWindow({ date: '2027-01-30', phases: [load], weights: data.weights }).hold).toBeNull();
  });

  it('ends a hold without weigh-ins 28 days after the span', () => {
    const { weights } = simulate('2027-01-20', { weighUntil: '2026-12-04' });
    expect(expenditureWindow({ date: '2027-01-10', phases: [load], weights }).hold).not.toBeNull();
    expect(expenditureWindow({ date: '2027-01-11', phases: [load], weights }).hold).toBeNull();
  });

  it('a phase before all data: held while too few, later only the days after it', () => {
    const early: WaterPhase = { ...load, start: '2026-09-20' };
    const data = simulate('2026-11-05');
    const at = (d: string) =>
      estimateOn(d, [early], {
        rows: data.rows.filter((x) => x.date <= d),
        weights: data.weights.filter((x) => x.date <= d),
      });
    const first = at('2026-10-05');
    expect(first.window.hold?.phase).toBe(early);
    expect(first.result.reason).toBe('tooFew');
    const later = at('2026-11-05').result.value!;
    expect(later.from).toBe('2026-10-09');
    expect(Math.abs(later.kcal - TRUE_KCAL)).toBeLessThan(150);
  });

  it('two phases back to back hold on the day before the first', () => {
    const stop: WaterPhase = {
      kind: 'creatine_stop',
      start: '2026-12-15',
      days: 28,
      bufferDays: 7,
      offsetKg: null,
    };
    const { weights } = simulate('2026-12-20');
    const w = expenditureWindow({ date: '2026-12-20', phases: [load, stop], weights });
    expect(w.to).toBe('2026-12-04');
    expect(w.hold?.phase).toBe(stop);
    expect(addDays(w.from, 27)).toBe('2026-12-04');
  });
});

describe('trends with creatine phases', () => {
  // −0.1 kg a day, 1.2 kg more from the phase on.
  const weights = dateRange('2026-11-24', '2026-12-27').map((date) => ({
    date,
    kg:
      90 -
      0.1 * diffDays('2026-11-24', date) +
      (date >= '2026-12-05' ? Math.min(1.2, 0.2 * (diffDays('2026-12-05', date) + 1)) : 0),
  }));

  it('takes the jump out of the trend of a period', () => {
    // 30.11. to 27.12.: without the phase 27 days at −0.1 plus 1.2 kg of water.
    expect(weightTrend(weights, '2026-11-30', '2026-12-27')).toBeGreaterThan(-2.5);
    expect(weightTrend(weights, '2026-11-30', '2026-12-27', [load])).toBeCloseTo(-2.7, 1);
  });

  it('has no value for a week inside the phase, a half week uses its counted days', () => {
    expect(weightTrend(weights, '2026-12-07', '2026-12-13', [load])).toBeNull();
    expect(weightTrend(weights, '2026-12-01', '2026-12-07', [load])).toBeCloseTo(-0.3, 5);
    const rows = dateRange('2026-12-07', '2026-12-13').map((date) => ({
      date,
      logged: false,
      mealsLogged: 0,
      completed: false,
      nutrients: {},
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
    }));
    expect(weekSummary(rows, weights, { phases: [load] }).weightDeltaKg).toBeNull();
    expect(weekSummary(rows, weights).weightDeltaKg).not.toBeNull();
  });

  it('uses a jump set by hand', () => {
    const phaseAt = (offsetKg: number) => [{ ...load, offsetKg }];
    expect(weightTrend(weights, '2026-11-30', '2026-12-27', phaseAt(1.2))).toBeCloseTo(-2.7, 5);
    expect(weightTrend(weights, '2026-11-30', '2026-12-27', phaseAt(0))!).toBeGreaterThan(-2.5);
  });
});
