import { phaseSettle, uuidv7, type Expenditure, type Goal, type Settings, type WaterPhase } from '@ft/shared';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EmptyPlace } from '@/components/EmptyPlace';
import { UserDb } from '@/db/dexie';
import { DEFAULT_SETTINGS } from '@/db/settings';
import { ExpenditureCard } from '@/features/progress/ExpenditureCard';

/*
 * "Bedarf am Tag": the value the app calculates with stands first and carries "gilt" (the measured one as
 * soon as there is an estimate, else the formula), and an answered suggestion keeps its place.
 */

let db: UserDb;
let state: Expenditure;
vi.mock('@/app/session', () => ({ useDb: () => db }));
vi.mock('@/hooks/useExpenditure', () => ({ useExpenditure: () => state }));
vi.mock('@/lib/notifyChanged', () => ({ notifyChanged: vi.fn() }));
vi.mock('@tanstack/react-router', async (original) => ({
  ...(await original<object>()),
  Link: ({ children }: { children: React.ReactNode }) => <a href="/">{children}</a>,
}));

const TODAY = '2026-12-18';
const MEASURED: Expenditure = {
  estimate: { kcal: 2600, uncertaintyKcal: 100, startKcal: 2500, intakeAvg: 2400, exerciseAvg: 180 },
  reason: null,
  from: '2026-10-20',
  elapsedDays: 59,
  completeDays: 55,
  weighIns: 40,
  lastComplete: '2026-12-17',
  lastWeighIn: '2026-12-18',
  hold: null,
  suggestFrom: '2026-11-17',
  maySuggest: true,
  phases: [],
};
const MISSING: Expenditure = {
  ...MEASURED,
  estimate: null,
  reason: 'tooFew',
  from: '2026-12-09',
  elapsedDays: 9,
  completeDays: 8,
  weighIns: 3,
  suggestFrom: '2027-01-06',
  maySuggest: false,
};
const PROFILE: Partial<Settings> = { sex: 'male', birthDate: '1990-05-01', heightCm: 180, weeklyRateKg: 0 };
const goalOf = (kcal: number): Goal => ({
  id: 'g:2026-11-01',
  updatedAt: 1,
  deleted: false,
  validFrom: '2026-11-01',
  days: Array.from({ length: 7 }, () => ({ kcal, proteinG: 150, carbsG: 250, fatG: 70 })),
  micros: {},
});

const card = (settings: Partial<Settings> = PROFILE, kcal = 2600) => (
  <ExpenditureCard
    today={TODAY}
    settings={{ ...DEFAULT_SETTINGS, ...settings }}
    goals={[goalOf(kcal)]}
    weightKg={80}
  />
);
/** The figures as label, value and grey lines. */
const figures = () =>
  [...document.querySelectorAll('dl')][0]!
    .querySelectorAll(':scope > div')
    .values()
    .toArray()
    .map((d) => [...d.querySelectorAll('dt, dd')].map((e) => e.textContent!.replaceAll('\u00a0', ' ')));

beforeEach(() => {
  db = new UserDb(`x-${uuidv7()}`);
  state = MEASURED;
});
afterEach(() => {
  cleanup();
  void db.delete();
});

describe('which value applies', () => {
  it('measured: first and marked, the formula beside it', async () => {
    render(card());
    await screen.findByText('Gemessen');
    const [first, second] = figures();
    expect(first).toEqual(['Gemessengilt', '2.600 ± 100 kcal', 'aus deinen Daten', 'ohne Training']);
    expect(second!.slice(0, 1).concat(second!.slice(2))).toEqual([
      'Formel',
      'geschätzt nach Profil',
      'ohne Training',
    ]);
  });

  it('measured with the training in it while training is not credited', async () => {
    render(card({ ...PROFILE, addExerciseCalories: false }));
    await screen.findByText('Gemessen');
    expect(figures()[0]!.at(-1)).toBe('mit Training');
    expect(figures()[1]!.at(-1)).toBe('ohne Training');
  });

  it('too few days: the formula applies, the measured one says what there is', async () => {
    state = MISSING;
    render(card());
    await screen.findByText('Gemessen');
    const [first, second] = figures();
    expect(first![0]).toBe('Formelgilt');
    expect(second).toEqual([
      'Gemessen',
      '–',
      'Noch zu wenig Daten',
      'Tag 9 von 21',
      '8 von 14 vollständigen Tagen',
      '3 von 4 Wiegungen',
    ]);
    expect(screen.queryByRole('button', { name: 'Berechnung' })).toBeNull();
  });

  it('data that does not add up: the formula applies', async () => {
    state = { ...MISSING, reason: 'implausible', elapsedDays: 30, completeDays: 27, weighIns: 20 };
    render(card());
    await screen.findByText('Gemessen');
    expect(figures()[0]![0]).toBe('Formelgilt');
    expect(figures()[1]!.slice(2)).toEqual(['Daten nicht schlüssig', '27 vollständige Tage', '20 Wiegungen']);
  });

  it('nothing new for weeks: says since when', async () => {
    state = {
      ...MISSING,
      reason: 'stale',
      elapsedDays: 90,
      lastComplete: '2026-12-01',
      lastWeighIn: '2026-11-12',
    };
    render(card());
    await screen.findByText('Gemessen');
    expect(figures()[0]![0]).toBe('Formelgilt');
    expect(figures()[1]!.slice(2)).toEqual([
      'Keine neuen Daten',
      'Letzter vollständiger Tag 01.12.2026',
      'Letzte Wiegung 12.11.2026',
    ]);
  });

  it('counts "von" only while something is missing', async () => {
    state = { ...MISSING, weighIns: 8 };
    render(card());
    await screen.findByText('Gemessen');
    expect(figures()[1]!.slice(-2)).toEqual(['8 von 14 vollständigen Tagen', '8 Wiegungen']);
  });

  it('no profile and no estimate: nothing applies', async () => {
    state = MISSING;
    render(card({}));
    await screen.findByText('Gemessen');
    expect(figures()).toHaveLength(1);
    expect(screen.queryByText('gilt')).toBeNull();
  });

  it('no profile, but an estimate: the measured value applies alone', async () => {
    render(card({}));
    await screen.findByText('Gemessen');
    expect(figures().map((f) => f[0])).toEqual(['Gemessengilt']);
  });

  it('a creatine phase: the measured value goes on, only the suggestion waits', async () => {
    const phase: WaterPhase = {
      kind: 'creatine_load',
      start: '2026-12-15',
      days: 7,
      bufferDays: 3,
      offsetKg: null,
    };
    const hold = { phase, settle: phaseSettle(phase, [phase], [], TODAY) };
    state = { ...MEASURED, hold, maySuggest: false, phases: [phase] };
    render(card(PROFILE, 2000));
    await screen.findByText('Gemessen');
    expect(figures()[0]).toEqual(['Gemessengilt', '2.600 ± 100 kcal', 'aus deinen Daten', 'ohne Training']);
    expect(screen.queryByRole('button', { name: 'Später' })).toBeNull();
    expect(screen.getByText(/^Neuer Vorschlag ab/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Berechnung' }));
    expect(screen.getByText('Kreatin-Ladephase 15. Dez. bis 21. Dez.: Wasser herausgerechnet')).toBeTruthy();
  });

  it('"Berechnung" lists what went in', async () => {
    render(card());
    fireEvent.click(await screen.findByRole('button', { name: 'Berechnung' }));
    const rows = [...document.querySelectorAll('dl')]
      .at(-1)!
      .querySelectorAll(':scope > div')
      .values()
      .toArray()
      .map((d) => [...d.querySelectorAll('dt, dd')].map((e) => e.textContent));
    expect(rows).toEqual([
      ['Gegessen', 'Ø 2.400 kcal'],
      ['Training', 'Ø 180 kcal'],
      ['Vollständige Tage', '55'],
      ['Wiegungen', '40'],
      ['Seit', '20.10.2026'],
      ['Startwert', '2.500 kcal'],
    ]);
  });
});

describe('when a target is suggested', () => {
  it('not in the first four weeks: the day it comes', async () => {
    state = { ...MEASURED, maySuggest: false, elapsedDays: 24, suggestFrom: '2026-12-22' };
    render(card(PROFILE, 2000));
    expect(await screen.findByText('Vorschlag für dein Ziel ab 22. Dez.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Später' })).toBeNull();
  });

  it('a goal taken from an earlier value is not asked again while the new one is near it', async () => {
    render(card(PROFILE, 2510));
    expect(await screen.findByText('Dein Ziel (2.510 kcal) passt dazu')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Später' })).toBeNull();
  });

  it('a suggestion put off stays away for its week, whatever the value is', async () => {
    await db.kv.put({ key: 'expenditure.dismissedUntil', value: '2026-12-20' });
    render(card(PROFILE, 2000));
    await screen.findByText('Gemessen');
    expect(screen.queryByRole('button', { name: 'Später' })).toBeNull();
  });
});

describe('a suggestion that was answered keeps its place', () => {
  it('put off: the buttons stay in the layout unseen, the note says the goal stays', async () => {
    render(card(PROFILE, 2000));
    fireEvent.click(await screen.findByRole('button', { name: 'Später' }));
    expect(await screen.findByText('Dein Ziel (2.000 kcal) bleibt')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Später' })).toBeNull();
    expect(screen.getByText('Später').closest('[inert]')).toBeTruthy();
  });

  it('taken: the same place says that the goal fits', async () => {
    const { rerender } = render(card(PROFILE, 2000));
    fireEvent.click(await screen.findByRole('button', { name: /^Ziel auf/ }));
    await waitFor(async () => expect(await db.goals.count()).toBe(1));
    rerender(card(PROFILE, 2600));
    expect(await screen.findByText('Dein Ziel (2.600 kcal) passt dazu')).toBeTruthy();
    expect(screen.getByText('Später').closest('[inert]')).toBeTruthy();
  });

  it('nothing answered: only the line, no empty place', async () => {
    render(card());
    expect(await screen.findByText('Dein Ziel (2.600 kcal) passt dazu')).toBeTruthy();
    expect(screen.queryByText('Später')).toBeNull();
  });
});

describe('EmptyPlace', () => {
  it('shows the children, or the note over the same mounted children', () => {
    const { rerender } = render(<EmptyPlace note={null}>Diagramm</EmptyPlace>);
    const child = screen.getByText('Diagramm');
    expect(child.closest('[inert]')).toBeNull();
    rerender(<EmptyPlace note="Keine Werte">Diagramm</EmptyPlace>);
    expect(screen.getByText('Diagramm')).toBe(child);
    expect(child.closest('[inert]')).toBeTruthy();
    expect(screen.getByText('Keine Werte').closest('[inert]')).toBeNull();
  });
});
