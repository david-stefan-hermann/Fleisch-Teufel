import {
  averageGoalDay,
  dayId,
  goalForDate,
  kcalTarget,
  uuidv7,
  weeklyRateForGoal,
  type Goal,
} from '@ft/shared';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { undoChange } from '@/db/change';
import { UserDb } from '@/db/dexie';
import { saveSettings } from '@/db/settings';
import { saveRecord } from '@/db/write';
import { buildDeskData, daysOf } from '@/features/desktop/data/deskData';
import { chooseGoal } from '@/features/desktop/goals/chooseGoal';
import { goalEffects } from '@/features/desktop/goals/EffectCard';
import { ProfileNumber } from '@/features/desktop/goals/ProfileNumber';
import { simulate, type SimulationInput } from '@/features/desktop/goals/simulate';
import { GoalsPage } from '@/features/goals/GoalsPage';
import { today as todayOf } from '@/lib/day';
import { PageFrameContext } from '@/lib/pageFrame';
import { account, goalFrom, settingsOf, weighIn } from './desk-records';

/* The page "Bedarf und Ziele" of a computer. */

let db: UserDb;
vi.mock('@/app/session', () => ({ useDb: () => db }));
vi.mock('@/hooks/useSettingsForm', () => ({
  useSettingsForm: () => ({ blocker: { status: 'idle' }, close: () => {} }),
}));
vi.mock('@tanstack/react-router', async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({}),
  Link: ({ children }: { children: React.ReactNode }) => <a href="/">{children}</a>,
}));
beforeEach(() => {
  db = new UserDb(`t-${uuidv7()}`);
});
afterEach(cleanup);

const TODAY = '2026-12-06';
const strip = ({ updatedAt: _u, ...rest }: Goal) => rest;

describe('choosing a goal', () => {
  async function seed({ goals = true, weight = true } = {}) {
    const { id: _id, updatedAt: _u, deleted: _d, look: _l, ...profile } = settingsOf();
    await saveSettings(db, profile);
    if (weight) await saveRecord(db, 'weightEntries', weighIn('2026-12-01', 90));
    if (goals) {
      const old = goalFrom('2026-11-01', 2000, { FIBT: 35 });
      // Sunday 700 kcal more, 2.100 on average.
      old.days[6] = { ...old.days[6]!, kcal: 2700 };
      await saveRecord(db, 'goals', old);
    }
  }
  const choose = (expenditureKcal: number | null, goalKind: Parameters<typeof chooseGoal>[1]['goalKind']) =>
    chooseGoal(db, { goalKind, today: TODAY, expenditureKcal });

  it('sets kind, rate and calories from today on, one undo takes all back', async () => {
    await seed();
    const before = await db.settings.get('profile');
    const { change, kcal } = await choose(2600, 'gain_beginner');
    const rate = weeklyRateForGoal('gain_beginner', 90);
    expect(kcal).toBe(kcalTarget(2600, rate, { sex: 'male' }).kcal);
    expect(await db.settings.get('profile')).toMatchObject({ goalKind: 'gain_beginner', weeklyRateKg: rate });
    const goals = await db.goals.toArray();
    expect(goals.map((g) => g.validFrom).sort()).toEqual(['2026-11-01', TODAY]);
    const now = goalForDate(goals, TODAY)!;
    // The weekdays keep their pattern (each rounded to 10), the nutrient targets stay.
    expect(Math.abs(averageGoalDay(now).kcal - kcal!)).toBeLessThanOrEqual(5);
    expect(now.days[6]!.kcal).toBeGreaterThan(now.days[0]!.kcal);
    expect(now.micros).toEqual({ FIBT: 35 });
    expect(goalForDate(goals, '2026-12-05')!.validFrom).toBe('2026-11-01');

    expect(await undoChange(db, change)).toBe(true);
    expect(await db.settings.get('profile')).toMatchObject({
      goalKind: before!.goalKind,
      weeklyRateKg: before!.weeklyRateKg,
    });
    expect((await db.goals.toArray()).filter((g) => !g.deleted)).toHaveLength(1);
  });

  it('another direction starts the way to the target weight anew, the same one and the undo do not', async () => {
    await seed();
    await saveSettings(db, { goalKind: 'lose', goalSince: null });
    const since = async () => (await db.settings.get('profile'))!.goalSince;
    await choose(2600, 'lose');
    expect(await since()).toBeNull();
    const { change } = await choose(2600, 'gain_beginner');
    expect(await since()).toBe(TODAY);
    expect(await undoChange(db, change)).toBe(true);
    expect(await since()).toBeNull();
    await saveSettings(db, { goalKind: 'gain_beginner', goalSince: '2026-11-01' });
    await choose(2600, 'gain_advanced');
    expect(await since()).toBe('2026-11-01');
  });

  it('a goal of today comes back as it was, a newer one stays', async () => {
    await seed();
    const own = await saveRecord(db, 'goals', goalFrom(TODAY, 2345));
    const first = await choose(2600, 'maintain');
    expect(await undoChange(db, first.change)).toBe(true);
    expect(strip((await db.goals.get(dayId.goal(TODAY)))!)).toEqual(strip(own));
    const second = await choose(2600, 'maintain');
    await saveRecord(db, 'goals', goalFrom(TODAY, 1999));
    expect(await undoChange(db, second.change)).toBe(false);
    expect((await db.settings.get('profile'))!.goalKind).toBe('maintain');
  });

  it('keeps the limits: a deficit of at most a quarter', async () => {
    await seed();
    await saveRecord(db, 'weightEntries', weighIn('2026-12-05', 96));
    expect((await choose(1900, 'lose')).kcal).toBe(1500);
  });

  it('without a measured expenditure the onboarding calculation, without goals or a weight the kind alone', async () => {
    await seed();
    expect((await choose(null, 'maintain')).kcal).toBeGreaterThan(1500);
    db = new UserDb(`t-${uuidv7()}`);
    await seed({ goals: false });
    expect((await choose(2600, 'maintain')).kcal).toBeNull();
    expect(await db.goals.count()).toBe(0);
    expect(await db.settings.get('profile')).toMatchObject({ goalKind: 'maintain', weeklyRateKg: 0 });
    db = new UserDb(`t-${uuidv7()}`);
    await seed({ weight: false });
    expect((await choose(2600, 'gain_advanced')).kcal).toBeNull();
    expect((await db.settings.get('profile'))!.goalKind).toBe('gain_advanced');
  });
});

describe('the simulation', () => {
  const input: SimulationInput = {
    today: TODAY,
    kg: 90,
    way: -1,
    rate: 0.5,
    need: { kcal: 2600, uncertaintyKcal: 100 },
    currentKcal: 2300,
    targetKg: 85,
    sex: 'male',
    bmi: 27,
  };
  it('goes to the target weight and stays there', () => {
    const s = simulate(input);
    expect(s).toMatchObject({ kcal: 2050, clamped: null, reached: '2027-02-14' });
    expect(s.span!.from < s.reached! && s.reached! < s.span!.to!).toBe(true);
    expect(s.course.get(TODAY)).toBe(90);
    expect(s.course.get(s.end)).toBe(85);
    expect(s.currentCourse!.get(s.end)!).toBeGreaterThan(85);
  });
  it('a limit slows it down', () => {
    const s = simulate({ ...input, rate: 1.5 });
    expect(s).toMatchObject({ kcal: 1950, clamped: 'deficit' });
    expect(s.reached! > '2027-01-15').toBe(true);
  });
  it('holding, a target in the other direction and none: never reached', () => {
    for (const p of [{ rate: 0 }, { targetKg: 95 }, { targetKg: null }])
      expect(simulate({ ...input, ...p })).toMatchObject({ reached: null, span: null });
    expect(simulate({ ...input, currentKcal: null }).currentCourse).toBeNull();
  });
  it('gaining goes up', () => {
    const s = simulate({ ...input, way: 1, rate: 0.25, targetKg: 92 });
    expect(s.kcal).toBeGreaterThan(2600);
    expect(s.course.get(s.end)).toBe(92);
  });
});

it('the effect of a goal is that of the days it applied', () => {
  const a = account('2026-09-01', TODAY);
  const desk = buildDeskData({
    today: TODAY,
    now: Date.now(),
    settings: a.settings,
    goals: [...a.goals, goalFrom(TODAY, 1900)],
    weights: a.weights,
    days: daysOf({ entries: a.entries, exercises: a.exercises, meals: a.meals, notes: a.notes }),
    model: { days: [], weights: [], phases: [], models: null },
    savedMeals: new Map(),
  });
  const list = goalEffects(desk);
  expect(list.map((r) => r.goal.validFrom)).toEqual([TODAY, '2026-11-16', '2026-09-01']);
  const stats = desk.statsIn('2026-11-16', '2026-12-05');
  expect(list[1]).toMatchObject({ eaten: stats.avg.kcal, kg: stats.weightTrendKg });
  expect(list[2]!.eaten).not.toBeNull();
});

describe('a figure of the profile', () => {
  const field = () => screen.getByLabelText<HTMLInputElement>('Größe');
  const limits = { min: 50, max: 272 };
  const view = (stored: number | null, onSave: (v: number | null) => Promise<boolean>) => (
    <ProfileNumber label="Größe" unit="cm" integer stored={stored} limits={limits} onSave={onSave} />
  );
  const type = (value: string) => fireEvent.change(field(), { target: { value } });

  it('is saved when the field is left or the page goes, once, never out of range or after Esc', async () => {
    const save = vi.fn(() => Promise.resolve(true));
    const { rerender, unmount } = render(view(180, save));
    type('18');
    fireEvent.blur(field());
    expect(save).not.toHaveBeenCalled();
    type('182');
    expect(save).not.toHaveBeenCalled();
    fireEvent.keyDown(field(), { key: 'Enter' });
    fireEvent.blur(field());
    expect(save).toHaveBeenCalledExactlyOnceWith(182);
    rerender(view(182, save));
    // Taken back in the toast: the field follows.
    rerender(view(180, save));
    expect(field().value).toBe('180');
    type('190');
    fireEvent.keyDown(field(), { key: 'Escape' });
    fireEvent.blur(field());
    expect(field().value).toBe('180');
    type('185');
    unmount();
    expect(save.mock.calls).toEqual([[182], [185]]);
  });
  it('keeps what is typed while another device changes it, and shows the stored value after a failure', async () => {
    const save = vi.fn(() => Promise.resolve(false));
    const { rerender } = render(view(180, save));
    type('17');
    rerender(view(181, save));
    expect(field().value).toBe('17');
    type('175');
    await act(async () => fireEvent.blur(field()));
    expect(save).toHaveBeenCalledWith(175);
    expect(field().value).toBe('181');
  });
});

describe('the goals form in a card', () => {
  const kcal = () => screen.getByLabelText<HTMLInputElement>('Kalorien').value;
  const saves = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Speichern' });
  const show = async () => {
    const now = todayOf();
    await saveRecord(db, 'goals', goalFrom(now, 2000));
    render(
      <PageFrameContext
        value={(p) => (
          <>
            {p.children}
            {p.footer}
          </>
        )}
      >
        <GoalsPage />
      </PageFrameContext>,
    );
    await waitFor(() => expect(kcal()).toBe('2000'));
    return (value: number) => act(() => saveRecord(db, 'goals', goalFrom(now, value)));
  };
  it('follows what is written beside it while nothing is unsaved', async () => {
    const write = await show();
    expect(screen.queryByText('Verlauf')).toBeNull();
    // Beside the card "Körper und Ziel" has them.
    expect(screen.queryByRole('radiogroup', { name: 'Ziel' })).toBeNull();
    expect(screen.queryByRole('radiogroup', { name: 'Aktivität im Alltag' })).toBeNull();
    expect(screen.queryByLabelText('Zielgewicht')).toBeNull();
    await write(2150);
    await waitFor(() => expect(kcal()).toBe('2150'));
    expect(saves().disabled).toBe(true);
  });
  it('keeps what was typed', async () => {
    const write = await show();
    fireEvent.change(screen.getByLabelText('Kalorien'), { target: { value: '1800' } });
    await write(2150);
    await new Promise((r) => setTimeout(r, 50));
    expect(kcal()).toBe('1800');
    expect(saves().disabled).toBe(false);
  });
});
