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
import { useLiveQuery } from 'dexie-react-hooks';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserDb, type AiQueueItem } from '@/db/dexie';
import { prepareMealTarget } from '@/db/diaryMeals';
import { addDraftPhotos } from '@/db/draftPhotos';
import { logFoodEntry, logItems, logQuickEntry, logTrainings, saveTraining } from '@/db/entries';
import {
  draftFromEntries,
  groupDraftPhotosKey,
  groupEntries,
  readGroupDraft,
  writeGroupDraft,
} from '@/db/groupDraft';
import {
  draftFromMeal,
  readMealDraft,
  setMealDraftPhoto,
  startNewMeal,
  writeMealDraft,
} from '@/db/mealDraft';
import { saveUserPortion } from '@/db/portions';
import { saveSettings } from '@/db/settings';
import { draftFromTraining, writeTrainingDraft } from '@/db/trainingDraft';
import {
  draftFromTrainingEntries,
  readTrainingGroupDraft,
  trainingGroupDraftPhotosKey,
  trainingGroupEntries,
  writeTrainingGroupDraft,
} from '@/db/trainingGroupDraft';
import { deleteRecord, patchRecord, saveRecord } from '@/db/write';
import { DiaryGroupPage } from '@/features/diary/DiaryGroupPage';
import { DiaryTrainingPage } from '@/features/diary/DiaryTrainingPage';
import { ResultEditor } from '@/features/ai/ReviewStep';
import { SportPage } from '@/features/exercise/SportPage';
import { FoodLogPage } from '@/features/foods/FoodLogPage';
import { QuickAddPage } from '@/features/foods/QuickAddPage';
import { GoalsPage } from '@/features/goals/GoalsPage';
import { OnboardingPage } from '@/features/goals/OnboardingPage';
import { CustomSportsPage } from '@/features/exercise/CustomSportsPage';
import { TrainingEditorPage } from '@/features/exercise/TrainingEditorPage';
import { CustomFoodPage } from '@/features/foods/CustomFoodPage';
import { MealPage } from '@/features/meals/MealPage';
import { CreatinePage } from '@/features/more/CreatinePage';
import { DayStartPage } from '@/features/more/DayStartPage';
import { ProfilePage } from '@/features/more/ProfilePage';
import { ExpenditureCard } from '@/features/progress/ExpenditureCard';
import { StepsPage } from '@/features/steps/StepsPage';
import { useGoals, useSettings } from '@/hooks/data';
import { today } from '@/lib/day';
import { headItem } from './headMenu';
import { renameTo } from './rename';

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
      startKcal: 2500,
    },
    from: '2026-11-01',
    completeDays: 28,
    weighIns: 20,
    hold: null,
    maySuggest: true,
    phases: [],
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

function Review() {
  const item = useLiveQuery(() => db.aiQueue.toCollection().first());
  return item ? <ResultEditor item={item} busy={false} onClose={() => {}} /> : null;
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
        page('/meals', () => <p>Meals</p>),
        page('/meals/$mealId', MealPage),
        page('/trainings', () => <p>Trainings</p>),
        page('/trainings/$templateId', TrainingEditorPage),
        page('/custom-foods', () => <p>Lebensmittel</p>),
        page('/custom-food/$id', CustomFoodPage),
        page('/custom-sports', CustomSportsPage),
        page('/sport/$typeKey', SportPage),
        page('/review', Review),
        page('/settings/day-start', DayStartPage),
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

const ids = {
  entry: '',
  quick: '',
  training: '',
  group: '',
  groupEntry: '',
  package: '',
  packageEntry: '',
  // Logged from the things kept for reuse.
  bowl: '',
  bowlEntry: '',
  gym: '',
  gymEntry: '',
};
/** The things kept for reuse; `bowl` and `gym` are also logged on the day. */
const kept = { meal: 'bowl', training: 'gym', food: 'quark', sport: 'sup' };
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
  // jsdom has no object URLs.
  URL.createObjectURL = vi.fn(() => 'blob:test');
  URL.revokeObjectURL = vi.fn();
  await db.photos.put({
    id: 'old-photo',
    bytes: new Uint8Array([9]).buffer,
    type: 'image/jpeg',
    uploaded: 1,
    createdAt: 1,
  });
  await saveRecord(db, 'meals', {
    id: kept.meal,
    name: 'Montagsbowl',
    items: [food('Reis'), food('Linsen')],
    photoId: 'old-photo',
    cookedGrams: 110,
  });
  [ids.bowlEntry] = (await logItems(db, [food('Reis'), food('Linsen')], breakfast, {
    mealId: kept.meal,
  })) as [string];
  ids.bowl = (await db.foodEntries.get(ids.bowlEntry))!.groupId!;
  await saveTraining(
    db,
    {
      name: 'Beintag',
      items: [
        { typeKey: 'strength', typeName: 'Krafttraining', minutes: 45, intensity: 'moderate', note: null },
        { typeKey: 'running', typeName: 'Laufen', minutes: 20, intensity: 'light', note: null },
      ],
      photoId: 'old-photo',
    },
    kept.training,
  );
  [ids.gymEntry] = (await logTrainings(db, DAY, [
    { ...training('strength', 'Krafttraining'), group: 'q', templateId: kept.training },
    { ...training('running', 'Laufen'), group: 'q', templateId: kept.training },
  ])) as [string];
  ids.gym = (await db.exerciseEntries.get(ids.gymEntry))!.groupId!;
  await saveRecord(db, 'customFoods', {
    id: kept.food,
    name: 'Magerquark',
    brand: null,
    barcode: null,
    unit: 'g',
    nutrients: { ENERCC: 67 },
    portions: [{ label: 'Becher', grams: 250 }],
  });
  await saveUserPortion(db, kept.food, { label: 'Löffel', grams: 20 });
  await saveRecord(db, 'exerciseTypes', { id: kept.sport, name: 'Paddeln', met: 6 });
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
const choose = async (name: RegExp) => {
  const radio = await screen.findByRole('radio', { name });
  await act(async () => fireEvent.click(radio));
};
const press = async (name: string | RegExp) => {
  const button = await screen.findByRole<HTMLButtonElement>('button', { name });
  await waitFor(() => expect(button.disabled).toBe(false));
  await act(async () => fireEvent.click(button));
};

const pickHeadItem = async (name: string) => {
  const item = await headItem(name);
  await act(async () => fireEvent.click(item));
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

/** A finished analysis with one ingredient whose review was saved as this meal. */
function reviewOf(savedMealId: string): AiQueueItem {
  const nudeln = {
    id: 'bls:N',
    source: 'bls' as const,
    sourceId: 'bls:N',
    name: 'Nudeln gekocht',
    nameEn: null,
    brand: null,
    group: null,
    unit: 'g' as const,
    nutrients: { ENERCC: 150 },
    portions: [],
  };
  const row = { name: 'Nudeln', grams: 200, confidence: 'high' as const };
  return {
    createdAt: 1,
    date: DAY,
    meal: 0,
    text: '',
    status: 'done',
    result: {
      analysisId: 'a1',
      dishName: 'Nudeln',
      items: [
        {
          ...row,
          preparation: null,
          packaged: false,
          searchTerms: [],
          candidates: [{ food: nudeln, score: 1 }],
        },
      ],
      notes: null,
      model: 'claude-opus-5-5',
      usage: { inputTokens: 1, outputTokens: 1, costUsd: 0 },
    },
    draft: {
      meal: 0,
      mealName: 'Nudeln',
      savedMealId,
      rows: [{ ...row, key: 'ai-0', candidates: [nudeln], foodId: nudeln.id }],
    },
  };
}

async function pickDayStart(hour: string) {
  // jsdom has no scrolling; Radix scrolls the chosen option into view when the list opens.
  Element.prototype.scrollIntoView ??= () => {};
  fireEvent.keyDown(await screen.findByRole('combobox', { name: 'Der Tag beginnt um' }), { key: 'Enter' });
  const option = await screen.findByRole('option', { name: hour });
  await act(async () => fireEvent.keyDown(option, { key: 'Enter' }));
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
  '/goals: another goal, activity and target weight': {
    href: () => '/goals',
    save: async () => {
      await choose(/^Abnehmen/);
      await choose(/^Sehr aktiv/);
      await type('Zielgewicht', '75');
      await press('Speichern');
    },
    message: 'Ziele geändert',
    what: 'Ziele',
    newer: () => saveSettings(db, { activityLevel: 'sedentary' }),
  },
  '/goals: activity and calories': {
    href: () => '/goals',
    save: async () => {
      await choose(/^Sehr aktiv/);
      await type('Kalorien', '2222');
      await press('Speichern');
    },
    message: 'Ziele geändert, gelten ab heute',
    what: 'Ziele',
    newer: () => saveSettings(db, { activityLevel: 'sedentary' }),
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
  '/meals: an ingredient out, one in, another weight, a photo, a name': {
    href: () => `/meals/${kept.meal}`,
    prepare: async () => {
      const draft = draftFromMeal((await db.meals.get(kept.meal))!);
      await setMealDraftPhoto(db, kept.meal, {
        bytes: new Uint8Array([1]).buffer,
        type: 'image/jpeg',
        at: 1,
      });
      await writeMealDraft(db, {
        ...draft,
        name: 'Dienstagsbowl',
        items: [draft.items[0]!, food('Feta')],
        cookedGrams: 90,
        photo: 'pending',
      });
    },
    save: () => press('Speichern'),
    message: '„Dienstagsbowl“ geändert',
    what: '„Dienstagsbowl“',
    newer: () => patchRecord(db, 'meals', kept.meal, { cookedGrams: 80 }),
  },
  '/trainings: an activity out, another duration, no photo, a name': {
    href: () => `/trainings/${kept.training}`,
    prepare: async () => {
      const draft = draftFromTraining((await db.exerciseTemplates.get(kept.training))!);
      await writeTrainingDraft(db, {
        ...draft,
        name: 'Kurzer Beintag',
        items: [{ ...draft.items[0]!, minutes: 30 }],
        photo: 'remove',
      });
    },
    save: () => press('Speichern'),
    message: '„Kurzer Beintag“ geändert',
    what: '„Kurzer Beintag“',
    newer: () => patchRecord(db, 'exerciseTemplates', kept.training, { minutes: 50 }),
  },
  '/custom-food: a name, another value, a portion of the food page taken over': {
    href: () => `/custom-food/${kept.food}`,
    save: async () => {
      await renameTo('Quark');
      await type('Kalorien', '72');
      await press('Speichern');
    },
    message: '„Quark“ geändert',
    what: '„Quark“',
    newer: () => patchRecord(db, 'customFoods', kept.food, { brand: 'Molkerei' }),
  },
  '/custom-sports: a name and a MET value': {
    href: () => '/custom-sports',
    save: async () => {
      await press(/^Paddeln/);
      const dialog = within(await screen.findByRole('dialog'));
      fireEvent.change(dialog.getByLabelText('Name'), { target: { value: 'SUP' } });
      fireEvent.change(dialog.getByLabelText('MET-Wert'), { target: { value: '7' } });
      await act(async () => fireEvent.click(dialog.getByRole('button', { name: 'Speichern' })));
    },
    message: '„SUP“ geändert',
    what: '„SUP“',
    newer: () => patchRecord(db, 'exerciseTypes', kept.sport, { met: 9 }),
  },
  '/diary-group: its saved meal updated, with an ingredient out, one in, a photo': {
    href: () => `/diary-group/${ids.bowl}?date=${DAY}`,
    prepare: async () => {
      const draft = draftFromEntries(await groupEntries(db, ids.bowl, DAY), 'Montagsbowl');
      await writeGroupDraft(db, {
        ...draft,
        items: [
          { ...draft.items[0]!, quantity: 90, grams: 90 },
          { ...food('Feta'), entryId: null },
        ],
      });
      await addDraftPhotos(db, groupDraftPhotosKey(ids.bowl), [photo(1) as unknown as Blob]);
    },
    save: async () => {
      await pickHeadItem('„Montagsbowl“ aktualisieren');
      await press('Aktualisieren');
    },
    message: '„Montagsbowl“ geändert',
    what: '„Montagsbowl“',
    newer: () => patchRecord(db, 'meals', kept.meal, { cookedGrams: 80 }),
  },
  '/diary-training: its saved training updated, with an activity out, another duration, a photo': {
    href: () => `/diary-training/${ids.gym}?date=${DAY}`,
    prepare: async () => {
      const draft = draftFromTrainingEntries(await trainingGroupEntries(db, ids.gym, DAY));
      await writeTrainingGroupDraft(db, { ...draft, items: [{ ...draft.items[0]!, minutes: 60 }] });
      await addDraftPhotos(db, trainingGroupDraftPhotosKey(ids.gym), [photo(1) as unknown as Blob]);
    },
    save: () => pickHeadItem('„Beintag“ aktualisieren'),
    message: '„Beintag“ geändert',
    what: '„Beintag“',
    newer: () => patchRecord(db, 'exerciseEntries', ids.gymEntry, { minutes: 70 }),
  },
  'the review of a photo: its saved meal updated': {
    href: () => '/review',
    prepare: async () => {
      await db.aiQueue.add(reviewOf(kept.meal));
    },
    // Another total amount: the update asks first.
    save: async () => {
      await pickHeadItem('„Montagsbowl“ aktualisieren');
      const question = within(await screen.findByRole('dialog'));
      await act(async () => fireEvent.click(question.getByRole('button', { name: 'Aktualisieren' })));
    },
    message: '„Montagsbowl“ geändert',
    what: '„Montagsbowl“',
    newer: () => patchRecord(db, 'meals', kept.meal, { name: 'Freitagsbowl' }),
  },
  '/settings/day-start': {
    href: () => '/settings/day-start',
    save: () => pickDayStart('3 Uhr'),
    message: 'Tagesbeginn von 5 auf 3 Uhr geändert',
    what: 'Tagesbeginn',
    newer: () => saveSettings(db, { dayStartHour: 2 }),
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

  it('/goals: activity and goal alone are settings, the goals and calories stay', async () => {
    const goals = await db.goals.toArray();
    const macroPlan = (await db.settings.get('profile'))!.macroPlan;
    await open('/goals');
    await choose(/^Abnehmen/);
    await choose(/^Sehr aktiv/);
    await press('Speichern');
    await waitFor(() => expect(toasts.undo.map((u) => u.message)).toEqual(['Ziele geändert']));
    // The rate follows the current weight of 80 kg.
    expect(await db.settings.get('profile')).toMatchObject({
      goalKind: 'lose',
      weeklyRateKg: -0.4,
      activityLevel: 'active',
      heightCm: 180,
      macroPlan,
    });
    expect(await db.goals.toArray()).toEqual(goals);
  });

  it('/goals: a goal chosen before the weight is read still gets its rate', async () => {
    const weights = await db.weightEntries.toArray();
    const late = new Promise((done) => setTimeout(done, 400)).then(() => weights);
    const slow = vi.spyOn(db.weightEntries, 'filter').mockReturnValue({ sortBy: () => late } as never);
    await open('/goals');
    await choose(/^Abnehmen/);
    await press('Speichern');
    await waitFor(() => expect(toasts.undo).toHaveLength(1));
    slow.mockRestore();
    expect(await db.settings.get('profile')).toMatchObject({ goalKind: 'lose', weeklyRateKg: -0.4 });
  });

  it('/goals: a changed activity without any goals creates none', async () => {
    await db.goals.clear();
    await open('/goals');
    await choose(/^Sehr aktiv/);
    await press('Speichern');
    await waitFor(() => expect(toasts.undo.map((u) => u.message)).toEqual(['Ziele geändert']));
    expect(await db.goals.count()).toBe(0);
    toasts.undo[0]!.onUndo();
    await waitFor(async () => expect((await db.settings.get('profile'))!.activityLevel).toBe('light'));
  });

  it('/goals: the first goals together with an activity can both be taken back', async () => {
    await db.goals.clear();
    await open('/goals');
    await choose(/^Sehr aktiv/);
    await type('Kalorien', '2222');
    await press('Speichern');
    await waitFor(() =>
      expect(toasts.undo.map((u) => u.message)).toEqual(['Ziele geändert, gelten ab heute']),
    );
    toasts.undo[0]!.onUndo();
    await waitFor(async () => expect((await db.goals.get(dayId.goal(today())))!.deleted).toBe(true));
    expect((await db.settings.get('profile'))!.activityLevel).toBe('light');
  });

  it('/goals: what another device changes while the page is open is not written back', async () => {
    await open('/goals');
    await choose(/^Sehr aktiv/);
    await act(() => saveSettings(db, { targetWeightKg: 70 }));
    await waitFor(() => expect(screen.getByLabelText<HTMLInputElement>('Zielgewicht').value).toBe('70'));
    await press('Speichern');
    await waitFor(() => expect(toasts.undo).toHaveLength(1));
    expect(await db.settings.get('profile')).toMatchObject({
      activityLevel: 'active',
      targetWeightKg: 70,
    });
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

describe('things kept for reuse', () => {
  const things = [
    ['/meals: an ingredient out, one in, another weight, a photo, a name', 'meals', kept.meal],
    ['/trainings: an activity out, another duration, no photo, a name', 'exerciseTemplates', kept.training],
    ['/custom-food: a name, another value, a portion of the food page taken over', 'customFoods', kept.food],
    ['/custom-sports: a name and a MET value', 'exerciseTypes', kept.sport],
  ] as const;
  async function changed(name: string) {
    const t = twins[name]!;
    await t.prepare?.();
    await open(t.href());
    await t.save();
    await waitFor(() => expect(toasts.undo).toHaveLength(1));
    return t;
  }
  const drafts = async () =>
    (await db.kv.toCollection().primaryKeys()).filter((k) => /Draft/.test(String(k)));

  it.each(things)('%s: a deletion after the save is not undone', async (name, table, id) => {
    const t = await changed(name);
    await deleteRecord(db, table, id);
    const now = await content();
    toasts.undo[0]!.onUndo();
    await waitFor(() => expect(toasts.notes).toEqual([`${t.what} inzwischen neu geändert`]));
    expect(await content()).toEqual(now);
    expect((await db.syncTable(table).get(id))!.deleted).toBe(true);
  });

  it.each(things)('%s: no draft is left after the save, and none comes back with the undo', async (name) => {
    await changed(name);
    expect(await drafts()).toEqual([]);
    toasts.undo[0]!.onUndo();
    await act(async () => new Promise((r) => setTimeout(r, 60)));
    expect(await drafts()).toEqual([]);
  });

  it('the picture of the meal before comes back with its bytes', async () => {
    await changed(things[0][0]);
    const picked = (await db.meals.get(kept.meal))!.photoId!;
    expect(picked).not.toBe('old-photo');
    toasts.undo[0]!.onUndo();
    await waitFor(async () => expect((await db.meals.get(kept.meal))!.photoId).toBe('old-photo'));
    expect(await db.photos.bulkGet(['old-photo', picked])).toEqual([
      expect.objectContaining({ bytes: expect.anything() }),
      expect.objectContaining({ bytes: expect.anything() }),
    ]);
  });

  it('a taken over portion changed meanwhile keeps the whole food as it is', async () => {
    await changed(things[2][0]);
    const [portion] = await db.foodPortions.toArray();
    expect(portion!.deleted).toBe(true);
    await patchRecord(db, 'foodPortions', portion!.id, { deleted: false, grams: 25 });
    const now = await content();
    toasts.undo[0]!.onUndo();
    await waitFor(() => expect(toasts.notes).toEqual(['„Quark“ inzwischen neu geändert']));
    expect(await content()).toEqual(now);
  });

  it('an editor opened again before the undo shows the old values, a change begun there asks', async () => {
    await changed(things[0][0]);
    const saved = (await db.meals.get(kept.meal))!;
    await writeMealDraft(db, { ...draftFromMeal(saved), name: 'Mittwochsbowl' });
    await act(async () => history.push(`/meals/${kept.meal}`));
    await screen.findByRole('button', { name: 'Mittwochsbowl, Name ändern' });
    toasts.undo[0]!.onUndo();
    // The undo was this device's: the banner blames no other one.
    expect((await screen.findByRole('alert')).textContent).toMatch(
      /^Inzwischen geändert\. Deine Änderungen hier/,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Neu laden' }));
    await screen.findByRole('button', { name: 'Montagsbowl, Name ändern' });
    expect(await readMealDraft(db, kept.meal)).toBeNull();
  });

  it('a new meal and a save that changes nothing are "gespeichert", without "Rückgängig"', async () => {
    const id = await startNewMeal(db, { name: 'Kopie', items: [food('Reis')], photoId: null });
    await open(`/meals/${id}`);
    await press('Speichern');
    await waitFor(() => expect(toasts.success).toEqual(['„Kopie“ gespeichert']));
    // Another device made the same change while the dialog was open.
    await act(async () => history.push('/custom-sports'));
    await press(/^Paddeln/);
    const dialog = within(await screen.findByRole('dialog'));
    fireEvent.change(dialog.getByLabelText('Name'), { target: { value: 'SUP' } });
    await act(() => patchRecord(db, 'exerciseTypes', kept.sport, { name: 'SUP' }));
    await act(async () => fireEvent.click(dialog.getByRole('button', { name: 'Speichern' })));
    await waitFor(() => expect(toasts.success).toEqual(['„Kopie“ gespeichert', '„SUP“ gespeichert']));
    expect(toasts.undo).toEqual([]);
  });
});

describe('„…“ aktualisieren', () => {
  const MEAL = '/diary-group: its saved meal updated, with an ingredient out, one in, a photo';
  const TRAINING =
    '/diary-training: its saved training updated, with an activity out, another duration, a photo';
  const REVIEW = 'the review of a photo: its saved meal updated';
  const things = [
    [MEAL, 'meals', kept.meal],
    [TRAINING, 'exerciseTemplates', kept.training],
    [REVIEW, 'meals', kept.meal],
  ] as const;
  async function updated(name: string) {
    const t = twins[name]!;
    await t.prepare?.();
    await open(t.href());
    await t.save();
    await waitFor(() => expect(toasts.undo).toHaveLength(1));
    return t;
  }
  async function refused(t: Twin) {
    const now = await content();
    toasts.undo[0]!.onUndo();
    await waitFor(() => expect(toasts.notes).toEqual([`${t.what} inzwischen neu geändert`]));
    expect(await content()).toEqual(now);
  }

  it.each(things)('%s: a deletion after it is not undone', async (name, table, id) => {
    const t = await updated(name);
    await deleteRecord(db, table, id);
    await refused(t);
    expect((await db.syncTable(table).get(id))!.deleted).toBe(true);
  });

  it.each([
    [MEAL, () => patchRecord(db, 'foodEntries', ids.bowlEntry, { quantity: 70 })],
    [TRAINING, () => patchRecord(db, 'exerciseTemplates', kept.training, { name: 'Freitag' })],
  ])('%s: the saved thing and the logged one go back together or not at all', async (name, newer) => {
    const t = await updated(name);
    await newer();
    await refused(t);
  });

  it.each(things.slice(0, 2))(
    '%s: the picture before and the new one keep their bytes',
    async (name, table, id) => {
      await updated(name);
      const pictureOf = async () => ((await db.syncTable(table).get(id)) as { photoId: string }).photoId;
      const picked = await pictureOf();
      expect(picked).not.toBe('old-photo');
      toasts.undo[0]!.onUndo();
      await waitFor(async () => expect(await pictureOf()).toBe('old-photo'));
      for (const p of await db.photos.bulkGet(['old-photo', picked])) expect(p!.bytes).toBeTruthy();
    },
  );

  it.each(things)(
    '%s: one deleted meanwhile is saved anew, without "Rückgängig"',
    async (name, table, id) => {
      const t = twins[name]!;
      await t.prepare?.();
      await open(t.href());
      let last = await headItem(/“ aktualisieren$/);
      if (name === MEAL || name === REVIEW) {
        // Another total amount: the update asks first.
        await act(async () => fireEvent.click(last));
        last = await within(await screen.findByRole('dialog')).findByRole('button', {
          name: 'Aktualisieren',
        });
      }
      // The deletion is stored, the page has not heard of it yet: nothing is awaited between it and the last tap.
      await db.syncTable(table).update(id, { deleted: true });
      await act(async () => fireEvent.click(last));
      await waitFor(() => expect(toasts.success).toEqual([`${t.what} gespeichert`]));
      expect(toasts.undo).toEqual([]);
      expect((await db.syncTable(table).get(id))!.deleted).toBe(true);
    },
  );

  it('the page of a sport: the training saved there, updated, comes back while the page stays', async () => {
    await open(`/sport/running?date=${DAY}`);
    await type('Dauer', '30');
    await pickHeadItem('Als Training speichern');
    const dialog = within(await screen.findByRole('dialog'));
    await act(async () => fireEvent.click(dialog.getByRole('button', { name: 'Training speichern' })));
    await screen.findByText(/^Gespeichert als/);
    const before = await content();
    await type('Dauer', '45');
    const name = (await db.exerciseTemplates.toArray()).find((t) => t.id !== kept.training)!.name;
    await pickHeadItem(`„${name}“ aktualisieren`);
    await waitFor(() => expect(toasts.undo.map((u) => u.message)).toEqual([`„${name}“ geändert`]));
    expect(await content()).not.toEqual(before);
    toasts.undo[0]!.onUndo();
    await waitFor(async () => expect(await content()).toEqual(before));
    // What the page holds stays, so the update is offered again.
    expect(screen.getByLabelText<HTMLInputElement>('Dauer').value).toBe('45');
    await headItem(`„${name}“ aktualisieren`);
    expect(toasts.success).toEqual([]);
  });
});

describe('the start of the day', () => {
  it('two picks go back one after the other; no day, entry or weight moves', async () => {
    const before = await content();
    await open('/settings/day-start');
    await pickDayStart('3 Uhr');
    await waitFor(() => expect(toasts.undo).toHaveLength(1));
    await pickDayStart('0 Uhr');
    await waitFor(() => expect(toasts.undo).toHaveLength(2));
    expect(toasts.undo[1]!.message).toBe('Tagesbeginn von 3 auf 0 Uhr geändert');
    const other = (all: Record<string, unknown>) => ({ ...all, 'settings:profile': null });
    expect(other(await content())).toEqual(other(before));
    toasts.undo[0]!.onUndo();
    await waitFor(() => expect(toasts.notes).toEqual(['Tagesbeginn inzwischen neu geändert']));
    toasts.undo[1]!.onUndo();
    await waitFor(async () => expect((await db.settings.get('profile'))!.dayStartHour).toBe(3));
    toasts.undo[0]!.onUndo();
    await waitFor(async () => expect(await content()).toEqual(before));
  });

  it('other fields changed since stay', async () => {
    await open('/settings/day-start');
    await pickDayStart('3 Uhr');
    await waitFor(() => expect(toasts.undo).toHaveLength(1));
    await saveSettings(db, { heightCm: 190 });
    toasts.undo[0]!.onUndo();
    await waitFor(async () =>
      expect(await db.settings.get('profile')).toMatchObject({ dayStartHour: null, heightCm: 190 }),
    );
  });
});
