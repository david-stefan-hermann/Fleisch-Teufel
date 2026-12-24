// @vitest-environment node
/**
 * What a sync run does with the pictures of the device: it never reads one it does not send (they are far
 * bigger than everything else), and a request nobody answers does not hold up the rest.
 */
import { uuidv7, type Meal } from '@ft/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserDb } from '../src/db/dexie';
import { LOCAL_PHOTO_GRACE_MS, storePhoto } from '../src/db/photos';
import { addProgressPhoto } from '../src/db/progressPhotos';
import { LOCAL_FULL_KEEP_MS } from '../src/db/progressMedia';
import { saveRecord } from '../src/db/write';
import { SyncEngine } from '../src/sync/syncEngine';
import { withTimeLimit } from '../src/sync/timeLimit';

const DAY = 24 * 60 * 60 * 1000;
const SIZE = 1000;

/** Every byte of a picture that leaves the device database, whatever read it. */
let read = 0;
const undo: (() => void)[] = [];
const weigh = (v: unknown) => {
  const bytes = (v as { bytes?: unknown } | null | undefined)?.bytes;
  if (bytes instanceof ArrayBuffer) read += bytes.byteLength;
};
beforeEach(() => {
  read = 0;
  for (const proto of [IDBObjectStore.prototype, IDBIndex.prototype]) {
    for (const name of ['get', 'getAll', 'openCursor'] as const) {
      const before = proto[name] as (...a: unknown[]) => IDBRequest;
      (proto as unknown as Record<string, unknown>)[name] = function (this: unknown, ...a: unknown[]) {
        const request = before.apply(this, a);
        request.addEventListener('success', () => {
          const { result } = request as { result: unknown };
          // A cursor: what it stands on now.
          if (name === 'openCursor') weigh((result as IDBCursorWithValue | null)?.value);
          else [result].flat().forEach(weigh);
        });
        return request;
      };
      undo.push(() => ((proto as unknown as Record<string, unknown>)[name] = before));
    }
  }
});
afterEach(() => {
  for (const u of undo.splice(0)) u();
  vi.useRealTimers();
});

const taken = (n: number) => Response.json({ applied: n, stale: 0, rejected: [], serverTime: Date.now() });
const nothing = () =>
  Response.json({ changes: [], cursor: 0, hasMore: false, epoch: 'e', serverTime: Date.now() });
const never = () => new Promise<Response>(() => {});

type Answer = (path: string, init?: RequestInit) => Promise<Response> | Response | undefined;
function device(answer: Answer = () => undefined, timeLimitMs = 60) {
  const db = new UserDb(`pictures-${uuidv7()}`);
  const sent: string[] = [];
  const engine = new SyncEngine(db, {
    timeLimitMs,
    fetch: async (path, init) => {
      sent.push(path.replace(/\?.*/, ''));
      const own = await answer(path, init);
      if (own) return own;
      if (path === '/api/sync/push')
        return taken((JSON.parse(init!.body as string) as { records: unknown[] }).records.length);
      return path.startsWith('/api/sync/pull') ? nothing() : new Response(null, { status: 204 });
    },
  });
  return { db, engine, sent };
}
const note = (db: UserDb, text = 'x') =>
  saveRecord(db, 'dayNotes', { id: 'n:2026-10-01', date: '2026-10-01', note: text, completedAt: null });
const photo = (createdAt: number, uploaded: 0 | 1 = 1) => ({
  id: uuidv7(),
  bytes: new ArrayBuffer(SIZE),
  type: 'image/jpeg',
  uploaded,
  createdAt,
});
const progress = (db: UserDb) =>
  addProgressPhoto(db, {
    full: new ArrayBuffer(SIZE),
    thumb: new ArrayBuffer(SIZE),
    width: 30,
    height: 40,
    takenAt: '2026-12-03T10:30',
    takenAtSource: 'exif',
    dayStartHour: 5,
  });

describe('pictures on the device', () => {
  it('a change saved and synced reads none of them', async () => {
    const { db, engine } = device();
    await progress(db);
    await db.photos.bulkPut(Array.from({ length: 20 }, () => photo(Date.now() - 40 * DAY)));
    const [named] = await db.photos.toCollection().primaryKeys();
    await db.meals.put({ id: uuidv7(), photoId: named!, deleted: true, updatedAt: 1 } as Meal);
    // The measure sees every way of reading.
    await db.photos.toArray();
    await db.photos.get(named!);
    await db.photos.filter(() => true).first();
    expect(read).toBe(22 * SIZE);
    await db.photos.bulkPut(Array.from({ length: 20 }, () => photo(Date.now())));
    await engine.sync();
    expect(await db.progressMedia.where('uploaded').equals(1).count()).toBe(2);
    for (const text of ['a', 'b']) {
      read = 0;
      await note(db, text);
      await engine.sync();
      expect(read).toBe(0);
    }
  });

  it('are looked through once a day; what nobody names goes, what waits stays', async () => {
    const { db, engine } = device((p) =>
      p.startsWith('/api/photos/') ? new Response(null, { status: 503 }) : undefined,
    );
    await engine.sync();
    const old = Date.now() - LOCAL_PHOTO_GRACE_MS - 1000;
    const [gone, young, waiting] = [photo(old), photo(Date.now()), photo(old, 0)];
    await db.photos.bulkPut([gone, young]);
    await engine.sync();
    expect(await db.photos.count()).toBe(2);

    const tomorrow = Date.now() + DAY;
    vi.useFakeTimers({ toFake: ['Date'], now: tomorrow });
    await engine.sync();
    expect(await db.photos.toCollection().primaryKeys()).toEqual([young.id]);

    // One that could not be uploaded for a month is still there, and still tried.
    await db.photos.put(waiting);
    vi.setSystemTime(tomorrow + 2 * DAY);
    await expect(engine.sync()).rejects.toThrow('503');
    expect(await db.photos.get(waiting.id)).toMatchObject({ uploaded: 0 });
    // A clock set back does not put the next look off.
    await db.photos.bulkPut([gone, { ...waiting, uploaded: 1 }]);
    vi.setSystemTime(tomorrow - 60_000);
    await engine.sync();
    expect(await db.photos.toCollection().primaryKeys()).toEqual([young.id]);
  });

  it('a progress photo removed for good goes with the next run, a big one after two weeks', async () => {
    const { db, engine } = device();
    const [kept, purged] = [await progress(db), await progress(db)];
    await engine.sync();
    await db.progressPhotos.update(purged, { deleted: true, purgedAt: 5 });
    await engine.sync();
    expect(await db.progressMedia.where('photoId').equals(purged).count()).toBe(0);
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + LOCAL_FULL_KEEP_MS + 1000 });
    await engine.sync();
    const left = await db.progressMedia.where('photoId').equals(kept).toArray();
    expect(Object.fromEntries(left.map((m) => [m.role, !!m.bytes]))).toEqual({ full: false, thumb: true });
  });
});

describe('a request nobody answers', () => {
  it('ends the run, and the next one sends the change', async () => {
    let dead = true;
    const { db, engine, sent } = device(() => (dead ? never() : undefined));
    await note(db);
    await expect(engine.sync()).rejects.toMatchObject({ name: 'TimeoutError' });
    expect(engine.getState().status).toBe('offline');
    expect(await db.outbox.count()).toBe(1);
    dead = false;
    await engine.sync();
    expect(await db.outbox.count()).toBe(0);
    expect(sent.filter((p) => p === '/api/sync/push')).toHaveLength(2);
  });

  it('for a photo holds up neither the records nor, next time, the other photos', async () => {
    const { db, engine, sent } = device((p) => (p.endsWith(stuck) ? never() : undefined));
    const jpeg = new Blob([new Uint8Array(10)], { type: 'image/jpeg' });
    const stuck = await storePhoto(db, jpeg);
    const next = await storePhoto(db, jpeg);
    await note(db);
    await expect(engine.sync()).rejects.toMatchObject({ name: 'TimeoutError' });
    expect(sent).toEqual([`/api/photos/${stuck}`, '/api/sync/push', '/api/sync/pull']);
    expect(await db.outbox.count()).toBe(0);
    await expect(engine.sync()).rejects.toMatchObject({ name: 'TimeoutError' });
    expect((await db.photos.get(next))!.uploaded).toBe(1);
    // Never given up: it stays waiting.
    expect(await db.photos.get(stuck)).toMatchObject({ uploaded: 0 });
  });
});

describe('withTimeLimit', () => {
  const slowly = (parts: number, pause: number) =>
    new Response(
      new ReadableStream({
        async start(c) {
          for (let i = 0; i < parts; i++) {
            await new Promise((r) => setTimeout(r, pause));
            c.enqueue(new TextEncoder().encode(String(i)));
          }
          if (parts > 0) c.close();
        },
      }),
      { status: 207, headers: { 'x-a': 'b' } },
    );

  it('lets an answer that keeps coming take longer than the limit', async () => {
    const res = await withTimeLimit(() => Promise.resolve(slowly(8, 40)), 200)('/x');
    expect([res.status, res.headers.get('x-a'), await res.text()]).toEqual([207, 'b', '01234567']);
  });

  it('ends one that stops in the middle, and aborts the request', async () => {
    let signal: AbortSignal | null | undefined;
    const fetching = withTimeLimit((_, init) => {
      signal = init?.signal;
      return Promise.resolve(slowly(0, 0));
    }, 30)('/x');
    await expect(fetching).rejects.toMatchObject({ name: 'TimeoutError' });
    expect(signal?.aborted).toBe(true);
  });

  it('gives a big picture the time its size takes', async () => {
    const answer = () => new Promise<Response>((r) => setTimeout(() => r(new Response(null)), 120));
    const body = new ArrayBuffer(16 * 1024);
    expect((await withTimeLimit(answer, 30)('/x', { body })).ok).toBe(true);
    await expect(withTimeLimit(answer, 30)('/x', { body: '{}' })).rejects.toThrow();
  });
});
