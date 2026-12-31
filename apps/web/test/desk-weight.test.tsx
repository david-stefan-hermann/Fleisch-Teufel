import { addDays, dayId, uuidv7, type WeightEntry } from '@ft/shared';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PeriodProvider } from '@/components/desktop/period';
import { UserDb } from '@/db/dexie';
import { deleteWeights, restoreWeights, writeWeight } from '@/db/weights';
import { buildDeskData, daysOf, type DeskData } from '@/features/desktop/data/deskData';
import { DeskDataProvider } from '@/features/desktop/data/DeskDataProvider';
import { WeightDialog } from '@/features/desktop/shared/WeightDialog';
import { curveOf, forecastOf } from '@/features/desktop/weight/useForecast';
import { weekOf } from '@/features/desktop/weight/weeks';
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
    expect(toasts.success).toHaveBeenCalledWith('79,4 kg eingetragen');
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
});
