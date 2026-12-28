import { mgdlToMmol, uuidv7, type FoodEntry, type GlucoseTrend } from '@ft/shared';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { useState, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { readDay, type DiaryDayMeal } from '@/db/diaryMeals';
import { UserDb } from '@/db/dexie';
import { saveRecord } from '@/db/write';
import { DiaryDnd } from '@/features/diary/DiaryDnd';
import { MealCard } from '@/features/diary/MealCard';
import { setDayStartHour } from '@/lib/day';
import { NO_VALUE } from '@/lib/format';
import { glucoseApi } from '@/lib/glucose';

const features = { bolus: true };
let sessionDb: UserDb;
vi.mock('@/app/session', () => ({ useDb: () => sessionDb, useFeatures: () => features }));
vi.mock('@/features/diary/PendingAnalysisRow', () => ({ PendingAnalysisRow: () => null }));
/** The app's today in these tests (rules version 7 unless a test says otherwise), whatever the calendar says; only `Date` is faked. */
let DATE = '';
function setToday(date: string) {
  DATE = date;
  vi.setSystemTime(new Date(`${date}T12:30:00`));
}
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  setDayStartHour(null);
  setToday('2026-12-22');
  sessionDb = new UserDb(`bolus-ui-${uuidv7()}`);
  features.bolus = true;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

async function logEntry(name: string, nutrients: Record<string, number>, foodId: string | null = null) {
  return saveRecord(sessionDb, 'foodEntries', {
    id: uuidv7(),
    date: DATE,
    meal: 1,
    loggedAt: Date.now() - 60_000,
    foodId,
    source: foodId ? 'bls' : 'quick',
    name,
    brand: null,
    grams: null,
    portionLabel: null,
    portionGrams: null,
    quantity: 1,
    per100: null,
    nutrients,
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

const PIZZA = { ENERCC: 780, PROT625: 27, FAT: 47, CHO: 70 };
const BREAD = { ENERCC: 280, PROT625: 9, FAT: 5, CHO: 50 };

/** The card of the day's only meal; `rerender` reads the day again like the live query does. */
async function renderMeal(): Promise<{ rerender: () => Promise<void> }> {
  let meal: DiaryDayMeal = (await readDay(sessionDb, DATE))[0]!;
  let set: ((m: DiaryDayMeal) => void) | null = null;
  function Live() {
    const [m, setM] = useState(meal);
    set = setM;
    return (
      <DiaryDnd date={DATE} meals={[m]}>
        <MealCard meal={m} />
      </DiaryDnd>
    );
  }
  renderInRouter(<Live />);
  return {
    rerender: async () => {
      meal = (await readDay(sessionDb, DATE))[0]!;
      set?.(meal);
    },
  };
}

function renderInRouter(ui: ReactNode) {
  const root = createRootRoute();
  const diary = createRoute({ getParentRoute: () => root, path: '/', component: () => ui });
  const router = createRouter({
    routeTree: root.addChildren([diary]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  return render(<RouterProvider router={router} />);
}

describe('bolus advice of a diary meal', () => {
  it('opens the advice from the syringe, marks the start with a glucose row, shows the row and marks the time', async () => {
    await logEntry('Pizza Margherita', PIZZA, 'bls:X912033');
    const live = await renderMeal();
    const syringe = await screen.findByRole('button', { name: 'Bolus-Empfehlung für Mittagessen' });
    expect(syringe.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(syringe);
    expect(syringe.getAttribute('aria-expanded')).toBe('true');
    const panel = document.getElementById(syringe.getAttribute('aria-controls')!)!;
    expect(within(panel).getByText('Pizza-Typ')).toBeTruthy();
    expect(within(panel).getByText('Fett 47 g · Eiweiß 27 g')).toBeTruthy();
    expect(within(panel).getAllByText('direkt').length).toBeGreaterThan(0);
    expect(within(panel).getByText('70 / 30')).toBeTruthy();
    expect(within(panel).getByText('30 % über 3 Std.')).toBeTruthy();
    expect(within(panel).getByText('Verzögerung abbrechen')).toBeTruthy();
    expect(within(panel).getByText(/^halbe KH: \d+ g$/)).toBeTruthy();

    // The four glucose rows mark the start, the highest glucose first; the notes below them do not.
    const marks = within(panel).getAllByRole('button', { name: /^Essbeginn bei / });
    expect(marks.map((b) => b.getAttribute('aria-label'))).toEqual([
      'Essbeginn bei über 8,0 und gleich oder steigend: direkt',
      'Essbeginn bei 5,6 bis 8,0 und gleich oder steigend: direkt',
      'Essbeginn bei 4,3 bis 5,6 oder fallend: direkt',
      'Essbeginn bei unter 4,3: erst essen, bolen ab 5,6 oder steigend',
    ]);

    fireEvent.click(marks[2]!);
    await waitFor(async () => expect((await readDay(sessionDb, DATE))[0]!.bolus?.kind).toBe('pizza'));
    const record = (await readDay(sessionDb, DATE))[0]!;
    expect(record.bolus!.glucose).toBe('falling');
    expect(record.timeEdited).toBe(true);
    expect(record.eatenAt).toBe(record.bolus!.confirmedAt);
    await live.rerender();

    expect(await screen.findByText('70 g KH · direkt vorher · 70/30 über 3 Std.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Bolus-Empfehlung für Mittagessen' })).toBeNull();
    expect(screen.getByRole('img', { name: 'Essenszeit' })).toBeTruthy();
  });

  it('a changed meal marks the row, and its panel offers the new advice with the glucose rows', async () => {
    await logEntry('Pizza Margherita', PIZZA, 'bls:X912033');
    const live = await renderMeal();
    fireEvent.click(await screen.findByRole('button', { name: 'Bolus-Empfehlung für Mittagessen' }));
    fireEvent.click(screen.getByRole('button', { name: /^Essbeginn bei 5,6 bis 8,0/ }));
    await waitFor(async () => expect((await readDay(sessionDb, DATE))[0]!.bolus).not.toBeNull());
    await live.rerender();
    // Unchanged: the frozen values, the marked row checked, nothing to tap.
    fireEvent.click(await screen.findByRole('button', { name: /^Bolus ?70 g KH/ }));
    expect(screen.queryByRole('button', { name: /^Essbeginn bei / })).toBeNull();
    const check = screen.getByRole('img', { name: 'Essbeginn' });
    expect(check.closest('dl > div')!.textContent).toContain('5,6 bis 8,0');
    expect(screen.queryByText('geändert')).toBeNull();

    await logEntry('Apfelschorle', { CHO: 16 });
    await live.rerender();
    expect(await screen.findByText('geändert')).toBeTruthy();
    expect(screen.getByText('Gespeichert: 70 g KH · direkt vorher · 70/30 über 3 Std.')).toBeTruthy();
    // The figure and its unit are two nodes of one `Stat`.
    expect(screen.getByText((_, el) => el?.tagName === 'DD' && el.textContent === '86\u00a0g')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /^Essbeginn bei / })).toHaveLength(4);
  });

  it('a tap on the high row stores it, and its frozen panel checks that row', async () => {
    await logEntry('Brot', BREAD);
    const live = await renderMeal();
    fireEvent.click(await screen.findByRole('button', { name: 'Bolus-Empfehlung für Mittagessen' }));
    fireEvent.click(
      screen.getByRole('button', { name: 'Essbeginn bei über 8,0 und gleich oder steigend: 15 Min.' }),
    );
    await waitFor(async () => expect((await readDay(sessionDb, DATE))[0]!.bolus).not.toBeNull());
    expect((await readDay(sessionDb, DATE))[0]!.bolus).toMatchObject({
      rules: 7,
      kind: 'normal',
      glucose: 'high',
      leadMin: 10,
    });
    await live.rerender();
    fireEvent.click(
      await screen.findByRole('button', { name: /^Bolus ?50 g KH · 15 Min\. vorher · sofort/ }),
    );
    const row = screen.getByRole('img', { name: 'Essbeginn' }).closest('dl > div')!;
    expect(row.textContent).toContain('über 8,0');
    expect(row.textContent).toContain('15 Min.');
    expect(screen.getByText('33 % kleiner: 34 g KH')).toBeTruthy();
    expect(screen.queryByText('Sport später')).toBeNull();
  });

  it('the day before the new rules keeps the three rows of version 4', async () => {
    setToday('2026-12-21');
    await logEntry('Brot', BREAD);
    await renderMeal();
    fireEvent.click(await screen.findByRole('button', { name: 'Bolus-Empfehlung für Mittagessen' }));
    const marks = screen.getAllByRole('button', { name: /^Essbeginn bei / });
    expect(marks.map((b) => b.getAttribute('aria-label'))).toEqual([
      'Essbeginn bei über 5,6 und gleich oder steigend: 10 Min.',
      'Essbeginn bei 4,3 bis 5,6 oder fallend: höchstens 5 Min.',
      'Essbeginn bei unter 4,3: erst essen, bolen ab 5,6 oder steigend',
    ]);
    expect(screen.queryByText(/^Sport/)).toBeNull();
  });

  it('below 10 g of carbs there is no syringe, and none without the feature', async () => {
    await logEntry('Steak', { PROT625: 58, FAT: 11, CHO: 0 });
    await renderMeal();
    await screen.findByText('Steak');
    expect(screen.queryByRole('button', { name: /Bolus-Empfehlung/ })).toBeNull();
    cleanup();

    features.bolus = false;
    await logEntry('Pizza Margherita', PIZZA, 'bls:X912033');
    await renderMeal();
    await screen.findByText('Pizza Margherita');
    expect(screen.queryByRole('button', { name: /Bolus-Empfehlung/ })).toBeNull();
  });
});

/**
 * The current value as the third figure and the row it suggests (rules from version 8; `useLiveGlucose` and its
 * timing: glucose-live.test.tsx, the rules: bolus-preselect.test.ts). Every value here is invented.
 */
describe('current glucose value in the panel', () => {
  const value = () => document.querySelector('[data-glucose-value]');
  const figures = () => screen.getAllByRole('term').map((el) => el.textContent);
  const figure = (label: string) =>
    [...screen.getByText(label, { selector: 'dt' }).parentElement!.querySelectorAll('dd')].map(
      (el) => el.textContent,
    );
  const suggested = () =>
    [...document.querySelectorAll('[data-suggested]')].map((el) => el.getAttribute('aria-label'));
  const note = () => document.querySelector('[id^="bolus-"] [role=status]')?.textContent;
  let recent: MockInstance<typeof glucoseApi.recent>;
  /** Readings every 5 minutes, the last one 2 minutes old. */
  const readings = (mgdl: number[], trend: GlucoseTrend = 'Flat', minutesOld = 2) =>
    recent.mockImplementation(async () => ({
      readings: mgdl.map((v, i) => ({
        at: Date.now() - (minutesOld + (mgdl.length - 1 - i) * 5) * 60_000,
        mgdl: v,
        mmol: mgdlToMmol(v),
        trend,
      })),
    }));
  beforeEach(() => {
    setToday('2026-12-28');
    recent = vi.spyOn(glucoseApi, 'recent');
    readings([120, 121, 122, 123], 'FortyFiveUp');
  });
  afterEach(() => void recent.mockRestore());
  const openPanel = async () =>
    fireEvent.click(await screen.findByRole('button', { name: 'Bolus-Empfehlung für Mittagessen' }));

  it('is the third figure and highlights its row; nothing of it is stored, and no row by itself', async () => {
    await logEntry('Brot', BREAD);
    await renderMeal();
    await openPanel();
    await waitFor(() => expect(value()).not.toBeNull());
    expect(figures().slice(0, 3)).toEqual(['Kohlenhydrate', 'Aufteilung', 'Blutzucker']);
    expect(figure('Blutzucker')).toEqual(['6,8\u00a0mmol/l', 'vor\u00a02\u00a0Min.']);
    expect(suggested()).toEqual([
      'Essbeginn bei 5,6 bis 8,0 und gleich oder steigend: 10 Min., passt zum aktuellen Wert',
    ]);
    expect(note()).toBe('');
    expect(screen.queryByText('Spritzen')).toBeNull();
    expect(screen.queryByRole('heading', { name: /Zucker/ })).toBeNull();
    expect((await readDay(sessionDb, DATE))[0]!.bolus).toBeNull();
    // Another row than the suggested one can be tapped as before.
    fireEvent.click(screen.getByRole('button', { name: /^Essbeginn bei über 8,0/ }));
    await waitFor(async () => expect((await readDay(sessionDb, DATE))[0]!.bolus?.glucose).toBe('high'));
    const all = await Promise.all(sessionDb.tables.map((t) => t.toArray()));
    expect(JSON.stringify(all)).not.toMatch(/6\.8|mgdl|mmol|FortyFive/);
  });

  it.each([
    ['high', [160, 161, 162, 163], 'Flat', 'über 8,0 und gleich oder steigend: 15 Min.', 'gleichbleibend'],
    ['falling', [150, 144, 138, 132], 'Flat', '4,3 bis 5,6 oder fallend: höchstens 5 Min.', 'leicht fallend'],
    [
      'low soon',
      [110, 104, 98, 92],
      'SingleDown',
      'unter 4,3 oder bald unter 3,9: sofort essen, Bolus ab 5,6 oder steigend',
      'fallend',
    ],
  ] as const)('%s: its row and an arrow that agrees', async (_, mgdl, trend, row, arrow) => {
    readings([...mgdl], trend);
    await logEntry('Brot', BREAD);
    await renderMeal();
    await openPanel();
    await waitFor(() => expect(suggested()).toEqual([`Essbeginn bei ${row}, passt zum aktuellen Wert`]));
    expect(within(value() as HTMLElement).getByRole('img', { name: arrow })).toBeTruthy();
  });

  it('shows the texts of docs/bolus-regeln.md word for word', async () => {
    const doc = readFileSync(join(__dirname, '../../../docs/bolus-regeln.md'), 'utf8');
    const table = doc.slice(doc.indexOf('## Texte in der App'), doc.indexOf('## Nur im Sheet'));
    const texts = [...table.matchAll(/^\| ([\w.]+) +\| (.+?) +\| (.+?) +\| ([^|]+?) +\|$/gm)]
      .map(([, key, condition, action, from]) => ({
        key: key!,
        condition: condition!,
        action: action!,
        from,
      }))
      .filter((r) => !r.from!.includes('bis'));
    const plain = (t: string) => t.replace(/\s/g, '');
    readings([123]);
    await logEntry('Brot', BREAD);
    await renderMeal();
    await openPanel();
    await waitFor(() => expect(note()).toBe(texts.find((t) => t.key === 'trend_unbekannt')!.action));
    const panel = plain(document.querySelector('[id^="bolus-"]')!.textContent);
    // Not for this meal: the notes on a split bolus and on drinks (bolus-document.test.ts compares all).
    const shown = texts.filter((t) => /^(glucose|lateBolus|activity)/.test(t.key));
    expect(shown).toHaveLength(8);
    for (const { condition, action } of shown) {
      // What the document writes for a class or a meal is not a fixed text: "Vorlauf der Klasse", "… g", "(…)".
      const fixed = /^Vorlauf/.test(action) ? '10 Min.' : action.replace(/ \(.*\)$/, '').split('…')[0]!;
      expect(panel).toContain(plain(condition + fixed));
    }
  });

  it('while the first request runs it says nothing; without a current value it says so, without a row', async () => {
    let fail!: (e: Error) => void;
    recent.mockReturnValue(new Promise((_, reject) => (fail = reject)));
    await logEntry('Brot', BREAD);
    await renderMeal();
    await screen.findByRole('button', { name: 'Bolus-Empfehlung für Mittagessen' });
    expect(recent).not.toHaveBeenCalled();
    await openPanel();
    await waitFor(() => expect(recent).toHaveBeenCalled());
    expect(figure('Blutzucker')).toEqual([NO_VALUE]);
    expect(note()).toBe('');
    fail(new Error('offline'));
    await waitFor(() => expect(note()).toBe('kein aktueller Wert, Zeile selbst wählen'));
    expect(figure('Blutzucker')).toEqual([NO_VALUE]);
    expect(suggested()).toEqual([]);
    expect(screen.getAllByRole('button', { name: /^Essbeginn bei / })).toHaveLength(4);
  });

  it('without a trend the value stands without an arrow and no row, below 4,3 the low one', async () => {
    readings([123]);
    await logEntry('Brot', BREAD);
    await renderMeal();
    await openPanel();
    await waitFor(() => expect(note()).toBe('kein Trend, Zeile selbst wählen'));
    expect(value()!.textContent).toBe('6,8\u00a0mmol/l');
    expect(within(value() as HTMLElement).queryByRole('img')).toBeNull();
    expect(suggested()).toEqual([]);
    cleanup();
    readings([72]);
    await renderMeal();
    await openPanel();
    await waitFor(() => expect(suggested()).toHaveLength(1));
    expect(suggested()[0]).toContain('unter 4,3 oder bald unter 3,9');
    expect(note()).toBe('');
  });

  it('a frozen bolus does not ask and has two figures; once the meal gives other advice it does', async () => {
    await logEntry('Brot', BREAD);
    const live = await renderMeal();
    await openPanel();
    fireEvent.click(screen.getByRole('button', { name: /^Essbeginn bei 5,6 bis 8,0/ }));
    await waitFor(async () => expect((await readDay(sessionDb, DATE))[0]!.bolus).not.toBeNull());
    await live.rerender();
    recent.mockClear();
    fireEvent.click(await screen.findByRole('button', { name: /^Bolus ?50 g KH/ }));
    expect(screen.queryByText('Blutzucker')).toBeNull();
    expect(figures().slice(0, 2)).toEqual(['Kohlenhydrate', 'Aufteilung']);
    expect(note()).toBeUndefined();
    expect(recent).not.toHaveBeenCalled();
    await logEntry('Apfelschorle', { CHO: 40 });
    await live.rerender();
    await screen.findByText('geändert');
    await waitFor(() => expect(value()).not.toBeNull());
  });

  it('another day and a day of older rules do not ask', async () => {
    for (const [date, now] of [
      ['2026-12-28', '2026-12-29'],
      ['2026-12-22', '2026-12-22'],
    ] as const) {
      setToday(date);
      await logEntry('Brot', BREAD);
      vi.setSystemTime(new Date(`${now}T12:30:00`));
      await renderMeal();
      await openPanel();
      expect(screen.getByText('Aufteilung')).toBeTruthy();
      expect(screen.queryByText('Blutzucker')).toBeNull();
      expect(recent).not.toHaveBeenCalled();
      cleanup();
    }
  });
});
