import {
  dayId,
  earlierWeights,
  stableStringify,
  stepsValues,
  SYNC_SCHEMAS,
  trainingKcal,
  uuidv7,
  type WeightEntry,
} from '@ft/shared';
import {
  createBrowserHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
  type RouterHistory,
} from '@tanstack/react-router';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserDb } from '@/db/dexie';
import { prepareMealTarget } from '@/db/diaryMeals';
import { addDraftPhotos } from '@/db/draftPhotos';
import { logFoodEntry, logItems, logQuickEntry, logTrainings } from '@/db/entries';
import {
  draftFromEntries,
  groupDraftPhotosKey,
  groupEntries,
  readGroupDraft,
  writeGroupDraft,
} from '@/db/groupDraft';
import { saveSettings } from '@/db/settings';
import {
  draftFromTrainingEntries,
  readTrainingGroupDraft,
  trainingGroupDraftPhotosKey,
  trainingGroupEntries,
  writeTrainingGroupDraft,
} from '@/db/trainingGroupDraft';
import { patchRecord, saveRecord } from '@/db/write';
import { DiaryGroupPage } from '@/features/diary/DiaryGroupPage';
import { DiaryTrainingPage } from '@/features/diary/DiaryTrainingPage';
import { SportPage } from '@/features/exercise/SportPage';
import { FoodLogPage } from '@/features/foods/FoodLogPage';
import { QuickAddPage } from '@/features/foods/QuickAddPage';
import { GoalsPage } from '@/features/goals/GoalsPage';
import { OnboardingPage } from '@/features/goals/OnboardingPage';
import { CreatinePage } from '@/features/more/CreatinePage';
import { ProfilePage } from '@/features/more/ProfilePage';
import { ExpenditureCard } from '@/features/progress/ExpenditureCard';
import { StepsPage } from '@/features/steps/StepsPage';
import { useGoals, useSettings } from '@/hooks/data';
import { today } from '@/lib/day';

/**
 * Every page that writes over stored values says "… geändert" with "Rückgängig" (`lib/notifyChanged.ts`), which
 * puts back every record of the save exactly (`undoChange`), and leaves a newer change alone and says so.
 */

vi.mock('@/app/session', () => ({
  useDb: () => db,
  useSession: () => ({ db, sync }),
  useSessionContext: () => ({ serverInfo: null }),
}));
vi.mock('@/hooks/useExpenditure', () => ({
  useExpenditure: () => ({
    estimate: {
      kcal: 2600,
      uncertaintyKcal: 100,
      intakeAvg: 2400,
      exerciseAvg: 0,
      weeklyTrendKg: -0.2,
      days: 28,
      weighIns: 20,
      from: '2026-11-01',
    },
    hold: null,
    excluded: [],
    asOf: '2026-12-01',
  }),
}));
const toasts = vi.hoisted(() => ({
  undo: [] as { message: string; onUndo: () => void }[],
  notes: [] as string[],
  success: [] as string[],
  errors: [] as string[],
}));
vi.mock('@/lib/notify', () => {
  const fn = Object.assign((message: string) => toasts.notes.push(message), {
    success: (message: string) => toasts.success.push(message),
    error: (message: string) => toasts.errors.push(message),
    undo: (message: string, onUndo: () => void) => toasts.undo.push({ message, onUndo }),
    dismiss: () => {},
  });
  return { notify: fn, notifyCopied: () => 0, ACTION_MS: 10_000 };
});

const sync = { getState: () => syncState, subscribe: () => () => {} };
const syncState = { status: 'idle', pending: 0 };

const DAY = '2026-12-18';
let db: UserDb;
let history: RouterHistory;

function Expenditure() {
  const goals = useGoals();
  const settings = useSettings();
  return goals && settings ? (
    <ExpenditureCard today={today()} goals={goals} settings={settings} weightKg={80} />
  ) : null;
}

function makeRouter() {
  const root = createRootRoute({ component: Outlet });
  const authed = createRoute({ getParentRoute: () => root, id: 'authed', component: Outlet });
  const page = (path: string, component: () => React.ReactNode) =>
    createRoute({ getParentRoute: () => authed, path, component });
  return createRouter({
    history,
    routeTree: root.addChildren([
      authed.addChildren([
        page('/', () => <p>Tagebuch</p>),
        page('/more', () => <p>Mehr</p>),
        page('/entry/$entryId', FoodLogPage),
        page('/quick-add', QuickAddPage),
        page('/exercise-entry/$entryId', SportPage),
        page('/steps/$date', StepsPage),
        page('/diary-group/$groupId', DiaryGroupPage),
        page('/diary-training/$groupId', DiaryTrainingPage),
        page('/goals', GoalsPage),
        page('/onboarding', OnboardingPage),
        page('/settings/profile', ProfilePage),
        page('/creatine', CreatinePage),
        page('/expenditure', Expenditure),
      ]),
    ]),
  });
}

const food = (name: string) => ({
  foodId: null,
  source: 'custom' as const,
  name,
  brand: null,
  grams: 60,
  portionLabel: '1 g',
  portionGrams: 1,
  quantity: 60,
  per100: { ENERCC: 400 },
  nutrients: { ENERCC: 240 },
});
const training = (typeKey: string, name: string) => ({
  typeKey,
  name,
  minutes: 30,
  intensity: 'moderate' as const,
  met: 8,
  weightKg: 80,
  kcal: trainingKcal(8, 80, 30),
  note: null,
});
const photo = (byte: number) => ({
  arrayBuffer: () => Promise.resolve(new Uint8Array([byte]).buffer),
  type: 'image/jpeg',
});
const target = (kcal: number) => ({ kcal, proteinG: 150, carbsG: 200, fatG: 60 });
const STEPS_KCAL = stepsValues({ steps: 8000, distanceM: 6000, weightKg: 80 }).kcal;

const ids = { entry: '', quick: '', training: '', group: '', groupEntry: '', package: '', packageEntry: '' };
beforeEach(async () => {
  db = new UserDb(`edit-undo-${uuidv7()}`);
  window.scrollTo = vi.fn() as typeof window.scrollTo;
  sessionStorage.clear();
  for (const list of Object.values(toasts)) list.length = 0;
  const at = (h: string) => Date.parse(`${DAY}T${h}:00:00`);
  const breakfast = await prepareMealTarget(db, { date: DAY, meal: 0, dm: 'new' }, at('08'));
  ids.entry = await logFoodEntry(
    db,
    { ...food('Riegel'), meal: 0, mealId: null, aiAnalysisId: null },
    DAY,
    breakfast,
  );
  ids.quick = await logQuickEntry(
    db,
    DAY,
    { meal: 0, text: 'Kaffee', kcal: 40, proteinG: null, carbsG: null, fatG: null },
    breakfast,
  );
  [ids.groupEntry] = (await logItems(db, [food('Reis'), food('Linsen')], breakfast, {
    groupName: 'Bowl',
  })) as [string];
  ids.group = (await db.foodEntries.get(ids.groupEntry))!.groupId!;
  [ids.training] = (await logTrainings(db, DAY, [training('running', 'Laufen')])) as [string];
  [ids.packageEntry] = (await logTrainings(db, DAY, [
    { ...training('strength', 'Krafttraining'), group: 'p' },
    { ...training('running', 'Laufen'), group: 'p' },
  ])) as [string];
  ids.package = (await db.exerciseEntries.get(ids.packageEntry))!.groupId!;
  await saveRecord(db, 'exerciseEntries', {
    ...(await db.exerciseEntries.get(ids.training))!,
    id: dayId.steps(DAY),
    typeKey: 'steps',
    name: 'Schritte',
    steps: 8000,
    ...stepsValues({ steps: 8000, distanceM: 6000, weightKg: 80 }),
    weightKg: 80,
  });
  await saveRecord(db, 'weightEntries', { id: dayId.weight(today()), date: today(), kg: 80 });
  await saveRecord(db, 'goals', {
    id: dayId.goal(today()),
    validFrom: today(),
    days: Array.from({ length: 7 }, () => target(2000)),
    micros: {},
  });
  await saveSettings(db, {
    sex: 'male',
    birthDate: '1990-01-01',
    heightCm: 180,
    goalKind: 'maintain',
    weeklyRateKg: 0,
    onboardedAt: 1,
    waterPhases: [{ kind: 'creatine_load', start: '2026-08-01', days: 7, bufferDays: 3, offsetKg: 1 }],
  });
});
afterEach(() => {
  cleanup();
  history.destroy();
});

async function open(href: string) {
  window.history.replaceState(null, '', '/');
  history = createBrowserHistory();
  const router = makeRouter();
  render(<RouterProvider router={router as never} />);
  await screen.findByText('Tagebuch');
  await act(async () => router.history.push(href));
}
const type = async (label: string, value: string) => {
  const field = await screen.findByLabelText(label);
  fireEvent.change(field, { target: { value } });
  fireEvent.blur(field);
};
const press = async (name: string | RegExp) => {
  const button = await screen.findByRole<HTMLButtonElement>('button', { name });
  await waitFor(() => expect(button.disabled).toBe(false));
  await act(async () => fireEvent.click(button));
};

/** A weight without the note of an undone value (`historyUndone`), which nobody sees. */
const seen = (r: object) => 'kg' in r && { history: earlierWeights(r as WeightEntry) };

/** Every synced record without its version; a record that did not exist and a tombstone read the same. */
async function content() {
  const all: Record<string, unknown> = {};
  for (const table of Object.keys(SYNC_SCHEMAS) as (keyof typeof SYNC_SCHEMAS)[])
    for (const r of await db.syncTable(table).toArray())
      if (!r.deleted)
        all[`${table}:${r.id}`] = JSON.parse(stableStringify({ ...r, updatedAt: 0, ...seen(r) }));
  return all;
}

interface Twin {
  href: () => string;
  /** Changes the page (or its draft before it opens) and saves. */
  prepare?: () => Promise<void>;
  save: () => Promise<void>;
  message: string;
  /** What the toast calls it when a newer change stays. */
  what: string;
  /** Another device changes something of the same record. */
  newer: () => Promise<unknown>;
}

const twins: Record<string, Twin> = {
  '/entry': {
    href: () => `/entry/${ids.entry}`,
    save: async () => {
      await type('Menge', '80');
      await press('Änderungen übernehmen');
    },
    message: '„Riegel“ geändert',
    what: '„Riegel“',
    newer: () => patchRecord(db, 'foodEntries', ids.entry, { note: 'neu' }),
  },
  '/quick-add': {
    href: () => `/quick-add?entryId=${ids.quick}`,
    save: async () => {
      await type('Kalorien', '55');
      await press('Änderungen übernehmen');
    },
    message: '„Kaffee“ geändert',
    what: '„Kaffee“',
    newer: () => patchRecord(db, 'foodEntries', ids.quick, { quantity: 1 }),
  },
  '/exercise-entry': {
    href: () => `/exercise-entry/${ids.training}`,
    save: async () => {
      await type('Dauer', '45');
      await press('Änderungen übernehmen');
    },
    message: '„Laufen“ geändert',
    what: '„Laufen“',
    newer: () => patchRecord(db, 'exerciseEntries', ids.training, { minutes: 50 }),
  },
  '/steps': {
    href: () => `/steps/${DAY}`,
    save: async () => {
      await type('Verbrauch', '333');
      await press('Änderungen übernehmen');
    },
    message: `Schritte von ${STEPS_KCAL} auf 333\u00a0kcal geändert`,
    what: 'Schritte',
    newer: () => patchRecord(db, 'exerciseEntries', dayId.steps(DAY), { steps: 9000 }),
  },
  '/diary-group: an ingredient out, one in, another amount, a photo, a name': {
    href: () => `/diary-group/${ids.group}?date=${DAY}`,
    prepare: async () => {
      const draft = draftFromEntries(await groupEntries(db, ids.group, DAY), 'Bowl');
      await writeGroupDraft(db, {
        ...draft,
        name: 'Große Bowl',
        items: [
          { ...draft.items[0]!, quantity: 90, grams: 90 },
          { ...food('Feta'), entryId: null },
        ],
      });
      await addDraftPhotos(db, groupDraftPhotosKey(ids.group), [photo(1) as unknown as Blob]);
    },
    save: async () => {
      await press('Änderungen übernehmen');
      await waitFor(async () => expect(await readGroupDraft(db, ids.group)).toBeNull());
    },
    message: '„Große Bowl“ geändert',
    what: '„Große Bowl“',
    newer: () => patchRecord(db, 'foodEntries', ids.groupEntry, { quantity: 70 }),
  },
  '/diary-training: an activity out, one in, another duration, a photo, a name': {
    href: () => `/diary-training/${ids.package}?date=${DAY}`,
    prepare: async () => {
      const draft = draftFromTrainingEntries(await trainingGroupEntries(db, ids.package, DAY));
      await writeTrainingGroupDraft(db, {
        ...draft,
        name: 'Gym',
        items: [
          { ...draft.items[0]!, minutes: 60 },
          { ...draft.items[1]!, entryId: null, stored: null, typeKey: 'cycling', name: 'Radfahren' },
        ],
      });
      await addDraftPhotos(db, trainingGroupDraftPhotosKey(ids.package), [photo(1) as unknown as Blob]);
    },
    save: async () => {
      await press('Änderungen übernehmen');
      await waitFor(async () => expect(await readTrainingGroupDraft(db, ids.package)).toBeNull());
    },
    message: '„Gym“ geändert',
    what: '„Gym“',
    newer: () => patchRecord(db, 'exerciseEntries', ids.packageEntry, { minutes: 70 }),
  },
  '/goals: saved a second time on one day': {
    href: () => '/goals',
    save: async () => {
      await type('Kalorien', '2222');
      await press('Speichern');
    },
    message: 'Ziele geändert, gelten ab heute',
    what: 'Ziele',
    newer: () => patchRecord(db, 'goals', dayId.goal(today()), { micros: { FIBT: 30 } }),
  },
  'the target of the expenditure card': {
    href: () => '/expenditure',
    save: () => press(/^Ziel auf .* kcal setzen$/),
    message: 'Ziel ab heute von 2.000 auf 2.600\u00a0kcal geändert',
    what: 'Ziel',
    newer: () => patchRecord(db, 'goals', dayId.goal(today()), { micros: { FIBT: 30 } }),
  },
  '/onboarding: run again, with another weight': {
    href: () => '/onboarding',
    save: async () => {
      await type('Aktuelles Gewicht', '79');
      for (let i = 0; i < 3; i++) await press('Weiter');
      await press('Ziele speichern');
    },
    message: 'Ziele und Gewicht geändert',
    what: 'Ziele',
    newer: () => patchRecord(db, 'weightEntries', dayId.weight(today()), { kg: 78 }),
  },
  '/settings/profile': {
    href: () => '/settings/profile',
    save: async () => {
      await type('Größe', '182');
      await press('Speichern');
    },
    message: 'Profil geändert',
    what: 'Profil',
    newer: () => saveSettings(db, { heightCm: 183 }),
  },
  '/creatine: a phase with another start': {
    href: () => '/creatine',
    save: async () => {
      await press(/^Ladephase/);
      const dialog = await screen.findByRole('dialog');
      fireEvent.change(within(dialog).getByLabelText('Beginn'), { target: { value: '2026-08-03' } });
      await act(async () =>
        fireEvent.click(within(dialog).getByRole('button', { name: 'Änderungen übernehmen' })),
      );
    },
    message: 'Kreatin-Phase geändert',
    what: 'Kreatin-Phase',
    newer: () =>
      saveSettings(db, {
        waterPhases: [{ kind: 'creatine_load', start: '2026-08-03', days: 9, bufferDays: 3, offsetKg: 1 }],
      }),
  },
};

describe.each(Object.entries(twins))('%s', (_name, t) => {
  async function change() {
    await t.prepare?.();
    const before = await content();
    await open(t.href());
    await t.save();
    await waitFor(() => expect(toasts.undo.map((u) => u.message)).toEqual([t.message]));
    expect(toasts.success).toEqual([]);
    expect(await content()).not.toEqual(before);
    return before;
  }

  it('"Rückgängig" puts back everything the save wrote', async () => {
    const before = await change();
    const versions = new Map((await db.outbox.toArray()).map((o) => [o.key, o.updatedAt]));
    toasts.undo[0]!.onUndo();
    await waitFor(async () => expect(await content()).toEqual(before));
    expect(toasts.notes).toEqual([]);
    // Under newer versions, queued for the other devices.
    const later = (await db.outbox.toArray()).filter((o) => o.updatedAt > (versions.get(o.key) ?? 0));
    expect(later.length).toBeGreaterThan(0);
  });

  it('leaves a newer change alone and says so', async () => {
    await change();
    await t.newer();
    const now = await content();
    toasts.undo[0]!.onUndo();
    await waitFor(() => expect(toasts.notes).toEqual([`${t.what} inzwischen neu geändert`]));
    expect(await content()).toEqual(now);
  });
});

describe('settings', () => {
  it.each([
    '/settings/profile',
    '/creatine: a phase with another start',
    '/onboarding: run again, with another weight',
  ])('%s: what another device changed meanwhile in other fields stays', async (name) => {
    const t = twins[name]!;
    await open(t.href());
    await t.save();
    await waitFor(() => expect(toasts.undo).toHaveLength(1));
    await saveSettings(db, { dayStartHour: 3 });
    toasts.undo[0]!.onUndo();
    await waitFor(async () =>
      expect(await db.settings.get('profile')).toMatchObject({
        dayStartHour: 3,
        heightCm: 180,
        goalKind: 'maintain',
        waterPhases: [{ start: '2026-08-01' }],
      }),
    );
    expect(toasts.notes).toEqual([]);
  });

  it('a creatine phase entered meanwhile stays', async () => {
    const t = twins['/creatine: a phase with another start']!;
    await open(t.href());
    await t.save();
    await waitFor(() => expect(toasts.undo).toHaveLength(1));
    const other = {
      kind: 'creatine_load' as const,
      start: '2026-10-01',
      days: 7,
      bufferDays: 3,
      offsetKg: 1,
    };
    const { waterPhases } = (await db.settings.get('profile'))!;
    await saveSettings(db, { waterPhases: [...waterPhases!, other] });
    toasts.undo[0]!.onUndo();
    await waitFor(async () =>
      expect((await db.settings.get('profile'))!.waterPhases!.map((p) => p.start)).toEqual([
        '2026-08-01',
        '2026-10-01',
      ]),
    );
  });

  it('the first goals replace nothing: a success toast', async () => {
    await db.goals.clear();
    await open('/goals');
    await type('Kalorien', '2222');
    await press('Speichern');
    await waitFor(() => expect(toasts.success).toEqual(['Ziele gespeichert, gelten ab heute']));
    expect(toasts.undo).toEqual([]);
  });
});
