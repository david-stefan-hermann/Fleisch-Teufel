import { addDays, dayId, dateRange, type FoodEntry, uuidv7 } from '@ft/shared';
import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { UserDb } from '@/db/dexie';
import { saveSettings } from '@/db/settings';
import { saveRecord } from '@/db/write';
import { forecastChartModel } from '@/features/progress/forecastChart';
import { useWeightModel } from '@/hooks/useWeightModel';

const TODAY = '2026-12-27';
let db: UserDb;
vi.mock('@/app/session', () => ({ useDb: () => db }));
vi.mock('@/hooks/data', () => ({ useToday: () => TODAY }));

beforeEach(() => {
  db = new UserDb(`wm-${uuidv7()}`);
});

const weigh = (date: string, kg: number) =>
  saveRecord(db, 'weightEntries', { id: dayId.weight(date), date, kg });
/** A complete day: two meals. */
async function eat(date: string, kcal: number) {
  for (const meal of [0, 1])
    await saveRecord(db, 'foodEntries', {
      id: uuidv7(),
      date,
      meal,
      source: 'quick',
      foodId: null,
      name: 'Essen',
      brand: null,
      grams: null,
      portionLabel: null,
      portionGrams: null,
      quantity: 1,
      per100: null,
      nutrients: { ENERCC: kcal / 2 },
      loggedAt: 0,
      mealId: null,
      aiAnalysisId: null,
      groupId: null,
      groupName: null,
      photoId: null,
      photoIds: null,
      note: null,
      diaryMealId: null,
    } satisfies Omit<FoodEntry, 'updatedAt' | 'deleted'>);
}

async function load() {
  const { result } = renderHook(() => useWeightModel(true));
  await waitFor(() => expect(result.current).toBeDefined());
  return result.current!;
}

/** The weeks up to today: weighed every other day, eaten 2 500 kcal a day. */
async function current(days: number) {
  for (const [i, date] of dateRange(addDays(TODAY, -days + 1), TODAY).entries()) {
    if (i % 2 === 0) await weigh(date, 82 + (i % 3) * 0.2 - i * 0.02);
    await eat(date, 2500 + (i % 5) * 60);
  }
}
/** Ten years earlier: another body, another diary. */
async function old() {
  await weigh('2016-11-18', 66);
  for (const [i, date] of dateRange('2017-02-01', '2017-03-15').entries()) {
    if (i % 3 === 0) await weigh(date, 66 + i * 0.05);
    await eat(date, 1500);
  }
}

describe('useWeightModel with a long gap between weigh-ins', () => {
  it('gives the same model and forecast with and without the weigh-ins before the gap', async () => {
    await saveSettings(db, { sex: 'male', birthDate: '1992-05-01', heightCm: 180 });
    await current(30);
    const without = await load();
    await old();
    const withOld = await load();

    expect(withOld.days).toEqual(without.days);
    const [a, b] = [without.models!, withOld.models!];
    expect(b.kcal.dates[0]).toBe(addDays(TODAY, -29));
    expect(b.kcal.b).toEqual(a.kcal.b);
    expect(b.kcal.forecast(TODAY, 14)).toEqual(a.kcal.forecast(TODAY, 14));
    expect(b.trend!.forecast(TODAY, 14)).toEqual(a.trend!.forecast(TODAY, 14));
  });

  it('draws the chart of "Alle" from the start of the model', async () => {
    await current(30);
    await old();
    const { days, models } = await load();
    const chart = forecastChartModel({ models, days, from: '2016-11-18', today: TODAY, aheadDays: 14 })!;
    expect(chart.dates[0]).toBe(addDays(TODAY, -29));
    expect(chart.dates.at(-1)).toBe(TODAY);
    expect(chart.weights[0]!.i).toBe(0);
  });

  it('has no model with a single weigh-in after the gap', async () => {
    await old();
    await weigh(addDays(TODAY, -3), 82);
    const { days, models } = await load();
    expect(models).toBeNull();
    expect(days).toHaveLength(4);
  });
});
