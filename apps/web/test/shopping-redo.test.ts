/** "Wiederholen" on the shopping lists: every step to and fro, and what another device wrote meanwhile. */
import { uuidv7, type SyncTable } from '@ft/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { UserDb } from '@/db/dexie';
import {
  addShoppingEntries,
  createShoppingGroup,
  deleteShoppingEntries,
  deleteShoppingLists,
  dissolveShoppingGroup,
  editShoppingEntry,
  hideDoneShoppingEntries,
  moveShoppingRows,
  readShoppingList,
  readShoppingLists,
  renameShoppingList,
  setShoppingDone,
  startNewShoppingList,
} from '@/db/shopping';
import { readKeptDeletions } from '@/db/shoppingUndo';
import { patchRecord, saveRecord } from '@/db/write';
import { ALL_LISTS, historyOf, remember } from '@/features/shopping/actions';
import { problemStore, showProblem } from '@/features/shopping/problem';

let list = '';
afterEach(() => [list, ALL_LISTS].forEach((s) => showProblem(s, null)));

async function open() {
  const db = new UserDb(`redo-${uuidv7()}`);
  list = await startNewShoppingList(db);
  await renameShoppingList(db, list, 'Markt');
  const { ids } = await addShoppingEntries(db, list, 'Milch\nBrot\nEier');
  const history = historyOf(db);
  return {
    db,
    ids: ids as [string, string, string],
    undo: (scope = list) => history.run(scope, history.last(scope)!),
    redo: (scope = list) => history.redo(scope, history.lastUndone(scope)!),
    history,
  };
}
/** What the list shows, with groups, ticks and names. */
const shown = async (db: UserDb) => {
  const { list: record, view } = (await readShoppingList(db, list))!;
  const of = (e: { item: { text: string }; doneAt: number | null }) =>
    e.item.text + (e.doneAt === null ? '' : ' ✓');
  return {
    name: record.name,
    ungrouped: view.ungrouped.map(of),
    groups: view.groups.map((g) => [g.group.name, ...g.entries.map(of)]),
    hidden: view.hidden.map(of),
  };
};
/** What a pull from another device leaves on this one: a newer version, nothing in the outbox. */
async function elsewhere(db: UserDb, table: SyncTable, id: string, fields: Record<string, unknown>) {
  const now = (await db.syncTable(table).get(id))!;
  await db.syncTable(table).put({ ...now, ...fields, updatedAt: now.updatedAt + 5 } as never);
}

describe('"Wiederholen"', () => {
  it('goes the whole way back and forth again, over the same records too', async () => {
    const { db, ids, undo, redo, history } = await open();
    const states = [await shown(db)];
    const step = async (label: string, write: Parameters<typeof remember>[3]) => {
      remember(db, list, label, write);
      states.push(await shown(db));
    };
    await step('Text', (await editShoppingEntry(db, ids[0], 'Vollmilch\nSahne')).undo);
    await step('Text 2', (await editShoppingEntry(db, ids[0], 'Hafermilch')).undo);
    await step('Haken', await setShoppingDone(db, [ids[1]], true));
    await step('Erledigt', await hideDoneShoppingEntries(db, list));
    const group = await createShoppingGroup(db, list, 'Kühlregal', [ids[0], ids[2]]);
    await step('Gruppe', group.undo);
    await step(
      'Reihenfolge',
      await moveShoppingRows(db, list, [`group:${group.id}`, ids[2], ids[0]], [ids[2]]),
    );
    await step('Aufgelöst', await dissolveShoppingGroup(db, group.id!));
    await step('Gelöscht', await deleteShoppingEntries(db, [ids[0], ids[1]]));
    await step('Name', await renameShoppingList(db, list, 'Samstag'));
    const steps = states.length - 1;
    for (let round = 0; round < 2; round++) {
      for (let i = steps - 1; i >= 0; i--) {
        await undo();
        expect(await shown(db), `back to ${i}`).toEqual(states[i]);
      }
      if (history.last(list)) throw new Error('something is left');
      for (let i = 1; i <= steps; i++) {
        await redo();
        expect(await shown(db), `on to ${i}`).toEqual(states[i]);
      }
      expect(history.lastUndone(list)).toBeNull();
    }
    expect(problemStore.get(list)).toBeNull();
  });

  it('writes through the outbox with a newer version', async () => {
    const { db, ids, undo, redo } = await open();
    remember(db, list, 'gelöscht', await deleteShoppingEntries(db, [ids[0]]));
    await undo();
    const before = (await db.shoppingItems.get(ids[0]))!;
    await db.outbox.clear();
    await redo();
    const after = (await db.shoppingItems.get(ids[0]))!;
    expect(after).toMatchObject({ deleted: true, text: 'Milch' });
    expect(after.updatedAt).toBeGreaterThan(before.updatedAt);
    expect((await db.outbox.toArray()).map((o) => o.id)).toEqual([ids[0]]);
  });

  it('leaves an entry another device changed meanwhile, with its photos, and says so; the others go', async () => {
    const { db, ids, undo, redo } = await open();
    for (const [i, itemId] of [ids[0], ids[1]].entries())
      await saveRecord(db, 'shoppingPhotos', { id: `p${i}`, itemId, photoId: 'x', position: 1 });
    remember(db, list, 'gelöscht', await deleteShoppingEntries(db, [ids[0], ids[1]]));
    await undo();
    await elsewhere(db, 'shoppingItems', ids[0], { text: 'Hafermilch' });
    await redo();
    expect((await shown(db)).ungrouped).toEqual(['Hafermilch', 'Eier']);
    expect((await db.shoppingPhotos.get('p0'))!.deleted).toBe(false);
    expect((await db.shoppingPhotos.get('p1'))!.deleted).toBe(true);
    expect(problemStore.get(list)).toBe('Eintrag inzwischen neu geändert');
    // And back again: only what it deleted.
    await undo();
    expect((await shown(db)).ungrouped).toEqual(['Hafermilch', 'Brot', 'Eier']);
  });

  it('taking back what was done once more leaves a newer change too', async () => {
    const { db, ids, undo, redo, history } = await open();
    remember(db, list, 'geändert', (await editShoppingEntry(db, ids[0], 'Vollmilch')).undo);
    await undo();
    await redo();
    await elsewhere(db, 'shoppingItems', ids[0], { text: 'Hafermilch' });
    await undo();
    expect((await shown(db)).ungrouped[0]).toBe('Hafermilch');
    expect(problemStore.get(list)).toBe('Eintrag inzwischen neu geändert');
    expect([history.last(list), history.lastUndone(list)]).toEqual([null, null]);
  });

  it('a deleted list goes once more, unless it was renamed elsewhere', async () => {
    const { db, undo, redo } = await open();
    remember(db, ALL_LISTS, 'gelöscht', await deleteShoppingLists(db, [list]));
    await undo(ALL_LISTS);
    expect(await readShoppingLists(db)).toHaveLength(1);
    await redo(ALL_LISTS);
    expect(await readShoppingLists(db)).toEqual([]);
    await undo(ALL_LISTS);
    await elsewhere(db, 'shoppingLists', list, { name: 'Samstag' });
    await redo(ALL_LISTS);
    expect(await readShoppingLists(db)).toHaveLength(1);
    expect(problemStore.get(ALL_LISTS)).toBe('Liste inzwischen neu geändert');
  });

  it('a deletion done once more outlives the app again', async () => {
    const { db, ids, undo, redo } = await open();
    remember(db, list, 'gelöscht', await deleteShoppingEntries(db, [ids[0]]));
    await undo();
    expect(await readKeptDeletions(db)).toEqual([]);
    await redo();
    await vi.waitFor(async () => expect(await readKeptDeletions(db)).toHaveLength(1));
    db.close();
    const again = new UserDb(db.name);
    const history = historyOf(again);
    await vi.waitFor(() => expect(history.last(list)).not.toBeNull());
    await history.run(list, history.last(list)!);
    expect((await shown(again)).ungrouped).toEqual(['Milch', 'Brot', 'Eier']);
    // From before the start as well.
    await history.redo(list, history.lastUndone(list)!);
    expect((await shown(again)).ungrouped).toEqual(['Brot', 'Eier']);
    await patchRecord(again, 'shoppingItems', ids[1], { text: 'Toast' });
    await history.run(list, history.last(list)!);
    expect((await shown(again)).ungrouped).toEqual(['Milch', 'Toast', 'Eier']);
    expect(await readKeptDeletions(again)).toEqual([]);
  });
});
