import { dayId, uuidv7, type AssistantOp, type Food } from '@ft/shared';
import { describe, expect, it } from 'vitest';
import { UserDb } from '@/db/dexie';
import { readDay } from '@/db/diaryMeals';
import { saveSettings } from '@/db/settings';
import { logTrainings } from '@/db/entries';
import { runUndo } from '@/db/undo';
import { patchRecord, saveRecord } from '@/db/write';
import { applyOps, summaryText, type ApplyEnv } from '@/features/assistant/execute';

const db = () => new UserDb(`t-${uuidv7()}`);
const TODAY = '2026-11-13';
// 20:15 local time on TODAY.
const NOW = new Date(2026, 10, 13, 20, 15).getTime();
const env: ApplyEnv = {
  now: NOW,
  today: TODAY,
  mealNames: ['Frühstück', 'Mittagessen', 'Abendessen', 'Snacks'],
};

const food = (id: string, name: string, kcal: number, portions: Food['portions'] = []): Food => ({
  id,
  source: 'bls',
  sourceId: id.slice(4),
  name,
  nameEn: null,
  brand: null,
  group: null,
  unit: 'g',
  nutrients: { ENERCC: kcal, PROT625: 10 },
  portions,
  imageUrl: null,
});
const quark = food('bls:M1', 'Magerquark', 67, [{ label: 'Packung (500 g)', grams: 500 }]);
const banana = food('bls:F1', 'Banane', 90, [{ label: 'Stück (120 g)', grams: 120 }]);

const logFood = (over: Partial<Extract<AssistantOp, { kind: 'logFood' }>> = {}): AssistantOp => ({
  kind: 'logFood',
  date: TODAY,
  meal: 1,
  diaryMealId: null,
  mealName: null,
  items: [
    { food: quark, grams: 200, portion: null, guessed: false },
    { food: banana, grams: 120, portion: { label: 'Stück (120 g)', grams: 120 }, guessed: true },
  ],
  groupName: null,
  ...over,
});

const logQuick = (over: Partial<Extract<AssistantOp, { kind: 'logQuick' }>> = {}): AssistantOp => ({
  kind: 'logQuick',
  date: TODAY,
  meal: null,
  diaryMealId: null,
  mealName: null,
  kcal: 100,
  proteinG: null,
  carbsG: null,
  fatG: null,
  text: 'Kuchen',
  ...over,
});

/** An operation as an older server sends it (and turns stored before meals had ids keep it). */
const legacy = (op: Record<string, unknown>) => op as AssistantOp;

const live = async (d: UserDb) => (await d.foodEntries.toArray()).filter((e) => !e.deleted);

describe('applyOps (the assistant carries out its operations on the device)', () => {
  it('logs foods with their nutrients, one outbox row per write, and undoes them', async () => {
    const d = db();
    const r = await applyOps(d, [logFood()], env);
    const entries = await live(d);
    expect(entries.map((e) => [e.name, e.grams, e.meal, e.source])).toEqual([
      ['Magerquark', 200, 1, 'bls'],
      ['Banane', 120, 1, 'bls'],
    ]);
    expect(entries[1]).toMatchObject({
      portionLabel: 'Stück (120 g)',
      quantity: 1,
      nutrients: { ENERCC: 108 },
    });
    expect(await d.outbox.count()).toBe(2);
    expect(r.applied[0]).toMatchObject({
      text: 'Mittagessen: Magerquark, Banane',
      kcal: 134 + 108,
      guessed: true,
    });
    expect(summaryText(r.applied)).toBe('Mittagessen: Magerquark, Banane · 242 kcal');
    expect(await d.foodCache.count()).toBe(2);
    await runUndo(d, r.undo);
    expect(await live(d)).toEqual([]);
  });

  it('logs a named dish as one group', async () => {
    const d = db();
    await applyOps(d, [logFood({ groupName: 'Quark mit Banane' })], env);
    const entries = await live(d);
    expect(new Set(entries.map((e) => e.groupId)).size).toBe(1);
    expect(entries[0]!.groupName).toBe('Quark mit Banane');
  });

  it('without a meal: the meal of an entry made minutes ago, else a new meal', async () => {
    const d = db();
    const r = await applyOps(d, [logFood({ meal: null })], env);
    expect(r.applied[0]!.target).toMatchObject({ date: TODAY, meal: 0, name: 'Frühstück' });
    expect(r.applied[0]!.text).toMatch(/^Frühstück: /);
    const [meal] = await readDay(d, TODAY);
    expect(meal).toMatchObject({ name: 'Frühstück', eatenAt: NOW, virtual: false });
    expect((await live(d))[0]!.diaryMealId).toBe(meal!.id);
    const e = db();
    await saveRecord(e, 'foodEntries', {
      ...(await live(d))[0]!,
      id: uuidv7(),
      meal: 3,
      loggedAt: NOW - 5 * 60_000,
    });
    const r2 = await applyOps(e, [logFood({ meal: null }), logFood({ meal: null, date: TODAY })], env);
    const placed = (await live(e))[0]!.diaryMealId;
    expect(r2.applied.map((a) => a.target)).toEqual([
      { date: TODAY, meal: 3, diaryMealId: placed, name: 'Snacks' },
      { date: TODAY, meal: 3, diaryMealId: placed, name: 'Snacks' },
    ]);
  });

  it('all operations of a turn without a meal begin one new meal', async () => {
    const d = db();
    await applyOps(d, [logFood({ meal: null }), logFood({ meal: null })], env);
    expect(await readDay(d, TODAY)).toHaveLength(1);
    expect(new Set((await live(d)).map((e) => e.diaryMealId)).size).toBe(1);
  });

  it('over midnight a sentence without a meal goes to the meal of the entry made just before', async () => {
    const d = db();
    const late = { ...env, now: new Date(2026, 10, 14, 0, 5).getTime(), today: '2026-11-14' };
    const [chips] = (await applyOps(d, [logFood({ meal: 3 })], env)).applied[0]!.entryIds ?? [];
    await d.foodEntries.update(chips!, { loggedAt: late.now - 10 * 60_000 });
    const r = await applyOps(d, [logFood({ meal: null, date: '2026-11-14' })], late);
    expect(r.applied[0]!.target).toMatchObject({ date: TODAY, meal: 3 });
  });

  it('a training counts with the weight set earlier in the same sentence', async () => {
    const d = db();
    await saveRecord(d, 'weightEntries', { id: dayId.weight(TODAY), date: TODAY, kg: 80 });
    await applyOps(
      d,
      [
        { kind: 'setWeight', date: TODAY, kg: 100 },
        {
          kind: 'logTraining',
          date: TODAY,
          items: [{ typeKey: 'running', templateId: null, minutes: 60, intensity: 'moderate' }],
        },
      ],
      env,
    );
    const [entry] = await d.exerciseEntries.where('date').equals(TODAY).toArray();
    expect(entry!.weightKg).toBe(100);
  });

  it('a training before the first weighing counts with that weighing; without any weight 75 kg', async () => {
    const run = { kind: 'logTraining', date: '2026-11-01', items: [] } as const;
    const item = { typeKey: 'running', templateId: null, minutes: 60, intensity: 'moderate' } as const;
    const none = db();
    await applyOps(none, [{ ...run, items: [item] }], env);
    expect((await none.exerciseEntries.toArray())[0]!.weightKg).toBe(75);
    const d = db();
    await saveRecord(d, 'weightEntries', { id: dayId.weight('2026-11-05'), date: '2026-11-05', kg: 82 });
    await saveRecord(d, 'weightEntries', { id: dayId.weight('2026-11-10'), date: '2026-11-10', kg: 81 });
    await applyOps(d, [{ ...run, items: [item] }], env);
    expect((await d.exerciseEntries.toArray())[0]!.weightKg).toBe(82);
  });

  it('sets a weight over a deleted one and brings the deleted one back on undo', async () => {
    const d = db();
    const id = dayId.weight(TODAY);
    await saveRecord(d, 'weightEntries', { id, date: TODAY, kg: 81, deleted: true });
    const r = await applyOps(d, [{ kind: 'setWeight', date: TODAY, kg: 79.9 }], env);
    expect(await d.weightEntries.get(id)).toMatchObject({ kg: 79.9, deleted: false });
    expect(r.applied[0]!.text).toBe('Gewicht: 79,9 kg');
    await runUndo(d, r.undo);
    expect(await d.weightEntries.get(id)).toMatchObject({ kg: 81, deleted: true });

    const fresh = await applyOps(d, [{ kind: 'setWeight', date: '2026-11-12', kg: 80 }], env);
    expect(fresh.applied[0]!.text).toBe('Gestern, Gewicht: 80 kg');
    await runUndo(d, fresh.undo);
    expect(await d.weightEntries.get(dayId.weight('2026-11-12'))).toMatchObject({ deleted: true });
  });

  it('changes amounts, moves and deletes entries, each undone exactly', async () => {
    const d = db();
    await applyOps(d, [logFood()], env);
    const [q, b] = await live(d);
    const r = await applyOps(
      d,
      [
        { kind: 'updateEntry', entryId: q!.id, grams: 750 },
        legacy({ kind: 'moveEntries', entryIds: [q!.id], toDate: '2026-11-12', toMeal: 0 }),
        { kind: 'deleteEntries', entryIds: [b!.id] },
      ],
      env,
    );
    const moved = await d.foodEntries.get(q!.id);
    expect(moved).toMatchObject({ grams: 750, date: '2026-11-12', meal: 0, nutrients: { ENERCC: 502.5 } });
    expect((await d.foodEntries.get(b!.id))!.deleted).toBe(true);
    expect(r.applied.map((a) => a.text)).toEqual([
      'Magerquark: 750\u00a0g',
      'Verschoben nach Gestern, Frühstück: Magerquark',
      'Gelöscht: Banane',
    ]);
    await runUndo(d, r.undo);
    expect(await d.foodEntries.get(q!.id)).toMatchObject({
      grams: 200,
      date: TODAY,
      meal: 1,
      diaryMealId: null,
      nutrients: { ENERCC: 134 },
    });
    expect((await d.foodEntries.get(b!.id))!.deleted).toBe(false);
  });

  it('swaps the food of an entry in place (group and meal stay) and deletes trainings, both undone', async () => {
    const d = db();
    await applyOps(d, [logFood({ groupName: 'Quarkschale' })], env);
    const [q, b] = await live(d);
    await logTrainings(d, TODAY, [
      {
        typeKey: 'running',
        name: 'Laufen',
        minutes: 30,
        intensity: 'moderate',
        met: 8,
        weightKg: 80,
        kcal: 300,
        note: null,
      },
    ]);
    const [run] = await d.exerciseEntries.toArray();
    const skyr = food('bls:M2', 'Skyr', 63);
    const r = await applyOps(
      d,
      [
        {
          kind: 'replaceEntry',
          entryId: q!.id,
          item: { food: skyr, grams: 200, portion: null, guessed: false },
        },
        { kind: 'deleteTrainings', entryIds: [run!.id] },
      ],
      env,
    );
    const swapped = await d.foodEntries.get(q!.id);
    expect(swapped).toMatchObject({
      name: 'Skyr',
      foodId: 'bls:M2',
      grams: 200,
      meal: 1,
      groupId: b!.groupId,
      groupName: 'Quarkschale',
      nutrients: { ENERCC: 126 },
    });
    expect(await live(d)).toHaveLength(2);
    expect((await d.exerciseEntries.get(run!.id))!.deleted).toBe(true);
    expect(r.applied.map((a) => a.text)).toEqual(['Magerquark → Skyr', 'Training gelöscht: Laufen']);
    await runUndo(d, r.undo);
    expect(await d.foodEntries.get(q!.id)).toMatchObject({
      name: 'Magerquark',
      foodId: 'bls:M1',
      grams: 200,
    });
    expect((await d.exerciseEntries.get(run!.id))!.deleted).toBe(false);
  });

  it('a value corrected later stays, the other operations are taken back', async () => {
    const d = db();
    await applyOps(d, [logFood()], env);
    const [q, b] = await live(d);
    const id = dayId.weight(TODAY);
    await saveRecord(d, 'weightEntries', { id, date: TODAY, kg: 81 });
    const r = await applyOps(
      d,
      [
        { kind: 'updateEntry', entryId: q!.id, grams: 750 },
        { kind: 'updateEntry', entryId: b!.id, grams: 240 },
        { kind: 'setWeight', date: TODAY, kg: 97 },
      ],
      env,
    );
    await patchRecord(d, 'foodEntries', q!.id, { grams: 250, quantity: 250 });
    await patchRecord(d, 'weightEntries', id, { kg: 79 });
    expect(await runUndo(d, r.undo)).toEqual({ undone: 1, left: 2 });
    expect((await d.foodEntries.get(q!.id))!.grams).toBe(250);
    expect((await d.foodEntries.get(b!.id))!.grams).toBe(120);
    expect((await d.weightEntries.get(id))!.kg).toBe(79);
  });

  it('something logged and corrected later stays, what was deleted since is no obstacle', async () => {
    const d = db();
    const r = await applyOps(d, [logFood(), logFood({ meal: 3 })], env);
    const [corrected, , gone] = await d.foodEntries.bulkGet(r.applied.flatMap((a) => a.entryIds!));
    await patchRecord(d, 'foodEntries', corrected!.id, { grams: 250 });
    await patchRecord(d, 'foodEntries', gone!.id, { deleted: true });
    expect(await runUndo(d, r.undo)).toEqual({ undone: 1, left: 1 });
    expect((await live(d)).map((e) => e.meal)).toEqual([1, 1]);
  });

  it('leaves out operations on records this device does not have', async () => {
    const d = db();
    const r = await applyOps(
      d,
      [
        { kind: 'deleteEntries', entryIds: [uuidv7()] },
        legacy({ kind: 'logSavedMeal', date: TODAY, meal: 0, mealId: uuidv7() }),
        { kind: 'setWeight', date: TODAY, kg: 80 },
      ],
      env,
    );
    expect(r.skipped).toBe(2);
    expect(r.applied).toHaveLength(1);
  });

  it('writes nothing when one operation fails', async () => {
    const d = db();
    const bad = logFood({ items: [{ food: quark, grams: -5, portion: null, guessed: false }] });
    await expect(applyOps(d, [{ kind: 'setWeight', date: TODAY, kg: 80 }, bad], env)).rejects.toThrow();
    expect(await d.weightEntries.count()).toBe(0);
    expect(await d.outbox.count()).toBe(0);
  });

  it('logs trainings with the last values of a sport and the activities of a saved training', async () => {
    const d = db();
    await logTrainings(d, '2026-11-10', [
      {
        typeKey: 'badminton',
        name: 'Badminton',
        minutes: 90,
        intensity: 'vigorous',
        met: 7,
        weightKg: 80,
        kcal: 700,
        note: null,
      },
    ]);
    await saveRecord(d, 'exerciseTemplates', {
      id: 't1',
      name: 'Mobility Patty',
      typeKey: 'yoga',
      typeName: 'Yoga',
      minutes: 20,
      intensity: 'light',
      note: null,
      extraItems: null,
      pinned: null,
      photoId: null,
    });
    await saveRecord(d, 'weightEntries', { id: dayId.weight(TODAY), date: TODAY, kg: 80 });
    const r = await applyOps(
      d,
      [
        {
          kind: 'logTraining',
          date: TODAY,
          items: [
            { typeKey: 'badminton', templateId: null, minutes: null, intensity: null },
            { typeKey: null, templateId: 't1', minutes: null, intensity: null },
          ],
        },
      ],
      env,
    );
    const today = (await d.exerciseEntries.where('date').equals(TODAY).sortBy('loggedAt')).map((e) => [
      e.typeKey,
      e.minutes,
      e.intensity,
      e.templateId,
    ]);
    expect(today).toEqual([
      ['badminton', 90, 'vigorous', null],
      ['yoga', 20, 'light', 't1'],
    ]);
    expect(r.applied[0]!.text).toBe('Training: Badminton, 90 Min., Mobility Patty');
    await runUndo(d, r.undo);
    expect((await d.exerciseEntries.where('date').equals(TODAY).toArray()).every((e) => e.deleted)).toBe(
      true,
    );
  });

  it('hands the camera to the caller and copies a meal from yesterday', async () => {
    const d = db();
    await applyOps(d, [logFood({ date: '2026-11-12', meal: 0 })], env);
    const ids = (await live(d)).map((e) => e.id);
    const r = await applyOps(
      d,
      [
        legacy({ kind: 'copyEntries', entryIds: ids, toDate: TODAY, toMeal: 0 }),
        legacy({ kind: 'openCamera', date: TODAY, meal: 1, hint: 'Die Soße war Kräutersoße.', replaces: [] }),
      ],
      env,
    );
    expect((await d.foodEntries.where('date').equals(TODAY).toArray()).map((e) => e.name)).toEqual([
      'Magerquark',
      'Banane',
    ]);
    expect(r.camera).toMatchObject({ meal: 1, hint: 'Die Soße war Kräutersoße.' });
  });
  it('finds the meal by id, then by name; a name the day lacks begins one meal with it', async () => {
    const d = db();
    const first = await applyOps(d, [logFood({ meal: null })], env);
    const breakfast = first.applied[0]!.target!.diaryMealId!;
    await applyOps(d, [logFood({ meal: 1 })], env);
    const r = await applyOps(
      d,
      [
        logQuick({ meal: 0, diaryMealId: breakfast, mealName: 'Frühstück', text: 'Kaffee' }),
        logQuick({ meal: 1, mealName: 'Kuchen bei Oma', text: 'Käsekuchen' }),
        logQuick({ meal: 1, mealName: 'kuchen bei oma', text: 'Sahne' }),
        logQuick({ meal: 1, mealName: 'Mittagessen', text: 'Brot' }),
        // An id this device does not know (another device's meal, not synced yet): its name.
        logQuick({ meal: 3, diaryMealId: uuidv7(), mealName: 'Snacks', text: 'Apfel' }),
      ],
      env,
    );
    expect(r.applied.map((a) => a.text)).toEqual([
      'Frühstück: Kaffee',
      'Kuchen bei Oma: Käsekuchen',
      'Kuchen bei Oma: Sahne',
      'Mittagessen: Brot',
      'Snacks: Apfel',
    ]);
    const day = await readDay(d, TODAY);
    const names = (m: (typeof day)[number]) => m.entries.map((e) => e.name);
    const byName = (n: string) => day.find((m) => m.name === n)!;
    expect(day.map((m) => [m.name, names(m)]).sort()).toEqual([
      ['Frühstück', ['Magerquark', 'Banane', 'Kaffee']],
      ['Kuchen bei Oma', ['Käsekuchen', 'Sahne']],
      ['Mittagessen', ['Magerquark', 'Banane', 'Brot']],
      ['Snacks', ['Apfel']],
    ]);
    // The meal of the day without a record stays without one.
    expect(byName('Mittagessen')).toMatchObject({ id: `dm:${TODAY}:1`, virtual: true });
    expect(r.applied[1]!.target).toMatchObject({
      diaryMealId: byName('Kuchen bei Oma').id,
      name: 'Kuchen bei Oma',
    });
    await runUndo(d, r.undo);
    expect((await readDay(d, TODAY)).map((m) => m.name).sort()).toEqual(['Frühstück', 'Mittagessen']);
  });

  it('moves entries into a named meal of another day and back on undo', async () => {
    const d = db();
    const first = await applyOps(d, [logFood({ meal: null })], env);
    const [q] = await live(d);
    const r = await applyOps(
      d,
      [
        {
          kind: 'moveEntries',
          entryIds: [q!.id],
          toDate: '2026-11-12',
          toMeal: 2,
          toDiaryMealId: null,
          toMealName: 'Abendessen',
        },
      ],
      env,
    );
    const [evening] = await readDay(d, '2026-11-12');
    expect(evening).toMatchObject({ name: 'Abendessen', slot: 2, virtual: false });
    expect(await d.foodEntries.get(q!.id)).toMatchObject({
      date: '2026-11-12',
      meal: 2,
      diaryMealId: evening!.id,
    });
    expect(r.applied[0]).toMatchObject({
      text: 'Verschoben nach Gestern, Abendessen: Magerquark',
      target: { date: '2026-11-12', diaryMealId: evening!.id, name: 'Abendessen' },
    });
    await runUndo(d, r.undo);
    expect(await d.foodEntries.get(q!.id)).toMatchObject({
      date: TODAY,
      meal: 0,
      diaryMealId: first.applied[0]!.target!.diaryMealId,
    });
  });

  it('names the meals of an old day as they were before the standard names were renamed', async () => {
    const d = db();
    await saveSettings(d, {
      mealNames: ['Morgens', 'Mittagessen', 'Abendessen', 'Snacks'],
      legacyMealNames: ['Frühstück', 'Mittagessen', 'Abendessen', 'Snacks'],
    });
    const r = await applyOps(d, [legacy({ ...logFood({ date: '2026-11-12', meal: 0 }) })], {
      ...env,
      mealNames: ['Morgens', 'Mittagessen', 'Abendessen', 'Snacks'],
    });
    expect(r.applied[0]!.text).toBe('Gestern, Frühstück: Magerquark, Banane');
  });
});
