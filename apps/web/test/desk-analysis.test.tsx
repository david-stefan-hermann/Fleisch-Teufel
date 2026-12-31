import { addDays, N, uuidv7, type ISODate, type WaterPhase } from '@ft/shared';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useLayoutEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PeriodProvider, usePeriod, type PeriodState } from '@/components/desktop/period';
import { UserDb } from '@/db/dexie';
import { AnalysisPage } from '@/features/desktop/analysis/AnalysisPage';
import { DeskDataProvider } from '@/features/desktop/data/deskData';
import { regionsIn } from '@/features/desktop/shared/regions';
import { account, settingsOf, type Account } from './desk-records';

let sessionDb: UserDb;
vi.mock('@/app/session', () => ({ useDb: () => sessionDb }));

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
/** The page with an account that reaches `days` back; none: a new account. */
async function open(days: number | null) {
  const from = addDays(TODAY, 1 - (days ?? 1));
  if (days) await store(sessionDb, account(from, TODAY));
  render(
    <PeriodProvider firstDay={from} today={TODAY}>
      <Grab />
      <DeskDataProvider>
        <AnalysisPage />
      </DeskDataProvider>
    </PeriodProvider>,
  );
  await screen.findByText('Was hat sich geändert?');
}
const pick = (keys: string[]) => localStorage.setItem('ft.desktop.analysis.picked', JSON.stringify(keys));
const card = (title: string) =>
  within(
    screen
      .getByRole('heading', { level: 2, name: new RegExp(`^${title.replace('?', '\\?')}`) })
      .closest('section')!,
  );
const noNumberFails = () => expect(document.body.textContent).not.toMatch(/NaN|undefined|Infinity/);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 6, 14, 20) });
  sessionDb = new UserDb(`analysis-${uuidv7()}`);
  localStorage.clear();
  history.replaceState(null, '');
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

describe('the analysis page', () => {
  it('shows an account without any data', async () => {
    await open(null);
    for (const keys of [
      ['weight', 'kcal'],
      [N.protein, N.carbs, N.fat],
      ['training', 'steps'],
    ]) {
      cleanup();
      pick(keys);
      await open(null);
      noNumberFails();
    }
    expect(card('Tage über dem Ziel').getByText('Kein vollständiger Tag')).toBeTruthy();
    expect(card('Trainingstage und Ruhetage').getByText('Kein Training im Zeitraum')).toBeTruthy();
  });

  it('names no highest and lowest day of a single weigh-in', async () => {
    const from = addDays(TODAY, -29);
    const a = account(from, TODAY);
    await store(sessionDb, { ...a, weights: a.weights.slice(-1) });
    pick(['weight']);
    render(
      <PeriodProvider firstDay={from} today={TODAY}>
        <DeskDataProvider>
          <AnalysisPage />
        </DeskDataProvider>
      </PeriodProvider>,
    );
    await screen.findByText('Was hat sich geändert?');
    const field = card('Wann in der Woche?');
    expect(field.getByText('Gewicht, am höchsten')).toBeTruthy();
    expect(field.queryByText(/zum Ø der Woche$/)).toBeNull();
    for (const day of ['Montag', 'Sonntag']) expect(field.queryByText(day, { selector: 'dd' })).toBeNull();
  });

  it('shows one day, a week, hours and a year, with and without the comparison', async () => {
    pick(['weight', 'kcal', N.protein, 'training', 'steps']);
    await open(800);
    noNumberFails();
    for (const key of ['1', '7', '30', '365'] as const) {
      act(() => period.setKey(key));
      for (const compare of [true, false]) {
        act(() => period.setCompare(compare));
        noNumberFails();
      }
    }
    act(() => period.setKey('7'));
    act(() => period.setGrain('hour'));
    noNumberFails();
  }, 60_000);

  it('says so while a single running day has no whole day to compare', async () => {
    await open(1);
    expect(card('Was hat sich geändert?').getByText(/der Tag läuft noch/)).toBeTruthy();
    // Nor days before it: the head names no period of no days.
    expect(card('Was hat sich geändert?').queryByText(/gegenüber/)).toBeNull();
    noNumberFails();
    // Looking at a page writes nothing.
    expect(await sessionDb.outbox.count()).toBe(0);
  });

  it('shows empty tiles with nothing chosen, and takes a saved view', async () => {
    pick([]);
    await open(30);
    expect(card('Verlauf').getByText('Keine Größe gewählt')).toBeTruthy();
    expect(card('Wann in der Woche?').getByText('Keine Größe gewählt')).toBeTruthy();
    fireEvent.click(screen.getByText('Makros'));
    expect(screen.getByRole('checkbox', { name: 'Protein' }).getAttribute('aria-checked')).toBe('true');
  });
});

describe('the regions behind a chart', () => {
  const phase = { start: '2026-12-01', days: 6, bufferDays: 3 } as WaterPhase;
  const desk = { settings: settingsOf({ waterPhases: [phase] }) };
  const at = (from: ISODate, to: ISODate) => regionsIn(desk, from, to);
  it('are the loading phases the period touches, none on a single day', () => {
    expect(at('2026-11-30', '2026-12-10')).toEqual([
      { from: '2026-12-01', to: '2026-12-06', label: 'Kreatin-Ladephase', short: 'Kreatin' },
    ]);
    expect(at('2026-12-07', '2026-12-10')).toEqual([]);
    expect(at('2026-12-03', '2026-12-03')).toEqual([]);
  });
});
