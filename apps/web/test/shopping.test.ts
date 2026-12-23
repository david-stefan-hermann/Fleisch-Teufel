/** Shopping lists on one device (`db/shopping.ts`); two devices are in `apps/api/test/device-sync.test.ts`. */
import {
  shoppingCheckId,
  shoppingGroupKey,
  uuidv7,
  type ShoppingEntry,
  type ShoppingListView,
} from '@ft/shared';
import Dexie from 'dexie';
import { describe, expect, it } from 'vitest';
import { UserDb } from '@/db/dexie';
import { createBackup, parseBackup, restoreBackup } from '@/db/backup';
import { addDraftPhotos, readDraftPhotos } from '@/db/draftPhotos';
import { localOnlyData } from '@/db/localOnly';
import { LOCAL_PHOTO_GRACE_MS, pruneLocalPhotos } from '@/db/photos';
import {
  addShoppingEntries,
  applyShoppingSort,
  createShoppingGroup,
  deleteDoneShoppingEntries,
  deleteShoppingEntries,
  deleteShoppingLists,
  deleteShoppingPhotos,
  dissolveShoppingGroup,
  editShoppingEntry,
  hideDoneShoppingEntries,
  leaveShoppingList,
  moveShoppingLists,
  moveShoppingPhotos,
  moveShoppingRows,
  pruneShoppingDrafts,
  readShoppingCounts,
  readShoppingDraft,
  readShoppingList,
  readShoppingLists,
  renameShoppingGroup,
  renameShoppingList,
  sendShoppingDraft,
  setShoppingDone,
  shoppingDraftPhotosKey,
  startNewShoppingList,
  writeShoppingDraftText,
} from '@/db/shopping';
import { purgeRecords, purgeTrash, trashCount, trashedShoppingLists } from '@/db/trash';
import { runUndo } from '@/db/undo';
import { restoreRecord } from '@/db/write';

const open = () => new UserDb(`shop-${uuidv7()}`);
const jpeg = (n: number) => new Blob([new Uint8Array([0xff, 0xd8, 0xff, n])], { type: 'image/jpeg' });

async function listWith(db: UserDb, text: string, name = 'Wochenmarkt') {
  const id = await startNewShoppingList(db);
  await renameShoppingList(db, id, name);
  const { ids } = await addShoppingEntries(db, id, text);
  return { id, ids };
}
const view = async (db: UserDb, id: string): Promise<ShoppingListView> =>
  (await readShoppingList(db, id))!.view;
/** The list as text: `['Milch', 'Obst: Apfel, ✓ Birne', 'Erledigt: Brot']`. */
async function shown(db: UserDb, id: string): Promise<string[]> {
  const v = await view(db, id);
  const mark = (e: ShoppingEntry) => `${e.doneAt === null ? '' : '✓ '}${e.item.text}`;
  return [
    ...v.ungrouped.map(mark),
    ...v.groups.map((g) => `${g.group.name}: ${g.entries.map(mark).join(', ')}`),
    ...(v.hidden.length ? [`Erledigt: ${v.hidden.map((e) => e.item.text).join(', ')}`] : []),
  ];
}

describe('a new list', () => {
  it('is only a draft until its first entry, and leaves nothing behind without one', async () => {
    const db = open();
    const id = await startNewShoppingList(db);
    expect(await readShoppingList(db, id)).toBeNull();
    expect(await readShoppingDraft(db, id)).toEqual({ text: '', isNew: true });
    await writeShoppingDraftText(db, id, 'Mil');
    await addDraftPhotos(db, shoppingDraftPhotosKey(id), [jpeg(1)]);
    expect((await localOnlyData(db)).drafts).toBe(1);
    await leaveShoppingList(db, id);
    expect(await db.kv.count()).toBe(0);
    expect(await db.outbox.count()).toBe(0);

    const kept = await startNewShoppingList(db);
    expect((await sendShoppingDraft(db, kept, ' \n ')).ids).toEqual([]);
    await sendShoppingDraft(db, kept, 'Milch\nEier');
    expect(await readShoppingDraft(db, kept)).toBeNull();
    await writeShoppingDraftText(db, kept, 'Bro');
    await leaveShoppingList(db, kept);
    expect(await readShoppingDraft(db, kept)).toEqual({ text: 'Bro', isNew: false });
    await writeShoppingDraftText(db, kept, '');
    expect(await db.kv.count()).toBe(0);
    expect(await shown(db, kept)).toEqual(['Milch', 'Eier']);
    expect((await readShoppingLists(db)).map((l) => l.name)).toEqual(['']);
  });

  it('gets its record with its name and keeps what waits in the field', async () => {
    const db = open();
    const id = await startNewShoppingList(db);
    await writeShoppingDraftText(db, id, 'Mil');
    await renameShoppingList(db, id, ' Markt ');
    expect((await readShoppingList(db, id))!.list.name).toBe('Markt');
    expect(await readShoppingDraft(db, id)).toEqual({ text: 'Mil', isNew: false });
    expect(await renameShoppingList(db, id, '  ')).toEqual([]);
    await runUndo(db, await renameShoppingList(db, id, 'Baumarkt'));
    expect((await readShoppingList(db, id))!.list.name).toBe('Markt');
  });

  it('writes nothing for a list nobody knows', async () => {
    const db = open();
    expect((await addShoppingEntries(db, uuidv7(), 'Milch')).ids).toEqual([]);
    expect(await db.outbox.count()).toBe(0);
  });
});

describe('entries', () => {
  it('ticks with a record of its own, takes it back into the group, deletes the ticked ones with undo', async () => {
    const db = open();
    const { id, ids } = await listWith(db, 'Milch\nApfel\nBirne');
    await createShoppingGroup(db, id, 'Obst', [ids[2]!, ids[1]!]);
    expect(await shown(db, id)).toEqual(['Milch', 'Obst: Apfel, Birne']);
    const before = await db.shoppingItems.get(ids[1]!);
    await setShoppingDone(db, [ids[1]!], true);
    const check = await db.shoppingChecks.get(shoppingCheckId(ids[1]!));
    await setShoppingDone(db, [ids[1]!], true);
    expect(await db.shoppingChecks.get(shoppingCheckId(ids[1]!))).toEqual(check);
    expect(await db.shoppingItems.get(ids[1]!)).toEqual(before);
    expect(await shown(db, id)).toEqual(['Milch', 'Obst: ✓ Apfel, Birne']);
    expect((await readShoppingCounts(db)).get(id)).toEqual({ open: 2, done: 1 });
    await setShoppingDone(db, [ids[1]!], false);
    expect(await shown(db, id)).toEqual(['Milch', 'Obst: Apfel, Birne']);
    expect(await db.shoppingChecks.get(shoppingCheckId(ids[1]!))).toMatchObject({
      doneAt: null,
      deleted: false,
    });
    await setShoppingDone(db, [ids[1]!], true);
    const undo = await deleteDoneShoppingEntries(db, id);
    expect(await shown(db, id)).toEqual(['Milch', 'Obst: Birne']);
    await runUndo(db, undo);
    expect(await shown(db, id)).toEqual(['Milch', 'Obst: ✓ Apfel, Birne']);
  });

  it('puts the ticked ones away when asked, one ticked later stays; taken back each stands in its place', async () => {
    const db = open();
    const { id, ids } = await listWith(db, 'a\nb\nc\nd');
    const [a, b, c, d] = ids as [string, string, string, string];
    expect(await hideDoneShoppingEntries(db, id)).toEqual([]);
    await createShoppingGroup(db, id, 'Obst', [b, c]);
    await setShoppingDone(db, [a, b], true);
    const items = await db.shoppingItems.toArray();
    const undo = await hideDoneShoppingEntries(db, id);
    expect(await shown(db, id)).toEqual(['d', 'Obst: c', expect.stringMatching(/^Erledigt: (a, b|b, a)$/)]);
    expect(await db.shoppingItems.toArray()).toEqual(items);
    await runUndo(db, undo);
    expect(await shown(db, id)).toEqual(['✓ a', 'd', 'Obst: ✓ b, c']);

    await hideDoneShoppingEntries(db, id);
    await setShoppingDone(db, [c], true);
    expect((await shown(db, id)).slice(0, 2)).toEqual(['d', 'Obst: ✓ c']);
    // Taken back and ticked again it is ticked anew: it stays where it is.
    await setShoppingDone(db, [b], false);
    expect(await shown(db, id)).toEqual(['d', 'Obst: b, ✓ c', 'Erledigt: a']);
    await setShoppingDone(db, [b], true);
    expect(await shown(db, id)).toEqual(['d', 'Obst: ✓ b, ✓ c', 'Erledigt: a']);
    // Deleting takes both kinds, undo brings each back where it stood.
    const gone = await deleteDoneShoppingEntries(db, id);
    expect(await shown(db, id)).toEqual(['d']);
    await runUndo(db, gone);
    expect(await shown(db, id)).toEqual(['d', 'Obst: ✓ b, ✓ c', 'Erledigt: a']);
    // Moving something past it changes nothing about a ticked row; it can be moved itself.
    await moveShoppingRows(db, id, [c, d], [c]);
    expect(await shown(db, id)).toEqual(['✓ c', 'd', 'Obst: ✓ b', 'Erledigt: a']);
  });

  it('ticks several at once with one undo, which also puts them away again', async () => {
    const db = open();
    const { id, ids } = await listWith(db, 'a\nb\nc');
    await setShoppingDone(db, [ids[0]!], true);
    await hideDoneShoppingEntries(db, id);
    const undo = await setShoppingDone(db, ids, true);
    expect(undo).toHaveLength(2);
    expect(await shown(db, id)).toEqual(['✓ b', '✓ c', 'Erledigt: a']);
    await runUndo(db, undo);
    expect(await shown(db, id)).toEqual(['b', 'c', 'Erledigt: a']);
    await runUndo(db, await setShoppingDone(db, [ids[0]!], false));
    expect(await shown(db, id)).toEqual(['b', 'c', 'Erledigt: a']);
  });

  it('a tick from a clock that is ahead is put away as well', async () => {
    const db = open();
    const { id, ids } = await listWith(db, 'a');
    db.clockOffset = 60_000;
    await setShoppingDone(db, ids, true);
    db.clockOffset = 0;
    await hideDoneShoppingEntries(db, id);
    expect(await shown(db, id)).toEqual(['Erledigt: a']);
  });

  it('edits a text; a blank one and the same one change nothing', async () => {
    const db = open();
    const { id, ids } = await listWith(db, 'Milch');
    expect(await editShoppingEntry(db, ids[0]!, ' \n')).toEqual({ ids: [], undo: [] });
    expect(await editShoppingEntry(db, ids[0]!, 'Milch \n')).toEqual({ ids: [], undo: [] });
    const { undo } = await editShoppingEntry(db, ids[0]!, '\nMilch 3,5 %');
    expect(await shown(db, id)).toEqual(['Milch 3,5 %']);
    await runUndo(db, undo);
    expect(await shown(db, id)).toEqual(['Milch']);
  });

  it('every further line of a change is an entry right behind it, in its group, with one undo', async () => {
    const db = open();
    const { id, ids } = await listWith(db, 'a\nb\nc\nd');
    const [a, b, c] = ids as [string, string, string];
    const before = await db.shoppingItems.get(a);
    const first = await editShoppingEntry(db, a, 'A\n\n a1 \na2');
    expect(first.ids).toHaveLength(2);
    expect(await shown(db, id)).toEqual(['A', 'a1', 'a2', 'b', 'c', 'd']);
    expect((await db.shoppingItems.get(a))!.position).toBe(before!.position);
    await runUndo(db, first.undo);
    expect(await shown(db, id)).toEqual(['a', 'b', 'c', 'd']);

    await createShoppingGroup(db, id, 'Obst', [b, c]);
    // The text stays, only lines come: the entry itself is not written.
    await db.outbox.clear();
    const more = await editShoppingEntry(db, b, 'b\nb1');
    expect((await db.outbox.toArray()).map((o) => o.id)).toEqual(more.ids);
    expect(await shown(db, id)).toEqual(['a', 'd', 'Obst: b, b1, c']);
    // A ticked one keeps its tick, its new neighbour is open.
    await setShoppingDone(db, [c], true);
    await editShoppingEntry(db, c, 'c\nc1');
    expect(await shown(db, id)).toEqual(['a', 'd', 'Obst: b, b1, ✓ c, c1']);
  });

  it('keeps fields of a newer app version when it is edited, moved and ticked', async () => {
    const db = open();
    const { id, ids } = await listWith(db, 'Milch\nEier');
    await db.shoppingItems.update(ids[0]!, { aisle: 7 } as never);
    await editShoppingEntry(db, ids[0]!, 'Hafermilch');
    await moveShoppingRows(db, id, [ids[1]!, ids[0]!], [ids[0]!]);
    expect(await db.shoppingItems.get(ids[0]!)).toMatchObject({ text: 'Hafermilch', aisle: 7 });
  });

  it('writes only the moved row, with undo', async () => {
    const db = open();
    const { id, ids } = await listWith(db, 'a\nb\nc');
    const [a, b, c] = ids as [string, string, string];
    await db.outbox.clear();
    const undo = await moveShoppingRows(db, id, [c, a, b], [c]);
    expect(await shown(db, id)).toEqual(['c', 'a', 'b']);
    expect((await db.outbox.toArray()).map((o) => o.id)).toEqual([c]);
    await runUndo(db, undo);
    expect(await shown(db, id)).toEqual(['a', 'b', 'c']);
  });
});

describe('groups', () => {
  it('makes, renames, fills, moves and dissolves a group, each with undo', async () => {
    const db = open();
    const { id, ids } = await listWith(db, 'a\nb\nc\nd');
    const [a, b, c, d] = ids as [string, string, string, string];
    expect(await createShoppingGroup(db, id, '  ', [a])).toEqual({ id: null, undo: [] });
    const one = await createShoppingGroup(db, id, 'Eins', [a, b]);
    const two = await createShoppingGroup(db, id, 'Zwei', [c]);
    await setShoppingDone(db, [b], true);
    expect(await shown(db, id)).toEqual(['d', 'Eins: a, ✓ b', 'Zwei: c']);
    await runUndo(db, two.undo);
    expect(await shown(db, id)).toEqual(['c', 'd', 'Eins: a, ✓ b']);

    const three = await createShoppingGroup(db, id, 'Drei', [c]);
    await renameShoppingGroup(db, three.id!, 'III');
    await moveShoppingRows(db, id, [shoppingGroupKey(three.id!), c, d], [d]);
    expect(await shown(db, id)).toEqual(['Eins: a, ✓ b', 'III: c, d']);
    const [k1, k3] = [shoppingGroupKey(one.id!), shoppingGroupKey(three.id!)];
    const heads = await moveShoppingRows(db, id, [k3, c, d, k1, a, b], [k3]);
    expect(await shown(db, id)).toEqual(['III: c, d', 'Eins: a, ✓ b']);
    await runUndo(db, heads);

    const undo = await dissolveShoppingGroup(db, one.id!);
    await setShoppingDone(db, [b], false);
    expect(await shown(db, id)).toEqual(['a', 'b', 'III: c, d']);
    await runUndo(db, undo);
    expect(await shown(db, id)).toEqual(['Eins: a, b', 'III: c, d']);
    await dissolveShoppingGroup(db, one.id!);
  });

  it('applies the answer of the AI in one step and takes it back in one', async () => {
    const db = open();
    const { id, ids } = await listWith(db, 'Milch\nApfel\nQuark\nBirne');
    const [milk, apple, quark, pear] = ids as [string, string, string, string];
    const sent = new Map((await db.shoppingItems.toArray()).map((i) => [i.id, i.updatedAt]));
    await editShoppingEntry(db, pear, 'Birnen');
    const r = await applyShoppingSort(
      db,
      id,
      [
        { existing: null, newName: 'Obst', items: [apple, pear] },
        { existing: null, newName: 'Kühlregal', items: [quark, milk] },
      ],
      sent,
    );
    expect(r.sorted).toBe(3);
    expect(await shown(db, id)).toEqual(['Birnen', 'Obst: Apfel', 'Kühlregal: Quark, Milch']);
    await runUndo(db, r.undo);
    expect(await shown(db, id)).toEqual(['Milch', 'Apfel', 'Quark', 'Birnen']);
  });
});

describe('photos', () => {
  it('sends the waiting photos with the first line, or as "Fotos" without a text', async () => {
    const db = open();
    const { id } = await listWith(db, 'Milch');
    const key = shoppingDraftPhotosKey(id);
    await addDraftPhotos(db, key, [jpeg(1), jpeg(2)]);
    const added = await sendShoppingDraft(db, id, 'Brot\nKäse');
    expect(await readDraftPhotos(db, key)).toEqual([]);
    const v = await view(db, id);
    expect(v.ungrouped.map((e) => [e.item.text, e.photos.length])).toEqual([
      ['Milch', 0],
      ['Brot', 2],
      ['Käse', 0],
    ]);
    // Shown at once without a connection, waiting for the upload.
    const first = await db.photos.get(v.ungrouped[1]!.photos[0]!.photoId);
    expect(first).toMatchObject({ uploaded: 0, type: 'image/jpeg' });
    expect(new Uint8Array(first!.bytes!)[3]).toBe(1);
    await runUndo(db, added.undo);
    expect(await shown(db, id)).toEqual(['Milch']);

    await addDraftPhotos(db, key, [jpeg(3)]);
    await sendShoppingDraft(db, id, '');
    expect(await shown(db, id)).toEqual(['Milch', 'Fotos']);
    const auto = (await view(db, id)).ungrouped[1]!;
    const undo = await deleteShoppingPhotos(db, [auto.photos[0]!.id]);
    expect(await shown(db, id)).toEqual(['Milch']);
    expect((await db.shoppingItems.get(auto.item.id))!.deleted).toBe(false);
    await runUndo(db, undo);
    await editShoppingEntry(db, auto.item.id, 'Regal');
    await deleteShoppingPhotos(db, [auto.photos[0]!.id]);
    expect(await shown(db, id)).toEqual(['Milch', 'Regal']);
  });

  it('moves photos to another entry and deletes them with their entry', async () => {
    const db = open();
    const { id } = await listWith(db, 'Milch');
    await addDraftPhotos(db, shoppingDraftPhotosKey(id), [jpeg(1), jpeg(2)]);
    await sendShoppingDraft(db, id, 'Brot');
    const [milk, bread] = (await view(db, id)).ungrouped as [any, any];
    const undoMove = await moveShoppingPhotos(db, [bread.photos[0].id], milk.item.id);
    expect((await view(db, id)).ungrouped.map((e) => e.photos.length)).toEqual([1, 1]);
    await runUndo(db, undoMove);
    expect((await view(db, id)).ungrouped[1]!.photos).toMatchObject(
      bread.photos.map((p: { id: string }) => ({ id: p.id })),
    );
    const undo = await deleteShoppingEntries(db, [bread.item.id]);
    expect(await db.shoppingPhotos.filter((p) => !p.deleted).count()).toBe(0);
    await runUndo(db, undo);
    expect((await view(db, id)).ungrouped[1]!.photos).toHaveLength(2);
  });

  it('prunes a picture on the device only 30 days after its record was deleted', async () => {
    const db = open();
    const { id } = await listWith(db, 'Milch');
    const now = Date.now();
    await addDraftPhotos(db, shoppingDraftPhotosKey(id), [jpeg(1), jpeg(2), jpeg(3)]);
    await sendShoppingDraft(db, id, '');
    const old = now - LOCAL_PHOTO_GRACE_MS - 1000;
    await db.photos.toCollection().modify({ uploaded: 1, createdAt: old });
    const [living, fresh, gone] = (await view(db, id)).ungrouped[1]!.photos;
    await deleteShoppingPhotos(db, [fresh!.id, gone!.id]);
    await db.shoppingPhotos.update(gone!.id, { updatedAt: old });
    // Also a list in the trash keeps its pictures.
    await deleteShoppingLists(db, [id]);
    expect(await pruneLocalPhotos(db, now)).toBe(1);
    expect((await db.photos.toCollection().primaryKeys()).sort()).toEqual(
      [living!.photoId, fresh!.photoId].sort(),
    );
  });
});

describe('lists and the trash', () => {
  it('orders, deletes and brings back lists; what is in them is never touched', async () => {
    const db = open();
    const a = await listWith(db, 'a', 'A');
    const b = await listWith(db, 'b\nc', 'B');
    const c = await listWith(db, 'd', 'C');
    const names = async () => (await readShoppingLists(db)).map((l) => l.name);
    await runUndo(db, await moveShoppingLists(db, [c.id, a.id, b.id], [c.id]));
    expect(await names()).toEqual(['A', 'B', 'C']);
    await moveShoppingLists(db, [c.id, a.id, b.id], [c.id]);
    expect(await names()).toEqual(['C', 'A', 'B']);
    await db.outbox.clear();
    await deleteShoppingLists(db, [b.id]);
    expect((await db.outbox.toArray()).map((o) => o.table)).toEqual(['shoppingLists']);
    expect(await names()).toEqual(['C', 'A']);
    expect((await trashedShoppingLists(db)).map((l) => l.name)).toEqual(['B']);
    expect((await readShoppingCounts(db)).get(b.id)).toEqual({ open: 2, done: 0 });
    expect(await trashCount(db)).toBe(1);
    // Single entries are never in the trash.
    await deleteShoppingEntries(db, a.ids);
    expect(await trashCount(db)).toBe(1);
    await restoreRecord(db, 'shoppingLists', b.id);
    expect(await names()).toEqual(['C', 'A', 'B']);
    expect(await shown(db, b.id)).toEqual(['b', 'c']);
  });

  it('purging a list deletes everything in it, and only in it', async () => {
    const db = open();
    const gone = await listWith(db, 'a\nb', 'Weg');
    const kept = await listWith(db, 'c', 'Bleibt');
    for (const id of [gone.id, kept.id]) {
      await createShoppingGroup(db, id, 'Gruppe', []);
      await addDraftPhotos(db, shoppingDraftPhotosKey(id), [jpeg(1)]);
      await sendShoppingDraft(db, id, '');
    }
    expect(await purgeRecords(db, [{ table: 'shoppingLists', id: gone.id }])).toBe(0);
    await deleteShoppingLists(db, [gone.id]);
    expect(await purgeTrash(db)).toBe(1);
    expect(await trashCount(db)).toBe(0);
    expect(await db.shoppingItems.filter((i) => !i.deleted).toArray()).toMatchObject([
      { listId: kept.id },
      { listId: kept.id },
    ]);
    expect(await db.shoppingGroups.filter((g) => !g.deleted).toArray()).toMatchObject([{ listId: kept.id }]);
    expect(await db.shoppingPhotos.filter((p) => !p.deleted).count()).toBe(1);
    expect(await db.shoppingPhotos.count()).toBe(2);
  });
});

/** The stores of the app version before the shopping lists (Dexie v9), as an installed app has them. */
const V9 = {
  settings: 'id',
  goals: 'id, validFrom',
  customFoods: 'id, barcode',
  foodPortions: 'id, foodId',
  meals: 'id, name',
  foodEntries: 'id, date, [date+meal], foodId, loggedAt',
  exerciseTypes: 'id',
  exerciseEntries: 'id, date',
  weightEntries: 'id, date',
  dayNotes: 'id, date',
  outbox: 'key, table',
  foodCache: 'id, sourceId, lastUsedAt',
  aiQueue: '++localId, createdAt',
  kv: 'key',
  exerciseTemplates: 'id, name',
  photos: 'id, uploaded',
  aiImages: 'localId',
  aiPhotos: '++id, localId',
  assistantTurns: '++localId, createdAt, status',
  assistantSkins: 'id',
  diaryMeals: 'id, date',
  progressPhotos: 'id, date',
  progressMedia: 'id, uploaded, photoId',
  pins: 'id, kind',
};

describe('the upgrade from the version before (Dexie v9)', () => {
  it('keeps every record of every table, and an older version still opens the database afterwards', async () => {
    const name = `upgrade-${uuidv7()}`;
    const old = new Dexie(name);
    old.version(9).stores(V9);
    const before: Record<string, unknown[]> = {};
    for (const [table, schema] of Object.entries(V9)) {
      const key = schema.split(',')[0]!.replace('++', '');
      for (const n of [1, 2]) {
        await old.table(table).put({
          [key]: schema.startsWith('++') || table === 'aiImages' ? n : `${table}-${n}`,
          date: '2026-12-01',
          meal: n,
          deleted: n === 2,
          updatedAt: n,
          bytes: new Uint8Array([n]).buffer,
        });
      }
      before[table] = await old.table(table).toArray();
    }
    old.close();

    const db = new UserDb(name);
    await db.open();
    expect(db.verno).toBe(10);
    for (const table of Object.keys(V9))
      expect(await db.table(table).toArray(), table).toEqual(before[table]);
    // Nothing is queued by the upgrade itself, and the new tables work at once.
    expect(await db.outbox.count()).toBe(2);
    const { id } = await listWith(db, 'Milch');
    expect(await shown(db, id)).toEqual(['Milch']);
    db.close();

    // Back to the previous image: its app opens the database and finds its data.
    const back = new Dexie(name);
    back.version(9).stores(V9);
    await back.open();
    expect(await back.table('meals').toArray()).toEqual(before.meals);
    back.close();
    const again = new UserDb(name);
    expect(await shown(again, id)).toEqual(['Milch']);
    await again.delete();
  });
});

describe('drafts of lists that are gone', () => {
  const DAY = 24 * 60 * 60 * 1000;
  const keys = async (db: UserDb) =>
    (await db.kv.toCollection().primaryKeys()).filter((k) => /^shopping/.test(k));

  it('a new list the app was ended on goes after a week, what waits for a living one stays', async () => {
    const db = open();
    const lost = await startNewShoppingList(db);
    await writeShoppingDraftText(db, lost, 'halb');
    await addDraftPhotos(db, shoppingDraftPhotosKey(lost), [jpeg(1)]);
    const { id } = await listWith(db, 'Milch');
    await writeShoppingDraftText(db, id, 'Brot');
    await pruneShoppingDrafts(db, Date.now() + 6 * DAY);
    expect(await keys(db)).toHaveLength(3);
    await pruneShoppingDrafts(db, Date.now() + 8 * DAY);
    expect(await keys(db)).toEqual([`shoppingDraft:${id}`]);
  });

  it('a list in the trash keeps its draft, one removed for good does not', async () => {
    const db = open();
    const { id } = await listWith(db, 'Milch');
    await writeShoppingDraftText(db, id, 'Brot');
    await addDraftPhotos(db, shoppingDraftPhotosKey(id), [jpeg(1)]);
    await deleteShoppingLists(db, [id]);
    await pruneShoppingDrafts(db);
    expect(await keys(db)).toHaveLength(2);
    await purgeTrash(db);
    await pruneShoppingDrafts(db);
    expect(await keys(db)).toEqual([]);
    expect((await localOnlyData(db)).drafts).toBe(0);
  });
});

it('a JSON backup brings a list back with its groups, ticks and order', async () => {
  const db = open();
  const { id, ids } = await listWith(db, 'Milch\nBrot\nEier');
  await createShoppingGroup(db, id, 'Kühlregal', [ids[0]!, ids[2]!]);
  await setShoppingDone(db, [ids[1]!], true);
  await hideDoneShoppingEntries(db, id);
  await setShoppingDone(db, [ids[2]!], true);
  const before = await shown(db, id);
  const fresh = open();
  const result = await restoreBackup(fresh, parseBackup(JSON.stringify(await createBackup(db, 'test'))));
  expect(result.invalid).toEqual({});
  expect(await shown(fresh, id)).toEqual(before);
  // Newer changes win over a backup that comes back.
  await deleteShoppingEntries(fresh, [ids[0]!]);
  await restoreBackup(fresh, await createBackup(db, 'test'));
  expect(await shown(fresh, id)).toEqual(['Kühlregal: ✓ Eier', 'Erledigt: Brot']);
});
