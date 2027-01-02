import { dayId, uuidv7, type FoodEntry, type WeightEntry } from '@ft/shared';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestContext, registeredClient, TestClient, type TestCtx } from './helpers.js';

let ctx: TestCtx;
let alice: TestClient;
let bob: TestClient;

beforeAll(async () => {
  ctx = await createTestContext({ env: { ALLOW_REGISTRATION: 'true' } });
  alice = await registeredClient(ctx, 'alice@example.com');
  bob = await registeredClient(ctx, 'bob@example.com');
});
afterAll(() => ctx.close());

const entry = (over: Partial<FoodEntry> = {}): FoodEntry => ({
  id: uuidv7(),
  updatedAt: 1000,
  deleted: false,
  date: '2026-10-07',
  meal: 0,
  loggedAt: 1000,
  foodId: 'bls:C133000',
  source: 'bls',
  name: 'Hafer Flocken',
  brand: null,
  grams: 50,
  portionLabel: '100 g',
  portionGrams: 100,
  quantity: 0.5,
  per100: { ENERCC: 348 },
  nutrients: { ENERCC: 174 },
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

const weight = (date: string, kg: number, updatedAt: number): WeightEntry => ({
  id: dayId.weight(date),
  updatedAt,
  deleted: false,
  date,
  kg,
  history: null,
  purgedAt: null,
});

async function pullAll(c: TestClient, since = 0, limit = 1000) {
  const changes: { table: string; data: any }[] = [];
  let cursor = since;
  for (;;) {
    const r = await c.get(`/api/sync/pull?since=${cursor}&limit=${limit}`);
    expect(r.status).toBe(200);
    changes.push(...r.json.changes);
    cursor = r.json.cursor;
    if (!r.json.hasMore) break;
  }
  return { changes, cursor };
}

describe('sync', () => {
  it('requires a session', async () => {
    expect((await new TestClient(ctx.app).get('/api/sync/pull?since=0')).status).toBe(401);
  });

  it('round-trips records of every table exactly', async () => {
    const e = entry();
    const settings = {
      id: 'profile',
      updatedAt: 5,
      deleted: false,
      sex: 'male',
      birthDate: '1990-05-01',
      heightCm: 182,
      activityLevel: 'light',
      targetWeightKg: 80,
      weeklyRateKg: -0.5,
      goalKind: 'gain_advanced',
      mealNames: ['Frühstück', 'Mittag', 'Abend', 'Snacks'],
      addExerciseCalories: true,
      onboardedAt: 5,
      macroPlan: { preset: 'gain', proteinPerKg: 2.0, fatPct: 25, carbsPct: null },
      weightStepKg: 0.01,
      weightRangeKg: 2,
      stepsMinimum: 2500,
      addStepsCalories: false,
      customMealNames: ['Kuchen bei Oma'],
      legacyMealNames: ['Frühstück', 'Mittag', 'Abend', 'Snacks'],
      dayStartHour: 3,
      waterPhases: [{ kind: 'creatine_load', start: '2026-12-05', days: 7, bufferDays: 3, offsetKg: 1.5 }],
      poses: ['Vorne', 'Rücken', 'Arme seitlich'],
      goalSince: '2026-11-20',
      glucoseLowMmol: 4.2,
      glucoseHighMmol: 8.5,
      look: { 'app.theme': { v: 'dark', at: 5 }, 'desk.overview.hidden': { v: ['stats'], at: 6 } },
    };
    const goal = {
      id: dayId.goal('2026-10-01'),
      updatedAt: 5,
      deleted: false,
      validFrom: '2026-10-01',
      days: Array.from({ length: 7 }, () => ({ kcal: 2000, proteinG: 150, fatG: 70, carbsG: 190 })),
      micros: { FIBT: 35, NACL: null },
    };
    const meal = {
      id: uuidv7(),
      updatedAt: 5,
      deleted: false,
      photoId: 'photo-abc123',
      cookedGrams: 420.5,
      purgedAt: null,
      name: 'Porridge',
      items: [{ ...entry(), id: undefined, date: undefined }].map(
        ({
          foodId,
          source,
          name,
          brand,
          grams,
          portionLabel,
          portionGrams,
          quantity,
          per100,
          nutrients,
        }) => ({
          foodId,
          source,
          name,
          brand,
          grams,
          portionLabel,
          portionGrams,
          quantity,
          per100,
          nutrients,
        }),
      ),
    };
    const records = [
      { table: 'foodEntries', data: e },
      // A named group without a saved meal ("Nur eintragen" of an AI analysis).
      {
        table: 'foodEntries',
        data: entry({
          source: 'ai',
          groupId: uuidv7(),
          groupName: 'Mittag vom Foto',
          aiAnalysisId: uuidv7(),
          // The analysed photos, kept on every entry of the group; photoId is the first.
          ...((ids) => ({ photoId: ids[0]!, photoIds: ids }))([uuidv7(), uuidv7()]),
        }),
      },
      // A group of a saved meal whose photos were all removed: an empty list, kept as one (`groupPicture`).
      {
        table: 'foodEntries',
        data: entry({ groupId: uuidv7(), mealId: uuidv7(), photoId: null, photoIds: [] }),
      },
      // A quick entry: values without a food, the full text in `note`, its beginning as the name.
      {
        table: 'foodEntries',
        data: entry({
          source: 'quick',
          foodId: null,
          name: 'Beim Italiener gegessen. Pizza Salami, dazu ein kleiner…',
          note: 'Beim Italiener gegessen. Pizza Salami, dazu ein kleiner gemischter Salat.\nDanach Espresso.',
        }),
      },
      { table: 'settings', data: settings },
      { table: 'goals', data: goal },
      { table: 'meals', data: meal },
      { table: 'weightEntries', data: weight('2026-10-07', 82.4, 5) },
      {
        table: 'dayNotes',
        data: {
          id: dayId.note('2026-10-07'),
          updatedAt: 5,
          deleted: false,
          date: '2026-10-07',
          note: 'Gut gegessen',
          completedAt: 6,
        },
      },
      {
        table: 'exerciseTypes',
        data: { id: 'custom-1', updatedAt: 5, deleted: false, name: 'Bergsteigen', met: 8 },
      },
      {
        table: 'exerciseEntries',
        data: {
          id: uuidv7(),
          updatedAt: 5,
          deleted: false,
          date: '2026-10-07',
          typeKey: 'running',
          name: 'Laufen',
          minutes: 30,
          intensity: 'moderate',
          met: 9.8,
          weightKg: 82.4,
          kcal: 362.9,
          loggedAt: 5,
          note: 'Intervalle 6 × 400 m',
          // Logged from a saved training: the diary shows that training's name.
          templateId: uuidv7(),
          // One activity of a saved training with several, logged together.
          groupId: uuidv7(),
          // The package's own name (renamed on its page).
          groupName: 'Beintag am Montag',
          // The saved training's photo of the moment it was logged.
          photoIds: ['training-photo-1'],
          steps: null,
          distanceM: null,
          fromPlan: null,
          purgedAt: null,
        },
      },
      // Logged from a saved training without a photo: its own "no picture" stays an empty list, never null.
      {
        table: 'exerciseEntries',
        data: {
          id: uuidv7(),
          updatedAt: 5,
          deleted: false,
          date: '2026-10-07',
          typeKey: 'cycling',
          name: 'Radfahren',
          minutes: 45,
          intensity: 'moderate',
          met: 7,
          weightKg: 82.4,
          kcal: 370,
          loggedAt: 6,
          note: null,
          templateId: uuidv7(),
          groupId: uuidv7(),
          groupName: null,
          photoIds: [],
          steps: null,
          distanceM: null,
          fromPlan: null,
          purgedAt: null,
        },
      },
      // The day's steps from Apple Health: one per day with a deterministic id.
      {
        table: 'exerciseEntries',
        data: {
          id: dayId.steps('2026-10-07'),
          updatedAt: 5,
          deleted: false,
          date: '2026-10-07',
          typeKey: 'steps',
          name: 'Schritte',
          minutes: 76,
          intensity: 'moderate',
          met: 3.5,
          weightKg: 82.4,
          kcal: 261,
          loggedAt: 5,
          note: null,
          templateId: null,
          groupId: null,
          groupName: null,
          photoIds: null,
          steps: 8432,
          distanceM: 6100,
          fromPlan: null,
          purgedAt: null,
        },
      },
      {
        table: 'exerciseTemplates',
        data: {
          id: uuidv7(),
          updatedAt: 5,
          // Deleted and removed from the trash for good: the tombstone still syncs.
          deleted: true,
          name: 'Oberkörper',
          typeKey: 'weight_training',
          typeName: 'Krafttraining',
          minutes: 60,
          intensity: 'vigorous',
          note: 'Bankdrücken 3 × 8',
          extraItems: [
            { typeKey: 'stretching', typeName: 'Dehnen', minutes: 15, intensity: 'light', note: null },
          ],
          pinned: true,
          photoId: 'training-photo-1',
          purgedAt: 6,
        },
      },
      {
        table: 'pins',
        data: {
          id: 'p:food:off:4001',
          updatedAt: 5,
          deleted: false,
          kind: 'food',
          ref: 'off:4001',
          name: 'Skyr',
        },
      },
      {
        table: 'customFoods',
        data: {
          id: uuidv7(),
          updatedAt: 5,
          deleted: false,
          name: 'Omas Kuchen',
          brand: null,
          barcode: null,
          unit: 'g',
          nutrients: { ENERCC: 380 },
          portions: [{ label: 'Stück', grams: 120 }],
        },
      },
      {
        table: 'foodPortions',
        data: {
          id: uuidv7(),
          updatedAt: 5,
          deleted: false,
          foodId: 'bls:C133000',
          label: 'Meine Schale',
          grams: 60,
        },
      },
      {
        table: 'progressPhotos',
        data: {
          id: uuidv7(),
          updatedAt: 5,
          deleted: false,
          takenAt: '2026-12-03T01:30',
          date: '2026-12-02',
          takenAtSource: 'manual',
          pose: 'Rücken',
          mediaId: 'media-abc12345',
          thumbId: 'thumb-abc12345',
          width: 1920,
          height: 2560,
          bytes: 1234567,
          purgedAt: null,
        },
      },
      {
        table: 'shoppingLists',
        // Deleted and removed from the trash for good.
        data: { id: 'list-1', updatedAt: 5, deleted: true, name: 'Wochenmarkt', position: 1024, purgedAt: 6 },
      },
      // A list without a name.
      {
        table: 'shoppingLists',
        data: { id: 'list-2', updatedAt: 5, deleted: false, name: '', position: 2048, purgedAt: null },
      },
      // The week plan: a saved meal, ingredients in an own meal, a note.
      ...[
        {
          slot: 1,
          mealName: null,
          mealId: meal.id,
          items: null,
          name: 'Porridge',
          loggedAt: 1_797_000_000_000,
        },
        { slot: 3, mealName: 'Pre-Workout', mealId: null, items: meal.items, name: 'Hafer', loggedAt: null },
        {
          slot: 2,
          mealName: null,
          mealId: null,
          items: null,
          name: 'Essen bei „Freunden“ 🥚',
          loggedAt: null,
        },
      ].map((p, i) => ({
        table: 'planEntries',
        data: {
          id: `plan-${i}`,
          updatedAt: 5,
          deleted: i === 2,
          date: '2026-10-08',
          portions: 1.25,
          position: 1024 + 1 / 2 ** 30,
          ...p,
        },
      })),
      {
        table: 'shoppingGroups',
        data: {
          id: 'group-1',
          updatedAt: 5,
          deleted: false,
          listId: 'list-1',
          name: 'Kühlregal',
          position: -1024,
        },
      },
      {
        table: 'shoppingItems',
        data: {
          id: 'item-1',
          updatedAt: 5,
          deleted: false,
          listId: 'list-1',
          groupId: 'group-1',
          text: '2 × Eiklar, „Bio“ 🥚',
          autoNamed: null,
          // Halved again and again by moves to the same place: every digit counts for the order.
          position: 1024 + 1 / 2 ** 30,
          origin: 'Chili con Carne, Rührei',
        },
      },
      {
        table: 'shoppingItems',
        data: {
          id: 'item-2',
          updatedAt: 5,
          deleted: false,
          listId: 'list-1',
          groupId: null,
          text: 'Fotos',
          autoNamed: true,
          position: 2048,
          origin: null,
        },
      },
      {
        table: 'shoppingChecks',
        data: {
          id: 'sc:item-1',
          updatedAt: 5,
          deleted: false,
          itemId: 'item-1',
          doneAt: 1_797_000_000_000,
          hiddenAt: 1_797_000_000_001,
        },
      },
      {
        table: 'shoppingChecks',
        data: {
          id: 'sc:item-2',
          updatedAt: 5,
          deleted: false,
          itemId: 'item-2',
          doneAt: null,
          hiddenAt: null,
        },
      },
      {
        table: 'shoppingPhotos',
        data: {
          id: 'item-photo-1',
          updatedAt: 5,
          deleted: false,
          itemId: 'item-2',
          photoId: 'photo-abc123',
          position: 1024,
        },
      },
      {
        table: 'trainingPlans',
        data: {
          id: 'training-plan-1',
          updatedAt: 5,
          deleted: false,
          name: 'Zweier „Push/Pull“',
          units: [
            {
              id: 'unitaaaaaa',
              code: 'A1',
              name: 'Oberkörper',
              exercises: [
                {
                  id: 'exrowing00',
                  name: 'Rudern',
                  warmup: 1,
                  sets: 3,
                  from: 8,
                  to: 12,
                  seconds: false,
                  perSide: true,
                  load: 'band',
                  superset: false,
                  alt: { name: 'Latzug', from: 8, to: 10, clip: null },
                  note: '',
                  clip: 'bent-over-row',
                },
              ],
            },
          ],
          cycle: ['unitaaaaaa', 'rest'],
          purgedAt: null,
        },
      },
      {
        table: 'trainingSessions',
        data: {
          id: 'ts:unitaaaaaa:2026-10-07:0',
          updatedAt: 5,
          deleted: false,
          planId: 'training-plan-1',
          unitId: 'unitaaaaaa',
          unitName: 'A1 Oberkörper',
          // Moved to another day: the id keeps the one it began on.
          date: '2026-10-06',
          state: 'done',
          log: [
            { t: 1_797_000_000_000, kind: 'start' },
            { t: 1_797_000_600_000, kind: 'end' },
          ],
          baseMs: -60_000,
          minutes: 9,
          logged: true,
          seen: { deviceaa: 1_797_000_600_000 },
          marks: { '*': 'deviceaa:mxj0q2o0', time: 'deviceaa:mxj0q2o1' },
          purgedAt: null,
        },
      },
      {
        table: 'trainingRows',
        data: {
          id: 'tr:unitaaaaaa:2026-10-07:0:exrowing00',
          updatedAt: 5,
          deleted: false,
          sessionId: 'ts:unitaaaaaa:2026-10-07:0',
          exerciseId: 'exrowing00',
          name: 'Rudern',
          position: 0.5,
          extra: false,
          target: { from: 8, to: 12, seconds: false },
          added: -1,
          skipped: false,
          by: { name: 'Latzug', clip: '', from: 8, to: 10, seconds: false, sets: {} },
          sets: {
            W1: { l: 'rot', r: '12', done: true, at: 1_797_000_000_000, open: null, auto: false },
            '2': { l: 'x', r: 'x', done: false, at: null, open: { l: '20+Mini', r: null }, auto: true },
          },
          seen: { deviceaa: 5 },
          marks: { '*': 'deviceaa:5', 'set/W1': 'deviceaa:5' },
        },
      },
      {
        table: 'trainingChanges',
        data: {
          id: 'training-change-1',
          updatedAt: 5,
          deleted: false,
          sessionId: 'ts:unitaaaaaa:2026-10-07:0',
          kind: 'time',
          place: 'time',
          label: 'Dauer',
          before: { log: null, baseMs: null, minutes: 12 },
          after: null,
          at: 1_797_000_600_001,
          lost: true,
          purgedAt: null,
        },
      },
    ];
    const r = await alice.post('/api/sync/push', { records });
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ applied: records.length, stale: [], rejected: [] });

    const { changes } = await pullAll(alice);
    expect(changes).toHaveLength(records.length);
    for (const rec of records) {
      expect(changes.find((c) => c.table === rec.table && c.data.id === rec.data.id)?.data).toEqual(rec.data);
    }
  });

  it('accepts records from older app versions without the newer optional fields', async () => {
    const {
      groupId: _g,
      groupName: _n,
      photoId: _p,
      photoIds: _ps,
      note: _note,
      ...oldEntry
    } = entry({ groupId: null });
    const oldExercise = {
      id: uuidv7(),
      updatedAt: 7,
      deleted: false,
      date: '2026-10-07',
      typeKey: 'cycling',
      name: 'Radfahren',
      minutes: 45,
      intensity: 'moderate',
      met: 7,
      weightKg: 80,
      kcal: 360,
      loggedAt: 7,
    };
    const oldTemplate = {
      id: uuidv7(),
      updatedAt: 7,
      deleted: false,
      name: 'Feierabendrunde',
      typeKey: 'cycling',
      typeName: 'Radfahren',
      minutes: 45,
      intensity: 'moderate',
      note: null,
    };
    // Settings of an app version before the goals (no goalKind).
    const oldSettings = {
      id: 'profile',
      updatedAt: 8,
      deleted: false,
      sex: 'female',
      birthDate: '1992-03-01',
      heightCm: 168,
      activityLevel: 'light',
      targetWeightKg: null,
      weeklyRateKg: -0.25,
      mealNames: ['Frühstück', 'Mittag', 'Abend', 'Snacks'],
      addExerciseCalories: true,
      onboardedAt: 5,
      macroPlan: null,
      weightStepKg: null,
      weightRangeKg: null,
      stepsMinimum: null,
      addStepsCalories: null,
    };
    // An entry of a shopping list before it knew what it is for.
    const oldShoppingItem = {
      ...{ id: 'item-old', updatedAt: 7, deleted: false, listId: 'list-1', groupId: null, text: 'Milch' },
      ...{ autoNamed: null, position: 4096 },
    };
    const before = (await pullAll(alice)).cursor;
    const r = await alice.post('/api/sync/push', {
      records: [
        { table: 'foodEntries', data: oldEntry },
        { table: 'exerciseEntries', data: oldExercise },
        { table: 'exerciseTemplates', data: oldTemplate },
        { table: 'settings', data: oldSettings },
        { table: 'shoppingItems', data: oldShoppingItem },
      ],
    });
    expect(r.json).toMatchObject({ applied: 5, stale: [], rejected: [] });
    const { changes } = await pullAll(alice, before);
    expect(changes.find((c) => c.data.id === oldEntry.id)?.data).toEqual({
      ...oldEntry,
      groupId: null,
      groupName: null,
      photoId: null,
      photoIds: null,
      note: null,
      diaryMealId: null,
    });
    expect(changes.find((c) => c.data.id === oldExercise.id)?.data).toEqual({
      ...oldExercise,
      note: null,
      templateId: null,
      groupId: null,
      groupName: null,
      photoIds: null,
      steps: null,
      distanceM: null,
      fromPlan: null,
      purgedAt: null,
    });
    expect(changes.find((c) => c.data.id === oldTemplate.id)?.data).toEqual({
      ...oldTemplate,
      extraItems: null,
      pinned: null,
      photoId: null,
      purgedAt: null,
    });
    expect(changes.find((c) => c.data.id === 'item-old')?.data).toEqual({ ...oldShoppingItem, origin: null });
    expect(changes.find((c) => c.table === 'settings')?.data).toEqual({
      ...oldSettings,
      goalKind: null,
      goalSince: null,
      customMealNames: null,
      legacyMealNames: null,
      dayStartHour: null,
      waterPhases: null,
      poses: null,
      glucoseLowMmol: null,
      glucoseHighMmol: null,
      // What the account chose stays, as a version 1 ms newer (`absorbLook`).
      look: { 'app.theme': { v: 'dark', at: 5 }, 'desk.overview.hidden': { v: ['stats'], at: 6 } },
      updatedAt: oldSettings.updatedAt + 1,
    });
  });

  it('takes a planned entry within its limits only', async () => {
    const before = (await pullAll(alice)).cursor;
    const ok = {
      id: 'plan-min',
      updatedAt: 5,
      deleted: false,
      date: '2026-10-08',
      slot: 1,
      name: 'A',
      position: 1,
    };
    const push = async (over: object) =>
      (await alice.post('/api/sync/push', { records: [{ table: 'planEntries', data: { ...ok, ...over } }] }))
        .json;
    // The fields that may be missing have their defaults.
    expect(await push({})).toMatchObject({ applied: 1, rejected: [] });
    expect((await pullAll(alice, before)).changes[0]!.data).toEqual({
      ...ok,
      ...{ mealName: null, mealId: null, items: null, portions: 1, loggedAt: null },
    });
    for (const over of [
      { slot: 4 },
      { name: '' },
      { name: 'x'.repeat(201) },
      { portions: 0 },
      { portions: 10_001 },
      { items: [] },
      { date: 'morgen' },
      { mealName: 'x'.repeat(41) },
      { id: 'x'.repeat(57) },
    ])
      expect((await push({ updatedAt: 6, ...over })).rejected, JSON.stringify(over)).toHaveLength(1);
  });

  it('takes a session and its rows within their limits and under their fixed ids only', async () => {
    const before = (await pullAll(alice)).cursor;
    const sid = 'ts:unitbbbbbb:2026-10-08:0';
    const session = {
      id: sid,
      updatedAt: 5,
      deleted: false,
      planId: 'training-plan-1',
      unitId: 'unitbbbbbb',
      date: '2026-10-08',
      state: 'open',
    };
    const row = {
      id: 'tr:unitbbbbbb:2026-10-08:0:exrowing00',
      updatedAt: 5,
      deleted: false,
      sessionId: sid,
      exerciseId: 'exrowing00',
      name: 'Rudern',
      position: 0,
      extra: false,
      skipped: false,
      sets: { '1': { l: '40', r: '9', done: true } },
    };
    const push = async (table: string, data: object) =>
      (await alice.post('/api/sync/push', { records: [{ table, data: { ...data } }] })).json;
    // The fields that may be missing have their defaults.
    expect(await push('trainingSessions', session)).toMatchObject({ applied: 1, rejected: [] });
    expect(await push('trainingRows', row)).toMatchObject({ applied: 1, rejected: [] });
    expect((await pullAll(alice, before)).changes.map((c) => c.data)).toEqual([
      {
        ...session,
        ...{ unitName: null, log: null, baseMs: null, minutes: null, logged: null },
        ...{ seen: null, marks: null, purgedAt: null },
      },
      {
        ...row,
        ...{ target: null, added: null, by: null, seen: null, marks: null },
        sets: { '1': { l: '40', r: '9', done: true, at: null, open: null, auto: false } },
      },
    ]);
    const cell = { l: null, r: null, done: false };
    for (const over of [
      { exerciseId: 'exother000' },
      { sessionId: 'ts:unitbbbbbb:2026-10-08:1' },
      { sets: { '25': cell } },
      { sets: { W6: cell } },
      { sets: { '0': cell } },
      { sets: { '1': { ...cell, l: 'x'.repeat(41) } } },
      { added: 13 },
      { name: '' },
      { marks: { '*': 'device' } },
    ])
      expect(
        (await push('trainingRows', { ...row, updatedAt: 6, ...over })).rejected,
        JSON.stringify(over),
      ).toHaveLength(1);
    for (const over of [
      { id: 'session' },
      { minutes: 1441 },
      { minutes: 1.5 },
      { state: 'paused' },
      { log: Array.from({ length: 201 }, () => ({ t: 1, kind: 'pause' })) },
    ])
      expect(
        (await push('trainingSessions', { ...session, updatedAt: 6, ...over })).rejected,
        JSON.stringify(over),
      ).toHaveLength(1);
  });

  it('keeps an empty pose list apart from null', async () => {
    const c = await registeredClient(ctx, 'poses-empty@example.com');
    const { changes: before } = await pullAll(c);
    expect(before).toEqual([]);
    const settings = {
      id: 'profile',
      updatedAt: 7,
      deleted: false,
      sex: null,
      birthDate: null,
      heightCm: null,
      activityLevel: 'light',
      targetWeightKg: null,
      weeklyRateKg: 0,
      mealNames: ['Frühstück', 'Mittagessen', 'Abendessen', 'Snacks'],
      addExerciseCalories: true,
      onboardedAt: null,
      poses: [],
    };
    expect(
      (await c.post('/api/sync/push', { records: [{ table: 'settings', data: settings }] })).json.rejected,
    ).toEqual([]);
    const { changes } = await pullAll(c);
    expect(changes.find((x) => x.table === 'settings')?.data.poses).toEqual([]);
  });

  it('refuses a limit of the glucose range out of its own', async () => {
    const push = async (over: object) =>
      (
        await alice.post('/api/sync/push', {
          records: [
            {
              table: 'settings',
              data: {
                ...{
                  id: 'profile',
                  updatedAt: 7,
                  deleted: false,
                  sex: null,
                  birthDate: null,
                  heightCm: null,
                },
                ...{
                  activityLevel: 'light',
                  targetWeightKg: null,
                  weeklyRateKg: 0,
                  mealNames: ['A', 'B', 'C', 'D'],
                },
                ...{ addExerciseCalories: true, onboardedAt: null, ...over },
              },
            },
          ],
        })
      ).json;
    for (const over of [
      { glucoseLowMmol: 2.9 },
      { glucoseLowMmol: 7.1 },
      { glucoseHighMmol: 4.9 },
      { glucoseHighMmol: 15.1 },
    ])
      expect((await push(over)).rejected, JSON.stringify(over)).toHaveLength(1);
  });

  it('no look makes a push of the settings fail', async () => {
    const c = await registeredClient(ctx, 'look-bad@example.com');
    const base = {
      id: 'profile',
      deleted: false,
      sex: null,
      birthDate: null,
      heightCm: null,
      activityLevel: 'light',
      targetWeightKg: null,
      weeklyRateKg: 0,
      mealNames: ['a', 'b', 'c', 'd'],
      addExerciseCalories: true,
      onboardedAt: null,
    };
    let updatedAt = 10;
    const kept = { 'app.future': { v: 1, at: 2 } };
    for (const look of [
      kept,
      'broken',
      { x: { v: 'a\0b\ud83c', at: 1 } },
      { y: { v: 'x'.repeat(50_000), at: 1 } },
      { z: 1 },
    ]) {
      const r = await c.post('/api/sync/push', {
        records: [{ table: 'settings', data: { ...base, updatedAt: (updatedAt += 10), look } }],
      });
      expect(r.status).toBe(200);
      expect(r.json).toMatchObject({ applied: 1, rejected: [] });
    }
    const { changes } = await pullAll(c);
    expect(changes.find((x) => x.table === 'settings')?.data.look).toEqual({
      ...kept,
      x: { v: 'ab', at: 1 },
    });
  });

  it('keeps creatine phases with the settings and refuses invalid ones', async () => {
    const base = {
      id: 'profile',
      deleted: false,
      sex: null,
      birthDate: null,
      heightCm: null,
      activityLevel: 'light',
      targetWeightKg: null,
      weeklyRateKg: 0,
      mealNames: ['A', 'B', 'C', 'D'],
      addExerciseCalories: true,
      onboardedAt: null,
    };
    const phase = { kind: 'creatine_load', start: '2026-12-05', days: 7, bufferDays: 3 };
    const before = (await pullAll(alice)).cursor;
    const ok = await alice.post('/api/sync/push', {
      records: [
        {
          table: 'settings',
          data: {
            ...base,
            updatedAt: Date.now(),
            waterPhases: [phase, { ...phase, kind: 'creatine_stop', start: '2027-03-02', offsetKg: -1.5 }],
          },
        },
      ],
    });
    expect(ok.json).toMatchObject({ applied: 1, rejected: [] });
    const { changes } = await pullAll(alice, before);
    expect(changes.find((c) => c.table === 'settings')?.data.waterPhases).toEqual([
      { ...phase, offsetKg: null },
      { ...phase, kind: 'creatine_stop', start: '2027-03-02', offsetKg: -1.5 },
    ]);
    const bad = [
      [{ ...phase, days: 0 }],
      Array.from({ length: 21 }, (_, i) => ({
        ...phase,
        start: `2026-01-${String(i + 1).padStart(2, '0')}`,
      })),
      [{ ...phase, offsetKg: 6 }],
    ];
    for (const waterPhases of bad) {
      const r = await alice.post('/api/sync/push', {
        records: [{ table: 'settings', data: { ...base, updatedAt: Date.now(), waterPhases } }],
      });
      expect(r.json.rejected).toHaveLength(1);
    }
  });

  it('keeps users isolated even with identical ids', async () => {
    const { changes } = await pullAll(bob);
    expect(changes).toHaveLength(0);
    const r = await bob.post('/api/sync/push', {
      records: [{ table: 'weightEntries', data: weight('2026-10-07', 60, 1) }],
    });
    expect(r.json.applied).toBe(1);
    const a = await pullAll(alice);
    expect(a.changes.find((c) => c.table === 'weightEntries')!.data.kg).toBe(82.4);
  });

  it('keeps the shopping lists of two accounts apart, also under the same ids', async () => {
    const list = (name: string, updatedAt: number) => ({
      table: 'shoppingLists',
      data: { id: 'shared-id', updatedAt, deleted: false, name, position: 1, purgedAt: null },
    });
    await alice.post('/api/sync/push', { records: [list('Alice', 1)] });
    // Newer than Alice's: it would win if the accounts were not apart.
    expect((await bob.post('/api/sync/push', { records: [list('Bob', 9)] })).json.applied).toBe(1);
    const names = async (c: TestClient) =>
      (await pullAll(c)).changes.filter((x) => x.data.id === 'shared-id').map((x) => x.data.name);
    expect(await names(alice)).toEqual(['Alice']);
    expect(await names(bob)).toEqual(['Bob']);
    expect((await pullAll(bob)).changes.some((c) => c.data.id === 'item-1')).toBe(false);
  });

  it('refuses a tick under another id than the one of its entry', async () => {
    const r = await alice.post('/api/sync/push', {
      records: [
        {
          table: 'shoppingChecks',
          data: { id: uuidv7(), updatedAt: 1, deleted: false, itemId: 'item-1', doneAt: 1 },
        },
      ],
    });
    expect(r.json).toMatchObject({ applied: 0, rejected: [{ error: 'id must be sc:item-1' }] });
  });

  it('applies last-write-wins: newer replaces, older is stale', async () => {
    const { cursor } = await pullAll(alice);
    const w = weight('2026-10-08', 82, 2000);
    await alice.post('/api/sync/push', { records: [{ table: 'weightEntries', data: w }] });
    const older = await alice.post('/api/sync/push', {
      records: [{ table: 'weightEntries', data: { ...w, kg: 99, updatedAt: 1999 } }],
    });
    expect(older.json).toMatchObject({ applied: 0, stale: [{ table: 'weightEntries', id: w.id }] });
    const newer = await alice.post('/api/sync/push', {
      records: [{ table: 'weightEntries', data: { ...w, kg: 81.5, updatedAt: 2500 } }],
    });
    expect(newer.json.applied).toBe(1);
    const { changes } = await pullAll(alice, cursor);
    expect(changes).toHaveLength(1);
    expect(changes[0]!.data.kg).toBe(81.5);
  });

  it('resolves equal timestamps deterministically and idempotently', async () => {
    const w = weight('2026-10-09', 80, 3000);
    await alice.post('/api/sync/push', { records: [{ table: 'weightEntries', data: w }] });
    const same = await alice.post('/api/sync/push', { records: [{ table: 'weightEntries', data: w }] });
    expect(same.json.applied).toBe(0);
    const tieA = await alice.post('/api/sync/push', {
      records: [{ table: 'weightEntries', data: { ...w, kg: 85 } }],
    });
    const tieB = await alice.post('/api/sync/push', {
      records: [{ table: 'weightEntries', data: { ...w, kg: 75 } }],
    });
    // Exactly one of the two tie versions can have won against the other.
    const { changes } = await pullAll(alice);
    const final = changes.filter((c) => c.data.id === w.id).at(-1)!.data.kg;
    expect([80, 85, 75]).toContain(final);
    expect(tieA.json.applied + tieB.json.applied).toBeLessThanOrEqual(2);
  });

  it('syncs soft deletes as tombstones', async () => {
    const e = entry({ updatedAt: 4000 });
    await alice.post('/api/sync/push', { records: [{ table: 'foodEntries', data: e }] });
    const { cursor } = await pullAll(alice);
    await alice.post('/api/sync/push', {
      records: [{ table: 'foodEntries', data: { ...e, deleted: true, updatedAt: 4001 } }],
    });
    const { changes } = await pullAll(alice, cursor);
    expect(changes).toEqual([{ table: 'foodEntries', data: { ...e, deleted: true, updatedAt: 4001 } }]);
    // An offline device editing the deleted entry with an older clock does not resurrect it.
    const r = await alice.post('/api/sync/push', {
      records: [{ table: 'foodEntries', data: { ...e, quantity: 2, updatedAt: 4000 } }],
    });
    expect(r.json.stale).toHaveLength(1);
  });

  it('keeps the earlier values of a weight, and those of a version that lost', async () => {
    const w = { ...weight('2026-09-16', 82, 1000), history: [{ kg: 83, replacedAt: 900 }] };
    const push = (data: object) =>
      alice.post('/api/sync/push', { records: [{ table: 'weightEntries', data }] });
    const stored = async () =>
      (await pullAll(alice)).changes.filter((c) => c.data.id === w.id).at(-1)!.data as WeightEntry;
    await push(w);
    expect(await stored()).toEqual(w);

    // A device that knew what it replaces: stored as sent.
    const known = { ...w, kg: 81, updatedAt: 2000, history: [...w.history, { kg: 82, replacedAt: 2000 }] };
    expect((await push(known)).json).toMatchObject({ applied: 1, stale: [] });
    expect(await stored()).toEqual(known);

    // An app version without the field.
    const { history: _, ...old } = { ...w, kg: 80, updatedAt: 3000 };
    expect((await push(old)).json).toMatchObject({ applied: 1, stale: [] });
    const merged = await stored();
    expect(merged).toMatchObject({ kg: 80, updatedAt: 3001 });
    expect(merged.history!.map((e) => e.kg)).toEqual([83, 82, 81]);

    // A change that comes too late: the stored one stays, the value is kept. The same push again changes nothing.
    for (let i = 0; i < 2; i++)
      expect((await push({ ...w, kg: 79, updatedAt: 2500 })).json).toMatchObject({
        applied: 0,
        stale: [{ id: w.id }],
      });
    const late = await stored();
    expect(late).toMatchObject({ kg: 80, updatedAt: 3002 });
    expect(late.history!.map((e) => e.kg)).toEqual([83, 82, 81, 79]);

    // An image from before the column writes over the row without naming it: the column stays.
    await ctx.db.execute(sql`update weight_entries set kg = 78, updated_at = 4000 where id = ${w.id}`);
    expect((await stored()).history).toEqual(late.history);
  });

  it('syncs a purge like an edit', async () => {
    const w = { ...weight('2026-09-15', 81, 5000), deleted: true };
    await alice.post('/api/sync/push', { records: [{ table: 'weightEntries', data: w }] });
    const { cursor } = await pullAll(alice);
    const purged = { ...w, purgedAt: 5001, updatedAt: 5001 };
    const r = await alice.post('/api/sync/push', { records: [{ table: 'weightEntries', data: purged }] });
    expect(r.json).toMatchObject({ applied: 1, stale: [], rejected: [] });
    const { changes } = await pullAll(alice, cursor);
    expect(changes).toEqual([{ table: 'weightEntries', data: purged }]);
    // A restore on another device that is newer brings it back (purgedAt cleared, alive again).
    const restored = { ...w, deleted: false, purgedAt: null, updatedAt: 5002 };
    await alice.post('/api/sync/push', { records: [{ table: 'weightEntries', data: restored }] });
    const after = await pullAll(alice, cursor);
    expect(after.changes.at(-1)).toEqual({ table: 'weightEntries', data: restored });
  });

  it('resumes from a cursor across tables with small pages', async () => {
    const c = await registeredClient(ctx, 'pager@example.com');
    const records = [
      ...Array.from({ length: 7 }, (_, i) => ({ table: 'foodEntries', data: entry({ updatedAt: 10 + i }) })),
      ...Array.from({ length: 5 }, (_, i) => ({
        table: 'weightEntries',
        data: weight(`2026-09-0${i + 1}`, 80 + i, 10),
      })),
    ];
    // Interleave tables in two pushes.
    await c.post('/api/sync/push', { records: records.slice(0, 6) });
    await c.post('/api/sync/push', { records: records.slice(6) });
    const pages: number[] = [];
    let cursor = 0;
    const seen = new Set<string>();
    for (;;) {
      const r = await c.get(`/api/sync/pull?since=${cursor}&limit=5`);
      pages.push(r.json.changes.length);
      for (const ch of r.json.changes) seen.add(`${ch.table}:${ch.data.id}`);
      expect(r.json.cursor).toBeGreaterThanOrEqual(cursor);
      cursor = r.json.cursor;
      if (!r.json.hasMore) break;
    }
    expect(pages).toEqual([5, 5, 2]);
    expect(seen.size).toBe(12);
    const again = await c.get(`/api/sync/pull?since=${cursor}`);
    expect(again.json).toMatchObject({ changes: [], cursor, hasMore: false });
  });

  it('rejects invalid records and wrong deterministic ids without failing the batch', async () => {
    const good = entry();
    const r = await alice.post('/api/sync/push', {
      records: [
        { table: 'foodEntries', data: good },
        { table: 'foodEntries', data: { ...entry(), meal: 7 } },
        { table: 'weightEntries', data: { ...weight('2026-10-10', 80, 1), id: 'random-id' } },
        { table: 'settings', data: { id: 'x' } },
        // Steps are one entry per day: any other id is refused (other trainings take any id).
        {
          table: 'exerciseEntries',
          data: {
            id: uuidv7(),
            updatedAt: 1,
            deleted: false,
            date: '2026-10-10',
            typeKey: 'steps',
            name: 'Schritte',
            minutes: 50,
            intensity: 'moderate',
            met: 3.5,
            weightKg: 80,
            kcal: 167,
            loggedAt: 1,
            steps: 5000,
            distanceM: 4000,
          },
        },
      ],
    });
    expect(r.json.applied).toBe(1);
    expect(r.json.rejected).toHaveLength(4);
    expect(r.json.rejected[1].error).toMatch(/w:2026-10-10/);
    expect(r.json.rejected[3].error).toMatch(/s:2026-10-10/);
    const bad = await alice.post('/api/sync/push', { records: [{ table: 'nope', data: {} }] });
    expect(bad.status).toBe(400);
  });

  it('refuses versions from the future (device clock ahead) and tells the device the time', async () => {
    const ahead = entry({ updatedAt: Date.now() + 10 * 60_000 });
    const fine = entry({ updatedAt: Date.now() + 60_000 });
    const r = await alice.post('/api/sync/push', {
      records: [
        { table: 'foodEntries', data: ahead },
        { table: 'foodEntries', data: fine },
      ],
    });
    expect(r.status).toBe(200);
    expect(r.json.applied).toBe(1);
    expect(r.json.rejected).toEqual([{ table: 'foodEntries', id: ahead.id, error: 'clock_ahead' }]);
    expect(Math.abs(r.json.serverTime - Date.now())).toBeLessThan(5_000);
    const pulled = await alice.get('/api/sync/pull?since=0');
    expect(typeof pulled.json.serverTime).toBe('number');
  });

  it('keeps the newest version when one batch contains duplicates', async () => {
    const e = entry({ updatedAt: 1 });
    const r = await alice.post('/api/sync/push', {
      records: [
        { table: 'foodEntries', data: { ...e, quantity: 3, updatedAt: 3 } },
        { table: 'foodEntries', data: { ...e, quantity: 2, updatedAt: 2 } },
      ],
    });
    expect(r.json.applied).toBe(1);
    const { changes } = await pullAll(alice);
    expect(changes.find((c) => c.data.id === e.id)!.data.quantity).toBe(3);
  });

  it('names the database epoch in every pull, the same for every account', async () => {
    const a = await alice.get('/api/sync/pull?since=0');
    const b = await bob.get('/api/sync/pull?since=0');
    expect(typeof a.json.epoch).toBe('string');
    expect(a.json.epoch.length).toBeGreaterThan(10);
    expect(b.json.epoch).toBe(a.json.epoch);
    expect(a.json.reset).toBeUndefined();
    // Stable while nothing is restored.
    expect((await alice.get(`/api/sync/pull?since=${a.json.cursor}`)).json.epoch).toBe(a.json.epoch);
  });

  it('answers reset with a new epoch to a cursor above the sequence (restored database)', async () => {
    await alice.post('/api/sync/push', { records: [{ table: 'foodEntries', data: entry() }] });
    const before = await pullAll(alice);
    const e1 = (await alice.get('/api/sync/pull?since=0')).json.epoch as string;

    const r = await alice.get(`/api/sync/pull?since=${before.cursor + 1_000_000}`);
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ changes: [], cursor: 0, hasMore: false, reset: true });
    expect(r.json.epoch).not.toBe(e1);

    const again = await alice.get('/api/sync/pull?since=0');
    expect(again.json.epoch).toBe(r.json.epoch);
    expect(again.json.reset).toBeUndefined();
    expect(again.json.changes.length).toBeGreaterThan(0);
    // Every account sees the new epoch.
    expect((await bob.get('/api/sync/pull?since=0')).json.epoch).toBe(r.json.epoch);
  });

  it('syncs the meals of a day with their fixed or free ids', async () => {
    const fixed = {
      id: dayId.diaryMeal('2026-11-19', 1),
      updatedAt: 5,
      deleted: false,
      date: '2026-11-19',
      name: 'Kuchen bei Oma',
      eatenAt: 1_763_553_600_000,
      slot: 1,
      timeEdited: true,
      bolus: null,
    };
    const free = { ...fixed, id: uuidv7(), slot: 3, timeEdited: false };
    const linked = entry({ date: '2026-11-19', meal: 1, diaryMealId: fixed.id });
    const settings = {
      id: 'profile',
      updatedAt: Date.now(),
      deleted: false,
      sex: null,
      birthDate: null,
      heightCm: null,
      activityLevel: 'light',
      targetWeightKg: null,
      weeklyRateKg: 0,
      mealNames: ['A', 'B', 'C', 'D'],
      addExerciseCalories: true,
      onboardedAt: null,
      customMealNames: ['Kuchen bei Oma'],
      legacyMealNames: ['Frühstück', 'Mittagessen', 'Abendessen', 'Snacks'],
    };
    const pushed = await alice.post('/api/sync/push', {
      records: [
        { table: 'diaryMeals', data: fixed },
        { table: 'diaryMeals', data: free },
        { table: 'foodEntries', data: linked },
        { table: 'settings', data: settings },
      ],
    });
    expect(pushed.json.rejected).toEqual([]);

    const { changes } = await pullAll(alice);
    const of = (id: string) => changes.find((x) => x.data.id === id)?.data;
    expect(of(fixed.id)).toEqual(fixed);
    expect(of(free.id)).toEqual(free);
    expect(of(linked.id).diaryMealId).toBe(fixed.id);
    expect(of('profile')).toMatchObject({
      customMealNames: settings.customMealNames,
      legacyMealNames: settings.legacyMealNames,
    });
    // Another account sees none of it.
    expect((await pullAll(bob)).changes.some((x) => x.data.id === free.id)).toBe(false);
  });

  it('reads entries and meals of older shapes with the defaults', async () => {
    const { diaryMealId: _, ...old } = entry();
    const meal = {
      id: uuidv7(),
      updatedAt: 5,
      deleted: false,
      date: '2026-11-19',
      name: 'Alt',
      eatenAt: 1,
      slot: 0,
    };
    const r = await alice.post('/api/sync/push', {
      records: [
        { table: 'foodEntries', data: old },
        { table: 'diaryMeals', data: meal },
      ],
    });
    expect(r.json.rejected).toEqual([]);
    const { changes } = await pullAll(alice);
    expect(changes.find((x) => x.data.id === old.id)?.data.diaryMealId).toBeNull();
    expect(changes.find((x) => x.data.id === meal.id)?.data.timeEdited).toBe(false);
    expect(changes.find((x) => x.data.id === meal.id)?.data.bolus).toBeNull();
  });

  it('keeps the confirmed bolus of a meal and refuses a lead over 15 minutes', async () => {
    const bolus = {
      rules: 1,
      kind: 'fatty',
      drink: false,
      carbsG: 65,
      fatG: 36,
      proteinG: 35,
      leadMin: 0,
      nowPct: 70,
      extendedMin: 120,
      confirmedAt: 1_765_100_000_000,
      glucose: 'falling',
    };
    const meal = {
      id: uuidv7(),
      updatedAt: 5,
      deleted: false,
      date: '2026-12-07',
      name: 'Mittagessen',
      eatenAt: bolus.confirmedAt,
      slot: 1,
      timeEdited: true,
      bolus,
    };
    const tooEarly = { ...meal, id: uuidv7(), bolus: { ...bolus, leadMin: 20 } };
    // A bolus of the first panel (one check for all rows) has no glucose row.
    const { glucose: _, ...firstPanel } = bolus;
    const older = { ...meal, id: uuidv7(), date: '2026-12-06', slot: 2, bolus: firstPanel };
    // The class and the glucose row that came with later rules.
    const high = {
      ...bolus,
      rules: 6,
      kind: 'protein',
      leadMin: 10,
      nowPct: 100,
      extendedMin: 0,
      glucose: 'high',
    };
    const newer = { ...meal, id: uuidv7(), date: '2026-12-22', bolus: high };
    const r = await alice.post('/api/sync/push', {
      records: [
        { table: 'diaryMeals', data: meal },
        { table: 'diaryMeals', data: tooEarly },
        { table: 'diaryMeals', data: older },
        { table: 'diaryMeals', data: newer },
      ],
    });
    expect(r.json.rejected.map((x: { id: string }) => x.id)).toEqual([tooEarly.id]);
    const { changes } = await pullAll(alice);
    expect(changes.find((x) => x.data.id === meal.id)?.data.bolus).toEqual(bolus);
    expect(changes.find((x) => x.data.id === older.id)?.data.bolus).toEqual({ ...firstPanel, glucose: null });
    expect(changes.find((x) => x.data.id === newer.id)?.data.bolus).toEqual(high);
  });

  it('refuses a fixed meal id that does not fit its day and index', async () => {
    const data = {
      updatedAt: 5,
      deleted: false,
      date: '2026-11-19',
      name: 'Falsch',
      eatenAt: 1,
      slot: 2,
    };
    const r = await alice.post('/api/sync/push', {
      records: [
        { table: 'diaryMeals', data: { ...data, id: dayId.diaryMeal('2026-11-18', 2) } },
        { table: 'diaryMeals', data: { ...data, id: dayId.diaryMeal('2026-11-19', 1) } },
      ],
    });
    expect(r.json.rejected.map((x: { error: string }) => x.error)).toEqual([
      `id must be ${dayId.diaryMeal('2026-11-19', 2)}`,
      `id must be ${dayId.diaryMeal('2026-11-19', 2)}`,
    ]);
  });

  it('validates the cursor', async () => {
    expect((await alice.get('/api/sync/pull?since=-1')).status).toBe(400);
    expect((await alice.get('/api/sync/pull?since=abc')).status).toBe(400);
  });
});
