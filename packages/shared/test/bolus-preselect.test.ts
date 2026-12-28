import { describe, expect, it } from 'vitest';
import {
  BOLUS_RULES,
  bolusGlucoseLead,
  bolusPreselect,
  bolusRulesVersion,
  GLUCOSE_RECENT_MS,
  mgdlToMmol,
  shownTrend,
  type BolusGlucose,
  type GlucoseSample,
} from '../src/index.js';

/** The suggested row (rules version 8), case by case. */

const V8 = bolusRulesVersion(8)!;
const MIN = 60_000;
const NOW = 1_800_000_000_000;
/** The mg/dl value in the middle of what shows as `mmol`. */
const mgdl = (mmol: number) => Math.round(mmol / 0.0555);

/** Readings by their age in minutes. */
const at = (...list: [age: number, mgdl: number][]): GlucoseSample[] =>
  list.map(([age, v]) => ({ at: NOW - age * MIN, mgdl: v }));
/** Values 5 minutes apart, the last one `age` minutes old. */
const series = (values: number[], age = 0) =>
  at(...values.map((v, i): [number, number] => [age + (values.length - 1 - i) * 5, v]));
/** Four values with a straight trend (mmol/l in 30 minutes; not rounded, so the trend is exact). */
const line = (mmol: number, per30: number, age = 0) =>
  series(
    [3, 2, 1, 0].map((i) => mgdl(mmol) - (i * 5 * per30) / 30 / 0.0555),
    age,
  );
const row = (readings: GlucoseSample[]) => bolusPreselect(readings, NOW, V8).row;

describe('cases of the plan', () => {
  const cases: [string, GlucoseSample[], BolusGlucose | null][] = [
    ['1: 4,2 gleich', line(4.2, 0), 'low'],
    ['2: 4,2 steigend', line(4.2, 3), 'low'],
    ['3: 76', series([76, 76, 76]), 'low'],
    ['3: 77', series([77, 77, 77]), 'falling'],
    ['4: 4,5 fallend 0,4', line(4.5, -0.4), 'falling'],
    ['5: 4,5 fallend 1,2', line(4.5, -1.2), 'low'],
    ['6: 4,8 fallend 1,9', line(4.8, -1.9), 'low'],
    ['7: 5,0 steigend', line(5, 3), 'falling'],
    ['8: 5,5 fallend 1,9', line(5.5, -1.9), 'falling'],
    ['9: 5,5 gleich', line(5.5, 0), 'falling'],
    ['9: 5,6 gleich', line(5.6, 0), 'steady'],
    ['10: 5,8 fallend 3,6', line(5.8, -3.6), 'low'],
    ['11: 6,5 fallend 2,0', line(6.5, -2), 'falling'],
    ['12: 6,5 fallend 4,5', line(6.5, -4.5), 'low'],
    ['13: 7,0 fallend 1,4', line(7, -1.4), 'steady'],
    ['13: 7,0 fallend 1,9', line(7, -1.9), 'falling'],
    ['14: 7,8 steigend', line(7.8, 4), 'steady'],
    ['15: 145', series([145, 145, 145]), 'steady'],
    ['15: 146', series([146, 146, 146]), 'high'],
    ['16: 8,4 fallend 1,3', line(8.4, -1.3), 'high'],
    ['17: 9,0 fallend 2,0', line(9, -2), 'falling'],
    ['18: 14,0 fallend 6,0', line(14, -6), 'falling'],
    ['19: Knick im letzten Schritt', series([162, 162, 162, 149]), 'falling'],
    ['20: 5,3 fallend 1,8, gerade eben', line(5.3, -1.8), 'falling'],
    ['20: 5,3 fallend 1,8, 9 Min. alt', line(5.3, -1.8, 9), 'low'],
    ['21: 12,0, 10 Min. alt', line(12, 0, 10), 'high'],
    ['21: 12,0, 11 Min. alt', line(12, 0, 11), null],
    ['22: 4,0, 11 Min. alt', line(4, 0, 11), null],
    ['23: nur ein Wert 4,0', at([0, mgdl(4)]), 'low'],
    ['24: nur zwei Werte 7,0', series([126, 126]), null],
    ['25: einer fehlt', at([15, 130], [10, 130], [0, 130]), 'steady'],
    ['26: Werte fehlen dazwischen', at([25, 130], [20, 130], [0, 130]), null],
    ['27: Wert aus der Zukunft', [...series([130, 130, 130]), ...at([-5, 60])], 'steady'],
  ];
  it.each(cases)('%s', (_name, readings, want) => expect(row(readings)).toBe(want));

  it('28: a lower value or a stronger fall never gets more lead', () => {
    const order: BolusGlucose[] = ['low', 'falling', 'steady', 'high'];
    const rank = (m: number, per30: number) => order.indexOf(row(line(m, per30))!);
    for (let m = 3; m <= 20; m += 0.1)
      for (let t = -9; t <= 9; t += 0.3) {
        expect(rank(m, t)).toBeGreaterThanOrEqual(rank(m - 0.1, t));
        expect(rank(m, t)).toBeGreaterThanOrEqual(rank(m, t - 0.3));
      }
    // The order of the rows is the order of their leads in every class.
    for (const c of Object.values(V8.classes)) {
      const leads = order.map((r) => bolusGlucoseLead(r, c, V8) ?? -1);
      expect(leads).toEqual([...leads].sort((a, b) => a - b));
    }
  });
});

describe('edges', () => {
  it('names why there is no row, and keeps what may still be shown', () => {
    const none = { row: null, reading: null, falling: null };
    expect(bolusPreselect([], NOW, V8)).toEqual({ ...none, reason: 'hoechstalter_min' });
    expect(bolusPreselect(series([126], 11), NOW, V8)).toEqual({ ...none, reason: 'hoechstalter_min' });
    const [one] = series([126]);
    expect(bolusPreselect([one!], NOW, V8)).toEqual({
      row: null,
      reason: 'trend_unbekannt',
      reading: one,
      falling: null,
    });
    expect(bolusPreselect(at([0, 72]), NOW, V8)).toMatchObject({ row: 'low', reason: null, falling: null });
  });

  it('older rules suggest nothing', () => {
    for (const rules of BOLUS_RULES.filter((r) => r.version < 8))
      expect(bolusPreselect(line(7, 0), NOW, rules)).toEqual({
        row: null,
        reason: null,
        reading: null,
        falling: null,
      });
  });

  it('counts the window back from the last reading, and any order will do', () => {
    // Falling before the window, steady inside it: 16 minutes back no longer count.
    const old = at([22, 250], [6 + 15, 130], [6 + 10, 130], [6 + 5, 130], [6, 130]);
    expect(row(old)).toBe('steady');
    expect(row([...old].reverse())).toBe('steady');
    expect(row(at([16, 200], [10, 130], [5, 130], [0, 130]))).toBe('steady');
  });

  it('needs three readings over at least 9.5 minutes', () => {
    expect(row(at([9.5, 130], [5, 130], [0, 130]))).toBe('steady');
    expect(row(at([9.4, 130], [5, 130], [0, 130]))).toBeNull();
  });

  it('falls from 1.7 mmol/l in 30 minutes, which is 1.0 mg/dl per minute', () => {
    expect(row(series([145, 140, 135, 130]))).toBe('falling');
    expect(row(series([144, 139.4, 134.7, 130]))).toBe('steady');
  });

  it('the last step alone falls from 2.0 mg/dl per minute', () => {
    // The three before rise, so the line through all four does not fall.
    expect(row(series([100, 125, 150, 140]))).toBe('falling');
    expect(row(series([100, 125, 150, 141]))).toBe('steady');
  });

  it('a rise never makes anything longer or shorter', () => {
    for (const m of [4.2, 4.5, 5.6, 7.9, 8, 8.1, 14]) expect(row(line(m, 9))).toBe(row(line(m, 0)));
  });

  it('rounds as shown before it compares', () => {
    expect([mgdlToMmol(145), mgdlToMmol(146), mgdlToMmol(100), mgdlToMmol(101)]).toEqual([8, 8.1, 5.6, 5.6]);
    expect(row(series([99, 99, 99]))).toBe('falling');
    expect(row(series([100, 100, 100]))).toBe('steady');
  });

  it('a corrected value for the same time counts once, seconds ahead are no future', () => {
    expect(row([...series([130, 130]), ...at([0, 130])])).toBeNull();
    expect(row(at([10, 130], [5, 130], [-0.5, 130]))).toBe('steady');
  });

  it('the readings asked for cover the window before a reading that is just not too old', () => {
    expect(GLUCOSE_RECENT_MS).toBe(25 * MIN);
  });
});

describe('shownTrend', () => {
  it('never contradicts the row', () => {
    expect(shownTrend('SingleUp', null)).toBe('unknown');
    expect(shownTrend('Flat', true)).toBe('FortyFiveDown');
    expect(shownTrend('unknown', true)).toBe('FortyFiveDown');
    expect(shownTrend('DoubleDown', true)).toBe('DoubleDown');
    expect(shownTrend('FortyFiveDown', false)).toBe('Flat');
    expect(shownTrend('DoubleUp', false)).toBe('DoubleUp');
    expect(shownTrend('unknown', false)).toBe('unknown');
  });
});
