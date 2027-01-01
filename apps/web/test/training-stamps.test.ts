// @vitest-environment node
/** The stamps of the training plan on one device: its own id, what a write leaves, and the undo over them. */
import 'fake-indexeddb/auto';
import { shortId, trainingRowId, uuidv7, type SessionRow, type SetCell } from '@ft/shared';
import { expect, it, vi } from 'vitest';
import { createBackup } from '../src/db/backup';
import { changing, replaces, undoChange } from '../src/db/change';
import { UserDb } from '../src/db/dexie';
import { patchRecord, saveRecord } from '../src/db/write';

const ID = /^[a-z0-9]{8}$/;
const newDb = (name = `stamps-${uuidv7()}`) => new UserDb(name);
const cell = (l: string): SetCell => ({ l, r: '8', done: true, at: 1, open: null, auto: false });

async function withRow(db: UserDb) {
  const [sessionId, exerciseId] = [`ts:${shortId()}:2026-10-07:0`, shortId()];
  const id = trainingRowId(sessionId, exerciseId);
  await saveRecord(db, 'trainingRows', {
    ...{ id, sessionId, exerciseId, name: 'Rudern', position: 0, extra: false, target: null, added: null },
    ...{ skipped: false, by: null, sets: {}, seen: null, marks: null },
  });
  const read = async () => (await db.trainingRows.get(id)) as SessionRow;
  const set = async (key: string, l: string) =>
    patchRecord(db, 'trainingRows', id, { sets: { ...(await read()).sets, [key]: cell(l) } });
  return { id, read, set };
}

it('a device keeps its id across starts, in two tabs at once too, and out of the backup', async () => {
  const name = `stamps-${uuidv7()}`;
  const [one, two] = [newDb(name), newDb(name)];
  await Promise.all([one.open(), two.open()]);
  expect(one.device).toMatch(ID);
  expect(two.device).toBe(one.device);
  expect(JSON.stringify(await createBackup(one, 'test'))).not.toContain(one.device);
  one.close();
  const again = newDb(name);
  await again.open();
  expect(again.device).toBe(one.device);
  const other = newDb();
  await other.open();
  expect(other.device).not.toBe(one.device);
});

it('the app still opens when the id cannot be stored', async () => {
  const db = newDb();
  vi.spyOn(db.kv, 'get').mockRejectedValue(new Error('no storage'));
  vi.spyOn(db.kv, 'add').mockRejectedValue(new Error('no storage'));
  const { read } = await withRow(db);
  expect(Object.keys((await read()).seen!)).toEqual([db.device]);
  expect(db.device).toMatch(ID);
});

it('the very first write is stamped already, later ones mark what they changed', async () => {
  const db = newDb();
  const { read, set } = await withRow(db);
  const first = await read();
  expect(db.device).toMatch(ID);
  expect(first.seen).toEqual({ [db.device]: first.updatedAt });
  expect(Object.keys(first.marks!)).toEqual(['*']);
  await set('1', '60');
  const second = await read();
  expect(second.seen![db.device]).toBe(second.updatedAt);
  expect(Object.keys(second.marks!).sort()).toEqual(['*', 'set/1']);
  expect(second.marks!['*']).toBe(first.marks!['*']);
});

it('no other table is stamped', async () => {
  const db = newDb();
  const id = uuidv7();
  await saveRecord(db, 'trainingPlans', { id, name: 'Plan', units: [], cycle: [], purgedAt: null });
  await saveRecord(db, 'dayNotes', { id: 'n:2026-10-07', date: '2026-10-07', note: 'x', completedAt: null });
  for (const r of [await db.trainingPlans.get(id), await db.dayNotes.get('n:2026-10-07')]) {
    expect(r).not.toHaveProperty('seen');
    expect(r).not.toHaveProperty('marks');
  }
});

it('changes are taken back one after the other, and twice is once', async () => {
  const db = newDb();
  const { read, set } = await withRow(db);
  const change = (l: string) => changing(db, [db.trainingRows], () => set('1', l));
  const first = await change('60');
  const second = await change('65');
  expect(await undoChange(db, second)).toBe(true);
  expect((await read()).sets['1']?.l).toBe('60');
  expect(await undoChange(db, second)).toBe(true);
  expect(await undoChange(db, first)).toBe(true);
  expect((await read()).sets).toEqual({});
  // What the undo wrote is a write of its own: another device that knew the value must not bring it back.
  expect((await read()).marks!['set/1']).toMatch(new RegExp(`^${db.device}:`));
  expect(replaces(await changing(db, [db.trainingRows], () => set('1', '70')))).toBe(true);
  expect(replaces(await change('70'))).toBe(false);
});
