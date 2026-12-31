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

  it('is the one of the reports on the phone, without the water of a creatine phase', () => {
    const phone = weightTrend(weights, from, to, [PHASE])!;
    expect(phone).not.toBe(weightTrend(weights, from, to));
    expect(weightChange(desk([PHASE]), from, to)?.kg).toBe(phone);
    expect(periodChange(desk([PHASE]), from, to).value).toBe(phone.toFixed(1).replace('.', ','));
  });

  it('says nothing with too few weigh-ins', () => {
    const one = { weights: weights.slice(0, 2), settings: {} } as unknown as DeskData;
    expect(weightChange(one, START, addDays(START, 1))).toBeNull();
  });
});
