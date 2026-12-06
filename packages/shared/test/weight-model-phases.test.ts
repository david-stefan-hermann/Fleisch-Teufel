import { describe, expect, it } from 'vitest';
import { addDays } from '../src/dates.js';
import type { WaterPhase } from '../src/schemas.js';
import { KCAL_PER_KG_BODY_WEIGHT } from '../src/tdee.js';
import { buildWeightModel, type ModelDay } from '../src/weightModel.js';

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % 1e9) / 1e9;
  };
}

const START = '2026-06-01';
const PHASE_DAY = 100;
const phase = (offsetKg: number | null = null): WaterPhase => ({
  kind: 'creatine_load',
  start: addDays(START, PHASE_DAY),
  days: 7,
  bufferDays: 3,
  offsetKg,
});

/** 2 500 kcal expenditure, eating 2 000 ± 250, scale noise 0.3 kg; `water` kg added over the first six days of the phase. */
function simulate(days: number, water: number, seed = 5): { days: ModelDay[]; truth: number[] } {
  const r = rng(seed);
  const g = () => Math.sqrt(-2 * Math.log(Math.max(1e-9, r()))) * Math.cos(2 * Math.PI * r());
  let fat = 85;
  const out: ModelDay[] = [];
  const truth: number[] = [];
  for (let i = 0; i < days; i++) {
    const eat = 2000 + g() * 250;
    const w = i < PHASE_DAY ? 0 : water * Math.min(1, (i - PHASE_DAY + 1) / 6);
    truth.push(fat + w);
    out.push({ date: addDays(START, i), kg: Math.round((fat + w + g() * 0.3) * 10) / 10, kcal: eat });
    fat += (eat - 2500) / KCAL_PER_KG_BODY_WEIGHT;
  }
  return { days: out, truth };
}

const meanB = (b: number[], from: number, to: number) =>
  b.slice(from, to + 1).reduce((s, v) => s + v, 0) / (to - from + 1);

describe('weight model with creatine phases', () => {
  it('keeps the learned maintenance when the water comes', () => {
    const { days } = simulate(140, 1.2);
    const withPhase = buildWeightModel({ days, mode: 'kcal', startMaintenance: 2500, phases: [phase()] })!;
    const without = buildWeightModel({ days, mode: 'kcal', startMaintenance: 2500 })!;
    expect(Math.abs(meanB(withPhase.b, 107, 135) - 2500)).toBeLessThan(60);
    expect(2500 - meanB(without.b, 107, 135)).toBeGreaterThan(100);
  });

  it('changes nothing without phases', () => {
    const { days } = simulate(120, 0);
    const a = buildWeightModel({ days, mode: 'kcal', startMaintenance: 2500 })!;
    const b = buildWeightModel({ days, mode: 'kcal', startMaintenance: 2500, phases: [] })!;
    expect(b.b).toEqual(a.b);
    expect(b.level).toEqual(a.level);
    expect(b.calibration).toEqual(a.calibration);
  });

  it('back-tests no pair across the phase', () => {
    const { days } = simulate(140, 1.2);
    const params = { obs: 0.3, ql: 0.02, qb: 5, qg: 0.005 };
    const withPhase = buildWeightModel({
      days,
      mode: 'kcal',
      startMaintenance: 2500,
      params,
      phases: [phase()],
    })!;
    const without = buildWeightModel({ days, mode: 'kcal', startMaintenance: 2500, params })!;
    // Each day from 10 before the span's end to its start loses its pairs that land on or after the start.
    expect(withPhase.calibration.checks).toBeLessThan(without.calibration.checks - 100);
  });

  it('a forecast over a coming phase rises by its water', () => {
    const { days } = simulate(PHASE_DAY, 0);
    const from = days.at(-1)!.date;
    const at14 = (phases?: WaterPhase[]) =>
      buildWeightModel({ days, mode: 'kcal', startMaintenance: 2500, phases })!.forecast(from, 14)!.at(-1)!
        .level;
    expect(at14([phase()]) - at14()).toBeCloseTo(1.0, 1);
    expect(at14([phase(2)]) - at14()).toBeCloseTo(2.0, 1);
  });

  it('follows a jump set by hand', () => {
    const { days, truth } = simulate(130, 2.0);
    const end = PHASE_DAY + 10;
    const level = (p: WaterPhase) =>
      buildWeightModel({ days, mode: 'kcal', startMaintenance: 2500, phases: [p] })!.level[end]!;
    expect(Math.abs(level(phase(2)) - truth[end]!)).toBeLessThan(Math.abs(level(phase()) - truth[end]!));
  });
});
