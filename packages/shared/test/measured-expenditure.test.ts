import { describe, expect, it } from 'vitest';
import { addDays } from '../src/dates.js';
import {
  EXPENDITURE_FROM_DAYS,
  measuredExpenditure,
  phaseHold,
  SUGGEST_FROM_DAYS,
} from '../src/expenditure.js';
import { continueTrend, exponentialTrend, weightOn, type WeightPoint } from '../src/forecast.js';
import type { WaterPhase } from '../src/schemas.js';
import { buildWeightModel, type ModelDay } from '../src/weightModel.js';

/*
 * The simulated people of the analysis for M16 (December 2026): the truth is known, so the tests hold how far
 * the measured expenditure may be off. Wide bounds over a few people each, not exact numbers.
 */
const START = '2026-01-05';
const day = (n: number) => addDays(START, n);
const NEED = 2400;
const SEEDS = 12;

function rng(seed: number) {
  let a = seed * 7919 + 1;
  const u = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { u, n: () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u()) };
}

interface Person {
  eat: (d: number) => number;
  /** What the diary holds of it. */
  seen?: (d: number) => number;
  need?: (d: number) => number;
  water?: (d: number) => number;
  logged?: (d: number, u: () => number) => boolean;
  weighs?: (d: number) => boolean;
  formula?: number;
  phases?: WaterPhase[];
}
const WEEKDAY = [0.25, 0.15, 0, -0.1, -0.15, -0.1, -0.05];

function live(p: Person, seed: number, until: number) {
  const r = rng(seed);
  let level = 85;
  let drift = 0;
  const days: ModelDay[] = [];
  const weights: WeightPoint[] = [];
  for (let d = 0; d <= until; d++) {
    drift = 0.5 * drift + 0.3 * r.n();
    const kg = Math.round((level + (p.water?.(d) ?? 0) + WEEKDAY[d % 7]! + drift + 0.2 * r.n()) * 10) / 10;
    const kcal = Math.max(500, p.eat(d) + 300 * r.n());
    const weighed = p.weighs?.(d) ?? true;
    const logged = (p.logged?.(d, r.u) ?? true) && d < until;
    if (weighed) weights.push({ date: day(d), kg });
    days.push({
      date: day(d),
      kg: weighed ? kg : null,
      kcal: logged ? (p.seen ? p.seen(d) : kcal) : null,
    });
    level += (kcal - (p.need?.(d) ?? NEED)) / 7700;
  }
  return { days, weights };
}

function ask(p: Person, seed: number, at: number, until = at) {
  const { days, weights } = live(p, seed, until);
  const phases = p.phases ?? [];
  const model = buildWeightModel({ days, mode: 'kcal', startMaintenance: p.formula ?? 2600, phases });
  return measuredExpenditure({ date: day(at), days, model, weights, phases });
}

/** Over `SEEDS` people: how many have a value, its mean and its typical error (root mean square). */
function over(p: Person, at: number, truth = NEED) {
  const all = Array.from({ length: SEEDS }, (_, i) => ask(p, i + 1, at));
  const kcal = all.flatMap((e) => (e.estimate ? [e.estimate.kcal] : []));
  const mean = kcal.reduce((s, v) => s + v, 0) / kcal.length;
  const error = Math.sqrt(kcal.reduce((s, v) => s + (v - truth) ** 2, 0) / kcal.length);
  return { all, shown: kcal.length, mean, error };
}

const ramp = (d: number, kg: number) => (d < 60 ? 0 : Math.min(1, (d - 59) / 7) * kg);
const load: WaterPhase = {
  kind: 'creatine_load',
  start: day(60),
  days: 7,
  bufferDays: 3,
  offsetKg: null,
};

describe('the forecast of the trend line', () => {
  it.each<[string, Person]>([
    ['losing', { eat: () => 1900 }],
    ['holding', { eat: () => 2400 }],
    ['losing, weighed twice a week', { eat: () => 1900, weighs: (d) => d % 7 === 0 || d % 7 === 3 }],
  ])('comes true inside its band about as often as the band says: %s', (_name, p) => {
    let inside = 0;
    let checks = 0;
    let n = 0;
    let off = 0;
    for (let seed = 1; seed <= SEEDS; seed++) {
      const { days, weights } = live(p, seed, 160);
      const trend = exponentialTrend(weights);
      for (const at of [60, 80, 100, 120, 140]) {
        // Built from what is known on that day: the band is checked on days it was not set by.
        const model = buildWeightModel({
          days: days.slice(0, at + 1),
          mode: 'kcal',
          startMaintenance: 2600,
        })!;
        const line = continueTrend(
          trend.findLast((p) => p.date <= day(at))!,
          model.forecast(day(at), 14)!,
        );
        // The trend moves on days with a weigh-in: those are compared, as in the back-test.
        for (let h = 1; h <= 14; h++) {
          if (!weights.some((w) => w.date === day(at + h))) continue;
          checks++;
          const miss = weightOn(trend, day(at + h))! - line[h]!.kg;
          if (Math.abs(miss) <= model.calibration.factor * line[h]!.sd) inside++;
        }
        off += weightOn(trend, day(at + 14))! - line[14]!.kg;
        n++;
      }
    }
    expect(Math.abs(off / n)).toBeLessThan(0.15);
    expect(inside / checks).toBeGreaterThan(0.68);
    expect(inside / checks).toBeLessThan(0.92);
  });
});

describe('measured expenditure of simulated people', () => {
  it('finds the need whether the formula is too high or too low', () => {
    for (const formula of [2100, 2600, 2800]) {
      const p = { eat: () => 1900, formula };
      expect(over(p, 28).error).toBeLessThan(170);
      expect(over(p, 60).error).toBeLessThan(90);
    }
    const gaining = over({ eat: () => 2600, formula: 2400 }, 60);
    expect(gaining.error).toBeLessThan(90);
  });

  it('its uncertainty is about the size of the error and shrinks', () => {
    const p = { eat: () => 1900 };
    const early = ask(p, 1, 28).estimate!.uncertaintyKcal;
    const late = ask(p, 1, 90).estimate!.uncertaintyKcal;
    expect(early).toBeGreaterThan(50);
    expect(early).toBeLessThan(150);
    expect(late).toBeLessThan(early);
  });

  it('does not follow a cut that begins, and follows a need that falls', () => {
    const cut = over({ eat: (d) => (d < 60 ? 2400 : 1800) }, 81);
    expect(cut.error).toBeLessThan(100);
    const calmer = over({ eat: () => 2000, need: (d) => (d < 60 ? 2400 : 2100) }, 102, 2100);
    expect(calmer.error).toBeLessThan(150);
  });

  it('water lost with the first days of a cut moves it by less than 350 kcal', () => {
    const p = { eat: (d: number) => (d < 60 ? 2400 : 1800), water: (d: number) => ramp(d, -1) };
    expect(over(p, 74).error).toBeLessThan(350);
    expect(over(p, 102).error).toBeLessThan(180);
  });

  it('an entered creatine phase keeps it steady, also with other water than usual', () => {
    for (const kg of [0, 1.2, 2.2]) {
      const p = { eat: () => 1900, water: (d: number) => ramp(d, kg), phases: [load] };
      for (const at of [64, 77]) expect(over(p, at).error).toBeLessThan(150);
    }
    // Not entered, the water reads as eating more than needed.
    expect(over({ eat: () => 1900, water: (d) => ramp(d, 1.2) }, 77).mean).toBeLessThan(2250);
  });

  it('forgotten days, a holiday without entries and rare weigh-ins', () => {
    expect(over({ eat: () => 1900, logged: (_, u) => u() > 1 / 3 }, 60).error).toBeLessThan(150);
    const away = (d: number) => d >= 60 && d < 70;
    const holiday = {
      eat: (d: number) => (away(d) ? 2600 : 1900),
      logged: (d: number) => !away(d),
      weighs: (d: number) => !away(d),
    };
    expect(over(holiday, 77).error).toBeLessThan(130);
    const weekly = over({ eat: () => 1900, weighs: (d) => d % 7 === 0 }, 42);
    expect(weekly.shown).toBe(SEEDS);
    expect(weekly.error).toBeLessThan(160);
  });
});

describe('when there is a measured expenditure', () => {
  const p = { eat: () => 1900 };

  it('from day 21, a suggestion from day 28', () => {
    const before = ask(p, 1, EXPENDITURE_FROM_DAYS - 1);
    expect(before).toMatchObject({
      estimate: null,
      reason: 'tooFew',
      elapsedDays: 20,
      completeDays: 20,
      weighIns: 21,
      suggestFrom: day(28),
    });
    expect(ask(p, 1, EXPENDITURE_FROM_DAYS)).toMatchObject({ reason: null, maySuggest: false });
    expect(ask(p, 1, EXPENDITURE_FROM_DAYS - 1)).toMatchObject({ estimate: null, maySuggest: false });
    expect(ask(p, 1, SUGGEST_FROM_DAYS - 1).maySuggest).toBe(false);
    expect(ask(p, 1, SUGGEST_FROM_DAYS).maySuggest).toBe(true);
  });

  it('a past day has the value the model knew then', () => {
    const then = ask(p, 1, 50, 90);
    expect(then.estimate).not.toBeNull();
    expect(then.completeDays).toBe(51);
    expect(ask(p, 1, 10, 90).reason).toBe('tooFew');
  });

  it('needs 14 complete days and 4 weigh-ins that span two weeks', () => {
    expect(ask({ ...p, logged: (d) => d < 13 }, 1, 25).reason).toBe('tooFew');
    expect(ask({ ...p, logged: (d) => d < 14 }, 1, 25).reason).toBeNull();
    expect(ask({ ...p, weighs: (d) => d % 10 === 0 }, 1, 25).reason).toBe('tooFew');
    expect(ask({ ...p, weighs: (d) => d < 10 }, 1, 25).reason).toBe('tooFew');
  });

  it('goes when weigh-ins or entries stop for more than four weeks', () => {
    expect(ask({ ...p, weighs: (d) => d <= 50 }, 1, 78).reason).toBeNull();
    expect(ask({ ...p, weighs: (d) => d <= 50 }, 1, 79)).toMatchObject({
      reason: 'stale',
      lastWeighIn: day(50),
    });
    expect(ask({ ...p, logged: (d) => d <= 50 }, 1, 79).reason).toBe('stale');
  });

  it('refuses what cannot be energy balance: dinners never logged, a scale that runs away', () => {
    const lunchOnly = over({ eat: () => 2400, seen: () => 500 }, 42);
    expect(lunchOnly.shown).toBe(0);
    expect(lunchOnly.all[0]!.reason).toBe('implausible');
    expect(ask({ ...p, water: (d) => -0.5 * d }, 1, 28).reason).toBe('implausible');
  });

  it('without a weigh-in there is nothing', () => {
    expect(measuredExpenditure({ date: day(0), days: [], model: null, weights: [] })).toMatchObject({
      estimate: null,
      reason: 'tooFew',
      from: null,
      maySuggest: false,
    });
  });

  it('says what went in', () => {
    const { days, weights } = live(p, 1, 40);
    const trained = days.map((d) => (d.kcal === null ? d : { ...d, kcal: 1900, trainingKcal: 300 }));
    const model = buildWeightModel({ days: trained, mode: 'kcal', startMaintenance: 2600 });
    const e = measuredExpenditure({ date: day(40), days: trained, model, weights });
    expect(e.estimate).toMatchObject({ intakeAvg: 2200, exerciseAvg: 300, startKcal: 2600 });
  });
});

describe('a creatine phase', () => {
  const p = { eat: () => 1900, water: (d: number) => ramp(d, 1.2), phases: [load] };

  it('holds suggestions until the weight has settled; the value goes on', () => {
    for (const at of [60, 65, 72, 76]) {
      const e = ask(p, 1, at);
      expect(e.hold?.phase).toBe(load);
      expect(e.maySuggest).toBe(false);
      expect(e.estimate).not.toBeNull();
    }
    expect(ask(p, 1, 59)).toMatchObject({ hold: null, maySuggest: true, phases: [] });
    // Six weigh-ins over seven days after the buffer.
    expect(ask(p, 1, 77)).toMatchObject({ hold: null, maySuggest: true, phases: [load] });
  });

  it('without weigh-ins it is given up 28 days after its span', () => {
    const weights = live(p, 1, 59).weights;
    const hold = (at: number) => phaseHold({ date: day(at), phases: [load], weights });
    expect(hold(96)?.settle).toMatchObject({ settled: false, weighIns: 0 });
    expect(hold(97)).toBeNull();
  });

  it('of two phases back to back the later one holds', () => {
    const stop: WaterPhase = {
      kind: 'creatine_stop',
      start: day(70),
      days: 28,
      bufferDays: 7,
      offsetKg: null,
    };
    const { weights } = live(p, 1, 75);
    expect(phaseHold({ date: day(75), phases: [stop, load], weights })?.phase).toBe(stop);
  });
});
