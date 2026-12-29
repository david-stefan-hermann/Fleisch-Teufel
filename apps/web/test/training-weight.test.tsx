import { dayId, trainingKcal, uuidv7, type ExerciseEntry, type Intensity } from '@ft/shared';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { trainingParts } from '@/db/clipboard';
import { UserDb } from '@/db/dexie';
import { logTrainings, readTrainingWeight, saveTraining } from '@/db/entries';
import { saveRecord } from '@/db/write';
import { logCopiesWithUndo } from '@/features/diary/ExerciseCard';
import { SportPage } from '@/features/exercise/SportPage';
import { TrainingLogEditor } from '@/features/exercise/TrainingLogEditor';
import { TrainingSuggestions } from '@/features/exercise/TrainingSuggestions';

/*
 * Weight of the day (plan "trainingspaket-seite", F3): every write path computes a training's kcal
 * with the weight of the entry's day; editing recomputes only on a changed duration or intensity.
 */

vi.mock('@/app/session', () => ({ useDb: () => sessionDb }));
let params: { typeKey?: string; entryId?: string } = {};
let searchParams: Record<string, unknown> = {};
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children?: React.ReactNode }) => <a>{children}</a>,
  Navigate: () => null,
  useParams: () => params,
  useSearch: () => searchParams,
  useNavigate: () => vi.fn(),
  useRouter: () => ({ history: { length: 1, back: vi.fn(), go: vi.fn() } }),
  useBlocker: () => ({ status: 'idle' }),
  useRouterState: ({ select }: { select: (s: unknown) => unknown }) =>
    select({ location: { pathname: '/x', search: {}, state: {} } }),
}));
vi.mock('@/lib/logFlow', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/logFlow')>()),
  useReturnToDiary: () => async () => {},
}));
vi.mock('@/lib/notify', () => {
  const fn = Object.assign(() => 0, {
    success: () => 0,
    error: () => 0,
    undo: () => 0,
    dismiss: () => 0,
  });
  return { notify: fn, notifyCopied: () => 0, ACTION_MS: 10_000 };
});

let sessionDb: UserDb;
beforeEach(() => {
  sessionDb = new UserDb(`tw-${uuidv7()}`);
  params = {};
  searchParams = {};
});
afterEach(() => cleanup());

const DAY = '2026-11-05';
const RUN_MET = 9.8; // running, moderate
const weigh = (date: string, kg: number, deleted = false) =>
  saveRecord(sessionDb, 'weightEntries', { id: dayId.weight(date), date, kg, deleted });
const running = (weightKg: number, minutes = 30, kcal?: number, intensity: Intensity = 'moderate') => ({
  typeKey: 'running',
  name: 'Laufen / Joggen',
  minutes,
  intensity,
  met: RUN_MET,
  weightKg,
  kcal: kcal ?? trainingKcal(RUN_MET, weightKg, minutes),
  note: null,
});
const logOne = async (date: string, row: ReturnType<typeof running>) =>
  (await sessionDb.exerciseEntries.get((await logTrainings(sessionDb, date, [row]))[0]!))!;
const live = async (date: string) =>
  (await sessionDb.exerciseEntries.where('date').equals(date).sortBy('loggedAt')).filter((e) => !e.deleted);
const settle = () => act(async () => new Promise((r) => setTimeout(r, 50)));

describe('readTrainingWeight', () => {
  it('ignores a deleted weighing', async () => {
    await weigh('2026-11-01', 82);
    await weigh('2026-11-04', 99, true);
    expect(await readTrainingWeight(sessionDb, DAY)).toEqual({ kg: 82, standard: false });
  });

  it('reads inside a caller transaction that includes weightEntries', async () => {
    await weigh('2026-11-09', 79);
    const read = await sessionDb.transaction(
      'rw',
      [sessionDb.exerciseEntries, sessionDb.outbox, sessionDb.weightEntries],
      () => readTrainingWeight(sessionDb, DAY),
    );
    expect(read).toEqual({ kg: 79, standard: false });
  });

  it('gives the standard weight only without any weighing', async () => {
    expect(await readTrainingWeight(sessionDb, DAY)).toEqual({ kg: 75, standard: true });
  });
});

describe('logCopiesWithUndo (paste, "Wie gestern")', () => {
  it('stores the weight before the target day, not one after it; typed kcal stay', async () => {
    await weigh('2026-11-01', 82);
    await weigh('2026-11-09', 79);
    const source = [
      await logOne('2026-10-20', running(90)),
      await logOne('2026-10-20', running(90, 30, 500)),
    ];
    await logCopiesWithUndo(sessionDb, DAY, trainingParts(source), 'Trainings');
    const [computed, typed] = await live(DAY);
    expect(computed).toMatchObject({ weightKg: 82, kcal: trainingKcal(RUN_MET, 82, 30) });
    expect(typed).toMatchObject({ weightKg: 82, kcal: 500 });
  });
});

describe('SportPage logging (/sport/$typeKey)', () => {
  it('logs a past day with the weight before it', async () => {
    await weigh('2026-11-01', 82);
    await weigh('2026-11-09', 79);
    params = { typeKey: 'running' };
    searchParams = { date: DAY };
    render(<SportPage />);
    fireEvent.click(await screen.findByRole('button', { name: /^Eintragen/ }));
    await waitFor(async () => expect(await live(DAY)).toHaveLength(1));
    expect((await live(DAY))[0]).toMatchObject({ weightKg: 82, kcal: trainingKcal(RUN_MET, 82, 30) });
    expect(screen.queryByText('Standardgewicht')).toBeNull();
  });

  it('logs before the first weighing with that weighing; the standard weight only without any', async () => {
    await weigh('2026-11-09', 79);
    params = { typeKey: 'running' };
    searchParams = { date: DAY };
    render(<SportPage />);
    await screen.findByRole('button', { name: /^Eintragen/ });
    expect(screen.queryByText('Standardgewicht')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Eintragen/ }));
    await waitFor(async () => expect((await live(DAY))[0]?.weightKg).toBe(79));
  });
});

describe('SportPage editing (/exercise-entry/$entryId)', () => {
  const open = async (entry: ExerciseEntry) => {
    params = { entryId: entry.id };
    render(<SportPage />);
    await screen.findByRole('button', { name: 'Änderungen übernehmen' });
  };
  const apply = async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Änderungen übernehmen' }));
    await settle();
  };
  const setMinutes = (m: number) =>
    fireEvent.change(screen.getByLabelText('Dauer'), { target: { value: String(m) } });

  it('a note only change keeps the stored weight and kcal', async () => {
    const entry = await logOne(DAY, running(80));
    await weigh(DAY, 90); // logged on the day after the training
    await open(entry);
    fireEvent.change(screen.getByLabelText('Notiz (optional)'), { target: { value: 'Intervalle' } });
    await apply();
    expect(await sessionDb.exerciseEntries.get(entry.id)).toMatchObject({
      note: 'Intervalle',
      weightKg: 80,
      kcal: entry.kcal,
      met: RUN_MET,
    });
  });

  it('a changed duration computes with the weight of the entry day', async () => {
    const entry = await logOne(DAY, running(80));
    await weigh(DAY, 90);
    await open(entry);
    setMinutes(60);
    await apply();
    expect(await sessionDb.exerciseEntries.get(entry.id)).toMatchObject({
      minutes: 60,
      weightKg: 90,
      kcal: trainingKcal(RUN_MET, 90, 60),
    });
  });

  it('a changed intensity computes with the weight of the entry day and the new MET', async () => {
    const entry = await logOne(DAY, running(80));
    await weigh('2026-11-01', 85);
    await weigh('2026-11-09', 70);
    await open(entry);
    fireEvent.click(screen.getByRole('radio', { name: 'Intensiv' }));
    await apply();
    expect(await sessionDb.exerciseEntries.get(entry.id)).toMatchObject({
      intensity: 'vigorous',
      met: 11.8,
      weightKg: 85,
      kcal: trainingKcal(11.8, 85, 30),
    });
  });

  it('typed kcal stay when the duration changes', async () => {
    const entry = await logOne(DAY, running(80, 30, 500));
    await weigh(DAY, 90);
    await open(entry);
    setMinutes(45);
    await apply();
    expect(await sessionDb.exerciseEntries.get(entry.id)).toMatchObject({ minutes: 45, kcal: 500 });
  });

  it('before the first weighing a changed duration computes with that weighing, not 75 kg', async () => {
    const entry = await logOne('2026-11-01', running(75));
    await weigh(DAY, 82);
    await open(entry);
    setMinutes(40);
    await apply();
    expect(await sessionDb.exerciseEntries.get(entry.id)).toMatchObject({
      weightKg: 82,
      kcal: trainingKcal(RUN_MET, 82, 40),
    });
  });

  it('shows "Standardgewicht" for an edited entry only when no weight exists at all', async () => {
    const entry = await logOne(DAY, running(75));
    await open(entry);
    expect(screen.queryByText('Standardgewicht')).toBeNull();
    setMinutes(50);
    await waitFor(() => expect(screen.getByText('Standardgewicht')).toBeTruthy());
    cleanup();
    await weigh('2026-11-20', 81);
    await open(entry);
    setMinutes(50);
    await settle();
    expect(screen.queryByText('Standardgewicht')).toBeNull();
  });
});

describe('TrainingLogEditor (/trainings/$id?date)', () => {
  it('logs the saved training with the weight of the day', async () => {
    await weigh('2026-11-01', 82);
    await weigh('2026-11-09', 79);
    const id = await saveTraining(sessionDb, {
      name: 'Lauf',
      items: [
        { typeKey: 'running', typeName: 'Laufen / Joggen', minutes: 30, intensity: 'moderate', note: null },
      ],
    });
    const template = (await sessionDb.exerciseTemplates.get(id))!;
    render(<TrainingLogEditor template={template} date={DAY} />);
    fireEvent.click(await screen.findByRole('button', { name: /^Eintragen/ }));
    await waitFor(async () => expect(await live(DAY)).toHaveLength(1));
    expect((await live(DAY))[0]).toMatchObject({ weightKg: 82, kcal: trainingKcal(RUN_MET, 82, 30) });
  });
});

describe('TrainingSuggestions (chips "Zuletzt")', () => {
  it('logs a chip with the weight of the day', async () => {
    await logOne('2026-11-03', running(95));
    await weigh('2026-11-01', 82);
    await weigh('2026-11-09', 79);
    render(<TrainingSuggestions date={DAY} />);
    fireEvent.click(await screen.findByRole('button', { name: /eintragen$/ }));
    await waitFor(async () => expect(await live(DAY)).toHaveLength(1));
    expect((await live(DAY))[0]).toMatchObject({ weightKg: 82, kcal: trainingKcal(RUN_MET, 82, 30) });
  });
});
