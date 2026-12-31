import { addDays, dateRange, weightTrend, type WaterPhase, type WeightEntry } from '@ft/shared';
import { describe, expect, it } from 'vitest';
import { periodChange } from '@/features/desktop/overview/weightGoal';
import { weightChange } from '@/features/desktop/shared/weighIns';
import type { DeskData } from '@/features/desktop/data/deskData';

const START = '2026-09-01';
// Daily weigh-ins losing 50 g a day, two kilos of water from the creatine phase on.
const PHASE: WaterPhase = { kind: 'creatine_load', start: '2026-10-01', days: 7, bufferDays: 3, offsetKg: 2 };
const weights = dateRange(START, addDays(START, 90)).map(
  (date, i) =>
    ({
      date,
      kg: 90 - i * 0.05 + (date > addDays(PHASE.start, PHASE.days) ? 2 : 0),
    }) as unknown as WeightEntry,
);
const desk = (phases: WaterPhase[]) =>
  ({ weights, today: addDays(START, 90), settings: { waterPhases: phases } }) as unknown as DeskData;

describe('the change of the weight on a computer', () => {
  const from = addDays(START, 1);
  const to = addDays(START, 90);

  it('leaves out the water of a creatine phase, as the phone', () => {
    const kg = weightTrend(weights, addDays(from, -1), to, [PHASE])!;
    expect(kg).not.toBe(weightTrend(weights, addDays(from, -1), to));
    expect(weightChange(desk([PHASE]), from, to)?.kg).toBe(kg);
    expect(periodChange(desk([PHASE]), from, to).value).toBe(kg.toFixed(1).replace('.', ','));
  });

  it('counts seven steps for seven days, so the weeks add up to the period', () => {
    const change = (a: number, b: number) => weightChange(desk([]), addDays(START, a), addDays(START, b))!.kg;
    // The trend of an even loss falls 50 g a day (its points are rounded): seven steps, not six.
    expect(Math.abs(change(84, 90) + 0.35)).toBeLessThan(0.02);
    expect(Math.abs(change(77, 83) + change(84, 90) - change(77, 90))).toBeLessThan(0.02);
    // A single day shows the seven days up to it.
    expect(periodChange(desk([]), to, to).value).toBe(periodChange(desk([]), addDays(to, -6), to).value);
  });

  it('says nothing with too few weigh-ins', () => {
    const one = { weights: weights.slice(0, 2), settings: {} } as unknown as DeskData;
    expect(weightChange(one, START, addDays(START, 1))).toBeNull();
  });
});
