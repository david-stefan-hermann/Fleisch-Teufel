/**
 * End-to-end sync: two "devices" (real Dexie databases on fake-indexeddb, the web app's real
 * SyncEngine and write helpers) talk to the real API backed by PostgreSQL.
 */
import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import {
  dayId,
  groupPicture,
  shoppingGroupKey,
  SYNC_TABLES,
  earlierWeights,
  entryFor,
  incomingWins,
  nextVersion,
  SYNC_SCHEMAS,
  sessionEntryId,
  shortId,
  runTime,
  shownSets,
  stableStringify,
  trainingRowId,
  uuidv7,
  valuesIn,
  type ExerciseEntry,
  type FoodEntry,
  type Look,
  type PullResult,
  type PushResult,
  type SessionRow,
  type SetCell,
  type ShoppingEntry,
  type TrainingChange,
  type TrainingSession,
} from '@ft/shared';
import { gt, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { photos as photoRows, syncTables } from '../src/db/schema.js';
import { cleanupPhotos, PHOTO_GRACE_MS } from '../src/maintenance.js';
import { UserDb, type Change } from '../../web/src/db/dexie';
import { loadPhoto, pruneLocalPhotos, storePhoto } from '../../web/src/db/photos';
import {
  dropPurgedMedia,
  dropSentFulls,
  LOCAL_FULL_KEEP_MS,
  loadProgressThumb,
} from '../../web/src/db/progressMedia';
import { addProgressPhoto, progressPhotoSaved, removePhotos } from '../../web/src/db/progressPhotos';
import { createBackup, restoreBackup } from '../../web/src/db/backup';
import { prepareMealTarget, readDay, renameDiaryMeal } from '../../web/src/db/diaryMeals';
import { addPlanned, deletePlanned, logPlanned, movePlanned, readPlan } from '../../web/src/db/plan';
import { logItems, logQuickEntry, logTrainings, saveExercise, saveTraining } from '../../web/src/db/entries';
import {
  draftFromTrainingEntries,
  saveTrainingGroupDraft,
  trainingGroupEntries,
} from '../../web/src/db/trainingGroupDraft';
import { draftFromEntries, groupEntries, saveGroupDraft } from '../../web/src/db/groupDraft';
import { EMPTIED_UNTIL } from '../../web/src/db/groupPhotos';
import { entryPin, pinCreating, readPinIndex, setPinned, type PinSource } from '../../web/src/db/pins';
import { addDraftPhotos } from '../../web/src/db/draftPhotos';
import {
  addShoppingEntries,
  createShoppingGroup,
  deleteShoppingEntries,
  deleteShoppingLists,
  dissolveShoppingGroup,
  editShoppingEntry,
  hideDoneShoppingEntries,
  moveShoppingPhotos,
  moveShoppingRows,
  readShoppingList,
  readShoppingLists,
  renameShoppingList,
  sendShoppingDraft,
  setShoppingDone,
  shoppingDraftPhotosKey,
  startNewShoppingList,
} from '../../web/src/db/shopping';
import { keepDeletion, readKeptDeletions, undoDeletion } from '../../web/src/db/shoppingUndo';
import { purgeTrash, trashedFoods, trashedShoppingLists, trashedSports } from '../../web/src/db/trash';
import { changing, undoChange } from '../../web/src/db/change';
import { draftFromFood, readOwnFood, saveFoodDraft } from '../../web/src/db/foodDraft';
import { draftFromMeal, saveMealDraft } from '../../web/src/db/mealDraft';
import { saveUserPortion } from '../../web/src/db/portions';
import { updateSport } from '../../web/src/db/sports';
import { draftFromTraining, saveTrainingDraft } from '../../web/src/db/trainingDraft';
import { saveLook, saveSettings } from '../../web/src/db/settings';
import { completeDays, reopenDays, saveDayNote } from '../../web/src/db/notes';
import * as tp from '../../web/src/db/trainingPlan';
import { runUndo } from '../../web/src/db/undo';
import { weightChange, writeWeight } from '../../web/src/db/weights';
import {
  deleteRecord,
  EMPTIED_NAME,
  importRecord,
  patchRecord,
  restoreRecord,
  saveRecord,
  trackChange,
} from '../../web/src/db/write';
import { SyncEngine, type SyncEngineOptions } from '../../web/src/sync/syncEngine';
import { createTestContext, registeredClient, TestClient, type TestCtx } from './helpers.js';

/** Rounds of the random test of two devices and more at one training, some seconds altogether. */
const RANDOM_RUNS = 30;
/** Most pushes of one run of the sync, however many answers it has to settle. */
const MAX_PUSHES = 4;
/** Rounds of the one with the functions of the pages, on three devices. */
const RANDOM_PLAN_RUNS = Number(process.env.RANDOM_PLAN_RUNS ?? 18);

let ctx: TestCtx;
let cookie: string;

beforeAll(async () => {
  // The steps import trusts the phone's date only near the server's: its day is 2026-10-08 here.
  ctx = await createTestContext({
    clock: () => Date.parse('2026-10-08T12:00:00Z'),
    env: { ALLOW_REGISTRATION: 'true' },
  });
  cookie = (await registeredClient(ctx, 'device@example.com')).cookie!;
});
afterAll(() => ctx.close());

/** The clock of a device that is wrong (`ahead`); null: every clock is right. */
let deviceClock: (() => number) | null = null;

/** The test API with the account's cookie (`as`: that of another account). */
async function server(path: string, init?: RequestInit, as = cookie): Promise<Response> {
  const headers = new Headers(init?.headers);
  headers.set('cookie', as);
  const clock = deviceClock;
  if (clock) vi.mocked(Date.now).mockRestore();
  try {
    return await ctx.app.request(path, { ...init, headers });
  } finally {
    if (clock) vi.spyOn(Date, 'now').mockImplementation(clock);
  }
}

function device(
  name: string,
  opts: {
    online?: () => boolean;
    appVersion?: string;
    db?: UserDb;
    calls?: string[];
    onReset?: SyncEngineOptions['onReset'];
    as?: string;
    /** Runs when the server has answered, before the device hears of it; may throw (connection lost). */
    after?: (path: string) => void | Promise<void>;
  } = {},
) {
  const db = opts.db ?? new UserDb(`${name}-${uuidv7()}`);
  const engine = new SyncEngine(db, {
    pullPageSize: 3,
    appVersion: opts.appVersion,
    onReset: opts.onReset,
    fetch: async (path, init) => {
      if (opts.online && !opts.online()) throw new TypeError('Failed to fetch');
      opts.calls?.push(path);
      const res = await server(path, init, opts.as);
      await opts.after?.(path);
      return res;
    },
  });
  return { db, engine };
}

/** A training as an app version before the steps import wrote it: steps copied under a fresh id. */
const strayStepsCopy = (): ExerciseEntry => ({
  id: uuidv7(),
  updatedAt: Date.now(),
  deleted: false,
  date: '2026-10-08',
  loggedAt: 1,
  typeKey: 'steps',
  name: 'Schritte',
  minutes: 76,
  intensity: 'moderate',
  met: 3.5,
  weightKg: 80,
  kcal: 333,
  note: null,
  templateId: null,
  groupId: null,
  groupName: null,
  photoIds: null,
  steps: 8432,
  distanceM: 6100,
  purgedAt: null,
});

/** A saved training with a photo and a package of it as an app version before the rule logged it: no list. */
async function oldPackage(db: UserDb, date: string, photoId: string) {
  const activity = { minutes: 30, intensity: 'moderate' as const, note: null };
  const templateId = uuidv7();
  await saveRecord(db, 'exerciseTemplates', {
    ...activity,
    id: templateId,
    name: 'Gym',
    typeKey: 'strength',
    typeName: 'Krafttraining',
    extraItems: [{ ...activity, typeKey: 'stretching', typeName: 'Dehnen' }],
    pinned: null,
    photoId,
  });
  const ids = await logTrainings(
    db,
    date,
    ['strength', 'stretching'].map((typeKey) => ({
      ...activity,
      typeKey,
      name: typeKey,
      met: 5,
      weightKg: 80,
      kcal: 160,
      templateId,
      group: 'g',
    })),
  );
  for (const id of ids) await patchRecord(db, 'exerciseEntries', id, { photoIds: null });
  return { templateId, ids };
}

const entry = (over: Partial<FoodEntry> = {}): Omit<FoodEntry, 'updatedAt' | 'deleted'> => ({
  id: uuidv7(),
  date: '2026-10-07',
  meal: 1,
  loggedAt: Date.now(),
  foodId: 'bls:C133000',
  source: 'bls',
  name: 'Hafer Flocken',
  brand: null,
  grams: 60,
  portionLabel: '100 g',
  portionGrams: 100,
  quantity: 0.6,
  per100: { ENERCC: 348 },
  nutrients: { ENERCC: 208.8 },
  mealId: null,
  aiAnalysisId: null,
  groupId: null,
  groupName: null,
  photoId: null,
  photoIds: null,
  note: null,
  diaryMealId: null,
  ...over,
});

describe('device ↔ server sync', () => {
  it('moves records from one device to another, across paged pulls', async () => {
    const phone = device('phone');
    const laptop = device('laptop');
    for (let i = 0; i < 7; i++) await saveRecord(phone.db, 'foodEntries', entry({ meal: i % 4 }));
    await saveRecord(phone.db, 'weightEntries', {
      id: dayId.weight('2026-10-07'),
      date: '2026-10-07',
      kg: 81.2,
    });
    expect(await phone.db.outbox.count()).toBe(8);

    const s1 = await phone.engine.sync();
    expect(s1.pushed).toBe(8);
    expect(await phone.db.outbox.count()).toBe(0);

    const s2 = await laptop.engine.sync();
    expect(s2.pulled).toBe(8);
    expect(await laptop.db.foodEntries.count()).toBe(7);
    expect((await laptop.db.weightEntries.get('w:2026-10-07'))?.kg).toBe(81.2);
    expect(laptop.engine.getState().status).toBe('idle');
  });

  it('resolves concurrent offline edits with last write wins on both devices', async () => {
    const a = device('a');
    const b = device('b');
    await a.engine.sync();
    await b.engine.sync();
    const e = entry();
    await saveRecord(a.db, 'foodEntries', e);
    await a.engine.sync();
    await b.engine.sync();

    // Both edit offline; b edits later → b wins everywhere.
    await patchRecord(a.db, 'foodEntries', e.id, { quantity: 2 });
    await new Promise((r) => setTimeout(r, 5));
    await patchRecord(b.db, 'foodEntries', e.id, { quantity: 3 });
    await a.engine.sync();
    await b.engine.sync();
    await a.engine.sync();
    expect((await a.db.foodEntries.get(e.id))?.quantity).toBe(3);
    expect((await b.db.foodEntries.get(e.id))?.quantity).toBe(3);
    expect(await a.db.outbox.count()).toBe(0);
  });

  it('own foods and sports: one device restores and purges what another deleted', async () => {
    const a = device('trash-a');
    const b = device('trash-b');
    const tick = () => new Promise((r) => setTimeout(r, 5));
    const both = async () => {
      for (const d of [a, b, a]) await d.engine.sync();
    };
    const [foodId, sportId, climbId] = [uuidv7(), uuidv7(), uuidv7()];
    const food = {
      name: 'Riegel',
      brand: null,
      barcode: '4006040000001',
      unit: 'g' as const,
      nutrients: { ENERCC: 385 },
      portions: [{ label: 'Stück', grams: 45 }],
    };
    await saveRecord(a.db, 'customFoods', { id: foodId, ...food });
    await saveUserPortion(a.db, foodId, { label: 'Halber', grams: 22 });
    await saveRecord(a.db, 'exerciseTypes', { id: sportId, name: 'Bouldern', met: 5.8 });
    await saveRecord(a.db, 'exerciseTypes', { id: climbId, name: 'Klettern', met: 7 });
    const logged = entry({ foodId, source: 'custom', name: 'Riegel' });
    await saveRecord(a.db, 'foodEntries', logged);
    await both();

    // Deleted offline, uploaded later; the other device brings the food back.
    await deleteRecord(a.db, 'customFoods', foodId);
    await deleteRecord(a.db, 'exerciseTypes', sportId);
    await both();
    expect((await trashedFoods(b.db)).map((f) => f.id)).toEqual([foodId]);
    expect((await trashedSports(b.db)).map((t) => t.id)).toEqual([sportId]);
    await tick();
    await restoreRecord(b.db, 'customFoods', foodId);
    await both();
    expect(await a.db.customFoods.get(foodId)).toMatchObject({ ...food, deleted: false });

    // A change another device made after the deletion is newer: the food lives, out of every trash.
    await deleteRecord(a.db, 'customFoods', foodId);
    await tick();
    await patchRecord(b.db, 'customFoods', foodId, { name: 'Riegel neu' });
    await both();
    for (const d of [a, b]) {
      expect(await trashedFoods(d.db)).toEqual([]);
      expect(await d.db.customFoods.get(foodId)).toMatchObject({ name: 'Riegel neu', deleted: false });
    }

    // Deleted for good: the content is gone on the server and on every device, what was logged stays.
    await deleteRecord(b.db, 'customFoods', foodId);
    expect(await purgeTrash(b.db)).toBe(2);
    await both();
    const fresh = device('trash-c');
    await fresh.engine.sync();
    for (const d of [a, b, fresh]) {
      expect(await trashedFoods(d.db)).toEqual([]);
      expect(await trashedSports(d.db)).toEqual([]);
      expect(await d.db.customFoods.get(foodId)).toMatchObject({
        name: EMPTIED_NAME,
        barcode: null,
        nutrients: {},
        portions: [],
        deleted: true,
      });
      expect(await d.db.exerciseTypes.get(sportId)).toMatchObject({ name: EMPTIED_NAME, deleted: true });
      expect(await d.db.foodPortions.filter((p) => p.foodId === foodId && !p.deleted).count()).toBe(0);
      expect(await d.db.foodEntries.get(logged.id)).toMatchObject(logged);
    }

    // Restored later on a device that had not heard of the final deletion: the newer version lives, whole.
    await deleteRecord(a.db, 'exerciseTypes', climbId);
    await both();
    expect(await purgeTrash(a.db)).toBe(1);
    await tick();
    await restoreRecord(b.db, 'exerciseTypes', climbId);
    await both();
    for (const d of [a, b])
      expect(await d.db.exerciseTypes.get(climbId)).toMatchObject({
        name: 'Klettern',
        met: 7,
        deleted: false,
      });
  });

  it('the undo of a weight wins on every device, but never over a newer change that was pulled', async () => {
    const a = device('a');
    const b = device('b');
    const date = '2026-09-14';
    const kg = async (d: typeof a) => (await d.db.weightEntries.get(dayId.weight(date)))?.kg;
    const tick = () => new Promise((r) => setTimeout(r, 5));
    await writeWeight(a.db, date, 82);
    await a.engine.sync();
    await b.engine.sync();

    // The change is on the server and the other device before it is undone.
    const change = await writeWeight(a.db, date, 81);
    await a.engine.sync();
    await b.engine.sync();
    expect(await kg(b)).toBe(81);
    expect(await undoChange(a.db, weightChange(change))).toBe(true);
    await a.engine.sync();
    await b.engine.sync();
    expect([await kg(a), await kg(b)]).toEqual([82, 82]);

    // The other device writes the same value later: its record stays.
    const second = await writeWeight(a.db, date, 81);
    await a.engine.sync();
    await b.engine.sync();
    await tick();
    const { record } = await writeWeight(b.db, date, 81);
    await b.engine.sync();
    await a.engine.sync();
    expect(await undoChange(a.db, weightChange(second))).toBe(false);
    expect(await a.db.weightEntries.get(record.id)).toEqual(record);
    expect(await a.db.outbox.count()).toBe(0);
  });

  it('the glucose range reaches the other device, and one whose app does not know it keeps it', async () => {
    const [a, b] = [device('range-a'), device('range-b')];
    await saveSettings(a.db, { glucoseLowMmol: 4.5, glucoseHighMmol: 8 });
    await a.engine.sync();
    await b.engine.sync();
    const got = (await b.db.settings.get('profile'))!;
    expect(got).toMatchObject({ glucoseLowMmol: 4.5, glucoseHighMmol: 8 });
    // An app from before the fields stores what the pull brought and writes only its own fields over it.
    await saveRecord(b.db, 'settings', { ...got, heightCm: 176 });
    await b.engine.sync();
    await a.engine.sync();
    expect(await a.db.settings.get('profile')).toMatchObject({
      ...{ heightCm: 176, glucoseLowMmol: 4.5, glucoseHighMmol: 8 },
    });
    // Back to the default is a value like any other.
    await saveSettings(a.db, { glucoseLowMmol: null });
    await a.engine.sync();
    await b.engine.sync();
    expect(await b.db.settings.get('profile')).toMatchObject({ glucoseLowMmol: null, glucoseHighMmol: 8 });
  });

  describe('the look of the app', () => {
    let own: TestCtx;
    beforeAll(async () => {
      own = await createTestContext({ env: { ALLOW_REGISTRATION: 'true', REGISTER_RATE_LIMIT: '100' } });
    });
    afterAll(() => own.close());

    /** Two devices of a new account that both have its settings. */
    async function two(email: string) {
      const client = await registeredClient(own, email);
      const api = async (path: string, init?: RequestInit) => {
        const headers = new Headers(init?.headers);
        headers.set('cookie', client.cookie!);
        return own.app.request(path, { ...init, headers });
      };
      const make = () => {
        const db = new UserDb(`look-${uuidv7()}`);
        return {
          db,
          engine: new SyncEngine(db, { fetch: api }),
          look: async () => (await db.settings.get('profile'))?.look,
        };
      };
      const [a, b] = [make(), make()];
      return { a, b, client };
    }
    const theme = (v: string, at: number): Look => ({ 'app.theme': { v, at } });
    const hidden = (at: number): Look => ({ 'desk.overview.hidden': { v: ['stats'], at } });

    it('is never written before the first sync or without settings, and is written afterwards', async () => {
      const { a, b } = await two('look-first@example.com');
      await a.engine.sync();
      expect(await saveLook(a.db, theme('dark', 100))).toBe(false);
      expect(await a.db.settings.count()).toBe(0);
      await saveSettings(a.db, { heightCm: 181 });
      await a.engine.sync();
      // A device that changed a setting before its first sync: the look waits all the same.
      await saveSettings(b.db, { stepsMinimum: 500 });
      expect(await saveLook(b.db, theme('dark', 100))).toBe(false);
      await b.engine.sync();
      expect(await saveLook(b.db, theme('dark', 100))).toBe(true);
      await b.engine.sync();
      await a.engine.sync();
      expect(await a.look()).toEqual(theme('dark', 100));
      a.db.close();
      b.db.close();
    });

    it('two devices keep the choices of both, online and offline, and settle', async () => {
      const { a, b } = await two('look-two@example.com');
      await saveSettings(a.db, { heightCm: 181 });
      await a.engine.sync();
      await b.engine.sync();
      await saveLook(a.db, theme('dark', 100));
      await saveLook(b.db, hidden(90));
      for (const d of [a, b, a, b]) await d.engine.sync();
      const both = { ...theme('dark', 100), ...hidden(90) };
      expect(await a.look()).toEqual(both);
      expect(await b.db.settings.get('profile')).toEqual(await a.db.settings.get('profile'));
      // Nothing is left to say: no ping-pong.
      expect(await a.engine.sync()).toMatchObject({ pushed: 0, pulled: 0 });
      expect(await b.engine.sync()).toMatchObject({ pushed: 0, pulled: 0 });
      // The same choice again writes nothing.
      expect(await saveLook(b.db, both)).toBe(true);
      expect(await b.db.outbox.count()).toBe(0);
      a.db.close();
      b.db.close();
    });

    it('takes no unsent setting from an offline device, and loses nothing to one', async () => {
      const { a, b } = await two('look-offline@example.com');
      await saveSettings(a.db, { heightCm: 181 });
      await a.engine.sync();
      await b.engine.sync();
      // b is offline and changes a setting first; the look of a is changed later and is there first.
      await saveSettings(b.db, { heightCm: 190 });
      await new Promise((r) => setTimeout(r, 5));
      await saveLook(a.db, theme('dark', Date.now()));
      await a.engine.sync();
      await b.engine.sync();
      await a.engine.sync();
      for (const d of [a, b])
        expect(await d.db.settings.get('profile')).toMatchObject({
          heightCm: 190,
          look: { 'app.theme': { v: 'dark' } },
        });
      a.db.close();
      b.db.close();
    });

    it('stays when an older app version saves settings without the field', async () => {
      const { a, b, client } = await two('look-old@example.com');
      await saveSettings(a.db, { heightCm: 181 });
      await a.engine.sync();
      await saveLook(a.db, theme('dark', 100));
      await a.engine.sync();
      const { look: _, ...old } = (await a.db.settings.get('profile'))!;
      const r = await client.post('/api/sync/push', {
        records: [{ table: 'settings', data: { ...old, heightCm: 175, updatedAt: Date.now() + 1000 } }],
      });
      expect(r.json.rejected).toEqual([]);
      await b.engine.sync();
      await a.engine.sync();
      expect(await b.db.settings.get('profile')).toMatchObject({ heightCm: 175, look: theme('dark', 100) });
      expect(await a.db.settings.get('profile')).toEqual(await b.db.settings.get('profile'));
      a.db.close();
      b.db.close();
    });

    it('comes back with a backup, without beating later choices', async () => {
      const { a } = await two('look-backup@example.com');
      await a.engine.sync();
      await saveSettings(a.db, { heightCm: 181 });
      await saveLook(a.db, { ...theme('dark', 100), ...hidden(90) });
      const backup = JSON.parse(JSON.stringify(await createBackup(a.db, 'test')));
      await a.db.settings.clear();
      expect(await restoreBackup(a.db, backup)).toMatchObject({ restored: 1, invalid: {} });
      expect(await a.look()).toEqual({ ...theme('dark', 100), ...hidden(90) });
      backup.settings[0].updatedAt += 5000;
      await saveLook(a.db, theme('light', 200));
      await restoreBackup(a.db, backup);
      expect(await a.look()).toEqual({ ...theme('light', 200), ...hidden(90) });
      a.db.close();
    });
  });

  describe('two devices change the weight of one day', () => {
    const tick = () => new Promise((r) => setTimeout(r, 5));
    let day = 1;
    /** Two devices that both have 82 kg for a fresh day. */
    async function pair() {
      const date = `2026-08-${String(day++).padStart(2, '0')}`;
      const a = device('wa');
      const b = device('wb');
      await writeWeight(a.db, date, 82);
      await a.engine.sync();
      await b.engine.sync();
      const values = async (d: typeof a) => {
        const w = (await d.db.weightEntries.get(dayId.weight(date)))!;
        return [
          w.kg,
          ...earlierWeights(w)
            .map((e) => e.kg)
            .sort(),
        ];
      };
      const settle = async () => {
        for (const d of [a, b, a, b]) await d.engine.sync();
        expect(await a.db.weightEntries.toArray()).toEqual(await b.db.weightEntries.toArray());
        expect([await a.db.outbox.count(), await b.db.outbox.count()]).toEqual([0, 0]);
      };
      return { a, b, date, values, settle };
    }

    it.each(['the older change first', 'the newer change first'])(
      'both values are on both devices, %s',
      async (order) => {
        const { a, b, date, values, settle } = await pair();
        await writeWeight(a.db, date, 81);
        await tick();
        await writeWeight(b.db, date, 80);
        if (order.includes('newer')) await b.engine.sync();
        await settle();
        expect(await values(a)).toEqual([80, 81, 82]);
        expect(await values(b)).toEqual([80, 81, 82]);
      },
    );

    it('restored on one device it is restored on the other, an undone change shows on neither', async () => {
      const { a, b, date, values, settle } = await pair();
      await writeWeight(a.db, date, 81);
      await settle();
      const restored = await writeWeight(b.db, date, 82);
      await settle();
      expect(await values(a)).toEqual([82, 81]);
      expect(await undoChange(b.db, weightChange(restored))).toBe(true);
      await settle();
      expect(await values(a)).toEqual([81, 82]);
      const change = await writeWeight(a.db, date, 79);
      await settle();
      expect(await undoChange(a.db, weightChange(change))).toBe(true);
      await settle();
      expect(await values(b)).toEqual([81, 82]);
    });

    it('deleted here, changed there: the change is among the earlier values', async () => {
      const { a, b, date, values, settle } = await pair();
      await writeWeight(a.db, date, 81);
      await tick();
      await deleteRecord(b.db, 'weightEntries', dayId.weight(date));
      await settle();
      await restoreRecord(a.db, 'weightEntries', dayId.weight(date));
      await settle();
      expect(await values(b)).toEqual([82, 81]);
    });

    it('a change made while the pull with a newer one is on its way is not lost', async () => {
      const { a, b, date, values, settle } = await pair();
      const mine = await writeWeight(a.db, date, 81);
      await tick();
      await writeWeight(b.db, date, 80);
      await b.engine.sync();
      // Pulled without a push before it: the server never saw 81.
      await a.engine.pull();
      expect(await values(a)).toEqual([80, 81, 82]);
      expect((await a.db.outbox.get(`weightEntries:${mine.record.id}`))?.updatedAt).toBeGreaterThan(
        mine.record.updatedAt,
      );
      await settle();
      expect(await values(b)).toEqual([80, 81, 82]);
    });

    it('a change can still be taken back once the server added what the other device had written', async () => {
      const { a, b, date, values, settle } = await pair();
      await writeWeight(b.db, date, 80);
      await tick();
      const change = await writeWeight(a.db, date, 81);
      await b.engine.sync();
      await a.engine.sync();
      // Same value, but 1 ms newer than what this device wrote.
      expect(await values(a)).toEqual([81, 80, 82]);
      expect(await undoChange(a.db, weightChange(change))).toBe(true);
      await settle();
      // The undone value is gone, the one of the other device is not.
      expect(await values(a)).toEqual([82, 80]);
      expect(await values(b)).toEqual([82, 80]);
    });

    it('synced after every step: the same value from the other device stays, own changes lead back', async () => {
      const { a, b, date, values, settle } = await pair();
      const own = [];
      for (const kg of [81, 80, 81]) {
        own.push(weightChange(await writeWeight(a.db, date, kg)));
        await settle();
        await tick();
      }
      expect(await undoChange(a.db, own[0]!)).toBe(false);
      for (const [i, left] of [
        [2, [80, 81, 82]],
        [1, [81, 82]],
      ] as const) {
        expect(await undoChange(a.db, own[i]!)).toBe(true);
        await settle();
        expect(await values(b)).toEqual(left);
        await tick();
      }
      // The day holds what the first change wrote; now the other device enters the same value.
      const { record } = await writeWeight(b.db, date, 81);
      await settle();
      expect(await undoChange(a.db, own[0]!)).toBe(false);
      expect(await a.db.weightEntries.get(record.id)).toEqual(record);
    });

    it('the undo of a first weight leaves the day alone when another device had one, too', async () => {
      const { a, b, date, settle } = await pair();
      const next = `${date.slice(0, 5)}07${date.slice(7)}`;
      await writeWeight(b.db, next, 80);
      await tick();
      const change = await changing(a.db, [a.db.weightEntries], () => writeWeight(a.db, next, 81));
      await b.engine.sync();
      await a.engine.sync();
      expect(await undoChange(a.db, change)).toBe(false);
      await settle();
      const w = (await b.db.weightEntries.get(dayId.weight(next)))!;
      expect([w.kg, w.deleted, earlierWeights(w).map((e) => e.kg)]).toEqual([81, false, [80]]);
    });

    it('an app version without the field neither loses the earlier values nor its own change', async () => {
      const { a, b, date, values, settle } = await pair();
      await writeWeight(a.db, date, 81);
      await settle();
      // It lays its fields over the stored record and notes nothing.
      await patchRecord(b.db, 'weightEntries', dayId.weight(date), { kg: 80 });
      await settle();
      expect(await values(a)).toEqual([80, 81, 82]);
      expect(await values(b)).toEqual([80, 81, 82]);
    });
  });

  it('keeps a newer local edit when an older remote version arrives', async () => {
    const a = device('a2');
    const b = device('b2');
    const e = entry();
    await saveRecord(a.db, 'foodEntries', e);
    await a.engine.sync();
    await b.engine.sync();
    await patchRecord(a.db, 'foodEntries', e.id, { quantity: 5 }); // older edit, not yet pushed
    await new Promise((r) => setTimeout(r, 5));
    await patchRecord(b.db, 'foodEntries', e.id, { quantity: 9 }); // newer, pushed first
    await b.engine.sync();
    // a pushes its (older) edit: server keeps b's; a then pulls b's.
    await a.engine.sync();
    expect((await a.db.foodEntries.get(e.id))?.quantity).toBe(9);
  });

  it('propagates deletions', async () => {
    const a = device('a3');
    const b = device('b3');
    const e = entry();
    await saveRecord(a.db, 'foodEntries', e);
    await a.engine.sync();
    await b.engine.sync();
    await deleteRecord(b.db, 'foodEntries', e.id);
    await b.engine.sync();
    await a.engine.sync();
    expect((await a.db.foodEntries.get(e.id))?.deleted).toBe(true);
  });

  it('converges one-per-day records written offline on two devices', async () => {
    const a = device('a4');
    const b = device('b4');
    await saveRecord(a.db, 'dayNotes', {
      id: dayId.note('2026-10-06'),
      date: '2026-10-06',
      note: 'Handy',
      completedAt: null,
    });
    await new Promise((r) => setTimeout(r, 5));
    await saveRecord(b.db, 'dayNotes', {
      id: dayId.note('2026-10-06'),
      date: '2026-10-06',
      note: 'Laptop',
      completedAt: null,
    });
    await a.engine.sync();
    await b.engine.sync();
    await a.engine.sync();
    expect((await a.db.dayNotes.get('n:2026-10-06'))?.note).toBe('Laptop');
    expect(await b.db.dayNotes.where('date').equals('2026-10-06').count()).toBe(1);
  });

  it('works offline and catches up when the connection returns', async () => {
    let online = false;
    const a = device('offline', { online: () => online });
    await saveRecord(a.db, 'foodEntries', entry());
    await expect(a.engine.sync()).rejects.toThrow();
    expect(a.engine.getState().status).toBe('offline');
    expect(await a.db.outbox.count()).toBe(1);
    online = true;
    const s = await a.engine.sync();
    expect(s.pushed).toBe(1);
    expect(a.engine.getState().status).toBe('idle');
  });

  it('uploads a record written again during its push without another trigger', async () => {
    const db = new UserDb(`again-${uuidv7()}`);
    const e = entry({ date: '2026-10-05', grams: 60 });
    let pushes = 0;
    const engine = new SyncEngine(db, {
      writeDebounceMs: 20,
      fetch: async (path, init) => {
        const answer = await server(path, init);
        // The server has the first version, the device does not know it yet.
        if (path === '/api/sync/push' && ++pushes === 1)
          await patchRecord(db, 'foodEntries', e.id, { grams: 90 });
        return answer;
      },
    });
    engine.start();
    try {
      // Past the first run and what it wrote, so only the writes below can trigger one.
      await vi.waitFor(() => expect(engine.getState().lastSyncAt).not.toBeNull(), { timeout: 5000 });
      await new Promise((r) => setTimeout(r, 300));
      await saveRecord(db, 'foodEntries', e);
      const b = device('again-b');
      await vi.waitFor(
        async () => {
          await b.engine.sync();
          expect((await b.db.foodEntries.get(e.id))?.grams).toBe(90);
        },
        { timeout: 5000, interval: 100 },
      );
      expect(pushes).toBe(2);
    } finally {
      engine.stop();
    }
  });

  it('gets the steps the shortcut sent and keeps kcal typed on the device', async () => {
    const phone = device('steps-phone');
    const app = new TestClient(ctx.app, { cookie });
    const token = (await app.post('/api/steps/token')).json.token as string;
    const shortcut = new TestClient(ctx.app, { authorization: `Bearer ${token}` });
    const send = (steps: string) =>
      shortcut.post('/api/steps/import', { stepDates: '2026-10-08', stepValues: steps, now: '2026-10-08' });

    expect((await send('8000')).json.days[0].written).toBe(true);
    await phone.engine.sync();
    const id = dayId.steps('2026-10-08');
    const pulled = (await phone.db.exerciseEntries.get(id))!;
    expect(pulled).toMatchObject({ typeKey: 'steps', steps: 8000 });

    await patchRecord(phone.db, 'exerciseEntries', id, { kcal: 290 });
    await phone.engine.sync();
    await send('9500');
    await phone.engine.sync();
    expect(await phone.db.exerciseEntries.get(id)).toMatchObject({ steps: 9500, kcal: 290, minutes: 95 });
  });

  describe('pins', () => {
    it('converges pin, unpin and pin again on two devices', async () => {
      const a = device('pin-a');
      const b = device('pin-b');
      const target = { kind: 'food', ref: 'bls:C133000', name: 'Haferflocken' } as const;
      await setPinned(a.db, target, true);
      await a.engine.sync();
      await b.engine.sync();
      expect((await readPinIndex(b.db)).isPinned(target)).toBe(true);
      await setPinned(b.db, target, false);
      await b.engine.sync();
      await a.engine.sync();
      expect((await readPinIndex(a.db)).isPinned(target)).toBe(false);
      await new Promise((r) => setTimeout(r, 5));
      await setPinned(a.db, target, true);
      await a.engine.sync();
      await b.engine.sync();
      expect((await readPinIndex(b.db)).isPinned(target)).toBe(true);
      expect(await b.db.pins.count()).toBe(1);
    });

    it('brings a pin that saved a quick entry as an own food to the other device', async () => {
      const a = device('pinc-a');
      const b = device('pinc-b');
      const id = await logQuickEntry(a.db, '2026-10-08', {
        meal: 0,
        text: 'Kaffee to go',
        kcal: 120,
        proteinG: null,
        carbsG: null,
        fatG: null,
      });
      const { target } = await pinCreating(a.db, entryPin((await a.db.foodEntries.get(id))!) as PinSource);
      await a.engine.sync();
      await b.engine.sync();
      expect((await readPinIndex(b.db)).isPinned(target)).toBe(true);
      expect(await b.db.customFoods.get(target.ref)).toMatchObject({ name: 'Kaffee to go', deleted: false });
      expect(await b.db.foodEntries.get(id)).toMatchObject({ foodId: target.ref, source: 'custom' });
    });
  });

  it('reports an expired session', async () => {
    const db = new UserDb(`unauth-${uuidv7()}`);
    let called = false;
    const engine = new SyncEngine(db, {
      fetch: async (p, i) => ctx.app.request(p, i),
      onUnauthorized: () => (called = true),
    });
    await expect(engine.sync()).rejects.toThrow('HTTP 401');
    expect(engine.getState().status).toBe('unauthorized');
    expect(called).toBe(true);
  });

  it('skips changes of a table this app version does not know and asks for an update', async () => {
    const a = device('future-writer');
    const b = device('future-reader');
    const e = entry();
    await saveRecord(a.db, 'foodEntries', e);
    await a.engine.sync();
    // The server (a newer version) also sends a table and a record shape this device cannot store.
    const engine = new SyncEngine(b.db, {
      fetch: async (path, init) => {
        const headers = new Headers(init?.headers);
        headers.set('cookie', cookie);
        const res = await ctx.app.request(path, { ...init, headers });
        if (!path.startsWith('/api/sync/pull')) return res;
        const body = (await res.json()) as { changes: unknown[] };
        body.changes.unshift(
          { table: 'waterEntries', data: { id: 'x', updatedAt: 1, deleted: false, ml: 250 } },
          { table: 'weightEntries', data: { id: 'w:1999-01-01', updatedAt: 1, deleted: false, kg: 'viel' } },
        );
        return new Response(JSON.stringify(body), { status: 200 });
      },
    });
    await engine.sync();
    expect(await b.db.foodEntries.get(e.id)).toBeTruthy();
    expect(await b.db.weightEntries.get('w:1999-01-01')).toBeUndefined();
    expect(engine.getState()).toMatchObject({ status: 'idle', needsUpdate: true });
    expect((await b.db.kv.get('sync.cursor'))?.value).toBeGreaterThan(0);
  });

  it('brings the meals of a day to an app that learned the table with its update', async () => {
    const a = device('meals-writer');
    const meal = {
      id: dayId.diaryMeal('2026-10-07', 1),
      date: '2026-10-07',
      name: 'Kuchen bei Oma',
      eatenAt: 1000,
      slot: 1,
      timeEdited: false,
      bolus: null,
    };
    await saveRecord(a.db, 'diaryMeals', meal);
    await a.engine.sync();

    // The app version before the table: the server's rows of it mean nothing to this device.
    const db = new UserDb(`meals-reader-${uuidv7()}`);
    const old = new SyncEngine(db, {
      appVersion: '1',
      fetch: async (path, init) => {
        const res = await server(path, init);
        if (!path.startsWith('/api/sync/pull')) return res;
        const body = (await res.json()) as { changes: { table: string }[] };
        for (const c of body.changes) if (c.table === 'diaryMeals') c.table = 'unknownToThisVersion';
        return new Response(JSON.stringify(body), { status: 200 });
      },
    });
    await old.sync();
    expect(old.getState().needsUpdate).toBe(true);
    expect(await db.diaryMeals.get(meal.id)).toBeUndefined();

    const updated = device('meals-reader', { appVersion: '2', db });
    await updated.engine.sync();
    expect(await db.diaryMeals.get(meal.id)).toMatchObject({ name: 'Kuchen bei Oma', slot: 1 });
    expect(updated.engine.getState().needsUpdate).toBe(false);
  });

  it('renames a logged package on one device and the other shows its own name (exerciseEntries.groupName)', async () => {
    const phone = device('package-phone');
    const laptop = device('package-laptop');
    const part = (typeKey: string, name: string, minutes: number) => ({
      typeKey,
      name,
      minutes,
      intensity: 'moderate' as const,
      met: 5,
      weightKg: 80,
      kcal: 200,
      note: null,
      group: 'p',
    });
    const ids = await logTrainings(phone.db, '2026-10-07', [
      part('running', 'Laufen', 30),
      part('stretching', 'Dehnen', 10),
    ]);
    const groupId = (await phone.db.exerciseEntries.get(ids[0]!))!.groupId!;
    await phone.engine.sync();
    await laptop.engine.sync();
    expect((await laptop.db.exerciseEntries.get(ids[0]!))!.groupName).toBeNull();

    const entries = await trainingGroupEntries(phone.db, groupId, '2026-10-07');
    await saveTrainingGroupDraft(phone.db, { ...draftFromTrainingEntries(entries), name: 'Morgenrunde' });
    await phone.engine.sync();
    await laptop.engine.sync();
    for (const id of ids) expect((await laptop.db.exerciseEntries.get(id))!.groupName).toBe('Morgenrunde');
  });

  it('keeps a field of a newer app version when a meal is patched', async () => {
    const a = device('meals-patch');
    const id = uuidv7();
    await saveRecord(a.db, 'diaryMeals', {
      id,
      date: '2026-10-07',
      name: 'Mittag',
      eatenAt: 1000,
      slot: 1,
      timeEdited: false,
      bolus: null,
    });
    await a.db.diaryMeals.update(id, { futureField: 'bleibt' } as never);
    await patchRecord(a.db, 'diaryMeals', id, { name: 'Brunch' });
    expect(await a.db.diaryMeals.get(id)).toMatchObject({ name: 'Brunch', futureField: 'bleibt' });
  });

  describe('meals of a day', () => {
    const DATE = '2026-10-01';
    const item = {
      foodId: null,
      source: 'quick' as const,
      name: 'Apfel',
      brand: null,
      grams: null,
      portionLabel: null,
      portionGrams: null,
      quantity: 1,
      per100: null,
      nutrients: { ENERCC: 50 },
    };
    const newMeal = (d: UserDb, date: string) =>
      prepareMealTarget(d, { date, meal: 0, dm: 'new' }, Date.now());

    it('lets two devices rename the same meal without a record into one', async () => {
      const date = '2026-10-02';
      const a = device('rename-a');
      const b = device('rename-b');
      await saveRecord(a.db, 'foodEntries', entry({ date, meal: 1 }));
      await a.engine.sync();
      await b.engine.sync();
      const [onA] = await readDay(a.db, date);
      const [onB] = await readDay(b.db, date);
      await renameDiaryMeal(a.db, onA!, 'Brunch');
      await renameDiaryMeal(b.db, onB!, 'Kuchen');
      await a.engine.sync();
      await b.engine.sync();
      await a.engine.sync();
      const names = [(await readDay(a.db, date))[0]!.name, (await readDay(b.db, date))[0]!.name];
      expect(names[0]).toBe('Kuchen');
      expect(names[1]).toBe('Kuchen');
      expect(await a.db.diaryMeals.where('date').equals(date).count()).toBe(1);
    });

    it('shows two meals when two offline devices each start one', async () => {
      const date = '2026-10-03';
      const a = device('offline-a');
      const b = device('offline-b');
      await logItems(a.db, [item], await newMeal(a.db, date));
      await logItems(b.db, [item], await newMeal(b.db, date));
      await a.engine.sync();
      await b.engine.sync();
      await a.engine.sync();
      expect(await readDay(a.db, date)).toHaveLength(2);
      expect((await readDay(b.db, date)).map((m) => m.id)).toEqual(
        (await readDay(a.db, date)).map((m) => m.id),
      );
    });

    it('brings a meal back when an entry of another device arrives after its entries were deleted', async () => {
      const date = '2026-10-04';
      const a = device('late-a');
      const b = device('late-b');
      const [first] = await logItems(a.db, [item], await newMeal(a.db, date));
      await a.engine.sync();
      await b.engine.sync();
      const [meal] = await readDay(b.db, date);
      await logItems(
        b.db,
        [item],
        await prepareMealTarget(b.db, { date, meal: 0, dm: meal!.id }, Date.now()),
      );
      await deleteRecord(a.db, 'foodEntries', first!);
      await a.engine.sync();
      expect(await readDay(a.db, date)).toEqual([]);
      await b.engine.sync();
      await a.engine.sync();
      expect((await readDay(a.db, date)).map((m) => [m.id, m.name])).toEqual([[meal!.id, meal!.name]]);
    });

    it('shows a placeholder until the meal of an entry arrives', async () => {
      const date = '2026-10-05';
      const a = device('order-a');
      const target = await newMeal(a.db, date);
      await logItems(a.db, [item], target);
      const db = new UserDb(`order-b-${uuidv7()}`);
      const stored = (await a.db.foodEntries.where('date').equals(date).toArray())[0]!;
      await db.foodEntries.put(stored);
      expect((await readDay(db, date))[0]).toMatchObject({ id: target.diaryMealId, virtual: true });
      await a.engine.sync();
      await device('order-b', { db }).engine.sync();
      expect((await readDay(db, date))[0]).toMatchObject({ name: 'Frühstück', virtual: false });
    });

    it('puts an entry of an older app into the meal of its index', async () => {
      const date = DATE;
      const a = device('older-a');
      await logItems(a.db, [item], await newMeal(a.db, date));
      const [meal] = await readDay(a.db, date);
      await a.engine.sync();
      const { diaryMealId: _, ...old } = entry({ date, meal: meal!.slot, loggedAt: meal!.eatenAt + 1 });
      await server('/api/sync/push', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          records: [{ table: 'foodEntries', data: { ...old, updatedAt: 5, deleted: false } }],
        }),
      });
      await a.engine.sync();
      expect((await readDay(a.db, date)).map((m) => [m.id, m.entries.length])).toEqual([[meal!.id, 2]]);
    });

    it('restores a backup from before meals existed', async () => {
      const a = device('backup-old');
      const e = entry({ date: '2026-10-06', meal: 2 });
      const backup = {
        app: 'fleisch-teufel' as const,
        exportedAt: new Date().toISOString(),
        version: '1',
        foodEntries: [{ ...e, updatedAt: 5, deleted: false }],
      };
      await restoreBackup(a.db, backup);
      expect((await readDay(a.db, '2026-10-06')).map((m) => m.slot)).toEqual([2]);
    });
  });

  it('keeps "update the app" across starts and loads everything again after an update', async () => {
    const a = device('update-writer');
    const e = entry({ name: 'Neues Feld' });
    await saveRecord(a.db, 'foodEntries', e);
    await a.engine.sync();
    // Version 1 of the app cannot read this record (as if it had a shape only a newer version knows).
    const db = new UserDb(`update-reader-${uuidv7()}`);
    const old = new SyncEngine(db, {
      appVersion: '1',
      fetch: async (path, init) => {
        const res = await server(path, init);
        if (!path.startsWith('/api/sync/pull')) return res;
        const body = (await res.json()) as { changes: { data: { id: string; grams: unknown } }[] };
        for (const c of body.changes) if (c.data.id === e.id) c.data.grams = 'viel';
        return new Response(JSON.stringify(body), { status: 200 });
      },
    });
    await old.sync();
    expect(old.getState().needsUpdate).toBe(true);
    expect(await db.foodEntries.get(e.id)).toBeUndefined();
    expect((await db.kv.get('sync.needsUpdate'))?.value).toEqual({ version: '1' });

    // Restarted with the same version: the flag is back, the cursor stays.
    const calls: string[] = [];
    const again = device('update-reader', { db, appVersion: '1', calls });
    await again.engine.sync();
    expect(again.engine.getState().needsUpdate).toBe(true);
    expect(calls.find((p) => p.startsWith('/api/sync/pull'))).not.toContain('since=0&');
    expect(await db.foodEntries.get(e.id)).toBeUndefined();

    // Updated: the first pull starts at 0, the skipped record arrives and the flag is gone.
    calls.length = 0;
    const updated = device('update-reader', { db, appVersion: '2', calls });
    await updated.engine.sync();
    expect(calls.find((p) => p.startsWith('/api/sync/pull'))).toContain('since=0&');
    expect(await db.foodEntries.get(e.id)).toMatchObject({ grams: 60 });
    expect(updated.engine.getState().needsUpdate).toBe(false);
    expect(await db.kv.get('sync.needsUpdate')).toBeUndefined();
  });

  it('drops a record the server rejected, keeps it in the list and reloads from the server', async () => {
    const calls: string[] = [];
    const a = device('rejected', { calls });
    const e = entry({ name: 'Gültig' });
    await saveRecord(a.db, 'foodEntries', e);
    await a.engine.sync();
    expect((await a.db.kv.get('sync.cursor'))?.value).toBeGreaterThan(0);
    // Broken on the device, bypassing the write checks: an invalid edit and a stray steps copy.
    const broken = { ...(await a.db.foodEntries.get(e.id))!, meal: 9, updatedAt: Date.now() + 1000 };
    const stray = strayStepsCopy();
    await a.db.foodEntries.put(broken);
    await a.db.exerciseEntries.put(stray);
    await a.db.outbox.bulkPut([
      { key: `foodEntries:${e.id}`, table: 'foodEntries', id: e.id, updatedAt: broken.updatedAt },
      {
        key: `exerciseEntries:${stray.id}`,
        table: 'exerciseEntries',
        id: stray.id,
        updatedAt: stray.updatedAt,
      },
    ]);
    calls.length = 0;
    const s = await a.engine.sync();
    expect(s.rejected).toBe(2);
    expect(a.engine.getState()).toMatchObject({ status: 'idle', rejected: 2 });
    expect(await a.db.outbox.count()).toBe(0);
    // Gone from the device (no tombstone), the server's valid version is back.
    expect(await a.db.exerciseEntries.get(stray.id)).toBeUndefined();
    expect(await a.db.foodEntries.get(e.id)).toMatchObject({ meal: 1, name: 'Gültig' });
    expect(calls.find((p) => p.startsWith('/api/sync/pull'))).toContain('since=0&');
    const list = (await a.db.kv.get('sync.rejected'))?.value as {
      table: string;
      id: string;
      error: string;
      record: { id: string; kcal?: number };
    }[];
    expect(list.map((r) => r.record.id).sort()).toEqual([e.id, stray.id].sort());
    expect(list.find((r) => r.id === stray.id)).toMatchObject({
      table: 'exerciseEntries',
      error: `id must be ${dayId.steps('2026-10-08')}`,
      record: { kcal: 333 },
    });
    // A second run sends nothing again and pulls from where it stopped.
    calls.length = 0;
    expect((await a.engine.sync()).rejected).toBe(0);
    expect(calls.find((p) => p.startsWith('/api/sync/pull'))).not.toContain('since=0&');
  });

  it('a restored backup never undoes newer server changes or deletions', async () => {
    const a = device('backup-source');
    const kept = entry({ name: 'Bleibt' });
    const gone = entry({ name: 'Später gelöscht' });
    const food = {
      id: uuidv7(),
      name: 'Alter Name',
      brand: null,
      barcode: null,
      unit: 'g' as const,
      nutrients: {},
      portions: [],
    };
    await saveRecord(a.db, 'foodEntries', kept);
    await saveRecord(a.db, 'foodEntries', gone);
    await saveRecord(a.db, 'customFoods', food);
    await a.engine.sync();
    const backup = await createBackup(a.db, 'test');
    // Only in the backup: a record that never reached the server.
    const lost = { ...entry({ name: 'Nur in der Sicherung' }), updatedAt: 1_000, deleted: false };
    (backup.foodEntries as unknown[]).push(lost);
    // After the backup: one deletion, one rename.
    await deleteRecord(a.db, 'foodEntries', gone.id);
    await patchRecord(a.db, 'customFoods', food.id, { name: 'Neuer Name' });
    await a.engine.sync();

    // A device that syncs first (as "Daten & Sync" does), and one that restores without it.
    for (const syncFirst of [true, false]) {
      const b = device(`backup-target-${syncFirst}`);
      if (syncFirst) await b.engine.sync();
      const r = await restoreBackup(b.db, backup);
      if (syncFirst) expect(r.restored).toBe(1);
      await b.engine.sync();
      expect(await b.db.foodEntries.get(gone.id)).toMatchObject({ deleted: true });
      expect(await b.db.customFoods.get(food.id)).toMatchObject({ name: 'Neuer Name' });
      expect(await b.db.foodEntries.get(kept.id)).toMatchObject({ deleted: false });
      expect(await b.db.foodEntries.get(lost.id)).toMatchObject({ name: 'Nur in der Sicherung' });
    }
    // The server agrees: another device sees the deletion, the new name and the missing record.
    const c = device('backup-check');
    await c.engine.sync();
    expect(await c.db.foodEntries.get(gone.id)).toMatchObject({ deleted: true });
    expect(await c.db.customFoods.get(food.id)).toMatchObject({ name: 'Neuer Name' });
    expect(await c.db.foodEntries.get(lost.id)).toMatchObject({ updatedAt: 1_000, deleted: false });
  });

  it('reports a storage error as an error, not as offline', async () => {
    const a = device('broken');
    await saveRecord(a.db, 'foodEntries', entry());
    a.db.close();
    await expect(a.engine.sync()).rejects.toThrow();
    expect(a.engine.getState().status).toBe('error');
    expect(a.engine.getState().error).toBeTruthy();
  });

  it('pushes records even when a photo upload fails, and reports the failure afterwards', async () => {
    const a = device('photo-fail');
    const b = device('photo-fail-reader');
    let photosDown = true;
    a.engine = new SyncEngine(a.db, {
      fetch: async (path, init) => {
        if (photosDown && path.startsWith('/api/photos/')) return new Response(null, { status: 503 });
        const headers = new Headers(init?.headers);
        headers.set('cookie', cookie);
        return ctx.app.request(path, { ...init, headers });
      },
    });
    const photoId = await storePhoto(a.db, new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1])]));
    const e = entry({ photoId, photoIds: [photoId] });
    await saveRecord(a.db, 'foodEntries', e);
    await expect(a.engine.sync()).rejects.toThrow('HTTP 503');
    expect(a.engine.getState().status).toBe('error');
    // The record is on the server, the photo is still waiting.
    await b.engine.sync();
    expect(await b.db.foodEntries.get(e.id)).toBeTruthy();
    expect((await a.db.photos.get(photoId))?.uploaded).toBe(0);
    photosDown = false;
    await a.engine.sync();
    expect(a.engine.getState().status).toBe('idle');
    expect((await a.db.photos.get(photoId))?.uploaded).toBe(1);
  });

  it('re-versions records a device stamped in the future and learns its clock offset', async () => {
    const a = device('fast-clock');
    const b = device('fast-clock-reader');
    const e = entry();
    await saveRecord(a.db, 'foodEntries', e);
    // As written by a device whose clock runs ten minutes ahead.
    const future = Date.now() + 10 * 60_000;
    await a.db.foodEntries.update(e.id, { updatedAt: future });
    await a.db.outbox.update(`foodEntries:${e.id}`, { updatedAt: future });
    const s = await a.engine.sync();
    expect(s.rejected).toBe(0);
    expect(await a.db.outbox.count()).toBe(0);
    const local = (await a.db.foodEntries.get(e.id))!;
    expect(local.updatedAt).toBeLessThan(future);
    await b.engine.sync();
    expect((await b.db.foodEntries.get(e.id))?.updatedAt).toBe(local.updatedAt);
    // The clock looked fine to the server (same process), so no offset is applied.
    expect(a.db.clockOffset).toBe(0);
  });

  it('prunes old uploaded photos nothing references, never pending ones', async () => {
    const a = device('prune');
    const old = Date.now() - 40 * 24 * 60 * 60 * 1000;
    const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1]);
    const orphan = await storePhoto(a.db, new Blob([bytes]));
    const used = await storePhoto(a.db, new Blob([bytes]));
    const pending = await storePhoto(a.db, new Blob([bytes]));
    await a.db.photos.update(orphan, { uploaded: 1, createdAt: old });
    await a.db.photos.update(used, { uploaded: 1, createdAt: old });
    await a.db.photos.update(pending, { createdAt: old });
    await saveRecord(a.db, 'foodEntries', entry({ photoId: used, photoIds: [used] }));
    expect(await pruneLocalPhotos(a.db)).toBe(1);
    expect((await a.db.photos.toArray()).map((p) => p.id).sort()).toEqual([pending, used].sort());
  });

  it('refuses invalid local writes before they reach the outbox', async () => {
    const a = device('invalid');
    await expect(saveRecord(a.db, 'foodEntries', entry({ meal: 9 }))).rejects.toThrow();
    expect(await a.db.outbox.count()).toBe(0);
  });

  it('uploads a meal photo before the meal and lets another device download it', async () => {
    const phone = device('photo-phone');
    const laptop = device('photo-laptop');
    const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5]);
    const photoId = await storePhoto(phone.db, new Blob([bytes], { type: 'image/jpeg' }));
    await saveRecord(phone.db, 'meals', {
      id: uuidv7(),
      name: 'Spaghetti',
      photoId,
      cookedGrams: null,
      items: [
        {
          foodId: null,
          source: 'quick',
          name: 'Spaghetti',
          brand: null,
          grams: null,
          portionLabel: null,
          portionGrams: null,
          quantity: 1,
          per100: null,
          nutrients: { ENERCC: 600 },
        },
      ],
    });
    await phone.engine.sync();
    expect((await phone.db.photos.get(photoId))?.uploaded).toBe(1);

    await laptop.engine.sync();
    const [meal] = await laptop.db.meals.toArray();
    expect(meal?.photoId).toBe(photoId);
    const blob = await loadPhoto(laptop.db, photoId, (path, init) => {
      const headers = new Headers(init?.headers);
      headers.set('cookie', cookie);
      return Promise.resolve(ctx.app.request(path, { ...init, headers }));
    });
    expect(new Uint8Array(await new Response(blob).arrayBuffer())).toEqual(bytes);
  });

  it('a group keeps its photo: two devices adopt an old group once, a later meal change never reaches it', async () => {
    const phone = device('own-phone');
    const laptop = device('own-laptop');
    const fetchFn = (path: string, init?: RequestInit) => server(path, init);
    const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 7, 7, 7]);
    const p1 = await storePhoto(phone.db, new Blob([bytes], { type: 'image/jpeg' }));
    const mealId = uuidv7();
    const groupId = uuidv7();
    await saveRecord(phone.db, 'meals', {
      id: mealId,
      name: 'Bowl',
      photoId: p1,
      cookedGrams: null,
      items: [
        {
          foodId: null,
          source: 'quick',
          name: 'Bowl',
          brand: null,
          grams: null,
          portionLabel: null,
          portionGrams: null,
          quantity: 1,
          per100: null,
          nutrients: { ENERCC: 600 },
        },
      ],
    });
    // As an app version before the rule logged it: no photo list of its own.
    const ids = [uuidv7(), uuidv7()];
    for (const [i, id] of ids.entries())
      await saveRecord(
        phone.db,
        'foodEntries',
        entry({ id, date: '2026-10-01', loggedAt: i + 1, mealId, groupId }),
      );
    // Both devices see the old group before either adopted it, then both adopt it.
    await phone.engine.sync();
    await laptop.engine.sync();
    await phone.engine.sync();
    await laptop.engine.sync();
    await phone.engine.sync();
    for (const d of [phone.db, laptop.db]) {
      const rows = (await d.foodEntries.bulkGet(ids)).map((e) => [e?.photoId, e?.photoIds]);
      expect(rows).toEqual([
        [p1, [p1]],
        [p1, [p1]],
      ]);
      expect(await d.outbox.count()).toBe(0);
    }
    const versions = (await laptop.db.foodEntries.bulkGet(ids)).map((e) => e!.updatedAt);
    await laptop.engine.sync();
    expect((await laptop.db.foodEntries.bulkGet(ids)).map((e) => e!.updatedAt)).toEqual(versions);

    // The meal gets another photo and is deleted on the phone: the laptop's group keeps the first one.
    const p2 = await storePhoto(phone.db, new Blob([bytes], { type: 'image/jpeg' }));
    await patchRecord(phone.db, 'meals', mealId, { photoId: p2 });
    await deleteRecord(phone.db, 'meals', mealId);
    await phone.engine.sync();
    await laptop.engine.sync();
    const first = (await laptop.db.foodEntries.get(ids[0]!))!;
    expect(groupPicture(first, await laptop.db.meals.get(mealId)).ids).toEqual([p1]);
    // The server's housekeeping keeps the photo the group names (the meal no longer does), so a new
    // device still loads it.
    await cleanupPhotos(ctx.db, Date.now() + PHOTO_GRACE_MS + 60_000);
    const fresh = device('own-fresh');
    await fresh.engine.sync();
    const blob = await loadPhoto(fresh.db, p1, fetchFn);
    expect(new Uint8Array(await new Response(blob).arrayBuffer())).toEqual(bytes);
  });

  it('a package keeps its photo: two devices adopt an old one once, a later training change never reaches it', async () => {
    const phone = device('pack-phone');
    const laptop = device('pack-laptop');
    const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 8, 8, 8]);
    const jpeg = () => new Blob([bytes], { type: 'image/jpeg' });
    const p1 = await storePhoto(phone.db, jpeg());
    const { templateId, ids } = await oldPackage(phone.db, '2026-10-03', p1);
    await phone.engine.sync();
    await laptop.engine.sync();
    await phone.engine.sync();
    await laptop.engine.sync();
    await phone.engine.sync();
    const rows = async (d: UserDb) =>
      (await d.exerciseEntries.bulkGet(ids)).map((e) => [e!.photoIds, e!.updatedAt]);
    expect((await rows(phone.db)).map(([list]) => list)).toEqual([[p1], [p1]]);
    expect(await rows(laptop.db)).toEqual(await rows(phone.db));
    for (const d of [phone.db, laptop.db]) expect(await d.outbox.count()).toBe(0);

    const p2 = await storePhoto(phone.db, jpeg());
    await patchRecord(phone.db, 'exerciseTemplates', templateId, { photoId: p2 });
    await deleteRecord(phone.db, 'exerciseTemplates', templateId);
    await phone.engine.sync();
    await laptop.engine.sync();
    const first = (await laptop.db.exerciseEntries.get(ids[0]!))!;
    expect(groupPicture(first, await laptop.db.exerciseTemplates.get(templateId)).ids).toEqual([p1]);
    // Only the training entries name the first photo now: the housekeeping keeps it for a new device.
    await cleanupPhotos(ctx.db, Date.now() + PHOTO_GRACE_MS + 60_000);
    const fresh = device('pack-fresh');
    await fresh.engine.sync();
    const blob = await loadPhoto(fresh.db, p1, (path, init) => server(path, init));
    expect(new Uint8Array(await new Response(blob).arrayBuffer())).toEqual(bytes);
  });

  it('an offline edit of an old package beats the takeover of another device, the list comes with the next runs', async () => {
    const phone = device('edit-phone');
    const { ids } = await oldPackage(phone.db, '2026-10-04', 'edit-photo');
    const uploaded = (await phone.db.exerciseEntries.bulkGet(ids)) as ExerciseEntry[];
    // The run uploads the package and then adopts it here: back to the uploaded records, as on an older app.
    await phone.engine.sync();
    await phone.db.exerciseEntries.bulkPut(uploaded);
    await phone.db.outbox.clear();
    const laptop = device('edit-laptop');
    // The phone edits offline; the laptop adopts and uploads meanwhile.
    await patchRecord(phone.db, 'exerciseEntries', ids[0]!, { note: 'offline' });
    await laptop.engine.sync();
    await laptop.engine.sync();
    expect((await laptop.db.exerciseEntries.get(ids[0]!))!.photoIds).toEqual(['edit-photo']);
    for (let i = 0; i < 3; i++) {
      await phone.engine.sync();
      await laptop.engine.sync();
    }
    for (const d of [phone.db, laptop.db]) {
      const [a, b] = await d.exerciseEntries.bulkGet(ids);
      expect(a).toMatchObject({ note: 'offline', photoIds: ['edit-photo'] });
      expect(b).toMatchObject({ note: null, photoIds: ['edit-photo'] });
      expect(await d.outbox.count()).toBe(0);
    }
  });

  it('emptied lists of a deleted meal come back on two devices; a later removal sticks on both', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: EMPTIED_UNTIL + 86_400_000 });
    try {
      const phone = device('emptied-phone');
      const laptop = device('emptied-laptop');
      const mealId = uuidv7();
      const groupId = uuidv7();
      const emptiedAt = EMPTIED_UNTIL - 3_600_000;
      await importRecord(phone.db, 'meals', {
        id: mealId,
        name: 'Bowl',
        photoId: 'emptied-photo',
        cookedGrams: null,
        items: [
          {
            foodId: null,
            source: 'quick',
            name: 'Bowl',
            brand: null,
            grams: null,
            portionLabel: null,
            portionGrams: null,
            quantity: 1,
            per100: null,
            nutrients: { ENERCC: 600 },
          },
        ],
        deleted: true,
        purgedAt: null,
        updatedAt: emptiedAt - 1000,
      });
      // As the first takeover left the group: an empty list because the meal was deleted.
      const ids = [uuidv7(), uuidv7()];
      for (const [i, id] of ids.entries())
        await importRecord(phone.db, 'foodEntries', {
          ...entry({ id, date: '2026-10-02', loggedAt: i + 1, mealId, groupId, photoIds: [] }),
          deleted: false,
          updatedAt: emptiedAt,
        });
      const lists = async (d: UserDb) => (await d.foodEntries.bulkGet(ids)).map((e) => e?.photoIds);
      // Both repair on their own (the laptop pulls the emptied lists before the phone uploaded its repair).
      await phone.engine.sync();
      await laptop.engine.sync();
      for (const d of [phone.db, laptop.db]) {
        expect(await lists(d)).toEqual([['emptied-photo'], ['emptied-photo']]);
        expect((await d.foodEntries.get(ids[0]!))!.updatedAt).toBe(emptiedAt + 1);
      }
      await phone.engine.sync();
      await laptop.engine.sync();
      await phone.engine.sync();
      for (const d of [phone.db, laptop.db]) expect(await d.outbox.count()).toBe(0);

      const rows = await groupEntries(phone.db, groupId, '2026-10-02');
      await saveGroupDraft(phone.db, {
        ...draftFromEntries(rows, 'Bowl'),
        removedPhotoIds: ['emptied-photo'],
      });
      await phone.engine.sync();
      await laptop.engine.sync();
      await laptop.engine.sync();
      await phone.engine.sync();
      for (const d of [phone.db, laptop.db]) expect(await lists(d)).toEqual([[], []]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('re-uploads everything after the server database was rolled back', async () => {
    type ResetInfo = Parameters<NonNullable<SyncEngineOptions['onReset']>>[0];
    const resets: Record<string, ResetInfo[]> = { a: [], b: [] };
    const a = device('restore-a', { onReset: (i) => resets.a!.push(i) });
    const b = device('restore-b', { onReset: (i) => resets.b!.push(i) });
    await a.engine.sync();
    await b.engine.sync();
    // The backup: everything up to here.
    const [{ last: snapshot } = { last: 0 }] = (await ctx.db.execute(
      sql`select last_value as last from sync_seq`,
    )) as unknown as { last: number }[];

    const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 9, 8, 7]);
    const photoId = await storePhoto(a.db, new Blob([bytes], { type: 'image/jpeg' }));
    const ids: string[] = [];
    for (let i = 0; i < 3; i++) {
      const e = entry({ meal: 2, photoId: i === 0 ? photoId : null, photoIds: i === 0 ? [photoId] : null });
      ids.push(e.id);
      await saveRecord(a.db, 'foodEntries', e);
    }
    await a.engine.sync();
    await b.engine.sync();
    expect(await b.db.foodEntries.where('id').anyOf(ids).count()).toBe(3);

    // Restore the backup: the rows written after it are gone, the sequence is back.
    for (const t of Object.values(syncTables))
      await ctx.db.delete(t).where(gt(t.changeSeq, Number(snapshot)));
    await ctx.db.delete(photoRows).where(sql`${photoRows.id} = ${photoId}`);
    await ctx.db.execute(sql`select setval('sync_seq', ${Number(snapshot)})`);
    const lost = await server('/api/sync/pull?since=0&limit=1000').then((r) => r.json());
    expect(lost.changes.filter((c: { data: { id: string } }) => ids.includes(c.data.id))).toHaveLength(0);

    await a.engine.sync();
    expect(resets.a).toHaveLength(1);
    expect(resets.a![0]!.reason).toBe('reset');
    let local = 0;
    for (const t of SYNC_TABLES) local += await a.db.syncTable(t).count();
    expect(resets.a![0]!.records).toBe(local);
    expect(await a.db.outbox.count()).toBe(0);
    expect((await a.db.photos.get(photoId))?.uploaded).toBe(1);
    const back = await server('/api/sync/pull?since=0&limit=1000').then((r) => r.json());
    expect(back.changes.filter((c: { data: { id: string } }) => ids.includes(c.data.id))).toHaveLength(3);
    expect((await server(`/api/photos/${photoId}`)).status).toBe(200);

    // The other device learns of the restore by the new epoch and ends with the same records.
    await b.engine.sync();
    expect(resets.b).toHaveLength(1);
    expect(await b.db.outbox.count()).toBe(0);
    expect(await b.db.foodEntries.where('id').anyOf(ids).count()).toBe(3);
    expect((await a.engine.sync()).pulled).toBe(0);
    expect(resets.a).toHaveLength(1);
  });

  it('resets when the epoch changed although the cursor is still valid', async () => {
    const resets: { reason: string; records: number }[] = [];
    const a = device('epoch-a', { onReset: (i) => resets.push(i) });
    await saveRecord(a.db, 'foodEntries', entry({ meal: 3 }));
    await a.engine.sync();
    expect(resets).toHaveLength(0);
    const before = await a.db.foodEntries.toArray();
    await a.db.kv.put({ key: 'sync.epoch', value: 'old' });

    // Pull only, so the queued records stay visible.
    await a.engine.pull();
    expect(resets).toHaveLength(1);
    expect(resets[0]!.reason).toBe('epoch');
    expect(await a.db.outbox.count()).toBe(resets[0]!.records);
    expect(resets[0]!.records).toBeGreaterThanOrEqual(before.length);
    expect((await a.db.kv.get('sync.epoch'))?.value).not.toBe('old');
    expect(await a.db.kv.get('sync.cursor')).toBeUndefined();

    await a.engine.sync();
    expect(await a.db.outbox.count()).toBe(0);
    expect(await a.db.foodEntries.toArray()).toEqual(before);
    expect(resets).toHaveLength(1);
  });

  describe('shopping lists', () => {
    type Device = ReturnType<typeof device>;
    const later = () => new Promise((r) => setTimeout(r, 5));

    /** Two devices that both have the list with these entries. */
    async function pair(text: string) {
      const a = device('shop-a');
      const b = device('shop-b');
      const list = await startNewShoppingList(a.db);
      await renameShoppingList(a.db, list, 'Markt');
      const { ids } = await addShoppingEntries(a.db, list, text);
      await a.engine.sync();
      await b.engine.sync();
      return { a, b, list, ids };
    }

    const shown = async (db: UserDb, list: string) => {
      const { view } = (await readShoppingList(db, list))!;
      const mark = (e: ShoppingEntry) => `${e.doneAt === null ? '' : '✓ '}${e.item.text}`;
      return [
        ...view.ungrouped.map(mark),
        ...view.groups.map((g) => `${g.group.name}: ${g.entries.map(mark).join(', ')}`),
        ...view.hidden.map((e) => `Erledigt: ${e.item.text}`),
      ];
    };

    /** Syncs until both have everything, checks that they agree, and returns what they show. */
    async function converge(a: Device, b: Device, list: string) {
      await a.engine.sync();
      await b.engine.sync();
      await a.engine.sync();
      for (const t of [
        'shoppingLists',
        'shoppingGroups',
        'shoppingItems',
        'shoppingChecks',
        'shoppingPhotos',
      ] as const)
        expect(await a.db.syncTable(t).toArray(), t).toEqual(await b.db.syncTable(t).toArray());
      expect((await a.db.outbox.count()) + (await b.db.outbox.count())).toBe(0);
      const rows = await shown(a.db, list);
      expect(await shown(b.db, list)).toEqual(rows);
      return rows;
    }

    it('gets what a program with an access did and hands it what the device did', async () => {
      const { a, b, list, ids } = await pair('Milch\nBrot');
      const { token } = (await (
        await server('/api/shopping/tokens', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ name: 'Küche' }),
        })
      ).json()) as { token: string };
      const program = new TestClient(ctx.app, { authorization: `Bearer ${token}` });

      // The device renames while the program ticks: both stay.
      await editShoppingEntry(a.db, ids[0]!, 'Hafermilch');
      await program.post(`/api/shopping/lists/${list}/items`, { items: [{ text: 'Eier' }] });
      await program.req('PUT', `/api/shopping/items/${ids[0]}/done`, { done: true });
      await program.req('DELETE', `/api/shopping/items/${ids[1]}`);
      expect(await converge(a, b, list)).toEqual(['✓ Hafermilch', 'Eier']);

      await setShoppingDone(a.db, [ids[0]!], false);
      await a.engine.sync();
      const seen = (await program.get(`/api/shopping/lists/${list}`)).json;
      expect(seen.items.map((e: { text: string }) => e.text)).toEqual(['Hafermilch', 'Eier']);
    });

    it('keeps a tick and a change or a move made on two devices, whichever is synced first', async () => {
      for (const first of ['tick', 'edit'] as const) {
        const { a, b, list, ids } = await pair('Milch\nEier\nBrot');
        await setShoppingDone(a.db, [ids[0]!], true);
        await setShoppingDone(a.db, [ids[1]!], true);
        await later();
        await editShoppingEntry(b.db, ids[0]!, 'Hafermilch');
        await moveShoppingRows(b.db, list, [ids[0]!, ids[2]!, ids[1]!], [ids[1]!]);
        await (first === 'tick' ? a : b).engine.sync();
        const rows = await converge(a, b, list);
        expect(rows).toEqual(['✓ Hafermilch', 'Brot', '✓ Eier']);
      }
    });

    it('lets the later of two ticks win, taking back included, in one record', async () => {
      const { a, b, list, ids } = await pair('Milch\nEier');
      await setShoppingDone(a.db, [ids[0]!], true);
      await setShoppingDone(b.db, [ids[0]!], true);
      await converge(a, b, list);
      expect(await a.db.shoppingChecks.where('id').equals(`sc:${ids[0]}`).count()).toBe(1);
      // Taken back on one, later deleted and ticked on nothing: the taking back stays.
      await setShoppingDone(b.db, [ids[0]!], false);
      expect(await converge(a, b, list)).toEqual(['Milch', 'Eier']);
      // Both change it offline: the later one counts, although it is synced first.
      await setShoppingDone(a.db, [ids[1]!], true);
      await setShoppingDone(a.db, [ids[1]!], false);
      await later();
      await setShoppingDone(b.db, [ids[1]!], true);
      await b.engine.sync();
      expect(await converge(a, b, list)).toEqual(['Milch', '✓ Eier']);
    });

    it('puts away what is ticked where it is asked; what the other device does meanwhile stays', async () => {
      const { a, b, list, ids } = await pair('Milch\nEier\nBrot');
      await setShoppingDone(a.db, [ids[0]!, ids[1]!], true);
      expect(await converge(a, b, list)).toEqual(['✓ Milch', '✓ Eier', 'Brot']);
      // Offline one puts away, the other ticks a third, edits a ticked one and moves the other.
      await hideDoneShoppingEntries(a.db, list);
      await later();
      await setShoppingDone(b.db, [ids[2]!], true);
      await editShoppingEntry(b.db, ids[0]!, 'Hafermilch');
      await moveShoppingRows(b.db, list, [ids[1]!, ids[0]!, ids[2]!], [ids[1]!]);
      const rows = await converge(a, b, list);
      expect(rows[0]).toBe('✓ Brot');
      expect(rows.slice(1).sort()).toEqual(['Erledigt: Eier', 'Erledigt: Hafermilch']);
      // The later of taking back and putting away counts, whichever is synced first.
      await setShoppingDone(a.db, [ids[1]!], false);
      expect(await converge(a, b, list)).toEqual(['Eier', '✓ Brot', 'Erledigt: Hafermilch']);
      await hideDoneShoppingEntries(b.db, list);
      await later();
      await setShoppingDone(a.db, [ids[2]!], false);
      expect(await converge(a, b, list)).toEqual(['Eier', 'Brot', 'Erledigt: Hafermilch']);
    });

    it('takes the whole later record when one device edits and the other moves the same entry', async () => {
      const { a, b, list, ids } = await pair('Milch\nEier');
      await editShoppingEntry(a.db, ids[0]!, 'Hafermilch');
      await later();
      await moveShoppingRows(b.db, list, [ids[1]!, ids[0]!], [ids[0]!]);
      expect(await converge(a, b, list)).toEqual(['Eier', 'Milch']);
    });

    it('taking back a deletion of yesterday leaves what the other device did with it since', async () => {
      const { a, b, list, ids } = await pair('Milch\nEier\nBrot');
      const undo = await deleteShoppingEntries(a.db, ids);
      await keepDeletion(a.db, { key: 'k', scope: list, label: 'gelöscht' }, undo);
      await converge(a, b, list);
      // The other one brings two back, changes one and deletes the other again.
      await runUndo(b.db, [{ kind: 'restore', table: 'shoppingItems', ids: ids.slice(0, 2) }]);
      await editShoppingEntry(b.db, ids[0]!, 'Hafermilch');
      await deleteShoppingEntries(b.db, [ids[1]!]);
      expect(await converge(a, b, list)).toEqual(['Hafermilch']);
      const [kept] = await readKeptDeletions(a.db);
      await undoDeletion(a.db, kept!);
      expect(await converge(a, b, list)).toEqual(['Hafermilch', 'Brot']);
    });

    it('keeps what was typed when the ticked entry it opens again was deleted on the other device', async () => {
      const { a, b, list, ids } = await pair('Milch\nEier');
      await setShoppingDone(a.db, ids, true);
      await converge(a, b, list);
      await deleteShoppingEntries(b.db, ids);
      await later();
      // This one has not heard of it: both are ticked here.
      await sendShoppingDraft(a.db, list, 'Milch');
      await b.engine.sync();
      expect(await converge(a, b, list)).toEqual(['Milch']);
    });

    it('puts a known entry where the other device has dragged it', async () => {
      const { a, b, list, ids } = await pair('Milch\nEier');
      await createShoppingGroup(a.db, list, 'Kühlregal', [ids[0]!]);
      const { id: dairy } = await createShoppingGroup(a.db, list, 'Käsetheke', [ids[1]!]);
      await converge(a, b, list);
      await moveShoppingRows(b.db, list, [shoppingGroupKey(dairy!), ids[0]!, ids[1]!], [ids[0]!]);
      await setShoppingDone(b.db, ids, true);
      await deleteShoppingEntries(b.db, ids);
      expect(await converge(a, b, list)).toEqual([]);
      await addShoppingEntries(a.db, list, 'milch');
      expect(await converge(a, b, list)).toEqual(['Käsetheke: milch']);
    });

    it('orders the same on both when they move and add rows to the same place', async () => {
      const { a, b, list, ids } = await pair('a\nb\nc\nd');
      const [ia, ib, ic, id] = ids as [string, string, string, string];
      await addShoppingEntries(a.db, list, 'von a');
      await later();
      await addShoppingEntries(b.db, list, 'von b');
      await moveShoppingRows(a.db, list, [ia, ic, ib, id], [ic]);
      await moveShoppingRows(b.db, list, [ia, id, ib, ic], [id]);
      expect((await a.db.shoppingItems.get(ic))!.position).toBe((await b.db.shoppingItems.get(id))!.position);
      const rows = await converge(a, b, list);
      expect(rows).toEqual(['a', 'c', 'd', 'b', 'von a', 'von b']);
      // Between two equal positions there is no room: the next move numbers the section again.
      await moveShoppingRows(a.db, list, [ia, ic, ib, id], [ib]);
      expect(await converge(a, b, list)).toEqual(['a', 'c', 'b', 'd', 'von a', 'von b']);
    });

    it('ends up with one group when both make the emptied one of last week again', async () => {
      const { a, b, list, ids } = await pair('Milch\nEier\nQuark');
      const { id: group } = await createShoppingGroup(a.db, list, 'Kühlregal', [ids[0]!]);
      await deleteShoppingEntries(a.db, [ids[0]!]);
      expect(await converge(a, b, list)).toEqual(['Eier', 'Quark']);
      // Also an entry a program adds to the group by its id meets them there.
      await createShoppingGroup(a.db, list, 'Kühlregal', [ids[1]!]);
      await later();
      const second = await createShoppingGroup(b.db, list, 'kühlregal', [ids[2]!]);
      expect(second.id).toBe(group);
      const rows = await converge(a, b, list);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatch(/^kühlregal: (Eier, Quark|Quark, Eier)$/);
      await runUndo(b.db, second.undo);
      expect(await converge(a, b, list)).toEqual(['Quark', 'Kühlregal: Eier']);
      expect(await b.db.shoppingItems.get(ids[0]!)).toMatchObject({ deleted: true });
    });

    it('a deleted entry stays deleted everywhere, on the server and on a new device too', async () => {
      const { a, b, list, ids } = await pair('Milch\nEier');
      await deleteShoppingEntries(a.db, [ids[0]!]);
      expect(await converge(a, b, list)).toEqual(['Eier']);
      // The restored server gets everything again, tombstones included and without the device's own mark.
      const bodies: string[] = [];
      const again = new SyncEngine(b.db, {
        fetch: (path, init) => {
          if (path === '/api/sync/push') bodies.push(init!.body as string);
          return server(path, init);
        },
      });
      await b.db.kv.put({ key: 'sync.epoch', value: 'old' });
      await again.sync();
      expect(bodies.join()).toContain(ids[0]!);
      expect(bodies.join()).not.toContain('"gone"');
      const fresh = device('shop-fresh');
      await fresh.engine.sync();
      expect(await shown(fresh.db, list)).toEqual(['Eier']);
      expect(await fresh.db.shoppingItems.where('[listId+gone]').equals([list, 1]).primaryKeys()).toEqual([
        ids[0],
      ]);
    });

    it('shows what an older app version wrote, on its own device after the update and on the other', async () => {
      const { a, b, list, ids } = await pair('Milch\nEier');
      await deleteShoppingEntries(b.db, [ids[1]!]);
      expect(await converge(a, b, list)).toEqual(['Milch']);
      // The older app writes past the mark: a record as it came with the sync.
      const name = a.db.name;
      const old = (await a.db.shoppingItems.get(ids[1]!))!;
      a.db.close();
      const raw = new Dexie(name);
      raw.version(10).stores({ shoppingItems: 'id, listId', outbox: 'key, table' });
      const back = { ...old, deleted: false, updatedAt: old.updatedAt + 1 };
      await raw.table('shoppingItems').put(back);
      await raw.table('outbox').put({
        key: `shoppingItems:${old.id}`,
        table: 'shoppingItems',
        id: old.id,
        updatedAt: back.updatedAt,
      });
      raw.close();
      const updated = device('shop-updated', { db: new UserDb(name) });
      expect(await shown(updated.db, list)).toEqual(['Milch', 'Eier']);
      expect(await converge(updated, b, list)).toEqual(['Milch', 'Eier']);
      for (const { db } of [updated, b])
        expect(await db.shoppingItems.where('[listId+gone]').equals([list, 0]).count()).toBe(2);
    });

    it('shows an entry without a group when its group was dissolved on the other device', async () => {
      const { a, b, list, ids } = await pair('Milch\nEier');
      const { id: group } = await createShoppingGroup(a.db, list, 'Kühlregal', [ids[0]!]);
      expect(await converge(a, b, list)).toEqual(['Eier', 'Kühlregal: Milch']);
      await dissolveShoppingGroup(a.db, group!);
      await later();
      await moveShoppingRows(b.db, list, [shoppingGroupKey(group!), ids[0]!, ids[1]!], [ids[1]!]);
      const rows = await converge(a, b, list);
      expect([...rows].sort()).toEqual(['Eier', 'Milch']);
      expect(await a.db.shoppingItems.get(ids[1]!)).toMatchObject({ groupId: group });
    });

    /** Sends two photos without a text on `a`; returns the entry "Fotos" and its photo records. */
    async function withPhotos(a: Device, b: Device, list: string) {
      const jpeg = (n: number) =>
        new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, n])], { type: 'image/jpeg' });
      await addDraftPhotos(a.db, shoppingDraftPhotosKey(list), [jpeg(1), jpeg(2)]);
      const { ids } = await sendShoppingDraft(a.db, list, '');
      const { view } = (await readShoppingList(a.db, list))!;
      const photos = view.ungrouped.find((e) => e.item.id === ids[0])!.photos;
      await a.engine.sync();
      await b.engine.sync();
      return { fotos: ids[0]!, photos };
    }

    it('uploads a photo before its record, the other device shows the picture', async () => {
      const { a, b, list } = await pair('Milch');
      const { photos } = await withPhotos(a, b, list);
      expect(await shown(b.db, list)).toEqual(['Milch', 'Fotos']);
      const blob = await loadPhoto(b.db, photos[1]!.photoId, server);
      expect([...new Uint8Array(await new Response(blob).arrayBuffer())].at(-1)).toBe(2);
    });

    it('never doubles a photo two devices drag to different entries, the later drag counts', async () => {
      const { a, b, list, ids } = await pair('Milch\nEier');
      const { fotos, photos } = await withPhotos(a, b, list);
      await moveShoppingPhotos(b.db, [photos[0]!.id], ids[1]!);
      await later();
      await moveShoppingPhotos(a.db, [photos[0]!.id], ids[0]!);
      await converge(a, b, list);
      const { view } = (await readShoppingList(b.db, list))!;
      expect(view.ungrouped.map((e) => [e.item.id, e.photos.length])).toEqual([
        [ids[0], 1],
        [ids[1], 0],
        [fotos, 1],
      ]);
      // The last photo leaves it too: "Fotos" is gone, and back with a photo that arrives late.
      await moveShoppingPhotos(a.db, [photos[1]!.id], ids[0]!);
      expect(await converge(a, b, list)).toEqual(['Milch', 'Eier']);
      await moveShoppingPhotos(b.db, [photos[1]!.id], fotos);
      expect(await converge(a, b, list)).toEqual(['Milch', 'Eier', 'Fotos']);
    });

    it('hides a photo dragged to an entry deleted meanwhile, undo shows it there', async () => {
      const { a, b, list, ids } = await pair('Milch\nEier');
      const { photos } = await withPhotos(a, b, list);
      const undo = await deleteShoppingEntries(a.db, [ids[0]!]);
      await later();
      await moveShoppingPhotos(b.db, [photos[0]!.id], ids[0]!);
      expect(await converge(a, b, list)).toEqual(['Eier', 'Fotos']);
      // Hidden, but its record lives: neither cleanup may take the picture.
      await ctx.db.execute(sql`update photos set created_at = now() - interval '400 days'`);
      await cleanupPhotos(ctx.db, Date.now() + 2 * PHOTO_GRACE_MS);
      expect((await server(`/api/photos/${photos[0]!.photoId}`)).status).toBe(200);
      await runUndo(a.db, undo);
      expect(await converge(a, b, list)).toEqual(['Milch', 'Eier', 'Fotos']);
      const { view } = (await readShoppingList(b.db, list))!;
      expect(view.ungrouped[0]!.photos.map((p) => p.id)).toEqual([photos[0]!.id]);
    });

    it('brings back a deleted list with an entry another device added after the deletion', async () => {
      const { a, b, list } = await pair('Milch');
      await deleteShoppingLists(a.db, [list]);
      await later();
      await addShoppingEntries(b.db, list, 'Eier');
      await converge(a, b, list);
      expect((await readShoppingLists(b.db)).some((l) => l.id === list)).toBe(false);
      expect((await trashedShoppingLists(b.db)).some((l) => l.id === list)).toBe(true);
      await restoreRecord(b.db, 'shoppingLists', list);
      expect(await converge(a, b, list)).toEqual(['Milch', 'Eier']);
      expect((await readShoppingLists(a.db)).some((l) => l.id === list)).toBe(true);
    });

    it('purges a list with everything in it on both devices, its pictures leave the server later', async () => {
      const { a, b, list } = await pair('Milch');
      const { photos } = await withPhotos(a, b, list);
      await deleteShoppingLists(a.db, [list]);
      await purgeTrash(a.db);
      await converge(a, b, list);
      expect((await trashedShoppingLists(b.db)).some((l) => l.id === list)).toBe(false);
      expect(await b.db.shoppingItems.filter((i) => i.listId === list && !i.deleted).count()).toBe(0);
      const status = async () => (await server(`/api/photos/${photos[0]!.photoId}`)).status;
      await cleanupPhotos(ctx.db);
      expect(await status()).toBe(200);
      await cleanupPhotos(ctx.db, Date.now() + PHOTO_GRACE_MS + 1000);
      expect(await status()).toBe(404);
    });

    it('comes to a device whose app learned the tables with its update; the older app keeps syncing', async () => {
      const { a, list, ids } = await pair('Milch\nEier');
      await setShoppingDone(a.db, [ids[0]!], true);
      await a.engine.sync();
      const db = new UserDb(`shop-old-${uuidv7()}`);
      const old = new SyncEngine(db, {
        appVersion: '1',
        fetch: async (path, init) => {
          const res = await server(path, init);
          if (!path.startsWith('/api/sync/pull')) return res;
          const body = (await res.json()) as { changes: { table: string }[] };
          for (const c of body.changes) if (c.table.startsWith('shopping')) c.table = `unknown-${c.table}`;
          return new Response(JSON.stringify(body), { status: 200 });
        },
      });
      const e = entry();
      await saveRecord(db, 'foodEntries', e);
      await old.sync();
      expect(old.getState()).toMatchObject({ status: 'idle', needsUpdate: true, rejected: 0 });
      expect(await db.shoppingLists.count()).toBe(0);
      await a.engine.sync();
      expect(await a.db.foodEntries.get(e.id)).toBeTruthy();

      const updated = device('shop-old', { appVersion: '2', db });
      await updated.engine.sync();
      expect(await shown(db, list)).toEqual(['✓ Milch', 'Eier']);
      expect(updated.engine.getState().needsUpdate).toBe(false);
    });

    it('comes back whole from a JSON backup, without undoing what was deleted since', async () => {
      const { a, b, list, ids } = await pair('Milch\nEier\nBrot');
      await createShoppingGroup(a.db, list, 'Kühlregal', [ids[0]!, ids[1]!]);
      await setShoppingDone(a.db, [ids[1]!], true);
      const { photos } = await withPhotos(a, b, list);
      const expected = await shown(a.db, list);
      expect(expected).toEqual(['Brot', 'Fotos', 'Kühlregal: Milch, ✓ Eier']);
      const backup = JSON.parse(JSON.stringify(await createBackup(a.db, 'test')));

      // Into an empty device that never synced: everything is there, the picture still comes from the server.
      const fresh = device('shop-restore');
      const r = await restoreBackup(fresh.db, backup);
      expect(r.invalid).toEqual({});
      expect(await shown(fresh.db, list)).toEqual(expected);
      expect(await loadPhoto(fresh.db, photos[0]!.photoId, server)).toBeTruthy();

      // An entry deleted after the backup stays deleted.
      await deleteShoppingEntries(a.db, [ids[2]!]);
      await a.engine.sync();
      await restoreBackup(a.db, backup);
      expect(await converge(a, fresh, list)).toEqual(['Fotos', 'Kühlregal: Milch, ✓ Eier']);
    });
  });

  describe('the week plan', () => {
    const day = '2026-10-08';
    const opts = { today: day };
    const { id: _i, date: _d, meal: _m, ...food } = entry({ name: 'Ei' });
    const eggs = {
      ...{ date: day, slot: 1, mealName: null, name: 'Rührei', mealId: null, portions: 2 },
      items: [food, { ...food, name: 'Butter' }],
    };
    /** Planned on one device and known to the other. */
    async function planned(name: string) {
      const [a, b] = [device(`${name}-a`), device(`${name}-b`)];
      const { ids } = await addPlanned(a.db, [eggs], opts);
      await a.engine.sync();
      await b.engine.sync();
      const settle = async () => {
        for (const d of [a, b, a, b]) await d.engine.sync();
      };
      const of = async (d: { db: UserDb }) =>
        (await readPlan(d.db, day, '2026-10-20')).filter((p) => ids.includes(p.entry.id));
      const eaten = async (d: { db: UserDb }) =>
        (await d.db.foodEntries.toArray())
          .filter((e) => !e.deleted && e.id.startsWith(`pe:${ids[0]}:`))
          .sort((x, y) => (x.id < y.id ? -1 : 1));
      return { a, b, id: ids[0]!, ids, settle, of, eaten };
    }

    it('is in the diary once when both devices log it offline', async () => {
      const { a, b, ids, settle, of, eaten } = await planned('plan-twice');
      await logPlanned(a.db, ids);
      await logPlanned(b.db, ids);
      await settle();
      expect((await eaten(a)).map((e) => e.name)).toEqual(['Ei', 'Butter']);
      expect(await eaten(b)).toEqual(await eaten(a));
      expect((await of(a)).map((p) => p.logged)).toEqual([true]);
      // Both stand in one meal of the day.
      const meals = (await readDay(a.db, day)).filter((m) => m.entries.some((e) => e.id.startsWith('pe:')));
      expect(meals.map((m) => m.entries.filter((e) => e.id.startsWith(`pe:${ids[0]}:`)).length)).toEqual([2]);
    });

    it('takes a logging back on the other device, too', async () => {
      const { a, b, ids, settle, of, eaten } = await planned('plan-undo');
      const { change } = await logPlanned(a.db, ids);
      await settle();
      expect(await eaten(b)).toHaveLength(2);
      expect(await undoChange(a.db, change)).toBe(true);
      await settle();
      expect(await eaten(b)).toEqual([]);
      expect((await of(b)).map((p) => p.logged)).toEqual([false]);
      // Changed on the other device since: nothing is taken back.
      const again = await logPlanned(a.db, ids);
      await settle();
      await patchRecord(b.db, 'foodEntries', again.entryIds[0]!, { quantity: 7 });
      await settle();
      expect(await undoChange(a.db, again.change)).toBe(false);
      expect(await eaten(a)).toHaveLength(2);
    });

    it('keeps the later of a move and a deletion', async () => {
      const { a, b, id, settle, of } = await planned('plan-move');
      await movePlanned(
        a.db,
        [id],
        { grabbed: id, to: { date: '2026-10-09', slot: 2, mealName: null } },
        opts,
      );
      await new Promise((r) => setTimeout(r, 5));
      await deletePlanned(b.db, [id]);
      await settle();
      expect([await of(a), await of(b)]).toEqual([[], []]);
    });

    it('reaches an app that learned the table with its update', async () => {
      const { id } = await planned('plan-update');
      const db = new UserDb(`plan-reader-${uuidv7()}`);
      const old = new SyncEngine(db, {
        appVersion: '1',
        fetch: async (path, init) => {
          const res = await server(path, init);
          if (!path.startsWith('/api/sync/pull')) return res;
          const body = (await res.json()) as { changes: { table: string }[] };
          for (const c of body.changes) if (c.table === 'planEntries') c.table = 'unknownToThisVersion';
          return new Response(JSON.stringify(body), { status: 200 });
        },
      });
      await old.sync();
      expect(old.getState().needsUpdate).toBe(true);
      expect(await db.planEntries.count()).toBe(0);
      const updated = device('plan-reader', { appVersion: '2', db });
      await updated.engine.sync();
      expect(await db.planEntries.get(id)).toMatchObject({ name: 'Rührei', portions: 2 });
    });

    it('comes back with a backup, but not what was deleted since', async () => {
      const { a, id } = await planned('plan-backup');
      const { ids: gone } = await addPlanned(a.db, [{ ...eggs, name: 'Weg' }], opts);
      await a.engine.sync();
      const backup = await createBackup(a.db, 'test');
      await deletePlanned(a.db, gone);
      await a.engine.sync();
      const c = device('plan-backup-c');
      await restoreBackup(c.db, backup);
      await c.engine.sync();
      expect(await c.db.planEntries.get(id)).toMatchObject({ deleted: false });
      expect(await c.db.planEntries.get(gone[0]!)).toMatchObject({ deleted: true });
    });
  });

  describe('training sessions on two devices', () => {
    let as: string;
    beforeAll(async () => {
      as = (await registeredClient(ctx, 'training@example.com')).cookie!;
    });
    type Device = ReturnType<typeof device>;
    const later = () => new Promise((r) => setTimeout(r, 3));
    const cell = (l: string | null, r: string | null, over: Partial<SetCell> = {}): SetCell => ({
      ...{ l, r, done: true, at: 1, open: null, auto: false },
      ...over,
    });
    const typed = (l: string, r: string) => cell(l, r, { done: false, at: null });
    /** A set finishing wrote because nobody did it. */
    const out = (open: SetCell['open'] = null) => cell('x', 'x', { done: false, at: null, auto: true, open });
    const swap = (name: string, sets: SessionRow['sets'] = {}): SessionRow['by'] => ({
      ...{ name, clip: null, from: 8, to: 12, seconds: false },
      sets,
    });
    const clock = (...t: number[]): TrainingSession['log'] =>
      t.map((at, i) => ({ t: at, kind: i === 0 ? 'start' : i % 2 ? 'pause' : 'resume' }));

    /** A session with two exercises, begun on `a` and known to `b`; `c` is a third device that knows nothing yet. */
    async function begun(opts: Parameters<typeof device>[1] = {}) {
      // Nothing of the case before is left: new devices have little to fetch.
      for (const t of ['trainingPlans', 'trainingSessions', 'trainingRows', 'trainingChanges'] as const)
        await ctx.db.delete(syncTables[t]);
      const [a, b] = [device('training-a', { ...opts, as }), device('training-b', { as })];
      const unitId = shortId();
      const sessionId = `ts:${unitId}:2026-10-07:0`;
      const [ex1, ex2] = [shortId(), shortId()];
      const rowOf = (exerciseId: string, name: string) => ({
        ...{
          id: trainingRowId(sessionId, exerciseId),
          sessionId,
          exerciseId,
          name,
          position: 0,
          extra: false,
        },
        ...{ target: null, added: null, skipped: false, by: null, sets: {}, seen: null, marks: null },
      });
      await saveRecord(a.db, 'trainingSessions', {
        ...{ id: sessionId, planId: 'plan', unitId, unitName: null, date: '2026-10-07', state: 'open' },
        ...{ log: clock(100), baseMs: null, minutes: null, logged: null, seen: null, marks: null },
        purgedAt: null,
      });
      const [row1, row2] = [rowOf(ex1, 'Rudern'), rowOf(ex2, 'Kniebeuge')];
      await saveRecord(a.db, 'trainingRows', row1);
      await saveRecord(a.db, 'trainingRows', row2);
      await a.engine.sync();
      await b.engine.sync();
      const row = (d: Device, id = row1.id) => d.db.trainingRows.get(id) as Promise<SessionRow>;
      const session = (d: Device) => d.db.trainingSessions.get(sessionId) as Promise<TrainingSession>;
      const setRow = (d: Device, patch: Partial<SessionRow>, id = row1.id) =>
        patchRecord(d.db, 'trainingRows', id, patch);
      /** Enters one set, over the row as the device has it. */
      const set = async (d: Device, key: string, value: SetCell, id = row1.id) =>
        setRow(d, { sets: { ...(await row(d, id)).sets, [key]: value } }, id);
      const setSession = (d: Device, patch: Partial<TrainingSession>) =>
        patchRecord(d.db, 'trainingSessions', sessionId, patch);
      const all = async (d: Device) => {
        const of = <T extends { id: string }>(list: T[]) => list.sort((x, y) => (x.id < y.id ? -1 : 1));
        return {
          session: await session(d),
          rows: of(await d.db.trainingRows.where('sessionId').equals(sessionId).toArray()),
          changes: of(await d.db.trainingChanges.where('sessionId').equals(sessionId).toArray()),
        };
      };
      /** Syncs in turn, then everybody (the server and a new device too) has to have the same. */
      const settle = async (...order: Device[]) => {
        const devices = order.length ? order : [a, b];
        for (const d of [...devices, ...devices]) await d.engine.sync();
        const fresh = device('training-fresh', { as });
        await fresh.engine.sync();
        const expected = await all(fresh);
        for (const d of devices) {
          expect(await all(d)).toEqual(expected);
          expect(await d.db.outbox.count()).toBe(0);
          expect(d.engine.getState()).toMatchObject({ rejected: 0, needsUpdate: false });
          expect((await d.engine.sync()).pulled).toBe(0);
        }
        return { ...expected, row: expected.rows.find((r) => r.id === row1.id)! };
      };
      return { a, b, sessionId, row1, row2, row, session, setRow, set, setSession, settle, all };
    }
    /** What lost, short: place, what was there, what counts instead. */
    const lostOf = (changes: TrainingChange[]) =>
      changes
        .filter((c) => c.lost && !c.deleted)
        .map((c) => [c.place.replace(/^row:[a-z0-9]{10}/, 'row'), c.before?.l, c.after?.l]);

    // Who syncs first must not matter.
    describe.each([['a'], ['b']] as const)('%s syncs first', (who) => {
      const start = async () => {
        const t = await begun();
        return { ...t, done: () => (who === 'a' ? t.settle(t.a, t.b) : t.settle(t.b, t.a)) };
      };

      it('different exercises: both stay', async () => {
        const { a, b, row2, set, done } = await start();
        await set(a, '1', cell('60', '10'));
        await set(b, '1', cell('90', '8'), row2.id);
        const { rows, changes } = await done();
        expect(rows.map((r) => r.sets['1']?.l).sort()).toEqual(['60', '90']);
        expect(changes).toEqual([]);
      });

      it('different sets of one exercise: both stay', async () => {
        const { a, b, set, done } = await start();
        await set(a, '1', cell('60', '10'));
        await later();
        await set(b, '2', cell('65', '8'));
        const { row, changes } = await done();
        expect([row.sets['1']?.l, row.sets['2']?.l]).toEqual(['60', '65']);
        expect(changes).toEqual([]);
      });

      it('the same set: the later one counts, the other is kept, in an open session too', async () => {
        const { a, b, set, done } = await start();
        await set(a, '1', cell('60', '10'));
        await later();
        await set(b, '1', cell('65', '8'));
        const { row, changes } = await done();
        expect(row.sets['1']).toMatchObject({ l: '65', r: '8' });
        expect(lostOf(changes)).toEqual([['row/1', '60', '65']]);
        expect(changes[0]).toMatchObject({ kind: 'value', label: 'Rudern, Satz 1', lost: true });
      });

      it('the same set: done beats typed later', async () => {
        const { a, b, set, done } = await start();
        await set(a, '1', cell('60', '10'));
        await later();
        await set(b, '1', typed('65', '8'));
        const { row, changes } = await done();
        expect(row.sets['1']).toMatchObject({ l: '60', done: true });
        expect(lostOf(changes)).toEqual([['row/1', '65', '60']]);
      });

      it.each([['skipped'], ['deleted']] as const)('%s on one, a set done on the other', async (field) => {
        const { a, b, set, setRow, done } = await start();
        await set(b, '1', cell('60', '10'));
        await later();
        await setRow(a, { [field]: true });
        const { row } = await done();
        expect(row).toMatchObject({ skipped: false, deleted: false });
        expect(row.sets['1']).toMatchObject({ l: '60', done: true });
      });

      it('replaced on one, the original done on the other', async () => {
        const { a, b, set, setRow, done } = await start();
        await set(b, '1', cell('60', '10'));
        await later();
        await setRow(a, { by: swap('Klimmzug') });
        const { row, changes } = await done();
        expect(row.by).toBeNull();
        expect(row.sets['1']?.l).toBe('60');
        expect(changes).toEqual([]);
      });

      it('both done: the later one shows, the whole other row is kept', async () => {
        const { a, b, set, setRow, done } = await start();
        await set(b, '1', cell('60', '10'));
        await later();
        await setRow(a, { by: swap('Klimmzug', { '1': cell('5', '9') }) });
        const { row, changes } = await done();
        expect(row.by).toMatchObject({ name: 'Klimmzug', sets: { '1': { l: '5' } } });
        expect(changes).toHaveLength(1);
        expect(changes[0]).toMatchObject({ kind: 'row', label: 'Rudern', lost: true });
        expect(changes[0]!.before).toMatchObject({ by: null, sets: { '1': { l: '60' } } });
      });

      it('a tick here, a pause there: both stay', async () => {
        const { a, b, set, setSession, done } = await start();
        await set(a, '1', cell('60', '10'));
        await setSession(b, { log: clock(100, 200) });
        const { row, session, changes } = await done();
        expect(row.sets['1']?.l).toBe('60');
        expect(session.log).toHaveLength(2);
        expect(changes).toEqual([]);
      });

      it('the same clock: the later one as a whole, the other is kept', async () => {
        const { a, b, setSession, done } = await start();
        await setSession(a, { log: clock(100, 200) });
        await later();
        await setSession(b, { log: clock(100, 300, 400) });
        const { session, changes } = await done();
        expect(session.log).toEqual(clock(100, 300, 400));
        expect(changes).toHaveLength(1);
        expect(changes[0]).toMatchObject({ kind: 'time', lost: true, before: { log: clock(100, 200) } });
      });

      it('finished here, ticked there afterwards: finished, with the tick and every value', async () => {
        const { a, b, set, setRow, setSession, done } = await start();
        await set(a, '1', cell('60', '10'));
        await setSession(a, { state: 'done', minutes: 50, logged: true });
        // Set 2 taken over from last time, sets 3 and 4 not done, the load of 4 typed.
        const { sets } = (await a.db.trainingRows.toArray()).find((r) => r.sets['1']?.l === '60')!;
        const taken = cell('62', '9', { auto: true });
        await setRow(a, { sets: { ...sets, '2': taken, '3': out(), '4': out({ l: '64', r: null }) } });
        await later();
        await set(b, '3', cell('70', '6'));
        const { row, session, changes } = await done();
        expect(session).toMatchObject({ state: 'done', minutes: 50, logged: true });
        expect(['1', '2', '3', '4'].map((k) => row.sets[k]?.l)).toEqual(['60', '62', '70', 'x']);
        expect(row.sets['4']?.open).toEqual({ l: '64', r: null });
        expect(changes).toEqual([]);
      });

      it('finished here, paused there afterwards: finished, the other clock is kept', async () => {
        const { a, b, setSession, done } = await start();
        await setSession(a, { state: 'done', minutes: 50, logged: true });
        await later();
        await setSession(b, { log: clock(100, 900) });
        const { session, changes } = await done();
        expect(session).toMatchObject({ state: 'done', minutes: 50, logged: true });
        expect(changes.map((c) => [c.kind, c.before?.log])).toEqual([['time', clock(100, 900)]]);
      });

      it('finished on both: one session, one diary entry, the other duration is kept', async () => {
        const { a, b, sessionId, session: sessionOf, setSession, done } = await start();
        const entryId = sessionEntryId(sessionId);
        for (const [d, minutes] of [
          [a, 50],
          [b, 55],
        ] as const) {
          await setSession(d, { state: 'done', minutes, logged: true });
          const entry = entryFor(await sessionOf(d), [], { weightKg: 80, now: Date.now() })!;
          await saveRecord(d.db, 'exerciseEntries', entry);
          await later();
        }
        const { session, changes } = await done();
        expect(session).toMatchObject({ state: 'done', minutes: 55 });
        expect(changes.map((c) => [c.kind, c.before?.minutes])).toEqual([['time', 50]]);
        for (const d of [a, b])
          expect((await d.db.exerciseEntries.toArray()).filter((e) => e.id === entryId)).toMatchObject([
            { minutes: 55 },
          ]);
      });

      it('deleted here, a value changed there: deleted, and the value comes back with it', async () => {
        const { a, b, sessionId, set, setSession, done } = await start();
        await setSession(a, { deleted: true });
        await later();
        await set(b, '1', cell('60', '10'));
        await setSession(b, { log: clock(100, 200) });
        const gone = await done();
        expect(gone.session).toMatchObject({ deleted: true });
        expect(gone.row).toMatchObject({ deleted: false, sets: { '1': { l: '60' } } });
        await restoreRecord(a.db, 'trainingSessions', sessionId);
        const back = await done();
        expect(back.session).toMatchObject({ deleted: false, log: clock(100, 200) });
        expect(back.row.sets['1']?.l).toBe('60');
      });

      it('an undo never takes back what the other device wrote there meanwhile', async () => {
        const { a, b, row1, set, done } = await start();
        const change = await changing(a.db, [a.db.trainingRows], () => set(a, '1', cell('60', '10')));
        await done();
        await set(b, '1', cell('65', '8'));
        await done();
        expect(await undoChange(a.db, change)).toBe(false);
        expect((await a.db.trainingRows.get(row1.id))?.sets['1']?.l).toBe('65');
      });

      it('begun on both without knowing of each other: one session with the sets of both', async () => {
        const { a, sessionId, row1, done } = await start();
        // A new day on both, the same unit.
        const id = sessionId.replace('2026-10-07', '2026-10-09');
        const rowId = trainingRowId(id, row1.exerciseId);
        const base = (await a.db.trainingSessions.get(sessionId))!;
        const b = device('training-begin-b', { as });
        for (const [d, key] of [
          [a, '1'],
          [b, '2'],
        ] as const) {
          await saveRecord(d.db, 'trainingSessions', { ...base, id, seen: null, marks: null });
          const sets = { [key]: cell(`v${key}`, '8') };
          await saveRecord(d.db, 'trainingRows', { ...row1, id: rowId, sessionId: id, sets });
          await later();
        }
        await done();
        for (const d of who === 'a' ? [a, b, a, b] : [b, a, b, a]) await d.engine.sync();
        const row = await a.db.trainingRows.get(rowId);
        expect(Object.keys(row!.sets).sort()).toEqual(['1', '2']);
        expect(await b.db.trainingRows.get(rowId)).toEqual(row);
      });
    });

    it('three devices at the same set: one counts, the values of the other two are kept', async () => {
      const { a, b, set, settle } = await begun();
      const c = device('training-c', { as });
      await c.engine.sync();
      for (const [d, l] of [
        [a, '60'],
        [b, '65'],
        [c, '70'],
      ] as const) {
        await set(d, '1', cell(l, '10'));
        await later();
      }
      const { row, changes } = await settle(b, c, a);
      expect(row.sets['1']?.l).toBe('70');
      expect(
        lostOf(changes)
          .map((x) => x[1])
          .sort(),
      ).toEqual(['60', '65']);
    });

    it('the answer of a push never arrives: sent again it changes nothing', async () => {
      let drop: 'push' | 'pull' | null = null;
      const t = await begun({
        after: (path) => {
          if (drop && path.startsWith(`/api/sync/${drop}`)) throw new TypeError('Failed to fetch');
        },
      });
      const { a, b, set, settle } = t;
      await set(b, '1', cell('60', '10'));
      await b.engine.sync();
      await later();
      await set(a, '1', cell('65', '8'));
      for (const part of ['push', 'push', 'pull'] as const) {
        drop = part;
        await expect(a.engine.sync()).rejects.toThrow();
      }
      // Typed on while the server already has the merged row.
      await set(a, '2', cell('67', '7'));
      drop = null;
      const { row, changes } = await settle();
      expect([row.sets['1']?.l, row.sets['2']?.l]).toEqual(['65', '67']);
      expect(lostOf(changes)).toEqual([['row/1', '60', '65']]);
    });

    it('a set entered while the push or the pull is on its way is not lost', async () => {
      const typing: { at: string | null; write: () => Promise<unknown> } = {
        at: null,
        write: async () => {},
      };
      const t = await begun({
        after: async (path) => {
          if (!typing.at || !path.startsWith(typing.at)) return;
          typing.at = null;
          await typing.write();
        },
      });
      const { a, b, set, settle } = t;
      await set(b, '1', cell('60', '10'));
      await b.engine.sync();
      await set(a, '2', cell('65', '8'));
      typing.write = () => set(a, '3', cell('70', '7'));
      typing.at = '/api/sync/push';
      await a.engine.sync();
      await set(b, '4', cell('75', '6'));
      await b.engine.sync();
      typing.write = () => set(a, '5', cell('80', '5'));
      typing.at = '/api/sync/pull';
      await a.engine.sync();
      const { row, changes } = await settle();
      expect(Object.keys(row.sets).sort()).toEqual(['1', '2', '3', '4', '5']);
      expect(changes).toEqual([]);
    });

    it('what is merged on a device goes up in the same run, also when nothing there was waiting', async () => {
      const { a, b, row1, set } = await begun();
      await set(b, '1', cell('60', '10'));
      await b.engine.sync();
      await set(a, '2', cell('65', '8'));
      await a.db.outbox.clear();
      await a.engine.sync();
      await b.engine.sync();
      expect(Object.keys((await b.db.trainingRows.get(row1.id))!.sets)).toEqual(['1', '2']);
      expect(await b.db.trainingRows.get(row1.id)).toEqual(await a.db.trainingRows.get(row1.id));
      expect(await a.db.outbox.count()).toBe(0);
    });

    it('two versions of a row in one request are merged, and a deleted change never comes back', async () => {
      const { a, b, row1, set, settle } = await begun();
      await set(a, '1', cell('60', '10'));
      await later();
      await set(b, '1', cell('65', '8'));
      const records = [await a.db.trainingRows.get(row1.id), await b.db.trainingRows.get(row1.id)].map(
        (data) => ({ table: 'trainingRows', data }),
      );
      const send = async () => {
        const res = await server(
          '/api/sync/push',
          {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ records }),
          },
          as,
        );
        expect(await res.json()).toMatchObject({ rejected: [] });
      };
      await send();
      // Both values are at the server before one of the two devices says a word.
      const c = device('training-twin-c', { as });
      await c.engine.sync();
      expect((await c.db.trainingRows.get(row1.id))?.sets['1']?.l).toBe('65');
      expect(lostOf(await c.db.trainingChanges.toArray())).toEqual([['row/1', '60', '65']]);
      const { row, changes } = await settle();
      expect(row.sets['1']?.l).toBe('65');
      expect(lostOf(changes)).toEqual([['row/1', '60', '65']]);
      await deleteRecord(a.db, 'trainingChanges', changes[0]!.id);
      await settle();
      await send();
      const after = await settle();
      expect(after.row).toEqual(row);
      expect(after.changes).toMatchObject([{ deleted: true }]);
    });

    it('a device whose clock is ahead loses nothing, and its change can be deleted', async () => {
      const { a, b, set, settle } = await begun();
      a.db.clockOffset = 3_600_000;
      await set(a, '1', typed('60', '10'));
      await set(a, '2', cell('62', '10'));
      await set(b, '1', cell('65', '8'));
      const { row, changes } = await settle();
      expect([row.sets['1']?.l, row.sets['2']?.l]).toEqual(['65', '62']);
      expect(lostOf(changes)).toEqual([['row/1', '60', '65']]);
      // Seen by both, so the change made afterwards counts, whatever the clock said.
      await set(b, '2', cell('70', '8'));
      await deleteRecord(b.db, 'trainingChanges', changes[0]!.id);
      const after = await settle();
      expect(after.row.sets['2']?.l).toBe('70');
      expect(after.changes).toMatchObject([{ deleted: true }]);
    });

    it('reaches an app that learned the tables with its update, which disturbs nothing before', async () => {
      const { a, b, sessionId, row1, set, settle } = await begun();
      const db = new UserDb(`training-reader-${uuidv7()}`);
      const old = new SyncEngine(db, {
        appVersion: '1',
        fetch: async (path, init) => {
          const res = await server(path, init, as);
          if (!path.startsWith('/api/sync/pull')) return res;
          const body = (await res.json()) as { changes: { table: string }[] };
          for (const c of body.changes)
            if (/^training(Plans|Sessions|Rows|Changes)$/.test(c.table)) c.table = 'unknownToThisVersion';
          return new Response(JSON.stringify(body), { status: 200 });
        },
      });
      await set(a, '1', cell('60', '10'));
      await later();
      await set(b, '1', cell('65', '8'));
      await settle();
      const food = entry({ name: 'Von der alten App' });
      await saveRecord(db, 'foodEntries', food);
      await old.sync();
      expect(old.getState()).toMatchObject({ needsUpdate: true, rejected: 0 });
      expect([await db.trainingRows.count(), await db.trainingChanges.count()]).toEqual([0, 0]);
      await a.engine.sync();
      expect(await a.db.foodEntries.get(food.id)).toMatchObject({ name: 'Von der alten App' });
      const updated = device('training-reader', { appVersion: '2', db, as });
      await updated.engine.sync();
      expect(await db.trainingRows.get(row1.id)).toEqual(await a.db.trainingRows.get(row1.id));
      expect(await db.trainingSessions.get(sessionId)).toEqual(await a.db.trainingSessions.get(sessionId));
      expect(await db.trainingChanges.where('sessionId').equals(sessionId).count()).toBe(1);
      await settle(a, b, updated);
    });

    describe('a backup', () => {
      it('on a device with newer data undoes nothing', async () => {
        const { a, b, sessionId, set, setSession, settle, all } = await begun();
        await set(a, '1', cell('60', '10'));
        await settle();
        const backup = await createBackup(a.db, 'test');
        await set(b, '1', cell('65', '8'));
        await setSession(b, { deleted: true });
        await settle();
        const before = await all(b);
        await restoreBackup(b.db, backup);
        expect(await all(b)).toEqual(before);
        expect(await b.db.outbox.count()).toBe(0);
        const { row, changes } = await settle();
        expect(row.sets['1']?.l).toBe('65');
        expect(changes).toEqual([]);
        // The same on a device that restores before it ever synced.
        const c = device('training-backup-c', { as });
        await restoreBackup(c.db, backup);
        await settle(c, a, b);
        expect(await c.db.trainingSessions.get(sessionId)).toMatchObject({ deleted: true });
      });

      it.each([['older'], ['newer']] as const)(
        'with values that never reached the server, %s than those of the device: nothing is lost',
        async (age) => {
          const { a, b, set, settle } = await begun();
          const write = async () => {
            await set(a, '1', cell('60', '10'));
            await set(a, '2', cell('62', '10'));
          };
          if (age === 'older') await write();
          await later();
          await set(b, '1', cell('65', '8'));
          await set(b, '3', cell('67', '8'));
          await later();
          if (age === 'newer') await write();
          const backup = await createBackup(a.db, 'test');
          await b.engine.sync();
          expect((await restoreBackup(b.db, backup)).restored).toBe(1);
          expect(await b.db.outbox.count()).toBe(2);
          const c = device('training-backup-d', { as });
          const { row, changes } = await settle(b, c);
          const [won, lost] = age === 'older' ? ['65', '60'] : ['60', '65'];
          expect(['1', '2', '3'].map((k) => row.sets[k]?.l)).toEqual([won, '62', '67']);
          expect(lostOf(changes)).toEqual([['row/1', lost, won]]);
          // The device the backup came from finds the same change under the same id.
          expect(await settle(a, b)).toEqual({
            row,
            changes,
            ...{ rows: expect.anything() },
            session: expect.anything(),
          });
        },
      );
    });

    it('a backup with more than the device and the server have goes up, as a new record does', async () => {
      const { a, b, row1, set, session } = await begun();
      await set(a, '1', cell('60', '10'));
      const backup = await createBackup(a.db, 'test');
      expect((await restoreBackup(b.db, backup)).restored).toBe(1);
      await b.engine.sync();
      const c = device('training-backup-e', { as });
      await c.engine.sync();
      expect((await c.db.trainingRows.get(row1.id))?.sets['1']?.l).toBe('60');
      expect(await session(c)).toEqual(await session(a));
    });

    it('a change deleted on this device is not written again when its two versions meet once more', async () => {
      const { a, b, row1, set, all } = await begun();
      await set(a, '1', cell('60', '10'));
      await later();
      await set(b, '1', cell('65', '8'));
      const own = (await b.db.trainingRows.get(row1.id))!;
      const backup = await createBackup(a.db, 'test');
      await restoreBackup(b.db, backup);
      const [change] = (await all(b)).changes;
      await deleteRecord(b.db, 'trainingChanges', change!.id);
      await b.db.trainingRows.put(own);
      await restoreBackup(b.db, backup);
      expect((await all(b)).changes).toMatchObject([{ id: change!.id, deleted: true }]);
    });

    it('a server put back to a backup gets everything again, with nothing lost twice', async () => {
      const { a, b, row1, set, settle } = await begun();
      await set(a, '1', cell('60', '10'));
      await later();
      await set(b, '1', cell('65', '8'));
      const before = await settle();
      for (const t of ['trainingRows', 'trainingChanges'] as const)
        await ctx.db.delete(syncTables[t]).where(sql`${syncTables[t].id} like ${`%${row1.id.slice(3)}%`}`);
      for (const d of [a, b]) await d.db.kv.put({ key: 'sync.epoch', value: 'old' });
      expect(await settle()).toEqual(before);
    });

    it('a plan stays one record: the later one counts as a whole', async () => {
      const { a, b } = await begun();
      const id = uuidv7();
      await saveRecord(a.db, 'trainingPlans', { id, name: 'Plan', units: [], cycle: [], purgedAt: null });
      await a.engine.sync();
      await b.engine.sync();
      await patchRecord(a.db, 'trainingPlans', id, { name: 'Erster' });
      await later();
      await patchRecord(b.db, 'trainingPlans', id, { cycle: ['rest'] });
      for (const d of [a, b, a]) await d.engine.sync();
      for (const d of [a, b])
        expect(await d.db.trainingPlans.get(id)).toMatchObject({ name: 'Plan', cycle: ['rest'] });
    });

    // In parts, each with room for a busy machine (a round takes about a third of a second alone).
    it.each([0, 1, 2])(
      'any order of work, sync, broken connections and backups (part %i): the same everywhere, no value gone',
      async (part) => {
        for (let run = part + 1; run <= RANDOM_RUNS; run += 3) {
          let seed = run * 7919;
          const rnd = () => (seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648) / 2_147_483_648;
          const pick = <T>(list: readonly T[]) => list[Math.floor(rnd() * list.length)]!;
          let broken: string | null = null;
          const after = (path: string) => {
            if (broken && path.startsWith(`/api/sync/${broken}`)) throw new TypeError('Failed to fetch');
          };
          const { a, b, row1, sessionId, row, session, setRow, setSession, settle } = await begun({ after });
          const c = device('training-random-c', { as, after });
          const devices = [a, b, c];
          const entered = new Set<string>();
          const replaced = new Set<string>();
          /** A value the person at this device saw and wrote over. */
          const over = (old?: SetCell) => {
            for (const l of [old?.l, old?.open?.l]) if (l) replaced.add(l);
          };
          const steps: string[] = [];
          for (let step = 0; step < 16; step++) {
            const d = pick(devices);
            const name = 'abc'[devices.indexOf(d)]!;
            const what = rnd();
            if (what < 0.35 || !(await row(d))) {
              broken = rnd() < 0.3 ? pick(['push', 'pull']) : null;
              steps.push(`${name} sync ${broken ?? ''}`);
              await d.engine.sync().catch((e: unknown) => {
                if (!broken) throw e;
              });
              broken = null;
              continue;
            }
            const old = await row(d);
            const sets = old.by?.sets ?? old.sets;
            const into = (next: SessionRow['sets']) =>
              setRow(d, old.by ? { by: { ...old.by, sets: next } } : { sets: next });
            if (what < 0.7) {
              const key = pick(['1', '2', '3']);
              const load = `v${run}-${step}`;
              const done = rnd() < 0.7;
              steps.push(`${name} set ${key} ${load} ${done ? 'done' : 'typed'}`);
              entered.add(load);
              over(sets[key]);
              await into({ ...sets, [key]: done ? cell(load, '9') : typed(load, '9') });
            } else if (what < 0.76) {
              steps.push(`${name} finish`);
              const left = ['1', '2', '3'].filter((k) => !sets[k]?.done);
              const open = (s?: SetCell) => (s ? (s.open ?? (s.auto ? null : { l: s.l, r: s.r })) : null);
              await into({ ...sets, ...Object.fromEntries(left.map((k) => [k, out(open(sets[k]))])) });
              await setSession(d, { state: 'done', minutes: step, logged: true });
            } else if (what < 0.82) {
              steps.push(`${name} clock`);
              await setSession(d, { log: clock(100, 1000 + step) });
            } else if (what < 0.86) {
              steps.push(`${name} session deleted or back`);
              await setSession(d, { deleted: !(await session(d)).deleted });
            } else if (what < 0.9) {
              steps.push(`${name} skipped`);
              await setRow(d, { skipped: !old.skipped });
            } else if (what < 0.95) {
              steps.push(`${name} swapped`);
              for (const s of Object.values(sets)) over(s);
              await setRow(d, { by: old.by ? null : swap(pick(['P', 'Q'])) });
            } else {
              const from = pick(devices);
              steps.push(`${name} gets backup of ${'abc'[devices.indexOf(from)]}`);
              await restoreBackup(d.db, await createBackup(from.db, 'test'));
            }
          }
          const info = `run ${run}: ${steps.join(', ')}`;
          const end = await settle(...devices);
          expect(end.session.id, info).toBe(sessionId);
          expect(end.row.id, info).toBe(row1.id);
          const kept = JSON.stringify([shownSets(end.row), end.changes]);
          for (const load of entered) if (!replaced.has(load)) expect(kept, info).toContain(`"${load}"`);
        }
      },
      90_000,
    );
  });

  /** With the functions of the pages (`db/trainingPlan.ts`), where more than one table takes part. The plan is invented. */
  describe('a training plan used on two devices', () => {
    let as: string;
    beforeAll(async () => {
      as = (await registeredClient(ctx, 'plan-use@example.com')).cookie!;
    });
    type Device = ReturnType<typeof device>;
    /** Runs `work` with the clock of this device `minutes` off, which it never finds out. The server keeps its own. */
    async function ahead<T>(d: Device, work: () => Promise<T>, minutes = 10): Promise<T> {
      const real = Date.now;
      deviceClock = () => real() + minutes * 60_000;
      vi.spyOn(Date, 'now').mockImplementation(() => deviceClock!());
      try {
        return await work();
      } finally {
        vi.mocked(Date.now).mockRestore();
        deviceClock = null;
        d.db.clockOffset = 0;
      }
    }
    const TODAY = '2026-10-07';
    const later = () => new Promise((r) => setTimeout(r, 3));
    const T0 = Date.now() - 3_600_000;
    const MINUTE = 60_000;
    const exercise = (name: string) => ({
      ...{ name, warmup: 0, sets: 2, from: 8, to: 12, seconds: false, perSide: false, load: 'kg' as const },
      ...{ superset: false, alt: null, note: '', clip: null },
    });

    async function planned(opts: Partial<Parameters<typeof device>[1]> = {}) {
      // Nothing of the case before is left.
      for (const t of ['trainingPlans', 'trainingSessions', 'trainingRows', 'trainingChanges'] as const)
        await ctx.db.delete(syncTables[t]);
      await ctx.db.delete(syncTables.exerciseEntries);
      const more = (name: string) => device(name, { as, ...opts });
      const [a, b] = [more('plan-a'), more('plan-b')];
      const { planId } = await tp.createPlan(a.db, {
        name: 'Muster',
        units: [{ code: 'A', name: 'Rücken', exercises: [exercise('Rudern'), exercise('Klimmzug')] }],
      });
      await a.engine.sync();
      await b.engine.sync();
      const unit = (await b.db.trainingPlans.get(planId))!.units[0]!;
      const ref = { planId, unitId: unit.id, today: TODAY };
      const sessionId = `ts:${unit.id}:${TODAY}:0`;
      const ex = unit.exercises.map((e) => e.id);
      const tick = (d: Device, i: number, set: string, l: string) =>
        tp.tickSet(d.db, ref, ex[i]!, set, true, { l, r: '10' });
      const finish = (d: Device, minutes: number) =>
        tp.finishSession(d.db, ref, { takeAll: false, today: TODAY, at: T0 + minutes * MINUTE });
      const settle = async () => {
        for (const d of [a, b, a, b]) await d.engine.sync();
        for (const d of [a, b]) expect(await d.db.outbox.count()).toBe(0);
        for (const t of ['trainingSessions', 'trainingRows', 'trainingChanges', 'exerciseEntries'] as const) {
          const of = async (d: Device) =>
            (await d.db.syncTable(t).toArray()).sort((x, y) => (x.id < y.id ? -1 : 1));
          expect(await of(a)).toEqual(await of(b));
        }
      };
      /** Load of every set that was done, by exercise. */
      const made = async (d: Device) => {
        const [past] = await tp.readPast(d.db, planId);
        return ex
          .map((id) => valuesIn(past!.rows, { id, name: '' }))
          .map(
            (v) =>
              v &&
              Object.values(v)
                .map((x) => x.l)
                .join(),
          );
      };
      const entries = async (d: Device) => (await d.db.exerciseEntries.toArray()).filter((e) => !e.deleted);
      return { a, b, more, planId, sessionId, ex, ref, tick, finish, settle, made, entries };
    }

    it('begun and finished on both: one session, one entry, the sets of both', async () => {
      const t = await planned();
      await tp.tapClock(t.a.db, t.ref, T0);
      await t.tick(t.a, 0, '1', '60');
      await t.finish(t.a, 50);
      await later();
      await tp.tapClock(t.b.db, t.ref, T0);
      await t.tick(t.b, 1, '1', '5');
      await t.finish(t.b, 40);
      await t.settle();
      expect(await t.a.db.trainingSessions.count()).toBe(1);
      expect(await t.made(t.a)).toEqual(['60', '5']);
      const entries = await t.entries(t.b);
      expect(entries.map((e) => [e.id, e.minutes])).toEqual([[sessionEntryId(t.sessionId), 40]]);
      // The other duration can be had back, with the entry.
      const [item] = await tp.trashedTraining(t.a.db);
      expect(item).toMatchObject({ kind: 'change', change: { lost: true, kind: 'time' } });
      expect(await tp.undoStoredChange(t.a.db, item!.id)).toBeTruthy();
      await t.settle();
      expect((await t.entries(t.b)).map((e) => e.minutes)).toEqual([50]);
    });

    // A diary entry stands for a finished session only, whoever writes last and whoever syncs first.
    it.each([
      ['a', 'b'],
      ['b', 'a'],
    ] as const)('goes on on a, duration changed offline on b later (%s first)', async (first, second) => {
      const t = await planned();
      await tp.tapClock(t.a.db, t.ref, T0);
      await t.tick(t.a, 0, '1', '60');
      await t.finish(t.a, 50);
      await t.settle();
      await tp.reopenSession(t.a.db, t.sessionId, { today: TODAY, at: T0 + 60 * MINUTE });
      await later();
      await tp.editMinutes(t.b.db, t.sessionId, 45);
      const devices = { a: t.a, b: t.b };
      await devices[first].engine.sync();
      await devices[second].engine.sync();
      await t.settle();
      for (const d of [t.a, t.b]) {
        expect((await d.db.trainingSessions.get(t.sessionId))!.state).toBe('open');
        expect(await t.entries(d)).toEqual([]);
        const rows = await d.db.trainingRows.where('sessionId').equals(t.sessionId).toArray();
        expect(rows.map((r) => r.sets['1']?.l)).toContain('60');
      }
      // The duration of b is not gone: it can be had back from the trash.
      const kept = (await tp.trashedTraining(t.a.db)).flatMap((i) =>
        i.kind === 'change' && i.change.kind === 'time' ? [i.change] : [],
      );
      expect(kept.map((c) => (c.before as { minutes: number }).minutes)).toContain(45);
    });

    it('deleted on one, changed on the other: stays deleted, and comes back with what was changed', async () => {
      const t = await planned();
      await tp.tapClock(t.a.db, t.ref, T0);
      await t.tick(t.a, 0, '1', '60');
      await t.finish(t.a, 50);
      await t.settle();
      await tp.deleteSession(t.a.db, t.sessionId);
      await later();
      await tp.typeSet(t.b.db, t.sessionId, t.ex[0]!, '1', { l: '65' });
      await t.settle();
      expect(await t.entries(t.b)).toEqual([]);
      expect(await tp.readPast(t.b.db, t.planId)).toEqual([]);
      expect((await tp.trashedTraining(t.b.db)).map((i) => i.kind)).toEqual(['session']);
      await tp.restoreSession(t.b.db, t.sessionId);
      await t.settle();
      expect(await t.made(t.a)).toEqual(['65', null]);
      expect(await t.entries(t.a)).toHaveLength(1);
      expect((await tp.trashedTraining(t.a.db)).map((i) => i.kind)).toEqual(['change']);
    });

    it('taken back after the other device changed the same value: nothing is overwritten', async () => {
      const t = await planned();
      await t.tick(t.a, 0, '1', '60');
      await t.finish(t.a, 50);
      await t.settle();
      const change = await tp.typeSet(t.a.db, t.sessionId, t.ex[0]!, '1', { l: '61' });
      await t.settle();
      await tp.typeSet(t.b.db, t.sessionId, t.ex[0]!, '1', { l: '62' });
      await t.settle();
      expect(await undoChange(t.a.db, change)).toBe(false);
      expect(await t.made(t.a)).toEqual(['62', null]);
      // In the trash both steps are known by now: the older one takes the newer one along.
      const first = (await tp.trashedTraining(t.a.db)).at(-1)!;
      expect(await tp.undoStoredChange(t.a.db, first.id)).toBeTruthy();
      await t.settle();
      expect(await t.made(t.b)).toEqual(['60', null]);
      expect(await tp.trashedTraining(t.b.db)).toEqual([]);
    });

    it('both change the same value: the one that gave way is in the trash and comes back', async () => {
      const t = await planned();
      await t.tick(t.a, 0, '1', '60');
      await t.finish(t.a, 50);
      await t.settle();
      await tp.typeSet(t.a.db, t.sessionId, t.ex[0]!, '1', { l: '61' });
      await later();
      await tp.typeSet(t.b.db, t.sessionId, t.ex[0]!, '1', { l: '62' });
      await t.settle();
      expect(await t.made(t.a)).toEqual(['62', null]);
      const lost = (await tp.trashedTraining(t.b.db)).find((i) => i.kind === 'change' && i.change.lost)!;
      expect(await tp.undoStoredChange(t.b.db, lost.id)).toBeTruthy();
      await t.settle();
      expect(await t.made(t.a)).toEqual(['61', null]);
    });

    it('a duration changed on the phone while the plan changes a value: both stay', async () => {
      const t = await planned();
      await tp.tapClock(t.a.db, t.ref, T0);
      await t.tick(t.a, 0, '1', '60');
      await t.finish(t.a, 50);
      await t.settle();
      await patchRecord(t.b.db, 'exerciseEntries', sessionEntryId(t.sessionId), { minutes: 45 });
      await tp.typeSet(t.a.db, t.sessionId, t.ex[0]!, '1', { l: '61' });
      await t.settle();
      expect((await tp.readPast(t.a.db, t.planId))[0]!.session.minutes).toBe(45);
      expect(await t.made(t.b)).toEqual(['61', null]);
    });

    it('a plan deleted for good while the other device finishes a session of it: the session is there, the plan can come back', async () => {
      const t = await planned();
      await tp.deletePlan(t.a.db, t.planId);
      expect(await purgeTrash(t.a.db)).toBe(1);
      await tp.tapClock(t.b.db, t.ref, T0);
      await t.tick(t.b, 0, '1', '60');
      await t.finish(t.b, 50);
      await t.settle();
      expect(await t.entries(t.a)).toHaveLength(1);
      expect(await tp.trashedTraining(t.a.db)).toEqual([
        expect.objectContaining({ kind: 'plan', sessions: 1, purgeable: false }),
      ]);
      await restoreRecord(t.a.db, 'trainingPlans', t.planId);
      await t.settle();
      expect(await t.b.db.trainingPlans.get(t.planId)).toMatchObject({ deleted: false, purgedAt: null });
      expect(await t.made(t.a)).toEqual(['60', null]);
    });

    /** The steps of the next cases: on both devices there is an open session with one set, or a finished one of 50 minutes. */
    async function begun(minutes?: number) {
      const t = await planned();
      await tp.tapClock(t.a.db, t.ref, T0);
      await t.tick(t.a, 0, '1', '60');
      if (minutes) await t.finish(t.a, minutes);
      await t.settle();
      const entryId = sessionEntryId(t.sessionId);
      const again = {
        on: (d: Device) => tp.reopenSession(d.db, t.sessionId, { today: TODAY, at: T0 + 60 * MINUTE }),
        finish: (d: Device, at: number) => t.finish(d, at),
      };
      const session = async (d: Device) => (await d.db.trainingSessions.get(t.sessionId))!;
      const entry = async (d: Device) => (await d.db.exerciseEntries.get(entryId))!;
      const minutesLost = async (d: Device) =>
        (await d.db.trainingChanges.toArray()).flatMap((c) =>
          c.lost && c.kind === 'time' ? [(c.before as { minutes: number | null }).minutes] : [],
        );
      /** Finished and in the diary, with the same duration and day in both records. */
      const agrees = async (duration: number, date = TODAY) => {
        for (const d of [t.a, t.b]) {
          expect(await session(d)).toMatchObject({
            ...{ state: 'done', deleted: false, purgedAt: null },
            ...{ minutes: duration, date, logged: true },
          });
          expect(await entry(d)).toMatchObject({ deleted: false, minutes: duration, date });
        }
      };
      return { ...t, entryId, again, session, entry, minutesLost, agrees };
    }
    const orders = [
      ['a', 'b'],
      ['b', 'a'],
    ] as const;

    describe.each(orders)('%s syncs first', (first, second) => {
      const meet = async (t: Awaited<ReturnType<typeof begun>>) => {
        for (const d of [t[first], t[second]]) await d.engine.sync();
        await t.settle();
      };

      it('an open session deleted here, finished there: the finished one lives on', async () => {
        const t = await begun();
        await t.finish(t.b, 50);
        await later();
        await tp.deleteSession(t.a.db, t.sessionId);
        await meet(t);
        await t.agrees(50);
        expect(await t.made(t.a)).toEqual(['60', null]);
      });

      it('plan and trash emptied here, the session finished there: it lives on with its values', async () => {
        const t = await begun();
        await t.finish(t.b, 50);
        await later();
        await tp.deleteSession(t.a.db, t.sessionId);
        await tp.deletePlan(t.a.db, t.planId);
        await purgeTrash(t.a.db);
        await meet(t);
        await t.agrees(50);
        expect(await t.made(t.a)).toEqual(['60', null]);
        expect((await tp.trashedTraining(t.b.db)).map((i) => i.kind)).toEqual(['plan']);
        await restoreRecord(t.b.db, 'trainingPlans', t.planId);
        await t.settle();
        expect((await t.a.db.trainingPlans.get(t.planId))!.deleted).toBe(false);
      });

      it('the first tick taken back here, the session finished there: it lives on with its values', async () => {
        const t = await planned();
        const change = await t.tick(t.a, 0, '1', '60');
        await t.settle();
        await t.tick(t.b, 1, '1', '5');
        await t.finish(t.b, 50);
        await later();
        expect(await undoChange(t.a.db, change)).toBe(true);
        for (const d of [t[first], t[second]]) await d.engine.sync();
        await t.settle();
        expect(await t.made(t.a)).toEqual(['60', '5']);
      });

      it('deleted for good here, restored there: back with its values, entry and changes', async () => {
        const t = await begun(50);
        await tp.editMinutes(t.a.db, t.sessionId, 55);
        await tp.deleteSession(t.a.db, t.sessionId);
        await t.settle();
        await purgeTrash(t.a.db);
        await later();
        await tp.restoreSession(t.b.db, t.sessionId);
        await meet(t);
        await t.agrees(55);
        expect(await t.made(t.a)).toEqual(['60', null]);
        expect((await tp.trashedTraining(t.a.db)).map((i) => i.kind)).toEqual(['change']);
      });

      it('deleted for good by one who knew it finished: gone', async () => {
        const t = await begun(50);
        await tp.typeSet(t.b.db, t.sessionId, t.ex[0]!, '1', { l: '65' });
        await tp.deleteSession(t.a.db, t.sessionId);
        await purgeTrash(t.a.db);
        await meet(t);
        expect(await t.entries(t.b)).toEqual([]);
        expect(await tp.trashedTraining(t.b.db)).toEqual([]);
      });

      it('goes on and finishes here, the duration changed there before it knows of that', async () => {
        const t = await begun(50);
        await t.again.on(t.b);
        await t.b.engine.sync();
        await t.again.finish(t.b, 70);
        await later();
        await tp.editMinutes(t.a.db, t.sessionId, 45);
        await meet(t);
        await t.agrees((await t.session(t.a)).minutes!);
        expect([(await t.session(t.a)).minutes, ...(await t.minutesLost(t.a))].sort()).toContain(45);
      });

      it('goes on and finishes here, goes on later there', async () => {
        const t = await begun(50);
        await t.again.on(t.a);
        await t.again.finish(t.a, 70);
        await later();
        await t.again.on(t.b);
        await meet(t);
        await t.agrees(60);
      });

      it('the duration changed here, the day there later: both count', async () => {
        const t = await begun(50);
        await tp.editMinutes(t.b.db, t.sessionId, 90);
        await later();
        await tp.editDate(t.a.db, t.sessionId, '2026-10-06');
        await meet(t);
        await t.agrees(90, '2026-10-06');
      });

      it('the duration and kcal changed in the diary here, the day in the plan there later: all count', async () => {
        const t = await begun(50);
        await patchRecord(t.b.db, 'exerciseEntries', t.entryId, { minutes: 90, kcal: 777, note: 'müde' });
        await later();
        await tp.editDate(t.a.db, t.sessionId, '2026-10-06');
        await meet(t);
        await t.agrees(90, '2026-10-06');
        expect(await t.entry(t.a)).toMatchObject({ kcal: 777, note: 'müde' });
      });

      it('the duration changed in the diary here and in the plan there: the other one is kept', async () => {
        const t = await begun(50);
        await patchRecord(t.b.db, 'exerciseEntries', t.entryId, { minutes: 90 });
        await later();
        await tp.editMinutes(t.a.db, t.sessionId, 45);
        await meet(t);
        await t.agrees(45);
        expect(await t.minutesLost(t.b)).toEqual([90]);
        const lost = (await t.b.db.trainingChanges.toArray()).find((c) => c.lost)!;
        expect(await tp.undoStoredChange(t.b.db, lost.id)).toBeTruthy();
        await t.settle();
        await t.agrees(90);
        expect((await t.session(t.a)).log).not.toBe(null);
      });

      it('two phones change the duration in the diary: the later one counts, the other is kept', async () => {
        const t = await begun(50);
        await patchRecord(t.a.db, 'exerciseEntries', t.entryId, { minutes: 75 });
        await later();
        await patchRecord(t.b.db, 'exerciseEntries', t.entryId, { minutes: 80 });
        await meet(t);
        await t.agrees(80);
        expect(await t.minutesLost(t.a)).toEqual([75]);
      });

      it('changed in the diary and deleted there: the values stay with the session', async () => {
        const t = await begun(50);
        await patchRecord(t.b.db, 'exerciseEntries', t.entryId, { minutes: 75, date: '2026-10-06' });
        await deleteRecord(t.b.db, 'exerciseEntries', t.entryId);
        expect((await tp.readPast(t.b.db, t.planId))[0]!.session).toMatchObject({
          ...{ minutes: 75, date: '2026-10-06', logged: false },
        });
        await tp.typeSet(t.a.db, t.sessionId, t.ex[0]!, '1', { l: '61' });
        await meet(t);
        for (const d of [t.a, t.b]) {
          expect((await tp.readPast(d.db, t.planId))[0]!.session).toMatchObject({
            ...{ minutes: 75, date: '2026-10-06', logged: false },
          });
          expect(await t.entries(d)).toEqual([]);
        }
        // No later change of the session brings it back.
        await tp.editMinutes(t.a.db, t.sessionId, 40);
        await t.settle();
        expect(await t.entries(t.b)).toEqual([]);
        // Finished again it is there.
        await t.again.on(t.a);
        await t.again.finish(t.a, 70);
        await t.settle();
        await t.agrees(40, '2026-10-06');
      });

      it('deleted in the diary here, changed in the plan there later: stays deleted', async () => {
        const t = await begun(50);
        await deleteRecord(t.b.db, 'exerciseEntries', t.entryId);
        await later();
        await tp.editMinutes(t.a.db, t.sessionId, 45);
        await meet(t);
        for (const d of [t.a, t.b]) {
          expect(await t.session(d)).toMatchObject({ minutes: 45, logged: false, state: 'done' });
          expect(await t.entries(d)).toEqual([]);
        }
      });

      it('a clock started here, finished there without one: the duration is there, with its entry', async () => {
        const t = await planned();
        await t.tick(t.a, 0, '1', '60');
        await t.settle();
        await tp.tapClock(t.b.db, t.ref, Date.now() - 30 * MINUTE);
        await later();
        await tp.finishSession(t.a.db, t.ref, { takeAll: false, today: TODAY });
        for (const d of [t[first], t[second]]) await d.engine.sync();
        await t.settle();
        for (const d of [t.a, t.b]) {
          expect((await d.db.trainingSessions.get(t.sessionId))!).toMatchObject({
            state: 'done',
            minutes: 30,
          });
          expect((await t.entries(d)).map((e) => e.minutes)).toEqual([30]);
        }
      });

      it('the session deleted here, its duration changed in the diary there later: no entry', async () => {
        const t = await begun(50);
        await tp.deleteSession(t.a.db, t.sessionId);
        await later();
        await patchRecord(t.b.db, 'exerciseEntries', t.entryId, { minutes: 75 });
        await meet(t);
        for (const d of [t.a, t.b]) expect(await t.entries(d)).toEqual([]);
        await tp.restoreSession(t.a.db, t.sessionId);
        await t.settle();
        await t.agrees(75);
      });
    });

    it('a change in the diary can be taken back after the server settled it, and a deletion, too', async () => {
      const t = await begun(50);
      const edit = await changing(t.b.db, [t.b.db.exerciseEntries], () =>
        patchRecord(t.b.db, 'exerciseEntries', t.entryId, { minutes: 75 }),
      );
      await t.settle();
      await t.agrees(75);
      expect(await undoChange(t.b.db, edit)).toBe(true);
      await t.settle();
      await t.agrees(50);
      await deleteRecord(t.b.db, 'exerciseEntries', t.entryId);
      await t.settle();
      expect(await t.entries(t.a)).toEqual([]);
      await restoreRecord(t.b.db, 'exerciseEntries', t.entryId);
      await t.settle();
      await t.agrees(50);
    });

    /**
     * A phone with the app version before the plan: it knows the diary only, writes over the entry and hands the field it
     * does not know on as it is. Last write wins, as it was there.
     */
    function oldPhone() {
      let cursor = 0;
      const entries = new Map<string, ExerciseEntry>();
      const waiting = new Set<string>();
      const call = async (path: string, init?: RequestInit) => {
        const res = await server(path, init, as);
        expect(res.status).toBe(200);
        return (await res.json()) as PullResult & PushResult;
      };
      const write = (id: string, patch: Partial<ExerciseEntry>) => {
        const prev = entries.get(id)!;
        entries.set(id, { ...prev, ...patch, updatedAt: nextVersion(prev.updatedAt) });
        waiting.add(id);
        return prev;
      };
      const push = async () => {
        if (waiting.size === 0) return;
        const records = [...waiting].map((id) => ({ table: 'exerciseEntries', data: entries.get(id) }));
        const headers = { 'content-type': 'application/json' };
        const sent = await call('/api/sync/push', {
          ...{ method: 'POST', headers, body: JSON.stringify({ records }) },
        });
        expect(sent.rejected).toEqual([]);
        waiting.clear();
      };
      const pull = async () => {
        for (let more = true; more;) {
          const page = await call(`/api/sync/pull?since=${cursor}&limit=3`);
          for (const { table, data } of page.changes)
            if (table === 'exerciseEntries' && incomingWins(entries.get(data.id), data as ExerciseEntry)) {
              entries.set(data.id, data as ExerciseEntry);
              waiting.delete(data.id);
            }
          [cursor, more] = [page.cursor, page.hasMore];
        }
      };
      const sync = async () => {
        await push();
        await pull();
      };
      return { entries, write, push, pull, sync };
    }

    /** What is on the server comes to a new device whole, and passes its schema. */
    async function fresh() {
      const d = device('plan-new', { as });
      await d.engine.sync();
      expect(d.engine.getState()).toMatchObject({ needsUpdate: false, rejected: 0 });
      for (const t of SYNC_TABLES)
        for (const r of await d.db.syncTable(t).toArray())
          expect(SYNC_SCHEMAS[t].safeParse(r).error, `${t} ${r.id}`).toBeUndefined();
      return d;
    }

    it.each(['this', 'an older'])(
      'the duration changed 25 times in the diary with %s app version: every device has the last one',
      async (version) => {
        const t = await begun(50);
        const old = oldPhone();
        for (let i = 1; i <= 25; i++) {
          if (version === 'this') {
            await patchRecord(t.b.db, 'exerciseEntries', t.entryId, { minutes: 50 + i });
            await t.b.engine.sync();
          } else {
            await old.sync();
            old.write(t.entryId, { minutes: 50 + i });
            await old.sync();
          }
          await later();
        }
        await t.settle();
        await t.agrees(75);
        const c = await fresh();
        expect(await t.session(c)).toEqual(await t.session(t.a));
        expect(Object.keys((await t.session(c)).marks!)).toContain('time');
        expect((await t.a.engine.sync()).pulled).toBe(0);
      },
    );

    describe.each(['push', 'pull'])('a change in the diary taken back after a lost %s', (drop) => {
      /** Changes the entry, loses the answer, takes it back; `check` sees the session everywhere. */
      async function takenBack(patch: Partial<ExerciseEntry>) {
        const t = await begun(50);
        let lost: string | null = null;
        const phone = device('plan-phone', {
          as,
          after: (path) => {
            if (lost && path.startsWith(`/api/sync/${lost}`)) throw new TypeError('Failed to fetch');
          },
        });
        await phone.engine.sync();
        const before = await t.entry(phone);
        const change = await changing(phone.db, [phone.db.exerciseEntries], () =>
          patchRecord(phone.db, 'exerciseEntries', t.entryId, patch),
        );
        lost = drop;
        await phone.engine.sync().catch(() => {});
        lost = null;
        await later();
        expect(await undoChange(phone.db, change)).toBe(true);
        await phone.engine.sync();
        await t.settle();
        for (const d of [t.a, t.b, phone, await fresh()]) {
          expect(await t.session(d)).toMatchObject({ minutes: 50, date: TODAY, logged: true });
          expect(await t.entry(d)).toMatchObject({
            ...{ minutes: 50, date: TODAY, deleted: false, note: before.note, kcal: before.kcal },
          });
          expect(await t.minutesLost(d)).toEqual([]);
        }
      }
      it('deleted', () => takenBack({ deleted: true }));
      it('another duration', () => takenBack({ minutes: 75 }));
      it('another day', () => takenBack({ date: '2026-10-05' }));
      it('a note and kcal', () => takenBack({ note: 'müde', kcal: 999 }));
    });

    it.each([{ deleted: true }, { minutes: 75 }, { date: '2026-10-05' }])(
      'taken back with an older app version before it pulled: %o',
      async (patch) => {
        const t = await begun(50);
        const old = oldPhone();
        await old.sync();
        const prev = old.write(t.entryId, patch);
        await old.push();
        await later();
        old.write(t.entryId, prev);
        await old.sync();
        await t.settle();
        await t.agrees(50);
        await old.sync();
        expect(old.entries.get(t.entryId)).toEqual(await t.entry(t.a));
      },
    );

    it('a duration saved again with an older app version takes nothing back that the plan changed meanwhile', async () => {
      const t = await begun(50);
      const old = oldPhone();
      await old.sync();
      await tp.editMinutes(t.a.db, t.sessionId, 60);
      await t.a.engine.sync();
      await later();
      old.write(t.entryId, {});
      await old.sync();
      await t.settle();
      await t.agrees(60);
    });

    it('note and kcal entered on the phone count although the clock of the computer is 10 minutes ahead', async () => {
      const t = await begun();
      await ahead(t.a, async () => {
        await t.finish(t.a, 50);
        await t.a.engine.sync();
      });
      await t.b.engine.sync();
      await patchRecord(t.b.db, 'exerciseEntries', t.entryId, { note: 'vom Handy', kcal: 777 });
      await t.settle();
      for (const d of [t.a, t.b, await fresh()])
        expect(await t.entry(d)).toMatchObject({ note: 'vom Handy', kcal: 777, deleted: false });
      await t.agrees(50);
    });

    it.each(orders)(
      'deleted for good, while it was trained on and finished again elsewhere: in the trash, whole (%s first)',
      async (first, second) => {
        const t = await begun(50);
        await t.again.on(t.b);
        await t.tick(t.b, 1, '1', '5');
        await t.again.finish(t.b, 80);
        await later();
        await tp.deleteSession(t.a.db, t.sessionId);
        await purgeTrash(t.a.db);
        for (const d of [t[first], t[second]]) await d.engine.sync();
        await t.settle();
        for (const d of [t.a, t.b]) {
          expect(await t.session(d)).toMatchObject({ state: 'done', deleted: true, purgedAt: null });
          expect((await tp.trashedTraining(d.db)).map((i) => i.kind)).toContain('session');
        }
        await tp.restoreSession(t.b.db, t.sessionId);
        await t.settle();
        expect(await t.made(t.a)).toEqual(['60', '5']);
        // Whoever knows it deletes it for good.
        await tp.deleteSession(t.a.db, t.sessionId);
        await purgeTrash(t.a.db);
        await t.settle();
        expect((await t.session(t.b)).purgedAt).not.toBeNull();
      },
    );

    it('note and kcal stay when another device, which does not know them, finishes the same session later', async () => {
      for (const order of [0, 1]) {
        const t = await begun();
        await t.settle();
        await t.finish(t.a, 50);
        await patchRecord(t.a.db, 'exerciseEntries', t.entryId, { note: 'gut', kcal: 777 });
        await later();
        await t.finish(t.b, 60);
        for (const d of order ? [t.b, t.a] : [t.a, t.b]) await d.engine.sync();
        await t.settle();
        for (const d of [t.a, t.b])
          expect(await t.entry(d)).toMatchObject({ note: 'gut', kcal: 777, deleted: false });
      }
    });

    it('a form of the diary left open writes only what was changed in it', async () => {
      const t = await begun(50);
      await t.settle();
      const shown = (await t.entry(t.b))!;
      await tp.editMinutes(t.a.db, t.sessionId, 80);
      await t.settle();
      await saveExercise(t.b.db, { ...shown, note: 'vom Handy' }, shown);
      await t.settle();
      expect(await t.entry(t.a)).toMatchObject({ minutes: 80, note: 'vom Handy' });
      await t.agrees(80);
    });

    it('the first set taken back: the session stays when another device did sets in it', async () => {
      const t = await begun();
      const unit = 'zz' + t.sessionId.split(':')[1]!.slice(2);
      const id = `ts:${unit}:2026-10-07:0`;
      const session = (await t.session(t.a))!;
      const made = { l: '60', r: '8', done: true, at: 1, open: null, auto: false };
      const row = (exerciseId: string) => ({
        ...{ id: trainingRowId(id, exerciseId), sessionId: id, exerciseId, name: 'Rudern', position: 0 },
        ...{ extra: false, target: null, added: null, skipped: false, by: null, seen: null, marks: null },
        sets: { '1': made },
      });
      const change = await t.a.db.transaction(
        'rw',
        [t.a.db.trainingSessions, t.a.db.trainingRows, t.a.db.outbox],
        async () => {
          const list = trackChange();
          await saveRecord(t.a.db, 'trainingSessions', {
            ...session,
            id,
            unitId: unit,
            seen: null,
            marks: null,
          });
          await saveRecord(t.a.db, 'trainingRows', row('exaaaaaaaa'));
          return list;
        },
      );
      await t.a.engine.sync();
      await t.b.engine.sync();
      await saveRecord(t.b.db, 'trainingRows', row('exbbbbbbbb'));
      await t.b.engine.sync();
      await t.a.engine.sync();
      expect(await undoChange(t.a.db, change)).toBe(true);
      await t.a.engine.sync();
      await t.b.engine.sync();
      for (const d of [t.a, t.b]) {
        expect(await d.db.trainingSessions.get(id)).toMatchObject({ deleted: false, state: 'open' });
        expect(await d.db.trainingRows.get(trainingRowId(id, 'exaaaaaaaa'))).toMatchObject({ deleted: true });
        expect(await d.db.trainingRows.get(trainingRowId(id, 'exbbbbbbbb'))).toMatchObject({
          deleted: false,
        });
      }
    });

    it('finishing taken back: the entry goes with it and is no deletion in the diary', async () => {
      const t = await begun();
      const change = await t.finish(t.a, 50);
      await t.settle();
      expect(await undoChange(t.a.db, change)).toBe(true);
      await t.settle();
      expect(await t.entries(t.b)).toEqual([]);
      expect(await t.session(t.b)).toMatchObject({ state: 'open' });
      await t.finish(t.b, 55);
      await t.settle();
      await t.agrees(55);
    });

    /**
     * What the people entered, and who knew of what: every change a device shows after something was done on it is a write of
     * that part, over all writes the device had taken in. What nobody wrote over has to count in the end, or be kept.
     */
    const PARTS = ['life', 'state', 'minutes', 'date', 'logged', 'note'] as const;
    type Part = (typeof PARTS)[number];
    type Seen = Partial<Record<Part, unknown>>;
    interface Entered {
      id: number;
      key: string;
      value: unknown;
      /** Every write known where this one was made. */
      knew: ReadonlySet<number>;
      isUndo: boolean;
      /** The session was finished and there. */
      sawDone: boolean;
    }
    function ledger() {
      const writes: Entered[] = [];
      const known = new Map<object, Set<number>>();
      const of = (who: object) => known.get(who) ?? known.set(who, new Set()).get(who)!;
      const learn = (who: object, from: object) => {
        for (const id of of(from)) of(who).add(id);
      };
      const note = (who: object, before: Map<string, Seen>, after: Map<string, Seen>, isUndo = false) => {
        const knew = new Set(of(who));
        for (const [id, now] of after)
          for (const part of PARTS) {
            const was = before.get(id);
            if (!(part in now) || stableStringify(was?.[part] ?? null) === stableStringify(now[part] ?? null))
              continue;
            const sawDone = was?.state === 'done' && was.life === 'there';
            const w = {
              id: writes.length,
              key: `${id} ${part}`,
              value: now[part] ?? null,
              knew,
              isUndo,
              sawDone,
            };
            writes.push(w);
            of(who).add(w.id);
          }
      };
      /**
       * The writes nobody wrote over: one of them counts. `unseen`: without those whose value the person behind another one
       * had seen, from somebody else who entered the same. What is left has to count or to be kept.
       */
      const last = (sessionId: string, part: Part, unseen = false) => {
        const all = writes.filter((w) => w.key === `${sessionId} ${part}`);
        const open = all.filter((w) => !all.some((x) => x.knew.has(w.id)));
        const sawValue = (x: Entered, value: unknown) =>
          x.value !== value && all.some((y) => y.value === value && x.knew.has(y.id));
        return unseen ? open.filter((w) => !open.some((x) => sawValue(x, w.value))) : open;
      };
      return { writes, learn, note, last };
    }
    const seenOn = async (d: Device): Promise<Map<string, Seen>> => {
      const entries = new Map((await d.db.exerciseEntries.toArray()).map((e) => [e.id, e]));
      return new Map(
        (await d.db.trainingSessions.toArray()).map((s) => [
          s.id,
          {
            life: !s.deleted ? 'there' : s.purgedAt ? 'purged' : 'trash',
            ...{ state: s.state, minutes: s.minutes, date: s.date, logged: s.logged },
            note: entries.get(sessionEntryId(s.id))?.note ?? null,
          },
        ]),
      );
    };

    // In parts, each with room for a busy machine.
    it.each([0, 1, 2])(
      'any order of training, changes in the diary, deleting, restoring and taking back on three devices and an old phone (part %i)',
      async (part) => {
        for (let run = part + 1; run <= RANDOM_PLAN_RUNS; run += 3) {
          let seed = run * 7919;
          const rnd = () => (seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648) / 2_147_483_648;
          const pick = <T>(list: readonly T[]) => list[Math.floor(rnd() * list.length)]!;
          let broken: string | null = null;
          let broke = false;
          const calls: string[] = [];
          const t = await planned({
            calls,
            after: (path) => {
              if (!broken || !path.startsWith(`/api/sync/${broken}`)) return;
              broke = true;
              throw new TypeError('Failed to fetch');
            },
          });
          const c = t.more('plan-c');
          await c.engine.sync();
          const devices = [t.a, t.b, c];
          const old = oldPhone();
          const clocks = new Map(devices.map((d) => [d, pick([0, 0, 10, -10, 4])]));
          const on = <T>(d: Device, work: () => Promise<T>) => ahead(d, work, clocks.get(d));
          const undo = new Map<Device, Change[]>(devices.map((d) => [d, []]));
          const server = {};
          const book = ledger();
          /** Loads of sets that were done, and those a person took away or wrote over. */
          const done = new Set<string>();
          const removed = new Set<string>();
          const loads = async (d: Device) => {
            const rows = (await d.db.trainingRows.toArray()).filter((r) => !r.deleted);
            const kept = (await d.db.trainingChanges.toArray())
              .filter((x) => !x.deleted)
              .map((x) => x.before);
            return new Set(JSON.stringify([rows.map((r) => [r.sets, r.by]), kept]).match(/v\d+-\d+/g) ?? []);
          };
          const steps: string[] = [...clocks.values()].map((m) => `${m}min`);
          const valid = async (d: Device) => {
            for (const table of [
              'trainingSessions',
              'trainingRows',
              'trainingChanges',
              'exerciseEntries',
            ] as const)
              for (const r of await d.db.syncTable(table).toArray())
                expect(
                  SYNC_SCHEMAS[table].safeParse(r).error,
                  `run ${run}: ${steps.join(', ')}`,
                ).toBeUndefined();
          };
          const sync = async (d: Device, lose: string | null = null) => {
            [broken, broke] = [lose, false];
            steps.push(`${'abc'[devices.indexOf(d)]} sync ${lose ?? ''}`);
            calls.length = 0;
            await on(d, () => d.engine.sync()).catch((e: unknown) => {
              if (!broke) throw e;
            });
            broken = null;
            // What comes back from the server goes up once more at most, and is at rest then.
            const pushes = calls.filter((x) => x.startsWith('/api/sync/push')).length;
            expect(pushes, `run ${run}: ${steps.join(', ')}`).toBeLessThanOrEqual(MAX_PUSHES);
            book.learn(server, d);
            if (!broke) book.learn(d, server);
            return pushes;
          };
          let clockAt = T0;
          const act = async (d: Device, step: number) => {
            const list = await d.db.trainingSessions.toArray();
            const living = list.filter((s) => !s.deleted);
            const finished = living.filter((s) => s.state === 'done');
            const inTrash = list.filter((s) => s.deleted && !s.purgedAt);
            const entries = (await d.db.exerciseEntries.toArray()).filter((e) => !e.deleted);
            const at = (clockAt += 7 * MINUTE);
            const diary = (patch: Partial<ExerciseEntry>) => {
              const e = pick(entries);
              return changing(d.db, [d.db.exerciseEntries], () =>
                patchRecord(d.db, 'exerciseEntries', e.id, patch),
              );
            };
            const day = pick(['2026-10-05', '2026-10-06', TODAY]);
            const minutes = 20 + step;
            const from = pick(devices);
            const finish = (takeAll: boolean) => () =>
              tp.finishSession(d.db, t.ref, { takeAll, today: TODAY, at });
            const hasUndo = undo.get(d)!.length > 0;
            const takeBack = () => undoChange(d.db, undo.get(d)!.pop()!);
            const acts: [string, boolean, () => Promise<unknown>][] = [
              ['tick', true, () => t.tick(d, pick([0, 1]), pick(['1', '2']), `v${run}-${step}`)],
              ['clock', true, () => tp.tapClock(d.db, t.ref, at)],
              ['finish', true, finish(rnd() < 0.5)],
              ['finish', true, finish(false)],
              [
                'goes on',
                !!finished.length,
                () => tp.reopenSession(d.db, pick(finished).id, { today: TODAY, at }),
              ],
              ['minutes', !!finished.length, () => tp.editMinutes(d.db, pick(finished).id, minutes)],
              ['date', !!finished.length, () => tp.editDate(d.db, pick(finished).id, day)],
              ['diary minutes', !!entries.length, () => diary({ minutes, date: pick([TODAY, day]) })],
              ['diary kcal', !!entries.length, () => diary({ kcal: 1000 + step, note: `n${step}` })],
              ['diary delete', !!entries.length, () => diary({ deleted: true })],
              ['delete', !!living.length, () => tp.deleteSession(d.db, pick(living).id)],
              ['restore', !!inTrash.length, () => tp.restoreSession(d.db, pick(inTrash).id)],
              ['purge', true, () => purgeTrash(d.db)],
              ['backup', true, async () => restoreBackup(d.db, await createBackup(from.db, 'test'))],
              ['plan deleted', rnd() < 0.3, () => tp.deletePlan(d.db, t.planId)],
              ['plan back', rnd() < 0.5, () => restoreRecord(d.db, 'trainingPlans', t.planId)],
              ['undo', hasUndo, takeBack],
              ['undo', hasUndo, takeBack],
              [
                'undo stored',
                true,
                async () => {
                  const item = (await tp.trashedTraining(d.db)).find((i) => i.kind === 'change');
                  return item && tp.undoStoredChange(d.db, item.id);
                },
              ],
            ];
            const [name, , work] = pick(acts.filter(([, can]) => can));
            steps.push(`${'abc'[devices.indexOf(d)]} ${name}`);
            const before = { loads: await loads(d), seen: await seenOn(d) };
            const change = await on(d, work);
            if (Array.isArray(change) && change.length) undo.get(d)!.push(change as Change);
            // Nobody entered what comes by taking in what another device knows.
            if (name === 'backup') return book.learn(d, from);
            const after = { loads: await loads(d), seen: await seenOn(d) };
            for (const l of before.loads) if (!after.loads.has(l)) removed.add(l);
            for (const l of after.loads) done.add(l);
            book.note(d, before.seen, after.seen, name === 'undo');
            return name;
          };
          const seenOnOld = (): Map<string, Seen> =>
            new Map(
              [...old.entries.values()].map((e) => [
                e.id.replace('te:', 'ts:'),
                { minutes: e.minutes, date: e.date, logged: !e.deleted, note: e.note },
              ]),
            );
          const actOld = async (step: number) => {
            const e = pick([...old.entries.values()].filter((x) => !x.deleted));
            if (!e) return;
            const patch = pick<Partial<ExerciseEntry>>([
              { minutes: 20 + step },
              { date: '2026-10-04' },
              { deleted: true },
              { note: `n${step}`, kcal: 1000 + step },
            ]);
            const before = seenOnOld();
            const prev = old.write(e.id, patch);
            steps.push(`old ${Object.keys(patch).join()}`);
            const after = seenOnOld();
            book.note(old, before, after);
            if (patch.note || rnd() < 0.5) return;
            // Taken back before it heard of anything else, the change may be on the server already.
            if (rnd() < 0.7) {
              await old.push();
              book.learn(server, old);
            }
            await later();
            old.write(e.id, prev);
            steps.push('old takes that back');
            book.note(old, after, seenOnOld(), true);
          };
          for (let step = 0; step < 22; step++) {
            const d = pick(devices);
            const what = rnd();
            if (what < 0.3) await sync(d, rnd() < 0.4 ? pick(['push', 'pull']) : null);
            else if (what < 0.4) {
              if (rnd() < 0.5) await actOld(step);
              // It never changes anything on top of a change of its own that the server does not know.
              await old.sync();
              book.learn(server, old);
              book.learn(old, server);
              steps.push('old sync');
            } else {
              const name = await act(d, step);
              // At once after it, with a lost answer: then it is taken back or changed again without knowing.
              if (name?.startsWith('diary') && rnd() < 0.5) {
                await sync(d, pick(['push', 'pull']));
                await later();
                if (rnd() < 0.6) {
                  const before = { seen: await seenOn(d), loads: await loads(d) };
                  await on(d, () => undoChange(d.db, undo.get(d)!.pop()!));
                  for (const l of before.loads) if (!(await loads(d)).has(l)) removed.add(l);
                  steps.push('undo at once');
                  book.note(d, before.seen, await seenOn(d), true);
                }
              }
            }
            await valid(d);
            await later();
          }
          for (const d of [...devices, ...devices]) await sync(d);
          await old.sync();
          const fresh = device('plan-fresh', { as });
          await fresh.engine.sync();
          await valid(fresh);
          const info = `run ${run}: ${steps.join(', ')}`;
          const all = async (d: Device) =>
            Promise.all(
              (
                [
                  'trainingPlans',
                  'trainingSessions',
                  'trainingRows',
                  'trainingChanges',
                  'exerciseEntries',
                ] as const
              ).map(async (x) => (await d.db.syncTable(x).toArray()).sort((p, q) => (p.id < q.id ? -1 : 1))),
            );
          const expected = await all(fresh);
          for (const d of devices) {
            expect(await all(d), info).toEqual(expected);
            expect(await d.db.outbox.count(), info).toBe(0);
            expect(d.engine.getState(), info).toMatchObject({ rejected: 0, needsUpdate: false });
            calls.length = 0;
            expect((await d.engine.sync()).pulled, info).toBe(0);
            expect(calls, info).toHaveLength(1);
          }
          for (const e of old.entries.values())
            expect(await fresh.db.exerciseEntries.get(e.id), info).toEqual(e);

          const changes = await fresh.db.trainingChanges.toArray();
          const end = await seenOn(fresh);
          for (const s of await fresh.db.trainingSessions.toArray()) {
            const where = `${info}; ${s.id}`;
            const entry = await fresh.db.exerciseEntries.get(sessionEntryId(s.id));
            const wanted = s.state === 'done' && !s.deleted && !!s.logged && (s.minutes ?? 0) >= 1;
            expect(!!entry && !entry.deleted, where).toBe(wanted);
            if (wanted) expect(entry, where).toMatchObject({ minutes: s.minutes, date: s.date });
            if (s.state === 'done' && s.log) expect(s.minutes, where).not.toBe(null);

            const now = end.get(s.id)!;
            const last = (p: Part) => book.last(s.id, p);
            const values = (p: Part, unseen = false) => [
              ...new Set(book.last(s.id, p, unseen).map((w) => w.value)),
            ];
            // There, unless somebody deleted it who knew what was done; for good only by who knew all of it.
            if (values('life').join() === 'there') expect(now.life, where).toBe('there');
            if (s.purgedAt) {
              const all = book.writes.filter((w) => w.key.startsWith(s.id) && !w.key.endsWith('note'));
              const knewAll = (w: Entered) =>
                all.every((x) => x === w || w.knew.has(x.id) || x.knew.has(w.id));
              expect(last('life').some(knewAll), where).toBe(true);
            }
            if (s.state === 'done' && s.deleted) {
              const meant = book.writes.filter(
                (w) => w.key === `${s.id} life` && w.value !== 'there' && !w.isUndo && w.sawDone,
              );
              const counts = last('life').some((w) => meant.some((m) => m === w || w.knew.has(m.id)));
              expect(counts, where).toBe(true);
            }
            if (values('state', true).includes('done')) expect(now.state, where).toBe('done');
            for (const p of [
              'state',
              'date',
              'note',
              ...(s.state === 'done' ? (['logged'] as const) : []),
            ] as const)
              if (values(p).length) expect(values(p), `${where} ${p}`).toContain(now[p]);
            // Of a duration and a day the other one is kept, too.
            const kept = (kind: 'time' | 'date', field: string) =>
              changes
                .filter((x) => x.sessionId === s.id && x.kind === kind)
                .flatMap((x) => [x.before?.[field], x.after?.[field]]);
            for (const v of values('date', true))
              expect([now.date, ...kept('date', 'date')], where).toContain(v);
            const clockMinutes = s.state === 'open' ? Math.round(runTime(s, 0) / MINUTE) : null;
            for (const v of values('minutes', true))
              if (v !== null)
                expect([now.minutes, clockMinutes, ...kept('time', 'minutes')], `${where} minutes`).toContain(
                  v,
                );
          }
          const kept = await loads(fresh);
          for (const l of done) if (!removed.has(l)) expect([...kept], info).toContain(l);
          // Hundreds of open databases slow every later round down.
          for (const d of [...devices, fresh]) await d.db.delete();
        }
      },
      Math.max(90_000, RANDOM_PLAN_RUNS * 2_000),
    );
  });

  describe('progress photos', () => {
    const jpegBytes = (n: number) => {
      const b = new Uint8Array(n);
      b.set([0xff, 0xd8, 0xff, 0xe0]);
      for (let i = 4; i < n; i++) b[i] = i % 200;
      return b.buffer;
    };
    const add = (db: UserDb) =>
      addProgressPhoto(db, {
        full: jpegBytes(3000),
        thumb: jpegBytes(300),
        width: 1920,
        height: 2560,
        takenAt: '2026-12-03T01:30',
        takenAtSource: 'exif',
        dayStartHour: 5,
      });

    it('uploads thumbnail and image before the record, another device fetches the thumbnail', async () => {
      const calls: string[] = [];
      const phone = device('progress-phone', { calls });
      const laptop = device('progress-laptop');
      const id = await add(phone.db);
      const photo = (await phone.db.progressPhotos.get(id))!;
      expect(photo.date).toBe('2026-12-02');
      expect(await progressPhotoSaved(phone.db, photo)).toBe(false);
      await phone.engine.sync();
      expect(await progressPhotoSaved(phone.db, photo)).toBe(true);
      const media = calls.filter((c) => c.startsWith('/api/progress-media/'));
      expect(media).toEqual([`/api/progress-media/${photo.thumbId}`, `/api/progress-media/${photo.mediaId}`]);
      expect(calls.indexOf(media[1]!)).toBeLessThan(calls.indexOf('/api/sync/push'));
      expect((await phone.db.progressMedia.get(photo.mediaId))?.uploadedAt).toBeGreaterThan(0);

      await laptop.engine.sync();
      expect(await laptop.db.progressPhotos.get(id)).toEqual(await phone.db.progressPhotos.get(id));
      // a photo from elsewhere counts as saved
      expect(await progressPhotoSaved(laptop.db, photo)).toBe(true);
      const blob = await loadProgressThumb(laptop.db, id, photo.thumbId, server);
      expect((await blob!.arrayBuffer()).byteLength).toBe(300);
      expect((await laptop.db.progressMedia.get(photo.thumbId))?.uploaded).toBe(1);
      expect(await loadProgressThumb(laptop.db, id, 'missing-0000001', server)).toBeNull();
    });

    it('stops at an expired session and keeps the record queued', async () => {
      const a = device('progress-401');
      a.engine = new SyncEngine(a.db, {
        fetch: async (path, init) =>
          path.startsWith('/api/progress-media/') ? new Response(null, { status: 401 }) : server(path, init),
      });
      const id = await add(a.db);
      await expect(a.engine.sync()).rejects.toThrow('HTTP 401');
      expect(a.engine.getState().status).toBe('unauthorized');
      expect(await a.db.outbox.get(`progressPhotos:${id}`)).toBeTruthy();
      const media = await a.db.progressMedia.where('photoId').equals(id).toArray();
      expect(media.map((m) => m.uploaded)).toEqual([0, 0]);
    });

    it('a new epoch queues again only media that still have their bytes', async () => {
      const a = device('progress-epoch');
      const id = await add(a.db);
      await a.engine.sync();
      const photo = (await a.db.progressPhotos.get(id))!;
      const old = Date.now() - LOCAL_FULL_KEEP_MS - 1000;
      await a.db.progressMedia.update(photo.mediaId, { uploadedAt: old });
      expect((await dropPurgedMedia(a.db)) + (await dropSentFulls(a.db))).toBe(1);
      expect((await a.db.progressMedia.get(photo.mediaId))?.bytes).toBeUndefined();
      expect((await a.db.progressMedia.get(photo.thumbId))?.bytes).toBeTruthy();
      await a.db.kv.put({ key: 'sync.epoch', value: 'old' });
      await a.engine.pull();
      expect((await a.db.progressMedia.get(photo.thumbId))?.uploaded).toBe(0);
      expect((await a.db.progressMedia.get(photo.mediaId))?.uploaded).toBe(1);
      await a.engine.sync();
      expect((await a.db.progressMedia.get(photo.thumbId))?.uploaded).toBe(1);
    });

    it('keeps big images for two weeks after the upload, thumbnails always, drops purged photos', async () => {
      const a = device('progress-prune');
      const keep = await add(a.db);
      const purged = await add(a.db);
      const waiting = await add(a.db);
      await a.engine.sync();
      const p1 = (await a.db.progressPhotos.get(keep))!;
      // 13 days: stays
      await a.db.progressMedia.update(p1.mediaId, { uploadedAt: Date.now() - 13 * 24 * 3600_000 });
      await removePhotos(a.db, [purged]);
      const p2 = (await a.db.progressPhotos.get(purged))!;
      await a.db.progressPhotos.update(purged, { purgedAt: 5 });
      const p3 = (await a.db.progressPhotos.get(waiting))!;
      await a.db.progressMedia
        .where('photoId')
        .equals(waiting)
        .modify({ uploaded: 0, uploadedAt: undefined });
      expect((await dropPurgedMedia(a.db)) + (await dropSentFulls(a.db))).toBe(2);
      expect((await a.db.progressMedia.get(p1.mediaId))?.bytes).toBeTruthy();
      expect(await a.db.progressMedia.get(p2.mediaId)).toBeUndefined();
      expect(await a.db.progressMedia.get(p2.thumbId)).toBeUndefined();
      expect((await a.db.progressMedia.get(p3.mediaId))?.bytes).toBeTruthy();
      // 15 days: only the thumbnail keeps its bytes
      await a.db.progressMedia.update(p1.mediaId, { uploadedAt: Date.now() - 15 * 24 * 3600_000 });
      expect((await dropPurgedMedia(a.db)) + (await dropSentFulls(a.db))).toBe(1);
      expect((await a.db.progressMedia.get(p1.mediaId))?.bytes).toBeUndefined();
      expect((await a.db.progressMedia.get(p1.thumbId))?.bytes).toBeTruthy();
    });
  });

  it('the undo of an emptied note keeps the day another device closed, never its newer text', async () => {
    const [a, b] = [device('na'), device('nb')];
    const day = '2026-10-04';
    const settle = async () => {
      for (const d of [a, b, a]) await d.engine.sync();
    };
    const stored = async (d: typeof a) => (await d.db.dayNotes.get(dayId.note(day)))!;
    const empty = async () => {
      const change = (await saveDayNote(a.db, day, ''))!;
      await settle();
      return change;
    };
    await saveDayNote(a.db, day, 'Gut');
    const closed = await empty();
    await completeDays(b.db, [day], 1000);
    await settle();
    expect(await undoChange(a.db, closed)).toBe(true);
    await settle();
    for (const d of [a, b]) expect(await stored(d)).toMatchObject({ note: 'Gut', completedAt: 1000 });

    // Written and emptied again on the other device, seen here in between, then opened.
    const again = await empty();
    await saveDayNote(b.db, day, 'Vom Tablet');
    await settle();
    expect(await undoChange(a.db, again)).toBe(false);
    await saveDayNote(b.db, day, '');
    await reopenDays(b.db, [day]);
    await settle();
    expect(await undoChange(a.db, again)).toBe(false);
    expect(await stored(a)).toMatchObject({ note: '', completedAt: null });
  });

  describe('the undo of an editor of a thing kept for reuse', () => {
    const things = {
      meals: {
        create: (db: UserDb, id: string) =>
          saveRecord(db, 'meals', { id, name: 'Bowl', items: [oats], photoId: null, cookedGrams: null }),
        save: async (db: UserDb, id: string) =>
          saveMealDraft(db, { ...draftFromMeal((await db.meals.get(id))!), name: 'Neu' }),
      },
      exerciseTemplates: {
        create: (db: UserDb, id: string) =>
          saveTraining(db, { name: 'Bowl', items: [activity], photoId: null }, id),
        save: async (db: UserDb, id: string) =>
          saveTrainingDraft(db, { ...draftFromTraining((await db.exerciseTemplates.get(id))!), name: 'Neu' }),
      },
      customFoods: {
        create: async (db: UserDb, id: string) => {
          await saveRecord(db, 'customFoods', { id, ...ownFood });
          await saveUserPortion(db, id, { label: 'Löffel', grams: 20 });
        },
        save: async (db: UserDb, id: string) => {
          const food = (await readOwnFood(db, id))!;
          const draft = draftFromFood(food, {} as never);
          const portions = [{ label: 'Löffel', grams: 20 }];
          return (await saveFoodDraft(db, draft, { ...ownFood, name: 'Neu', portions }))!.change;
        },
      },
      exerciseTypes: {
        create: (db: UserDb, id: string) => saveRecord(db, 'exerciseTypes', { id, name: 'Bowl', met: 6 }),
        save: (db: UserDb, id: string) => updateSport(db, id, { name: 'Neu' }),
      },
    };
    const oats = {
      foodId: null,
      source: 'custom' as const,
      name: 'Hafer',
      brand: null,
      grams: 60,
      portionLabel: '1 g',
      portionGrams: 1,
      quantity: 60,
      per100: { ENERCC: 370 },
      nutrients: { ENERCC: 222 },
    };
    const activity = {
      typeKey: 'running',
      typeName: 'Laufen',
      minutes: 30,
      intensity: 'moderate' as const,
      note: null,
    };
    const ownFood = {
      name: 'Bowl',
      brand: null,
      barcode: null,
      unit: 'g' as const,
      nutrients: { ENERCC: 67 },
      portions: [],
    };

    it.each(Object.keys(things) as (keyof typeof things)[])(
      '%s: reaches the other device, but never over its newer change or its deletion',
      async (table) => {
        const { create, save } = things[table];
        const [a, b, id] = [device('ua'), device('ub'), uuidv7()];
        const settle = async () => {
          for (const d of [a, b, a]) await d.engine.sync();
        };
        const stored = async (d: typeof a) =>
          (await d.db.syncTable(table).get(id)) as { name: string; deleted: boolean };
        const portions = async (d: typeof a) =>
          (await d.db.foodPortions.where('foodId').equals(id).toArray()).filter((p) => !p.deleted).length;
        await create(a.db, id);
        await settle();

        const first = (await save(a.db, id))!;
        await settle();
        expect([(await stored(b)).name, await portions(b)]).toEqual(['Neu', 0]);
        expect(await undoChange(a.db, first)).toBe(true);
        await settle();
        expect([(await stored(b)).name, await portions(b)]).toEqual([
          'Bowl',
          table === 'customFoods' ? 1 : 0,
        ]);

        const second = (await save(a.db, id))!;
        await settle();
        await patchRecord(b.db, table, id, { name: 'Vom Tablet' });
        await settle();
        expect(await undoChange(a.db, second)).toBe(false);
        expect([(await stored(a)).name, await portions(a)]).toEqual(['Vom Tablet', 0]);

        const third = (await save(a.db, id))!;
        await settle();
        await deleteRecord(b.db, table, id);
        await settle();
        expect(await undoChange(a.db, third)).toBe(false);
        expect((await stored(a)).deleted).toBe(true);
        expect(await a.db.outbox.count()).toBe(0);
      },
    );
  });
});
