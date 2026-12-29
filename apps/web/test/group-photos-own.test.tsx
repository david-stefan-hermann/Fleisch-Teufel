import {
  buildDayMeals,
  groupPicture,
  summarizeDay,
  uuidv7,
  type FoodEntry,
  type Meal,
  type MealItem,
} from '@ft/shared';
import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { copySavedMealToClipboard, foodClipboard, pasteClipboard, readClipboard } from '@/db/clipboard';
import { UserDb } from '@/db/dexie';
import { logAiMeal, logItems } from '@/db/entries';
import {
  draftFromEntries,
  groupEntries,
  groupVersion,
  readGroupDraft,
  saveGroupAsMeal,
  saveGroupDraft,
  writeGroupDraft,
} from '@/db/groupDraft';
import {
  adoptGroupPhotos,
  EMPTIED_UNTIL,
  PHOTO_RULE_SINCE,
  restoreEmptiedGroupPhotos,
} from '@/db/groupPhotos';
import { pinCreating } from '@/db/pins';
import { copyMealFromDay, logSuggestion } from '@/db/suggestions';
import { deleteRecord, importRecord, patchRecord, saveRecord } from '@/db/write';
import { DayShareImage } from '@/features/diary/share/DayShareImage';
import { collectShareData } from '@/features/diary/share/shareDay';

/*
 * The owner's rule of 2026-12-21: what is logged is logged. A group logged from a saved meal takes the
 * meal's photo into its own list at that moment (every path goes through `logItems`); a later change of
 * the meal's photo, its removal or the meal's deletion never reaches the group. Groups logged before the
 * rule take what they show as their own once (`adoptGroupPhotos`).
 */

const DAY = '2026-12-01';
let n = 0;
const db = () => new UserDb(`own-${uuidv7()}`);
afterEach(cleanup);

const item = (name: string, kcal = 100): MealItem => ({
  foodId: null,
  source: 'quick',
  name,
  brand: null,
  grams: null,
  portionLabel: null,
  portionGrams: null,
  quantity: 1,
  per100: null,
  nutrients: { ENERCC: kcal },
});

async function photo(d: UserDb, id: string) {
  await d.photos.put({ id, bytes: new ArrayBuffer(3), type: 'image/jpeg', uploaded: 1, createdAt: ++n });
}

async function meal(d: UserDb, photoId: string | null, id = 'm1'): Promise<Meal> {
  if (photoId) await photo(d, photoId);
  await saveRecord(d, 'meals', {
    id,
    name: 'Bowl',
    items: [item('Reis'), item('Huhn')],
    photoId,
    cookedGrams: null,
  });
  return (await d.meals.get(id))!;
}

const live = (d: UserDb, date = DAY) =>
  d.foodEntries
    .where('date')
    .equals(date)
    .filter((e) => !e.deleted)
    .sortBy('loggedAt');

/** What the group of `entries` shows now, with its saved meal as stored. */
async function shown(d: UserDb, entries: readonly FoodEntry[]) {
  const first = entries[0]!;
  return groupPicture(first, first.mealId ? await d.meals.get(first.mealId) : null).ids;
}

/** Every later change of the saved meal: another photo, none, deleted. */
async function changeMealEveryWay(d: UserDb, check: () => Promise<void>) {
  await photo(d, 'mp2');
  await patchRecord(d, 'meals', 'm1', { photoId: 'mp2' });
  await check();
  await patchRecord(d, 'meals', 'm1', { photoId: null });
  await check();
  await deleteRecord(d, 'meals', 'm1');
  await check();
}

describe('logging a saved meal: the group owns the photo of that moment', () => {
  it('takes the meal photo into its own list; a meal without one gives an empty list', async () => {
    const d = db();
    const m = await meal(d, 'mp');
    await logItems(d, m.items, { date: DAY, meal: 0 }, { mealId: 'm1' });
    expect((await live(d)).map((e) => [e.photoId, e.photoIds])).toEqual([
      ['mp', ['mp']],
      ['mp', ['mp']],
    ]);
    const d2 = db();
    const m2 = await meal(d2, null);
    await logItems(d2, m2.items, { date: DAY, meal: 0 }, { mealId: 'm1' });
    expect((await live(d2)).map((e) => [e.photoId, e.photoIds])).toEqual([
      [null, []],
      [null, []],
    ]);
    // The meal gets a photo later: the group stays without.
    await photo(d2, 'mp');
    await patchRecord(d2, 'meals', 'm1', { photoId: 'mp' });
    expect(await shown(d2, await live(d2))).toEqual([]);
  });

  it('a later photo change, photo removal or deletion of the meal leaves the group as it was', async () => {
    const d = db();
    const m = await meal(d, 'mp');
    await logItems(d, m.items, { date: DAY, meal: 0 }, { mealId: 'm1' });
    await changeMealEveryWay(d, async () => expect(await shown(d, await live(d))).toEqual(['mp']));
  });

  it('every path that logs from a saved meal: paste, suggestion, "wie gestern", the AI review', async () => {
    const d = db();
    const m = await meal(d, 'mp');
    // A copied saved meal pasted.
    await copySavedMealToClipboard(d, m);
    await pasteClipboard(d, foodClipboard(await readClipboard(d))!, { date: DAY, meal: 0 });
    // A suggestion ("Zuletzt") of a group logged before the rule (no list of its own).
    await logSuggestion(
      d,
      {
        kind: 'group',
        name: 'Bowl',
        items: m.items as never,
        mealId: 'm1',
        groupName: null,
        aiAnalysisId: null,
        photoIds: null,
        count: 1,
        score: 1,
      } as never,
      { date: DAY, meal: 1 },
    );
    // "Wie gestern" of a day with such a group.
    const old = uuidv7();
    for (const [i, it] of m.items.entries())
      await saveRecord(d, 'foodEntries', {
        ...it,
        id: uuidv7(),
        date: '2026-11-30',
        meal: 2,
        loggedAt: i + 1,
        mealId: 'm1',
        aiAnalysisId: null,
        groupId: old,
        groupName: null,
        photoId: null,
        photoIds: null,
        note: null,
        diaryMealId: null,
      });
    await copyMealFromDay(d, { date: '2026-11-30', id: 'dm:2026-11-30:2' }, { date: DAY, meal: 2 });
    // The AI review saved as this meal, without analysed photos.
    const food = {
      id: 'bls:x',
      source: 'bls',
      name: 'Reis',
      brand: null,
      unit: 'g',
      nutrients: { ENERCC: 120 },
      portions: [],
    };
    await logAiMeal(
      d,
      'm1',
      'Bowl',
      [{ food: food as never, grams: 100 }],
      { date: DAY, meal: 3 },
      { analysisId: 'a1' },
    );
    const entries = await live(d);
    expect(new Set(entries.map((e) => e.meal))).toEqual(new Set([0, 1, 2, 3]));
    for (const e of entries) expect(e).toMatchObject({ photoId: 'mp', photoIds: ['mp'] });
  });

  it('a group of no saved meal pinned (a meal created from it) keeps its photos as its own', async () => {
    const d = db();
    await logItems(d, [item('Reis'), item('Huhn')], { date: DAY, meal: 0 }, { groupName: 'Teller' });
    const groupId = (await live(d))[0]!.groupId!;
    await pinCreating(d, { create: 'meal', from: 'group', name: 'Teller', groupId, date: DAY });
    const entries = await live(d);
    expect(entries.map((e) => [e.photoId, e.photoIds])).toEqual([
      [null, []],
      [null, []],
    ]);
    // The new meal gets a photo later: the group stays without.
    await photo(d, 'mp');
    await patchRecord(d, 'meals', entries[0]!.mealId!, { photoId: 'mp' });
    expect(await shown(d, await live(d))).toEqual([]);
  });
});

describe('the photo is edited on the group only', () => {
  it('removing it on the group sticks; the saved meal keeps its own', async () => {
    const d = db();
    const m = await meal(d, 'mp');
    await logItems(d, m.items, { date: DAY, meal: 0 }, { mealId: 'm1' });
    const entries = await live(d);
    const groupId = entries[0]!.groupId!;
    await saveGroupDraft(d, { ...draftFromEntries(entries, 'Bowl'), removedPhotoIds: ['mp'] });
    expect((await groupEntries(d, groupId, DAY)).map((e) => e.photoIds)).toEqual([[], []]);
    expect((await d.meals.get('m1'))!.photoId).toBe('mp');
    await changeMealEveryWay(d, async () => expect(await shown(d, await live(d))).toEqual([]));
  });

  it('"Als Meal speichern" passes the group photo to the new meal, also after the old meal changed', async () => {
    const d = db();
    const m = await meal(d, 'mp');
    await logItems(d, m.items, { date: DAY, meal: 0 }, { mealId: 'm1' });
    await photo(d, 'mp2');
    await patchRecord(d, 'meals', 'm1', { photoId: 'mp2' });
    const entries = await live(d);
    const id = (await saveGroupAsMeal(d, draftFromEntries(entries, 'Bowl'), {
      mode: 'new',
      name: 'Bowl 2',
    }))!.mealId;
    expect((await d.meals.get(id))!.photoId).toBe('mp');
    expect((await d.meals.get('m1'))!.photoId).toBe('mp2');
    for (const e of await live(d)) expect(e).toMatchObject({ mealId: id, photoIds: ['mp'] });
  });

  it('a group of no saved meal and no photos saved as a meal keeps no photo when the meal gets one', async () => {
    const d = db();
    await logItems(d, [item('Reis')], { date: DAY, meal: 0 }, { groupName: 'Teller' });
    const entries = await live(d);
    const id = (await saveGroupAsMeal(d, draftFromEntries(entries, 'Teller'), {
      mode: 'new',
      name: 'Teller',
    }))!.mealId;
    await photo(d, 'mp');
    await patchRecord(d, 'meals', id, { photoId: 'mp' });
    const after = await live(d);
    expect(after.map((e) => e.photoIds)).toEqual([[]]);
    expect(await shown(d, after)).toEqual([]);
  });
});

describe('the day image', () => {
  it('draws the group photo after the saved meal changed its photo or was deleted', async () => {
    const d = db();
    const m = await meal(d, 'mp');
    await logItems(d, m.items, { date: DAY, meal: 0 }, { mealId: 'm1' });
    await photo(d, 'mp2');
    await patchRecord(d, 'meals', 'm1', { photoId: 'mp2' });
    await deleteRecord(d, 'meals', 'm1');
    const entries = await live(d);
    const data = await collectShareData(d, {
      date: DAY,
      summary: summarizeDay({ date: DAY, entries, exercises: [], goals: [], settings: undefined }),
      exerciseCredited: true,
      meals: buildDayMeals({
        date: DAY,
        entries,
        records: [],
        names: ['Frühstück', 'Mittag', 'Abend', 'Snacks'],
      }),
      exercises: [],
      note: null,
      parts: { food: true, training: false, note: false },
    } as never);
    expect([...data.photos.keys()]).toEqual(['mp']);
    const { container } = render(<DayShareImage data={data} />);
    expect(container.querySelector(`img[src="${data.photos.get('mp')}"]`)).toBeTruthy();
  });

  it('keeps the sign before the title of a group without a picture', async () => {
    const d = db();
    await logItems(d, [item('Reis')], { date: DAY, meal: 0 }, { groupName: 'Teller' });
    const entries = await live(d);
    const data = await collectShareData(d, {
      date: DAY,
      summary: summarizeDay({ date: DAY, entries, exercises: [], goals: [], settings: undefined }),
      exerciseCredited: true,
      meals: buildDayMeals({ date: DAY, entries, records: [], names: ['A', 'B', 'C', 'D'] }),
      exercises: [],
      note: '',
      parts: { food: true, training: false, note: false },
    });
    const { getByText } = render(<DayShareImage data={data} />);
    const row = getByText('Teller').closest('li')!;
    expect(row.querySelector('svg')).toBeTruthy();
    expect(row.querySelector('[class*="size-12"]')).toBeNull();
  });
});

/** A group of `m1` as an older app logged it: no photo list of its own. */
async function legacyGroup(d: UserDb, date = DAY, mealId = 'm1') {
  const groupId = uuidv7();
  for (const [i, it] of [item('Reis'), item('Huhn')].entries())
    await saveRecord(d, 'foodEntries', {
      ...it,
      id: uuidv7(),
      date,
      meal: 0,
      loggedAt: i + 1,
      mealId,
      aiAnalysisId: null,
      groupId,
      groupName: null,
      photoId: null,
      photoIds: null,
      note: null,
      diaryMealId: null,
    });
  return groupId;
}

describe('groups logged before the rule (adoptGroupPhotos)', () => {
  it('takes the photo it shows as its own once, through the outbox, and keeps it afterwards', async () => {
    const d = db();
    await meal(d, 'mp');
    await legacyGroup(d);
    const outbox = await d.outbox.count();
    expect(await adoptGroupPhotos(d)).toBe(2);
    expect((await live(d)).map((e) => [e.photoId, e.photoIds])).toEqual([
      ['mp', ['mp']],
      ['mp', ['mp']],
    ]);
    expect(await d.outbox.count()).toBeGreaterThanOrEqual(outbox);
    // Idempotent: nothing more to write.
    const versions = (await live(d)).map((e) => e.updatedAt);
    expect(await adoptGroupPhotos(d)).toBe(0);
    expect((await live(d)).map((e) => e.updatedAt)).toEqual(versions);
    await changeMealEveryWay(d, async () => expect(await shown(d, await live(d))).toEqual(['mp']));
  });

  it('a meal without photo gives an empty list, a deleted meal its photo; a meal not on the device waits', async () => {
    const d = db();
    await meal(d, null);
    await meal(d, 'gone-photo', 'm2');
    await deleteRecord(d, 'meals', 'm2');
    await meal(d, 'purged-photo', 'm3');
    await patchRecord(d, 'meals', 'm3', { deleted: true, purgedAt: Date.now() });
    await legacyGroup(d, '2026-12-04', 'm3');
    await legacyGroup(d, '2026-12-01', 'm1');
    await legacyGroup(d, '2026-12-02', 'm2');
    await legacyGroup(d, '2026-12-03', 'm-missing');
    expect(await adoptGroupPhotos(d)).toBe(6);
    expect((await live(d, '2026-12-01')).map((e) => e.photoIds)).toEqual([[], []]);
    expect((await live(d, '2026-12-02')).map((e) => e.photoIds)).toEqual([['gone-photo'], ['gone-photo']]);
    expect((await live(d, '2026-12-04')).map((e) => e.photoIds)).toEqual([
      ['purged-photo'],
      ['purged-photo'],
    ]);
    expect((await live(d, '2026-12-03')).map((e) => e.photoIds)).toEqual([null, null]);
    // The meal arrives with a later pull: the next run gives the group its photo.
    await meal(d, 'late', 'm-missing');
    expect(await adoptGroupPhotos(d)).toBe(2);
    expect((await live(d, '2026-12-03')).map((e) => e.photoIds)).toEqual([['late'], ['late']]);
  });

  it('never touches a tombstone, and an open draft of the group follows without a conflict', async () => {
    const d = db();
    await meal(d, 'mp');
    const groupId = await legacyGroup(d);
    const [a, b] = await live(d);
    await deleteRecord(d, 'foodEntries', b!.id);
    const entries = await groupEntries(d, groupId, DAY);
    await writeGroupDraft(d, { ...draftFromEntries(entries, 'Bowl'), baseUpdatedAt: groupVersion([a!]) });
    expect(await adoptGroupPhotos(d)).toBe(1);
    expect((await d.foodEntries.get(b!.id))!.photoIds).toBeNull();
    const after = await groupEntries(d, groupId, DAY);
    expect((await readGroupDraft(d, groupId))!.baseUpdatedAt).toBe(groupVersion(after));
  });

  it('an entry without a list beside one with takes that list, the version moves by 1 ms only', async () => {
    const d = db();
    await meal(d, 'mp');
    await legacyGroup(d);
    const [, b] = await live(d);
    await patchRecord(d, 'foodEntries', b!.id, { photoId: 'own', photoIds: ['own'] });
    const [a, own] = await live(d);
    expect(await adoptGroupPhotos(d)).toBe(1);
    const after = await live(d);
    expect(after.map((e) => e.photoIds)).toEqual([['own'], ['own']]);
    expect(after.map((e) => e.updatedAt)).toEqual([a!.updatedAt + 1, own!.updatedAt]);
  });
});

describe('lists the first takeover emptied (restoreEmptiedGroupPhotos)', () => {
  // The device's clock runs after the deploy, so what a person does here is newer than `EMPTIED_UNTIL`.
  beforeEach(() => void vi.useFakeTimers({ toFake: ['Date'], now: EMPTIED_UNTIL + 86_400_000 }));
  afterEach(() => void vi.useRealTimers());

  const EMPTIED_AT = EMPTIED_UNTIL - 3_600_000;
  const DELETED_AT = EMPTIED_AT - 86_400_000;

  /** A group of a deleted meal as the first takeover left it; each condition can be broken alone. */
  async function emptied(
    d: UserDb,
    over: {
      lists?: (string[] | null)[];
      loggedAt?: number;
      emptiedAt?: number;
      mealAt?: number;
      meal?: Partial<Meal> | null;
    } = {},
  ) {
    const groupId = uuidv7();
    if (over.meal !== null)
      await importRecord(d, 'meals', {
        id: 'm1',
        name: 'Bowl',
        items: [item('Reis')],
        photoId: 'mp',
        cookedGrams: null,
        deleted: true,
        purgedAt: null,
        updatedAt: over.mealAt ?? DELETED_AT,
        ...over.meal,
      });
    for (const [i, photoIds] of (over.lists ?? [[], []]).entries())
      await importRecord(d, 'foodEntries', {
        ...item(`Teil ${i}`),
        id: uuidv7(),
        date: DAY,
        meal: 0,
        loggedAt: (over.loggedAt ?? PHOTO_RULE_SINCE - 86_400_000) + i,
        mealId: 'm1',
        aiAnalysisId: null,
        groupId,
        groupName: null,
        photoId: photoIds?.[0] ?? null,
        photoIds,
        note: null,
        diaryMealId: null,
        deleted: false,
        updatedAt: over.emptiedAt ?? EMPTIED_AT,
      });
    return groupId;
  }
  const lists = async (d: UserDb) => (await live(d)).map((e) => e.photoIds);

  it('the photo of the deleted meal comes back, once, as a weak version through the outbox', async () => {
    const d = db();
    await emptied(d);
    await d.outbox.clear();
    expect(await restoreEmptiedGroupPhotos(d)).toBe(2);
    expect((await live(d)).map((e) => [e.photoId, e.photoIds, e.updatedAt])).toEqual([
      ['mp', ['mp'], EMPTIED_AT + 1],
      ['mp', ['mp'], EMPTIED_AT + 1],
    ]);
    expect(await d.outbox.count()).toBe(2);
    expect(await restoreEmptiedGroupPhotos(d)).toBe(0);
  });

  it.each([
    ['one entry has a photo of its own', { lists: [[], ['own']] }],
    ['one entry has no list', { lists: [[], null] }],
    ['the meal is live', { meal: { deleted: false } }],
    ['the meal has no photo', { meal: { photoId: null } }],
    ['the meal is not on this device', { meal: null }],
    ['logged since the rule', { loggedAt: PHOTO_RULE_SINCE }],
    ['emptied after the repair shipped', { emptiedAt: EMPTIED_UNTIL }],
    ['the meal was deleted after the list was emptied', { mealAt: EMPTIED_AT + 1 }],
  ])('nothing is written when %s', async (_name, over) => {
    const d = db();
    await emptied(d, over);
    const before = await lists(d);
    expect(await restoreEmptiedGroupPhotos(d)).toBe(0);
    expect(await lists(d)).toEqual(before);
  });

  it('a meal removed from the trash for good gives its photo too, whenever it was purged', async () => {
    const d = db();
    await emptied(d, { mealAt: EMPTIED_AT + 5000, meal: { purgedAt: EMPTIED_AT + 5000 } });
    expect(await restoreEmptiedGroupPhotos(d)).toBe(2);
    expect(await lists(d)).toEqual([['mp'], ['mp']]);
  });

  it('removed on the group afterwards it stays gone; an open draft follows the repair', async () => {
    const d = db();
    const groupId = await emptied(d);
    await writeGroupDraft(d, draftFromEntries(await groupEntries(d, groupId, DAY), 'Bowl'));
    await restoreEmptiedGroupPhotos(d);
    const draft = (await readGroupDraft(d, groupId))!;
    const entries = await groupEntries(d, groupId, DAY);
    expect(draft.baseUpdatedAt).toBe(groupVersion(entries));
    await saveGroupDraft(d, { ...draft, removedPhotoIds: ['mp'] });
    expect(await lists(d)).toEqual([[], []]);
    expect(await restoreEmptiedGroupPhotos(d)).toBe(0);
    expect(await lists(d)).toEqual([[], []]);
  });
});

describe('groups without a list and their meal gone', () => {
  it('pinning the group of a purged meal: the new meal and the group keep the picture it shows', async () => {
    const d = db();
    await meal(d, 'mp');
    const groupId = await legacyGroup(d);
    await patchRecord(d, 'meals', 'm1', { deleted: true, purgedAt: Date.now() });
    const made = await pinCreating(d, { create: 'meal', from: 'group', name: 'Bowl', groupId, date: DAY });
    expect((await d.meals.get(made.target.ref))!.photoId).toBe('mp');
    expect((await live(d)).map((e) => e.photoIds)).toEqual([['mp'], ['mp']]);
    await made.undo();
    expect((await live(d)).map((e) => [e.mealId, e.photoIds])).toEqual([
      ['m1', null],
      ['m1', null],
    ]);
  });

  it('saving the group while its meal is not on this device writes no list; the takeover does later', async () => {
    const d = db();
    const groupId = await legacyGroup(d);
    const draft = draftFromEntries(await groupEntries(d, groupId, DAY), 'Bowl');
    await saveGroupDraft(d, { ...draft, items: draft.items.map((i) => ({ ...i, quantity: 2 })) });
    expect((await live(d)).map((e) => [e.quantity, e.photoIds])).toEqual([
      [2, null],
      [2, null],
    ]);
    await meal(d, 'mp');
    expect(await adoptGroupPhotos(d)).toBe(2);
    expect((await live(d)).map((e) => e.photoIds)).toEqual([['mp'], ['mp']]);
  });
});
