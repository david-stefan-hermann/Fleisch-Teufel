import { addDays, dayId, dateRange, type FoodEntry, uniformWeek, uuidv7 } from '@ft/shared';
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserDb } from '@/db/dexie';
import { saveSettings } from '@/db/settings';
import { saveRecord } from '@/db/write';
import { weightModelStore } from '@/lib/weightModelStore';
import { forecastChartModel } from '@/features/progress/forecastChart';
import { useExpenditure } from '@/hooks/useExpenditure';
import { useWeightModel } from '@/hooks/useWeightModel';

const TODAY = '2026-12-27';
let db: UserDb;
vi.mock('@/app/session', () => ({ useDb: () => db }));
let today = TODAY;
vi.mock('@/hooks/data', () => ({ useToday: () => today }));

beforeEach(() => {
  today = TODAY;
  db = new UserDb(`wm-${uuidv7()}`);
});

afterEach(cleanup);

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
    const chart = forecastChartModel({
      models,
      days,
      from: '2016-11-18',
      today: TODAY,
      aheadDays: 14,
      trend: [],
    })!;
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

describe('one calculation for every page', () => {
  it('two callers get the same model, and the expenditure is its last maintenance', async () => {
    await current(40);
    const a = await load();
    const b = await load();
    expect(b).toBe(a);
    const { result } = renderHook(() => useExpenditure(TODAY));
    const b0 = a.models!.kcal.b.at(-1)!;
    expect(result.current!.estimate!.kcal).toBe(Math.round(b0 / 10) * 10);
  });

  it('new data calculates anew, a record that changes nothing for the model does not', async () => {
    await current(40);
    const { result } = renderHook(() => useWeightModel(true));
    await waitFor(() => expect(result.current).toBeDefined());
    const before = result.current!;
    // Settings the model does not know: a new state, the same calculation.
    await saveSettings(db, { targetWeightKg: 75 });
    await waitFor(() => expect(result.current).not.toBe(before));
    expect(result.current!.models).toBe(before.models);
    await weigh(TODAY, 85);
    await waitFor(() => expect(result.current!.models).not.toBe(before.models));
    const weighed = result.current!;
    expect(weighed.models!.kcal.level.at(-1)).toBeGreaterThan(before.models!.kcal.level.at(-1)!);
    // An entry of a past day, also while the page stands.
    await eat(addDays(TODAY, -5), 4000);
    await waitFor(() => expect(result.current!.models).not.toBe(weighed.models));
    expect(result.current!.models!.kcal.b.at(-1)).toBeGreaterThan(weighed.models!.kcal.b.at(-1)!);
  });

  it('losing weight, a day below 75 % of the budget of its day is left out, also when goal or kind change', async () => {
    await current(40);
    const [low, enough] = [addDays(TODAY, -6), addDays(TODAY, -5)];
    const at = (date: string) => result.current!.days.find((d) => d.date === date)!.kcal;
    const goal = (validFrom: string, kcal: number) =>
      saveRecord(db, 'goals', {
        id: dayId.goal(validFrom),
        validFrom,
        days: uniformWeek({ kcal, proteinG: 150, fatG: 70, carbsG: 200 }),
        micros: {},
      });
    await goal('2026-01-01', 2500);
    await goal(low, 4000);
    await goal(enough, 2500);
    const { result } = renderHook(() => useWeightModel(true));
    await waitFor(() => expect(result.current).toBeDefined());
    const all = result.current!;
    expect(at(low)).not.toBeNull();
    await saveSettings(db, { goalKind: 'lose' });
    await waitFor(() => expect(at(low)).toBeNull());
    expect(at(enough)).not.toBeNull();
    expect(result.current!.models!.kcal.b).not.toEqual(all.models!.kcal.b);
    const { result: need } = renderHook(() => useExpenditure(TODAY));
    // The running day counts only once closed.
    expect(need.current!.completeDays).toBe(38);
    await goal(low, 3000);
    await waitFor(() => expect(at(low)).not.toBeNull());
  });

  it('an earlier first weigh-in moves the start and reads the diary from there', async () => {
    await current(30);
    const { result } = renderHook(() => useWeightModel(true));
    await waitFor(() => expect(result.current?.days).toHaveLength(30));
    await eat(addDays(TODAY, -34), 2000);
    await weigh(addDays(TODAY, -34), 83);
    await waitFor(() => expect(result.current!.days).toHaveLength(35));
    expect(result.current!.days[0]!.kcal).toBe(2000);
  });

  it('opened again after a while, an entry of an old month that came meanwhile still counts', async () => {
    await current(120);
    const before = await load();
    cleanup();
    // The page is gone, the store stops, the months stay in memory.
    await new Promise((done) => setTimeout(done, 5200));
    await eat(addDays(TODAY, -110), 4000);
    const { result } = renderHook(() => useWeightModel(true));
    await waitFor(() => expect(result.current).toBeDefined());
    await waitFor(() => expect(result.current!.days[9]!.kcal).toBeGreaterThan(before.days[9]!.kcal!));
  }, 20_000);

  it('without a weigh-in there is nothing to wait for', async () => {
    const { days, models } = await load();
    expect(days).toEqual([]);
    expect(models).toBeNull();
  });
});

/** The maintenance of today calculated from scratch: the same records in a database nothing was read from yet. */
async function fromScratch(): Promise<number> {
  const copy = new UserDb(`wm-${uuidv7()}`);
  for (const table of db.tables)
    if (
      [
        'weightEntries',
        'foodEntries',
        'exerciseEntries',
        'dayNotes',
        'diaryMeals',
        'goals',
        'settings',
      ].includes(table.name)
    )
      await copy.table(table.name).bulkPut(await table.toArray());
  const store = weightModelStore(copy, today);
  const off = store.subscribe(() => {});
  await waitFor(() => expect(store.get()).toBeDefined());
  const value = store.get()!.models!.kcal.b.at(-1)!;
  off();
  await copy.delete();
  return value;
}

describe('no value outlives a change of what it stands on', () => {
  const phase = {
    kind: 'creatine_load',
    start: addDays(TODAY, -20),
    days: 7,
    bufferDays: 3,
    offsetKg: null,
  } as const;
  const run = (date: string) => ({
    id: uuidv7(),
    updatedAt: 1,
    deleted: false,
    purgedAt: null,
    date,
    typeKey: 'running',
    name: 'Laufen',
    minutes: 60,
    intensity: 'moderate' as const,
    met: 9.8,
    weightKg: 80,
    kcal: 700,
    loggedAt: 1,
    note: null,
    templateId: null,
    groupId: null,
    groupName: null,
    photoIds: null,
    steps: null,
    distanceM: null,
  });

  it('weigh-in, old day, phase, profile, credit, another device, the next day', async () => {
    await saveSettings(db, { sex: 'male', birthDate: '1992-05-01', heightCm: 180 });
    await current(100);
    const { result, rerender } = renderHook(() => ({
      model: useWeightModel(true),
      expenditure: useExpenditure(today),
    }));
    const value = () => result.current.model?.models?.kcal.b.at(-1);
    await waitFor(() => expect(value()).toBeDefined());

    const changes: [string, () => Promise<unknown>][] = [
      ['a weigh-in', () => weigh(addDays(TODAY, -1), 84.5)],
      ['an entry of an old month', () => eat(addDays(TODAY, -80), 5200)],
      ['a creatine phase', () => saveSettings(db, { waterPhases: [phase] })],
      ['its water set by hand', () => saveSettings(db, { waterPhases: [{ ...phase, offsetKg: 2 }] })],
      ['the phase gone', () => saveSettings(db, { waterPhases: null })],
      ['the profile', () => saveSettings(db, { heightCm: 195, activityLevel: 'active' })],
      // As the sync writes: past the outbox, several records at once.
      [
        'trainings of another device',
        () => db.exerciseEntries.bulkPut([5, 6, 7, 40].map((ago) => run(addDays(TODAY, -ago)))),
      ],
      ['training not credited', () => saveSettings(db, { addExerciseCalories: false })],
      [
        'a weigh-in deleted on another device',
        async () => {
          const w = (await db.weightEntries.get(dayId.weight(addDays(TODAY, -1))))!;
          await db.weightEntries.put({ ...w, deleted: true, updatedAt: w.updatedAt + 1 });
        },
      ],
    ];
    for (const [what, change] of changes) {
      const before = value()!;
      await change();
      await waitFor(() => expect(value(), what).not.toBe(before));
      const fresh = await fromScratch();
      await waitFor(() => expect(value(), what).toBe(fresh));
      expect(result.current.expenditure!.estimate!.kcal, what).toBe(Math.round(fresh / 10) * 10);
    }

    // The app stays open over night: yesterday is a whole day now.
    today = addDays(TODAY, 1);
    rerender();
    await waitFor(() => expect(result.current.model?.days.at(-1)?.date).toBe(today));
    expect(result.current.model!.days.at(-2)!.kcal).not.toBeNull();
    expect(value()).toBe(await fromScratch());
  }, 30_000);

  it('another account never sees the value of the one before', async () => {
    await current(40);
    const { result, rerender } = renderHook(() => useWeightModel(true));
    await waitFor(() => expect(result.current?.models).toBeTruthy());
    const first = result.current!;
    db = new UserDb(`wm-${uuidv7()}`);
    rerender();
    expect(result.current).not.toBe(first);
    await waitFor(() => expect(result.current).toBeDefined());
    expect(result.current).toMatchObject({ days: [], weights: [], models: null });
  });
});
