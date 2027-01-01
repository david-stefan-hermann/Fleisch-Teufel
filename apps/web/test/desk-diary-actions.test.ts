import { get, N, uuidv7 } from '@ft/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { foodClipboard, readClipboard } from '@/db/clipboard';
import { UserDb } from '@/db/dexie';
import { readDay, readNextMeal } from '@/db/diaryMeals';
import { placedKeys } from '@/db/rowOrder';
import { deleteRecord, patchRecord, saveRecord } from '@/db/write';
import {
  amountOf,
  changeAmount,
  copyRows,
  deleteRows,
  moveRows,
  moveToNewMeal,
  pasteInto,
  pasteNew,
  rowCount,
  saveAsMeal,
} from '@/features/desktop/diary/actions';
import { renameMealWithUndo } from '@/features/diary/mealActions';
import { DATE, put, seed, shape, times } from './desk-diary';

const toasts = vi.hoisted(() => ({ plain: [] as string[], undo: [] as [string, () => void][] }));
vi.mock('@/lib/notify', async (orig) => {
  const real = await orig<typeof import('@/lib/notify')>();
  const notify = Object.assign((m: string) => void toasts.plain.push(m), {
    success: (m: string) => void toasts.plain.push(m),
    error: (m: string) => void toasts.plain.push(`error: ${m}`),
    undo: (m: string, fn: () => void) => void toasts.undo.push([m, fn]),
    dismiss: () => {},
  });
  return { ...real, notify, notifyCopied: (name: string) => notify(`„${name}“ kopiert`) };
});

let db: UserDb;
const day = async () => (await readDay(db, DATE)).flatMap((m) => m.entries);
const pick = async (...ids: string[]) => (await day()).filter((e) => ids.includes(e.id));
const meal = async (name: string) => (await readDay(db, DATE)).find((m) => m.name === name)!;
const said = () => toasts.undo.at(-1)?.[0].replaceAll('\u00a0', ' ');
/** Takes the last action back and waits until the day is as `before`. */
async function undone(before: unknown) {
  toasts.undo.at(-1)![1]();
  await vi.waitFor(async () => expect([await shape(db), await times(db)]).toEqual(before));
}
const now = async () => [await shape(db), await times(db)];

beforeEach(async () => {
  toasts.plain.length = 0;
  toasts.undo.length = 0;
  db = new UserDb(`desk-diary-${uuidv7()}`);
  await seed(db);
});

describe('moving', () => {
  it('puts a row at another place of its meal with the times the phone writes', async () => {
    const before = await now();
    await moveRows(db, await pick('Kaffee'), await day(), await meal('Frühstück'), 'Brei');
    expect((await shape(db))['Frühstück']).toEqual(['Kaffee', 'Brei', 'Reis', 'Bohnen']);
    expect(Object.values(await times(db)).sort()).toEqual(Object.values(before[1]!).sort());
    expect(said()).toBe('Reihenfolge geändert');
    await undone(before);
  });

  it('puts a row at a place of another meal', async () => {
    const before = await now();
    await moveRows(db, await pick('Brei'), await day(), await meal('Mittagessen'), 'Brot');
    expect(await shape(db)).toEqual({
      Frühstück: ['Reis', 'Bohnen', 'Kaffee'],
      Mittagessen: ['Suppe', 'Brei', 'Brot'],
    });
    expect(said()).toBe('„Brei“ zu Mittagessen verschoben');
    await undone(before);
  });

  it('leaves the whole day as it is when a moved entry was changed since', async () => {
    const move = async () => moveRows(db, await pick('Brei'), await day(), await meal('Mittagessen'), null);
    await move();
    const { id, slot } = await meal('Frühstück');
    await patchRecord(db, 'foodEntries', 'Brei', { meal: slot, diaryMealId: id });
    let after = await now();
    toasts.undo.at(-1)![1]();
    await vi.waitFor(() => expect(toasts.plain).toEqual(['„Brei“ inzwischen neu geändert']));
    expect(await now()).toEqual(after);

    await move();
    await deleteRecord(db, 'foodEntries', 'Brei');
    after = await now();
    toasts.undo.at(-1)![1]();
    await vi.waitFor(() => expect(toasts.plain).toHaveLength(2));
    expect(await now()).toEqual(after);
  });

  it('leaves an entry logged since alone when it is taken back', async () => {
    const before = await now();
    await moveRows(db, await pick('Brei'), await day(), await meal('Mittagessen'), null);
    const suppe = (await db.foodEntries.get('Suppe'))!;
    const { id, slot } = await meal('Mittagessen');
    const { updatedAt: _u, ...rest } = suppe;
    await saveRecord(db, 'foodEntries', {
      ...rest,
      id: 'Tee',
      name: 'Tee',
      loggedAt: suppe.loggedAt + 5,
      meal: slot,
      diaryMealId: id,
    });
    const tea = (await times(db))['Tee' as never];
    toasts.undo.at(-1)![1]();
    await vi.waitFor(async () => expect((await shape(db))['Frühstück']).toContain('Brei'));
    expect((await shape(db))['Mittagessen']).toContain('Tee');
    const { Tee, ...others } = (await times(db)) as Record<string, unknown>;
    expect(Tee).toEqual(tea);
    expect(others).toEqual(before[1]);
  });

  it('takes several rows of two meals along, a group as one', async () => {
    const before = await now();
    await moveRows(
      db,
      await pick('Brei', 'Reis', 'Bohnen', 'Suppe'),
      await day(),
      await meal('Mittagessen'),
      null,
    );
    expect(await shape(db)).toEqual({
      Frühstück: ['Kaffee'],
      Mittagessen: ['Brot', 'Brei', 'Reis', 'Bohnen', 'Suppe'],
    });
    expect(said()).toBe('3 Einträge zu Mittagessen verschoben');
    await undone(before);
  });

  it('never tears a group: an ingredient takes it along', async () => {
    const before = await now();
    await moveRows(db, await pick('Reis'), await day(), await meal('Mittagessen'), 'Suppe');
    expect((await shape(db)).Mittagessen).toEqual(['Reis', 'Bohnen', 'Suppe', 'Brot']);
    expect(said()).toBe('„Bowl“ zu Mittagessen verschoben');
    await undone(before);
  });

  it('writes and says nothing when the row stays where it is', async () => {
    const before = await now();
    for (const at of ['Brei', 'group:g'])
      expect(await moveRows(db, await pick('Brei'), await day(), await meal('Frühstück'), at)).toBe(false);
    expect(await now()).toEqual(before);
    expect(toasts.undo).toEqual([]);
  });

  it('begins a new meal', async () => {
    const before = await now();
    const id = await moveToNewMeal(db, DATE, await pick('Kaffee', 'Brot'), await day());
    const made = (await readDay(db, DATE)).find((m) => m.id === id)!;
    expect(made.entries.map((e) => e.id)).toEqual(['Kaffee', 'Brot']);
    expect(said()).toBe(`2 Einträge in neue Mahlzeit „${made.name}“ verschoben`);
    await undone(before);
  });

  it('keeps the order of rows given with a place', () => {
    expect(placedKeys(['a', 'b', 'c', 'd'], ['a', 'c'], 'c')).toEqual(['b', 'a', 'c', 'd']);
    expect(placedKeys(['a', 'b', 'c'], ['a'], null)).toEqual(['b', 'c', 'a']);
    expect(placedKeys(['a', 'b'], ['b'], 'gone')).toEqual(['a', 'b']);
  });
});

describe('deleting', () => {
  it.each([
    [['Brei'], '„Brei“ gelöscht'],
    [['Reis', 'Bohnen'], '„Bowl“ gelöscht'],
    [['Reis'], '„Reis“ gelöscht'],
    [['Brei', 'Reis', 'Bohnen'], '2 Einträge gelöscht'],
  ])('%j', async (ids, words) => {
    const before = await now();
    await deleteRows(db, await pick(...ids), await day());
    expect((await day()).some((e) => ids.includes(e.id))).toBe(false);
    expect(said()).toBe(words);
    await undone(before);
  });
});

describe('copying and pasting', () => {
  const clip = async () => foodClipboard(await readClipboard(db))!;

  it('copies one row as the swipe does', async () => {
    await copyRows(db, await pick('Reis', 'Bohnen'), await day());
    expect(await clip()).toMatchObject({ kind: 'group', name: 'Bowl', groupName: 'Bowl' });
    await copyRows(db, await pick('Reis'), await day());
    expect(await clip()).toMatchObject({ kind: 'entry', name: 'Reis' });
    expect(toasts.plain).toEqual(['„Bowl“ kopiert', '„Reis“ kopiert']);
  });

  it('copies several rows as parts and logs them into a meal', async () => {
    const before = await now();
    await copyRows(db, await pick('Brei', 'Reis', 'Bohnen'), await day());
    expect((await clip()).parts?.map((p) => [p.kind, p.items.length])).toEqual([
      ['entry', 1],
      ['group', 2],
    ]);
    await pasteInto(db, await clip(), await meal('Mittagessen'));
    const added = (await meal('Mittagessen')).entries.slice(2);
    expect(added.map((e) => e.name)).toEqual(['Brei', 'Reis', 'Bohnen']);
    expect(added[1]!.groupId).not.toBe('g');
    expect(said()).toBe('„2 Einträge“ in Mittagessen eingetragen');
    toasts.undo.at(-1)![1]();
    await vi.waitFor(async () => expect(await shape(db)).toEqual(before[0]));
  });

  it('copies ingredients of a group that is not marked as a whole one by one', async () => {
    await copyRows(db, await pick('Brei', 'Reis'), await day());
    expect((await clip()).parts?.map((p) => p.kind)).toEqual(['entry', 'entry']);
  });

  it('begins the next meal with it', async () => {
    const before = await now();
    await copyRows(db, await pick('Brei'), await day());
    const next = await readNextMeal(db, DATE);
    await pasteNew(db, await clip(), DATE, next);
    expect((await meal(next.name)).entries).toHaveLength(1);
    expect(said()).toBe(`„Brei“ in neue Mahlzeit „${next.name}“ eingetragen`);
    toasts.undo.at(-1)![1]();
    await vi.waitFor(async () => expect(await shape(db)).toEqual(before[0]));
  });
});

describe('the amount', () => {
  it('changes one entry and takes it back', async () => {
    const [old] = await pick('Brei');
    await changeAmount(db, [old!], 'Brei', 250);
    const [brei] = await pick('Brei');
    expect([brei!.grams, brei!.quantity, get(brei!.nutrients, N.kcal)]).toEqual([250, 250, 250]);
    expect(said()).toBe('„Brei“ auf 250 g geändert');
    toasts.undo.at(-1)![1]();
    await vi.waitFor(async () => expect((await pick('Brei'))[0]!.grams).toBe(100));
  });

  it('grows a group with all its ingredients', async () => {
    await changeAmount(db, await pick('Reis', 'Bohnen'), 'Bowl', 150);
    expect((await pick('Reis', 'Bohnen')).map((e) => e.grams)).toEqual([50, 100]);
    expect(amountOf(await pick('Reis', 'Bohnen'))).toBe(150);
    toasts.undo.at(-1)![1]();
    await vi.waitFor(async () =>
      expect((await pick('Reis', 'Bohnen')).map((e) => e.grams)).toEqual([100, 200]),
    );
  });

  it('leaves a newer change of the entry alone when it is taken back', async () => {
    await changeAmount(db, await pick('Brei'), 'Brei', 250);
    await patchRecord(db, 'foodEntries', 'Brei', { grams: 90, quantity: 90 });
    toasts.undo.at(-1)![1]();
    await vi.waitFor(() => expect(toasts.plain).toEqual(['„Brei“ inzwischen neu geändert']));
    expect((await pick('Brei'))[0]!.grams).toBe(90);
  });

  it('has none for a quick entry, an estimate without weight and a group with one', async () => {
    await put(db, 'Schnell', 1, 1, { source: 'quick', grams: null });
    const quick = await pick('Schnell');
    expect(amountOf(quick)).toBeNull();
    expect(amountOf([...(await pick('Brei')), { ...quick[0]!, source: 'ai' }])).toBeNull();
  });
});

it('saves rows as a meal and names a meal with undo', async () => {
  await saveAsMeal(db, 'Morgens', await pick('Brei', 'Kaffee'));
  expect((await db.meals.toArray()).map((m) => [m.name, m.items.length])).toEqual([['Morgens', 2]]);
  await renameMealWithUndo(db, await meal('Frühstück'), 'Pre-Workout');
  expect(Object.keys(await shape(db))).toEqual(['Pre-Workout', 'Mittagessen']);
  expect((await db.settings.toArray())[0]?.customMealNames).toEqual(['Pre-Workout']);
  expect(said()).toBe('Umbenannt');
  toasts.undo.at(-1)![1]();
  await vi.waitFor(async () => expect(Object.keys(await shape(db))).toEqual(['Frühstück', 'Mittagessen']));
  expect(rowCount(await day(), await day())).toBe(5);
});
