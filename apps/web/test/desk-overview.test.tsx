import { addDays, uuidv7 } from '@ft/shared';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useLayoutEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PeriodProvider, usePeriod, type PeriodState } from '@/components/desktop/period';
import { UserDb } from '@/db/dexie';
import { DeskDataProvider } from '@/features/desktop/data/deskData';
import { OverviewPage } from '@/features/desktop/overview/OverviewPage';
import { NO_VALUE } from '@/lib/format';
import { account, food, weighIn, type Account } from './desk-records';

let sessionDb: UserDb;
const navigate = vi.fn();
vi.mock('@/app/session', () => ({ useDb: () => sessionDb }));
vi.mock('@tanstack/react-router', async (load) => ({
  ...(await load<typeof import('@tanstack/react-router')>()),
  useNavigate: () => navigate,
}));

const TODAY = '2026-12-06';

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

let period: PeriodState;
function Grab() {
  const p = usePeriod();
  useLayoutEffect(() => {
    period = p;
  });
  return null;
}
async function open(a: Account | null, ready: string = 'Wie läuft es?') {
  const from = a?.goals[0]?.validFrom ?? TODAY;
  if (a) await store(sessionDb, a);
  render(
    <PeriodProvider firstDay={from} today={TODAY}>
      <Grab />
      <DeskDataProvider>
        <OverviewPage />
      </DeskDataProvider>
    </PeriodProvider>,
  );
  await screen.findByText(ready);
  // The period outlives a test.
  act(() => period.setKey('7'));
}
const year = (days: number) => addDays(TODAY, 1 - days);
const heading = (name: string) => screen.queryByRole('heading', { level: 2, name: new RegExp(`^${name}`) });
const card = (name: string) => within(heading(name)!.closest('section')!);
const tile = (name: string) => within(screen.getByRole('region', { name }));
const noNumberFails = () => expect(document.body.textContent).not.toMatch(/NaN|undefined|Infinity/);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 6, 14, 20) });
  sessionDb = new UserDb(`overview-${uuidv7()}`);
  localStorage.clear();
  history.replaceState(null, '');
  navigate.mockReset();
  window.scrollTo = () => {};
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});
afterEach(async () => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  await new Promise((r) => setTimeout(r, 0));
});

describe('the overview', () => {
  it('asks a new account to log something instead of showing zeros', async () => {
    await open(null, 'Noch nichts eingetragen');
    expect(screen.getByRole('button', { name: 'Essen eintragen' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Gewicht eintragen' })).toBeTruthy();
    expect(heading('Wie läuft es')).toBeNull();
    noNumberFails();
  });

  it('keeps the start tile, beside the weight, until food or training is logged', async () => {
    const a = account(year(30), TODAY, 2, { targetWeightKg: 75 });
    await store(sessionDb, { ...a, entries: [], exercises: [], meals: [], notes: [] });
    await open(null, 'Noch nichts eingetragen');
    expect(tile('Gewicht')).toBeTruthy();
    expect(heading('Wie läuft es')).toBeNull();
    expect(screen.queryByRole('region', { name: 'Training' })).toBeNull();
    noNumberFails();
    await act(async () => void (await sessionDb.foodEntries.put(a.entries[0]!)));
    await screen.findByText('Wie läuft es?');
    expect(screen.queryByText('Noch nichts eingetragen')).toBeNull();
  });

  it('shows a year, a week and one day, with and without the comparison', async () => {
    await open(account(year(365), TODAY, 2, { targetWeightKg: 75 }));
    for (const key of ['365', '30', '7', '1'] as const) {
      for (const compare of [false, true]) {
        act(() => {
          period.setKey(key);
          period.setCompare(compare);
        });
        noNumberFails();
      }
    }
    expect(tile('Gewicht').getByText('Noch bis zum Ziel')).toBeTruthy();
    expect(card('Nächste Tage').getAllByRole('listitem')).toHaveLength(7);
    // One day: that day with its meals.
    expect(card('Sonntag').getByText('Frühstück')).toBeTruthy();
    // Looking at a page writes nothing.
    expect(await sessionDb.outbox.count()).toBe(0);
  });

  it('works without a target weight, weights, training and steps', async () => {
    const a = account(year(10), TODAY);
    await open({ ...a, weights: [], exercises: [] });
    expect(tile('Gewicht').getByText('Noch kein Gewicht eingetragen')).toBeTruthy();
    expect(tile('Schritte').getByText(NO_VALUE)).toBeTruthy();
    noNumberFails();
    cleanup();
    sessionDb = new UserDb(`overview-${uuidv7()}`);
    await open(a);
    expect(tile('Gewicht').queryByText('Noch bis zum Ziel')).toBeNull();
    expect(tile('Gewicht').getByText(/^Im Zeitraum/)).toBeTruthy();
  });

  it('says when no day of the period counts, instead of "all in the target"', async () => {
    await open({ ...account(year(10), TODAY), entries: [], meals: [], weights: [weighIn(TODAY, 80)] });
    expect(card('Ø am Tag').getByText('Kein vollständiger Tag')).toBeTruthy();
    expect(card('Neben dem Ziel').queryByText('Alles im Ziel')).toBeNull();
    noNumberFails();
  });

  it('names what is too much also without a complete day, never "all in the target"', async () => {
    const a = account(year(10), TODAY);
    const only = (kcal: number) => ({ ...a, entries: [food(1, year(3), 0, kcal)], meals: [] });
    await open(only(3500));
    expect(card('Neben dem Ziel').getByText('Kalorien')).toBeTruthy();
    expect(card('Neben dem Ziel').queryByText('Ballaststoffe')).toBeNull();
    cleanup();
    sessionDb = new UserDb(`overview-${uuidv7()}`);
    await open(only(300));
    expect(card('Neben dem Ziel').getByText('Kein vollständiger Tag')).toBeTruthy();
    noNumberFails();
  });

  it('leads to the real pages', async () => {
    await open(account(year(30), TODAY, 2, { targetWeightKg: 75 }));
    const press = (name: string) =>
      fireEvent.click(within(screen.getByRole('region', { name })).getByRole('button'));
    press('Gewicht');
    expect(navigate).toHaveBeenLastCalledWith({ to: '/weight' });
    press('Training');
    expect(navigate).toHaveBeenLastCalledWith({ to: '/trainings' });
    press('Schritte');
    expect(navigate.mock.lastCall![0].to).toMatch(/^\/(steps\/\$date|trainings)$/);
    fireEvent.click(screen.getByRole('button', { name: /Zum Tagebuch/ }));
    expect(navigate).toHaveBeenLastCalledWith({ to: '/', search: { date: TODAY } });
    fireEvent.click(screen.getByRole('button', { name: /Alle Nährstoffe/ }));
    expect(navigate).toHaveBeenLastCalledWith({ to: '/nutrients' });
  });

  it('sets the period to a clicked day of the calendar and takes it back', async () => {
    await open(account(year(30), TODAY));
    const day = addDays(TODAY, -3);
    const click = () => fireEvent.click(document.querySelector(`[data-day="${day}"]`)!);
    act(() => void click());
    expect([period.from, period.to]).toEqual([day, day]);
    act(() => void click());
    expect(period.days).toBe(7);
    // Before the first record there is nothing to choose.
    act(() => void fireEvent.click(document.querySelector(`[data-day="${addDays(TODAY, -100)}"]`)!));
    expect(period.days).toBe(7);
  });

  it('keeps the hidden cards in the browser', async () => {
    localStorage.setItem('ft.desktop.overview.hidden', JSON.stringify(['course', 'nutrients']));
    await open(account(year(10), TODAY));
    expect(heading('Verlauf')).toBeNull();
    expect(heading('Neben dem Ziel')).toBeNull();
    expect(heading('Wie läuft es')).toBeTruthy();
  });
});
