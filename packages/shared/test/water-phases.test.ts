import { describe, expect, it } from 'vitest';
import { addDays, dateRange } from '../src/dates.js';
import type { WeightPoint } from '../src/forecast.js';
import type { WaterPhase } from '../src/schemas.js';
import {
  fixedJumps,
  isBlocked,
  phaseConflict,
  phaseJump,
  phaseOffsetKg,
  phaseSettle,
  phaseSpan,
  phaseStage,
  splitAtPhases,
} from '../src/waterPhases.js';

const load: WaterPhase = {
  kind: 'creatine_load',
  start: '2026-12-05',
  days: 7,
  bufferDays: 3,
  offsetKg: null,
};
const w = (date: string, kg = 80): WeightPoint => ({ date, kg });
/** Daily weigh-ins from `from` to `to`: −0.1 kg a day from 90 kg on 2026-11-01, plus `jump` after the phase. */
const series = (from: string, to: string, jump = 1.2) =>
  dateRange(from, to).map((date, i) => {
    const d = dateRange('2026-11-01', date).length - 1;
    const wobble = [0.1, -0.1, 0.05, -0.05][i % 4]!;
    return { date, kg: 90 - 0.1 * d + wobble + (date > '2026-12-14' ? jump : 0) };
  });

describe('water phases', () => {
  it('spans the phase and its buffer', () => {
    expect(phaseSpan(load)).toEqual({ from: '2026-12-05', lastDay: '2026-12-11', to: '2026-12-14' });
    expect(isBlocked([load], '2026-12-04')).toBe(false);
    expect(isBlocked([load], '2026-12-05')).toBe(true);
    expect(isBlocked([load], '2026-12-14')).toBe(true);
    expect(isBlocked([load], '2026-12-15')).toBe(false);
  });

  it('finds overlapping phases, allows phases back to back and the one being replaced', () => {
    const next = { ...load, start: '2026-12-15' };
    expect(phaseConflict([load], next)).toBeNull();
    const overlapping = { ...load, start: '2026-12-14' };
    expect(phaseConflict([load], overlapping)).toBe(load);
    expect(phaseConflict([load], overlapping, load.start)).toBeNull();
    const before = { ...load, start: '2026-11-30' };
    expect(phaseConflict([load], before)).toBe(load);
  });

  it('splits weigh-ins at the phases and drops the blocked ones', () => {
    const pts = [w('2026-12-01'), w('2026-12-06'), w('2026-12-15'), w('2026-12-20')];
    expect(splitAtPhases(pts, [])).toEqual([pts]);
    expect(splitAtPhases(pts, [load])).toEqual([[pts[0]], [pts[2], pts[3]]]);
  });

  it('settles after six weigh-in days spanning seven days', () => {
    const days = (from: string, n: number) => Array.from({ length: n }, (_, i) => w(addDays(from, i)));
    expect(phaseSettle(load, [load], days('2026-12-15', 5), '2026-12-25')).toMatchObject({
      settled: false,
      weighIns: 5,
      missing: 1,
    });
    // Six in five days: the span is missing.
    expect(phaseSettle(load, [load], days('2026-12-15', 6), '2026-12-25')).toMatchObject({
      settled: false,
      missing: 0,
    });
    const spread = ['2026-12-15', '2026-12-16', '2026-12-18', '2026-12-19', '2026-12-20', '2026-12-22'].map(
      (d) => w(d),
    );
    expect(phaseSettle(load, [load], spread, '2026-12-22')).toMatchObject({
      settled: true,
      earliest: '2026-12-22',
    });
    // Twice on one day counts once.
    expect(
      phaseSettle(load, [load], [...spread.slice(0, 5), w('2026-12-20', 81)], '2026-12-22').weighIns,
    ).toBe(5);
    // A late first weigh-in moves the earliest day.
    expect(phaseSettle(load, [load], [w('2026-12-18')], '2026-12-20').earliest).toBe('2026-12-25');
    expect(phaseSettle(load, [load], [], '2026-12-08').earliest).toBe('2026-12-22');
  });

  it('runs through the stages of the timeline', () => {
    const weights = series('2026-11-01', '2026-12-22');
    const stage = (date: string, ws = weights) =>
      phaseStage(
        load,
        [load],
        ws.filter((x) => x.date <= date),
        date,
      );
    expect(stage('2026-12-04')).toBe('upcoming');
    expect(stage('2026-12-05')).toBe('running');
    expect(stage('2026-12-11')).toBe('running');
    expect(stage('2026-12-12')).toBe('buffer');
    expect(stage('2026-12-15')).toBe('settling');
    expect(stage('2026-12-22')).toBe('done');
    expect(
      stage(
        '2026-12-22',
        weights.filter((x) => x.date !== '2026-12-22'),
      ),
    ).toBe('settling');
  });

  it('estimates the jump once settled and ignores a jump set by hand', () => {
    const weights = series('2026-11-01', '2026-12-31');
    expect(phaseOffsetKg(load, [load], weights, '2026-12-20')).toBeNull();
    const kg = phaseOffsetKg(load, [load], weights, '2026-12-31')!;
    expect(kg).toBeGreaterThan(1.0);
    expect(kg).toBeLessThan(1.4);
    const edited = { ...load, offsetKg: 2 };
    expect(phaseOffsetKg(edited, [edited], weights, '2026-12-31')).toBe(kg);
    // Too few weigh-ins before the phase.
    const late = weights.filter((x) => x.date >= '2026-12-03');
    expect(phaseOffsetKg(load, [load], late, '2026-12-31')).toBeNull();
  });

  it('says which jump counts', () => {
    const weights = series('2026-11-01', '2026-12-31');
    const computed = phaseOffsetKg(load, [load], weights, '2026-12-31');
    expect(phaseJump(load, [load], weights, '2026-12-31')).toEqual({
      kg: computed,
      computedKg: computed,
      edited: false,
    });
    const edited = { ...load, offsetKg: 1.5 };
    expect(phaseJump(edited, [edited], weights, '2026-12-31')).toEqual({
      kg: 1.5,
      computedKg: computed,
      edited: true,
    });
    // Before the phase is done only the own number counts.
    expect(phaseJump(edited, [edited], weights, '2026-12-10')).toEqual({
      kg: 1.5,
      computedKg: null,
      edited: true,
    });
  });

  it('lists the fixed jumps in the order of the segments', () => {
    const stop: WaterPhase = {
      kind: 'creatine_stop',
      start: '2027-03-02',
      days: 28,
      bufferDays: 7,
      offsetKg: -1,
    };
    expect(fixedJumps([stop, load])).toEqual([null, null, -1]);
    expect(fixedJumps([])).toEqual([null]);
  });
});
