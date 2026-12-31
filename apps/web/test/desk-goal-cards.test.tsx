import {
  averageGoalDay,
  phaseSettle,
  uuidv7,
  type Expenditure,
  type Goal,
  type WaterPhase,
} from '@ft/shared';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useLiveQuery } from 'dexie-react-hooks';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserDb } from '@/db/dexie';
import { DEFAULT_SETTINGS, saveSettings } from '@/db/settings';
import { saveRecord } from '@/db/write';
import { BodyCard } from '@/features/desktop/goals/BodyCard';
import { NeedCard } from '@/features/desktop/goals/NeedCard';
import { goalFrom, settingsOf, weighIn } from './desk-records';

/* The cards of "Bedarf und Ziele" that write by themselves, beside the form of the app. */

let db: UserDb;
let state: Expenditure;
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
vi.mock('@/app/session', () => ({ useDb: () => db }));
vi.mock('@/features/desktop/data/deskData', () => ({
  useDesk: () => ({
    today: TODAY,
    settings: { ...DEFAULT_SETTINGS, ...useLiveQuery(() => db.settings.get('profile'), []) },
    goals: useLiveQuery(() => db.goals.toArray(), []) ?? [],
    credit: { exercise: true },
    expenditureNow: state.estimate,
    expenditureStateOn: () => state,
  }),
}));
vi.mock('@tanstack/react-router', async (original) => ({
  ...(await original<object>()),
  Link: ({ children, to }: { children: React.ReactNode; to: string }) => <a href={to}>{children}</a>,
}));

const profile = async () => (await db.settings.get('profile'))!;
beforeEach(async () => {
  db = new UserDb(`t-${uuidv7()}`);
  state = MEASURED;
  const { id: _id, updatedAt: _u, deleted: _d, look: _l, ...own } = settingsOf({ heightCm: 182 });
  await saveSettings(db, own);
  await saveRecord(db, 'goals', goalFrom('2026-11-01', 1700));
  await saveRecord(db, 'weightEntries', weighIn('2026-12-01', 90));
});
afterEach(cleanup);

describe('"Körper und Ziel"', () => {
  const height = () => screen.getByLabelText<HTMLInputElement>('Größe');
  const radio = (name: RegExp) => screen.getByRole('radio', { name });
  const show = async () => {
    render(<BodyCard kg={90} settle={async () => true} />);
    await waitFor(() => expect(height().value).toBe('182'));
  };
  const type = (value: string) => {
    fireEvent.change(height(), { target: { value } });
    fireEvent.blur(height());
  };

  it('a choice right after typing counts, and so does what is typed right after a choice', async () => {
    await show();
    type('184');
    fireEvent.click(radio(/Gewicht halten/));
    fireEvent.click(radio(/Sehr aktiv/));
    await waitFor(async () =>
      expect(await profile()).toMatchObject({
        heightCm: 184,
        goalKind: 'maintain',
        activityLevel: 'active',
      }),
    );
    fireEvent.click(radio(/Kaum aktiv/));
    type('186');
    await waitFor(async () =>
      expect(await profile()).toMatchObject({ heightCm: 186, activityLevel: 'sedentary' }),
    );
  });

  it('the last one of several counts, also when it is the one before', async () => {
    await show();
    fireEvent.click(radio(/Sehr aktiv/));
    fireEvent.click(radio(/Leicht aktiv/));
    type('190');
    type('182');
    await new Promise((r) => setTimeout(r, 200));
    expect(await profile()).toMatchObject({ activityLevel: 'light', heightCm: 182 });
    expect(radio(/Leicht aktiv/).getAttribute('aria-checked')).toBe('true');
    expect(height().value).toBe('182');
  });
});

describe('"Bedarf am Tag"', () => {
  const card = (settle: () => Promise<boolean>) => <NeedCard kg={90} goalKcal={1700} settle={settle} />;
  const goals = async () => (await db.goals.toArray()).filter((g: Goal) => g.validFrom === TODAY);

  it('asks about unsaved goals before it sets a target', async () => {
    let answer = false;
    const settle = vi.fn(async () => answer);
    render(card(settle));
    fireEvent.click(await screen.findByRole('button', { name: /^Ziel auf/ }));
    await waitFor(() => expect(settle).toHaveBeenCalledOnce());
    await new Promise((r) => setTimeout(r, 50));
    expect(await goals()).toHaveLength(0);
    answer = true;
    fireEvent.click(screen.getByRole('button', { name: /^Ziel auf/ }));
    await waitFor(async () => expect(await goals()).toHaveLength(1));
  });

  it('sets it on the goals the question has just saved', async () => {
    const week = goalFrom(TODAY, 1800, { FIBT: 40 });
    week.days[6] = { ...week.days[6]!, kcal: 2500 };
    render(card(async () => !!(await saveRecord(db, 'goals', week))));
    const button = await screen.findByRole('button', { name: /^Ziel auf/ });
    const target = Number(button.textContent.match(/[\d.]+/)![0].replace('.', ''));
    await act(async () => fireEvent.click(button));
    await waitFor(async () => {
      const [now] = await goals();
      expect(now!.micros).toEqual({ FIBT: 40 });
      expect(Math.abs(averageGoalDay(now!).kcal - target)).toBeLessThanOrEqual(5);
      expect(now!.days[6]!.kcal).toBeGreaterThan(now!.days[0]!.kcal);
    });
  });

  it('says what went into the need, never the value of the formula', async () => {
    render(card(async () => true));
    fireEvent.click(await screen.findByRole('button', { name: 'Berechnung' }));
    for (const name of ['Gegessen', 'Training', 'Vollständige Tage', 'Wiegungen', 'Seit'])
      expect(screen.getByText(name)).toBeTruthy();
    expect(screen.queryByText(/Formel|Startwert/)).toBeNull();
  });

  it('leads to the creatine phase that holds the suggestion back', async () => {
    const phase: WaterPhase = {
      kind: 'creatine_load',
      start: '2026-12-15',
      days: 7,
      bufferDays: 3,
      offsetKg: null,
    };
    const hold = { phase, settle: phaseSettle(phase, [phase], [], TODAY) };
    state = { ...MEASURED, hold, maySuggest: false, phases: [phase] };
    render(card(async () => true));
    const link = await screen.findByRole('link', { name: /Tag 4 von 7/ });
    expect(link.getAttribute('href')).toBe('/settings/creatine');
    fireEvent.click(screen.getByRole('button', { name: 'Berechnung' }));
    expect(within(document.body).getByText(/Wasser herausgerechnet/)).toBeTruthy();
  });
});
