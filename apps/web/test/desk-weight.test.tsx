import { addDays, dayId, uuidv7, type WeightEntry } from '@ft/shared';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PeriodProvider } from '@/components/desktop/period';
import { UserDb } from '@/db/dexie';
import { deleteWeights, restoreWeights, writeWeight } from '@/db/weights';
import { weightState } from '@/features/desktop/overview/weightGoal';
import { buildDeskData, daysOf, type DeskData } from '@/features/desktop/data/deskData';
import { DeskDataProvider, DeskGate } from '@/features/desktop/data/DeskDataProvider';
import { WeightDialog } from '@/features/desktop/shared/WeightDialog';
import { curveOf, forecastOf } from '@/features/desktop/weight/useForecast';
import { weekOf } from '@/features/desktop/weight/weeks';
import { WeighInsTile } from '@/features/desktop/weight/WeighInsTile';
import { WeightPage } from '@/features/desktop/weight/WeightPage';
import { account } from './desk-records';

const TODAY = '2026-12-06';
let sessionDb: UserDb;
const toasts = vi.hoisted(() => {
  globalThis.matchMedia ??= (() => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  })) as unknown as typeof matchMedia;
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  return { note: vi.fn(), success: vi.fn(), error: vi.fn(), undo: vi.fn() };
});
vi.mock('@/lib/notify', () => ({ notify: Object.assign(toasts.note, toasts) }));
vi.mock('@/app/session', () => ({ useDb: () => sessionDb }));

const stored = (date: string) => sessionDb.weightEntries.get(dayId.weight(date));
const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>('button', { name });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 6, 14, 20) });
  sessionDb = new UserDb(`desk-weight-${uuidv7()}`);
});
afterEach(async () => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
  await new Promise((r) => setTimeout(r, 0));
});

async function store(from: string) {
  const a = account(from, TODAY);
  await Promise.all([
    sessionDb.settings.put(a.settings),
    sessionDb.goals.bulkPut(a.goals),
    sessionDb.weightEntries.bulkPut(a.weights),
    sessionDb.foodEntries.bulkPut(a.entries),
    sessionDb.exerciseEntries.bulkPut(a.exercises),
  ]);
  return a;
}

it('deletes several weigh-ins at once and puts them back', async () => {
  const a = await writeWeight(sessionDb, TODAY, 80);
  const b = await writeWeight(sessionDb, addDays(TODAY, -1), 81);
  const ids = [a.record.id, b.record.id];
  await deleteWeights(sessionDb, ids);
  expect((await sessionDb.weightEntries.bulkGet(ids)).map((w) => w!.deleted)).toEqual([true, true]);
  await restoreWeights(sessionDb, ids);
  expect((await sessionDb.weightEntries.bulkGet(ids)).map((w) => [w!.deleted, w!.kg])).toEqual([
    [false, 80],
    [false, 81],
  ]);
});

describe('the dialog from everywhere', () => {
  it('logs the weight of today and says so', async () => {
    await writeWeight(sessionDb, addDays(TODAY, -1), 80);
    const close = vi.fn();
    render(<WeightDialog entry="new" onClose={close} />);
    fireEvent.change(await screen.findByLabelText('Genauer Wert'), { target: { value: '79,4' } });
    fireEvent.click(button('Eintragen'));
    await waitFor(() => expect(close).toHaveBeenCalled());
    expect((await stored(TODAY))!.kg).toBe(79.4);
    expect(toasts.undo).toHaveBeenCalledWith('79,4 kg eingetragen', expect.any(Function));
    toasts.undo.mock.calls[0]![1]();
    await waitFor(async () => expect((await stored(TODAY))!.deleted).toBe(true));
  });

  it('shows the stored value when the same day is opened again after a change', async () => {
    await writeWeight(sessionDb, TODAY, 80);
    const close = vi.fn();
    const { rerender } = render(<WeightDialog entry={{ date: TODAY, kg: 80 }} onClose={close} />);
    const field = () => screen.findByLabelText<HTMLInputElement>('Genauer Wert');
    fireEvent.change(await field(), { target: { value: '81' } });
    fireEvent.click(button('Änderungen übernehmen'));
    await waitFor(() => expect(close).toHaveBeenCalled());
    rerender(<WeightDialog entry={null} onClose={close} />);
    await act(() => new Promise((r) => setTimeout(r, 100)));
    rerender(<WeightDialog entry={{ date: TODAY, kg: 81 }} onClose={close} />);
    expect((await field()).value).toBe('81,00');
  });

  it('follows a change from elsewhere while untouched, asks once something was typed', async () => {
    await writeWeight(sessionDb, TODAY, 80);
    render(<WeightDialog entry={{ date: TODAY, kg: 80 }} onClose={vi.fn()} />);
    const field = await screen.findByLabelText<HTMLInputElement>('Genauer Wert');
    const elsewhere = (kg: number) => act(async () => void (await writeWeight(sessionDb, TODAY, kg)));
    await elsewhere(81);
    await waitFor(() => expect(field.value).toBe('81,00'));
    expect(screen.queryByRole('alert')).toBeNull();

    fireEvent.change(field, { target: { value: '79' } });
    // Another day's weight is nothing of this one.
    await act(async () => void (await writeWeight(sessionDb, addDays(TODAY, -1), 90)));
    await elsewhere(82);
    await screen.findByRole('alert');
    expect(field.value).toBe('79');
    fireEvent.click(button('Meine Änderungen behalten'));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(field.value).toBe('79');
    await elsewhere(83);
    await screen.findByRole('alert');
    fireEvent.click(button('Neu laden'));
    expect(field.value).toBe('83,00');
  });

  it('a weight deleted elsewhere is never brought back by the open dialog', async () => {
    const { record } = await writeWeight(sessionDb, TODAY, 80);
    render(<WeightDialog entry={{ date: TODAY, kg: 80 }} onClose={vi.fn()} />);
    fireEvent.change(await screen.findByLabelText('Genauer Wert'), { target: { value: '79' } });
    await act(() => deleteWeights(sessionDb, [record.id]));
    expect(await screen.findByText('Gewicht nicht gefunden')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Änderungen übernehmen' })).toBeNull();
  });

  it('a typed new weight stays when another last one arrives', async () => {
    await writeWeight(sessionDb, addDays(TODAY, -2), 80);
    render(<WeightDialog entry="new" onClose={vi.fn()} />);
    const field = await screen.findByLabelText<HTMLInputElement>('Genauer Wert');
    await waitFor(() => expect(field.value).toBe('80,00'));
    await act(async () => void (await writeWeight(sessionDb, addDays(TODAY, -1), 81)));
    await waitFor(() => expect(field.value).toBe('81,00'));
    fireEvent.change(field, { target: { value: '79' } });
    await act(async () => void (await writeWeight(sessionDb, addDays(TODAY, -1), 82)));
    await act(() => new Promise((r) => setTimeout(r, 50)));
    expect(field.value).toBe('79');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('changes and deletes a stored one with the way back', async () => {
    const { record } = await writeWeight(sessionDb, TODAY, 80);
    const close = vi.fn();
    render(<WeightDialog entry={{ date: TODAY, kg: 80 }} onClose={close} />);
    expect(await screen.findByText('Gewicht ändern')).toBeTruthy();
    fireEvent.click(button('Gewicht löschen'));
    await waitFor(async () => expect((await stored(TODAY))!.deleted).toBe(true));
    expect(toasts.undo).toHaveBeenCalledWith('Gewicht gelöscht', expect.any(Function));
    toasts.undo.mock.calls[0]![1]();
    await waitFor(async () => expect((await stored(TODAY))!.deleted).toBe(false));
    expect((await stored(TODAY))!.id).toBe(record.id);
  });
});

async function desk(from: string): Promise<DeskData> {
  const a = await store(from);
  return buildDeskData({
    today: TODAY,
    now: Date.now(),
    settings: a.settings,
    goals: a.goals,
    weights: a.weights as WeightEntry[],
    days: daysOf({ entries: a.entries, exercises: a.exercises, meals: a.meals, notes: a.notes }),
    model: { models: null, days: [], weights: [], phases: [] },
    savedMeals: new Map(),
  });
}

describe('figures', () => {
  it('a week: need minus eaten is the deficit, and the change is the one of the shown weights', async () => {
    const d = { ...(await desk('2026-09-01')), expenditureOn: () => ({ kcal: 2500 }) } as unknown as DeskData;
    const w = weekOf(d, addDays(TODAY, -13), addDays(TODAY, -7));
    expect(w.deficit).toBe(w.need! - w.eaten!);
    const before = weekOf(d, addDays(TODAY, -20), addDays(TODAY, -14));
    expect(w.delta).toBeCloseTo(w.kg! - before.kg!, 2);
  });

  it('without a model there is no forecast, and the scale still stands', async () => {
    const d = await desk('2026-11-01');
    const f = forecastOf(d, addDays(TODAY, -29), TODAY, 14);
    expect([f.chart, f.end, curveOf(f.chart, TODAY)]).toEqual([null, null, []]);
    expect(f.range[0]).toBeLessThan(f.range[1]);
  });
});

describe('the way to the target weight', () => {
  const point = (date: string, kg: number) => ({ date, kg });
  const state = (validFrom: string[], over: Partial<DeskData> = {}) =>
    weightState({
      today: TODAY,
      settings: { targetWeightKg: 80, goalSince: null },
      goals: validFrom.map((d) => ({ validFrom: d, deleted: false })),
      trend: [point('2016-03-01', 70), point('2021-05-01', 76), point('2026-10-08', 90), point(TODAY, 86)],
      weights: [point(TODAY, 86)],
      forecast: () => [],
      ...over,
    } as unknown as DeskData)!;

  it('starts when the first goal was set, not at weights of earlier years', () => {
    const s = state(['2026-11-20', '2026-10-07']);
    expect([s.start, s.goal!.rest, s.goal!.done]).toEqual([90, 6, 0.4]);
  });

  it('starts anew with another kind of goal', () => {
    const settings = { targetWeightKg: 80, goalSince: addDays(TODAY, -1) } as DeskData['settings'];
    expect(state(['2026-10-07'], { settings }).start).toBe(86);
  });

  it('starts at the last trend when nothing was weighed since, and at the first without a goal', () => {
    expect(state([addDays(TODAY, 1)]).start).toBe(86);
    expect(state([]).start).toBe(70);
  });
});

describe('the page', () => {
  const page = () =>
    render(
      <DeskDataProvider>
        <PeriodProvider firstDay="2025-12-01" today={TODAY}>
          <WeightPage />
        </PeriodProvider>
      </DeskDataProvider>,
    );

  it('says what the phone says without weights and opens the dialog', async () => {
    page();
    expect(await screen.findByText('Noch kein Gewicht eingetragen')).toBeTruthy();
    fireEvent.click(button('Gewicht eintragen'));
    expect(await screen.findByLabelText('Genauer Wert')).toBeTruthy();
  });

  it('shows all tiles, also with a single weigh-in', async () => {
    await writeWeight(sessionDb, TODAY, 80);
    page();
    for (const title of ['Gewicht und Prognose', 'Wochen', 'Messungen'])
      expect((await screen.findAllByText(title)).length).toBeGreaterThan(0);
    expect(screen.getByText('Kein Foto')).toBeTruthy();
    expect(screen.getByText('Zu wenig Daten für eine Prognose')).toBeTruthy();
  });

  it('continues the trend with the forecast of the app', async () => {
    await store('2026-06-01');
    page();
    await waitFor(() => expect(screen.getByText(/^Prognose vom /)).toBeTruthy(), { timeout: 5000 });
    await act(async () => {});
  });

  it('deletes only the chosen weigh-ins that the table still shows', async () => {
    const day = (back: number) => addDays(TODAY, -back);
    for (let back = 0; back < 30; back++) await writeWeight(sessionDb, day(back), 80);
    const tile = (from: string, to: string) => (
      <DeskDataProvider>
        <DeskGate>
          <WeighInsTile from={from} to={to} onOpen={() => {}} />
        </DeskGate>
      </DeskDataProvider>
    );
    const { rerender, container } = render(tile(day(29), TODAY));
    await screen.findByText('30 im Zeitraum');
    const click = (at: number) =>
      fireEvent.click(container.querySelectorAll('tbody tr')[at]!.querySelector('td')!, { ctrlKey: true });
    for (const at of [0, 20, 21]) click(at);
    expect(screen.getByText('3 ausgewählt')).toBeTruthy();
    // Rows 20 and 21 stay, today is out of the period.
    rerender(tile(day(29), day(10)));
    expect(screen.getByText('2 ausgewählt')).toBeTruthy();
    rerender(tile(day(6), TODAY));
    expect(screen.getByText('1 ausgewählt')).toBeTruthy();
  });
});
