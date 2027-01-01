/** Shopping lists after iOS has ended the app: what was being changed, and deletions that can still be taken back. */
import { uuidv7 } from '@ft/shared';
import { describe, expect, it, vi } from 'vitest';
import { UserDb } from '@/db/dexie';
import { localOnlyData } from '@/db/localOnly';
import {
  addShoppingEntries,
  createShoppingGroup,
  deleteShoppingEntries,
  deleteShoppingPhotos,
  editShoppingEntry,
  finishShoppingChange,
  leaveShoppingList,
  readShoppingField,
  readShoppingList,
  renameShoppingGroup,
  renameShoppingList,
  setShoppingDone,
  startNewShoppingList,
  writeShoppingDraftChange,
  writeShoppingDraftText,
} from '@/db/shopping';
import { KEEP_DELETION_MS, readKeptDeletions, undoDeletion } from '@/db/shoppingUndo';
import { saveRecord } from '@/db/write';
import { historyOf, remember } from '@/features/shopping/actions';

async function open(text = 'Milch\nBrot\nEier') {
  const db = new UserDb(`restart-${uuidv7()}`);
  const list = await startNewShoppingList(db);
  await renameShoppingList(db, list, 'Markt');
  const { ids } = await addShoppingEntries(db, list, text);
  return { db, list, ids: ids as [string, string, string] };
}
/** The app is started anew over the same device database. */
function restart(db: UserDb): UserDb {
  db.close();
  return new UserDb(db.name);
}
const texts = async (db: UserDb, list: string) =>
  (await readShoppingList(db, list))!.view.ungrouped.map((e) => e.item.text);

describe('a change that was not finished', () => {
  it('waits for its entry, and its write ends it: no line is written twice', async () => {
    const first = await open();
    const change = {
      kind: 'entry',
      id: first.ids[0],
      text: 'Milch 3,5 %\nSahne',
      base: 'Milch',
    } as const;
    await writeShoppingDraftText(first.db, first.list, 'Kaf');
    await writeShoppingDraftChange(first.db, first.list, change);
    expect((await localOnlyData(first.db)).drafts).toBe(1);
    const db = restart(first.db);
    expect(await readShoppingField(db, first.list)).toEqual({
      text: 'Kaf',
      change,
      moved: false,
      known: false,
    });
    expect(await texts(db, first.list)).toEqual(['Milch', 'Brot', 'Eier']);
    await finishShoppingChange(db, first.list, () => editShoppingEntry(db, change.id, change.text));
    expect(await readShoppingField(db, first.list)).toEqual({
      text: 'Kaf',
      change: null,
      moved: false,
      known: false,
    });
    expect(await texts(db, first.list)).toEqual(['Milch 3,5 %', 'Sahne', 'Brot', 'Eier']);
  });

  it('never overwrites what changed meanwhile: the text becomes one for a new entry', async () => {
    const { db, list, ids } = await open();
    await writeShoppingDraftText(db, list, 'Kaf');
    const change = { kind: 'entry', text: 'Vollmilch', base: 'Milch' } as const;
    await writeShoppingDraftChange(db, list, { ...change, id: ids[0] });
    await editShoppingEntry(db, ids[0], 'Hafermilch');
    const moved = { text: 'Kaf\nVollmilch', change: null, moved: true, known: false };
    expect(await readShoppingField(db, list)).toEqual(moved);
    await deleteShoppingEntries(db, [ids[0]]);
    expect(await readShoppingField(db, list)).toEqual(moved);
    // The page writes it as the draft: from then on it is only that.
    await writeShoppingDraftText(db, list, moved.text);
    expect(await readShoppingField(db, list)).toEqual({ ...moved, moved: false, known: false });
  });

  it('of a name counts only while the name is the old one', async () => {
    const { db, list, ids } = await open();
    const group = (await createShoppingGroup(db, list, 'Obst', [ids[0]])).id!;
    const change = { kind: 'group', id: group, text: 'Gemüse', base: 'Obst' } as const;
    await writeShoppingDraftChange(db, list, change);
    expect((await readShoppingField(db, list)).change).toEqual(change);
    await renameShoppingGroup(db, group, 'Früchte');
    expect(await readShoppingField(db, list)).toEqual({ text: '', change: null, moved: false, known: false });
  });

  it('goes with a new list that is left', async () => {
    const { db } = await open();
    const list = await startNewShoppingList(db);
    await writeShoppingDraftChange(db, list, { kind: 'list', id: list, text: 'Bau', base: '' });
    expect((await readShoppingField(db, list)).change?.text).toBe('Bau');
    await leaveShoppingList(db, list);
    expect(await db.kv.where('key').notEqual('sync.device').count()).toBe(0);
  });
});

describe('a deletion after the app was ended', () => {
  const last = (db: UserDb, list: string) =>
    vi.waitFor(() => expect(historyOf(db).last(list)).not.toBeNull());

  it('can be taken back with its photos, other steps cannot', async () => {
    const first = await open();
    const { list, ids } = first;
    await saveRecord(first.db, 'shoppingPhotos', { id: 'p1', itemId: ids[0], photoId: 'x', position: 1 });
    remember(first.db, list, 'gelöscht', await deleteShoppingEntries(first.db, [ids[0], ids[1]]));
    remember(first.db, list, 'abgehakt', await setShoppingDone(first.db, [ids[2]], true));
    await vi.waitFor(async () => expect(await readKeptDeletions(first.db)).toHaveLength(1));
    const db = restart(first.db);
    historyOf(db);
    await last(db, list);
    const entry = historyOf(db).last(list)!;
    expect(entry.label).toBe('gelöscht');
    await historyOf(db).run(list, entry);
    expect(await texts(db, list)).toEqual(['Milch', 'Brot', 'Eier']);
    expect((await db.shoppingPhotos.get('p1'))!.deleted).toBe(false);
    expect(historyOf(db).last(list)).toBeNull();
    expect(await readKeptDeletions(db)).toEqual([]);
    // The tick stays: it is no deletion.
    expect((await readShoppingList(db, list))!.view.ungrouped[2]!.doneAt).not.toBeNull();
  });

  it('taken back at once is not kept', async () => {
    const { db, list, ids } = await open();
    const entry = remember(db, list, 'gelöscht', await deleteShoppingEntries(db, [ids[0]]))!;
    await historyOf(db).run(list, entry);
    expect(await texts(db, list)).toEqual(['Milch', 'Brot', 'Eier']);
    expect(await db.kv.get('shoppingUndo')).toBeUndefined();
  });

  it('leaves what was written since, and ends after a day', async () => {
    const first = await open();
    const { list, ids } = first;
    remember(first.db, list, 'gelöscht', await deleteShoppingEntries(first.db, [ids[0], ids[1]]));
    await vi.waitFor(async () => expect(await readKeptDeletions(first.db)).toHaveLength(1));
    const db = restart(first.db);
    const [kept] = await readKeptDeletions(db);
    // Another device brought the first one back, changed it, and deleted it once more.
    const { updatedAt: _, ...item } = (await db.shoppingItems.get(ids[0]))!;
    await saveRecord(db, 'shoppingItems', { ...item, text: 'Hafermilch', deleted: true });
    await undoDeletion(db, kept!);
    expect(await texts(db, list)).toEqual(['Brot', 'Eier']);
    remember(db, list, 'gelöscht', await deleteShoppingPhotos(db, []));
    remember(db, list, 'gelöscht', await deleteShoppingEntries(db, [ids[2]]));
    await vi.waitFor(async () => expect(await readKeptDeletions(db)).toHaveLength(1));
    expect(await readKeptDeletions(db, Date.now() + KEEP_DELETION_MS)).toEqual([]);
  });
});
