import { addDays, uuidv7, type ISODate } from '@ft/shared';
import { act, cleanup, render, renderHook, screen, waitFor } from '@testing-library/react';
import { useLayoutEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserDb } from '@/db/dexie';
import { saveLook, saveSettings } from '@/db/settings';
import { deleteRecord, saveRecord } from '@/db/write';
import {
  buildDeskData,
  daysOf,
  DeskDataProvider,
  DeskGate,
  useDesk,
  type DeskData,
} from '@/features/desktop/data/deskData';
import { aheadDaysFor, dayView, forecastChartModel } from '@/features/progress/forecastChart';
import { useDailyRows, useKcalOf } from '@/hooks/diaryDays';
import { useDaySummary, useSettings, useStripMarks } from '@/hooks/data';
import { useExpenditure } from '@/hooks/useExpenditure';
import { useWeightModel } from '@/hooks/useWeightModel';
import { setDayStartHour } from '@/lib/day';
import { account, food, type Account } from './desk-records';

/*
 * The desktop pages show the phone's numbers: the same database read by the hooks of the phone and by the provider.
 */
let sessionDb: UserDb;
vi.mock('@/app/session', () => ({ useDb: () => sessionDb }));

const TODAY = '2026-12-06';
const FROM = '2026-06-01';

async function store(db: UserDb, a: Account) {
  await Promise.all([
    db.settings.put(a.settings),
    db.goals.bulkPut(a.goals),
    db.weightEntries.bulkPut(a.weights),
    db.foodEntries.bulkPut(a.entries),
    db.exerciseEntries.bulkPut(a.exercises),
    db.diaryMeals.bulkPut(a.meals),
    db.dayNotes.bulkPut(a.notes),
  ]);
}

let desk: DeskData;
let draws = 0;
function Probe() {
  const data = useDesk();
  useLayoutEffect(() => {
    desk = data;
    draws++;
  }, [data]);
  return <p>loaded {data.entriesOf(TODAY).length}</p>;
}
async function open() {
  render(
    <DeskDataProvider>
      <DeskGate fallback={<p>loading</p>}>
        <Probe />
      </DeskGate>
    </DeskDataProvider>,
  );
  expect(screen.getByText('loading')).toBeTruthy();
  await screen.findByText(/^loaded/);
}
/** What a hook of the phone answers once it has loaded. */
async function phone<T>(hook: () => T | undefined): Promise<T> {
  const { result } = renderHook(hook);
  await waitFor(() => expect(result.current).toBeDefined());
  return result.current!;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 6, 14, 20) });
  sessionDb = new UserDb(`desk-${uuidv7()}`);
});
afterEach(async () => {
  cleanup();
  vi.useRealTimers();
  await new Promise((r) => setTimeout(r, 0));
});

describe('the same numbers as on the phone', () => {
  it('for days, budgets, verdicts, expenditure and forecast', async () => {
    await store(sessionDb, account(FROM, TODAY));
    await open();
    const rows = await phone(() => useDailyRows(FROM, TODAY));
    expect(desk.rows).toEqual(rows);

    const kcal = await phone(() => useKcalOf(rows, TODAY));
    expect(desk.rows.map(desk.budgetOf)).toEqual(kcal.budgets.map((b) => b.budget));
    for (const d of kcal.days) {
      expect(desk.isComplete(desk.rowByDate.get(d.date)!)).toBe(d.complete);
      expect(desk.dayVerdictOf(d.date)).toBe(d.verdict);
    }
    expect(desk.dayMarks()).toEqual(await phone(() => useStripMarks(FROM, TODAY)));
    expect(desk.dayOf('2026-12-03')).toEqual(await phone(() => useDaySummary('2026-12-03')));

    for (const date of [TODAY, addDays(TODAY, -40)])
      expect(desk.expenditureOn(date)).toEqual((await phone(() => useExpenditure(date))).estimate);
    expect(desk.expenditureNow!.kcal).toBeGreaterThan(1500);

    const model = await phone(() => useWeightModel(true));
    const ahead = aheadDaysFor(30);
    const chart = forecastChartModel({
      models: model.models,
      days: model.days,
      from: addDays(TODAY, -29),
      today: TODAY,
      aheadDays: ahead,
      trend: desk.trend,
    })!;
    const view = dayView(chart, chart.dates.length - 1);
    const forecast = desk.forecast(ahead);
    expect(forecast).toHaveLength(ahead + 1);
    expect(forecast[0]!.date).toBe(TODAY);
    expect(forecast.at(-1)).toEqual({
      date: view.end!.date,
      kg: view.end!.trend,
      lo: view.end!.band[0],
      hi: view.end!.band[1],
    });
    // Far ahead (the day the target weight is reached) it is the same line, only longer.
    expect(desk.forecast(400).slice(0, ahead + 1)).toEqual(forecast);
  });
});

describe('live', () => {
  const fresh = (now: DeskData, records: Awaited<ReturnType<typeof read>>) =>
    buildDeskData({ ...now, weights: now.weightEntries, days: daysOf(records), savedMeals: new Map() });
  async function read() {
    const [entries, exercises, meals, notes] = await Promise.all([
      sessionDb.foodEntries.toArray(),
      sessionDb.exerciseEntries.toArray(),
      sessionDb.diaryMeals.toArray(),
      sessionDb.dayNotes.toArray(),
    ]);
    return structuredClone({ entries, exercises, meals, notes });
  }

  it('a change of the look alone calculates nothing anew, another setting does', async () => {
    await store(sessionDb, account(FROM, TODAY, 3, { updatedAt: 1 }));
    await sessionDb.kv.put({ key: 'sync.lastSyncAt', value: 1 });
    await open();
    await act(() => new Promise((r) => setTimeout(r, 200)));
    const [before, count] = [desk, draws];
    const settings = renderHook(() => useSettings()).result;
    await waitFor(() => expect(settings.current).toBeDefined());
    const known = settings.current;
    await act(async () => {
      expect(await saveLook(sessionDb, { 'app.theme': { v: 'dark', at: 5 } })).toBe(true);
      await new Promise((r) => setTimeout(r, 300));
    });
    expect((await sessionDb.settings.toArray())[0]!.look).toEqual({ 'app.theme': { v: 'dark', at: 5 } });
    expect(desk).toBe(before);
    expect(draws).toBe(count);
    expect(settings.current).toBe(known);
    await act(async () => void (await saveSettings(sessionDb, { addExerciseCalories: false })));
    await waitFor(() => expect(desk).not.toBe(before));
  });

  it('an entry logged, changed and deleted, in this month and years ago', async () => {
    await store(sessionDb, account('2026-10-01', TODAY));
    await open();
    const old = desk.rowByDate.get('2026-11-30');
    const write = (date: ISODate, id: number) =>
      act(async () => {
        const { updatedAt: _, deleted: __, ...entry } = food(id, date, 1, 700);
        await saveRecord(sessionDb, 'foodEntries', entry);
      });
    await write(TODAY, 800_001);
    await waitFor(() =>
      expect(desk.entriesOf(TODAY).some((e) => e.id === food(800_001, TODAY, 1, 0).id)).toBe(true),
    );
    expect(desk.rowByDate.get('2026-11-30')).toBe(old);
    expect(desk.rows).toEqual(fresh(desk, await read()).rows);

    await write('2023-02-10', 800_002);
    await waitFor(() => expect(desk.firstDay).toBe('2023-02-10'));
    await write('2023-02-11', 800_003);
    await waitFor(() => expect(desk.entriesOf('2023-02-11')).toHaveLength(1));
    await write(addDays(TODAY, 40), 800_004);
    await waitFor(() => expect(desk.entriesOf(addDays(TODAY, 40))).toHaveLength(1));
    await act(() => deleteRecord(sessionDb, 'foodEntries', food(800_002, TODAY, 0, 0).id));
    await waitFor(() => expect(desk.firstDay).toBe('2023-02-11'));
    expect(desk.rows).toEqual(fresh(desk, await read()).rows);
    expect(desk.rowByDate.get('2026-11-30')).toBe(old);
  });

  it('an empty account loads, and its first records arrive', async () => {
    await open();
    expect([desk.firstDay, desk.rows.length, desk.trend.length]).toEqual([TODAY, 1, 0]);
    await act(() => store(sessionDb, account('2025-01-10', TODAY, 1)));
    await waitFor(() => expect(desk.firstDay).toBe('2025-01-10'));
    await waitFor(() => expect(desk.expenditureNow).not.toBeNull());
    expect(desk.rows).toEqual(fresh(desk, await read()).rows);
  });

  it('the day begins at the hour of the settings, and the page follows', async () => {
    await store(sessionDb, account('2026-11-01', TODAY));
    await open();
    const whole = () => desk.isComplete(desk.rowByDate.get(TODAY)!);
    const wake = (at: Date) =>
      act(async () => {
        vi.setSystemTime(at);
        document.dispatchEvent(new Event('visibilitychange'));
      });
    await wake(new Date(2026, 11, 7, 4, 50));
    expect([desk.today, whole()]).toEqual([TODAY, false]);
    await wake(new Date(2026, 11, 7, 5, 1));
    await waitFor(() => expect(desk.today).toBe('2026-12-07'));
    expect(whole()).toBe(true);
    expect(desk.rows.at(-1)!.date).toBe('2026-12-07');
    act(() => setDayStartHour(8));
    await waitFor(() => expect(desk.today).toBe(TODAY));
    act(() => setDayStartHour(null));
  });
});

it('years of records: a change redraws once, and only its day is calculated again', async () => {
  await store(sessionDb, account('2022-12-07', TODAY, 4));
  await open();
  const before = desk.rowByDate;
  expect(before.size).toBe(1461);
  draws = 0;
  const { updatedAt: _, deleted: __, ...entry } = food(900_001, TODAY, 1, 500);
  await act(() => saveRecord(sessionDb, 'foodEntries', entry));
  await waitFor(() => expect(desk.entriesOf(TODAY).some((e) => e.id === entry.id)).toBe(true));
  // Once for the entry, and once more if the weight model is already through.
  expect(draws).toBeLessThanOrEqual(2);
  expect(desk.rows.filter((r) => r !== before.get(r.date)).map((r) => r.date)).toEqual([TODAY]);
}, 60_000);
