import { MAX_PROGRESS_BYTES, uuidv7 } from '@ft/shared';
import { crc32 } from 'node:zlib';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cleanupProgressMedia, PHOTO_GRACE_MS } from '../src/maintenance.js';
import { uniqueName } from '../src/routes/progressMedia.js';
import { dosDateTime } from '../src/zip.js';
import { createTestContext, registeredClient, TestClient, type TestCtx } from './helpers.js';

let ctx: TestCtx;
let alice: TestClient;
let bob: TestClient;
beforeAll(async () => {
  ctx = await createTestContext({ env: { ALLOW_REGISTRATION: 'true', MEDIA_QUOTA_MB: '5' } });
  alice = await registeredClient(ctx, 'progress-alice@example.com');
  bob = await registeredClient(ctx, 'progress-bob@example.com');
});
afterAll(() => ctx.close());

const jpeg = (size = 2048, seed = 1): Uint8Array<ArrayBuffer> => {
  const b = new Uint8Array(size);
  b.set([0xff, 0xd8, 0xff, 0xe0]);
  for (let i = 4; i < size; i++) b[i] = (i * seed) % 251;
  return b;
};
const png = () => {
  const b = new Uint8Array(64);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return b;
};
const put = (c: TestClient, id: string, body: Uint8Array<ArrayBuffer>) =>
  ctx.app.request(`/api/progress-media/${id}`, {
    method: 'PUT',
    headers: { cookie: c.cookie!, 'content-type': 'image/jpeg' },
    body,
  });
const get = (c: TestClient | null, id: string, method = 'GET') =>
  ctx.app.request(`/api/progress-media/${id}`, { method, headers: c ? { cookie: c.cookie! } : {} });

const photoRecord = (id: string, mediaId: string, thumbId: string, extra: Record<string, unknown> = {}) => ({
  id,
  updatedAt: 1000,
  deleted: false,
  takenAt: '2026-12-03T07:05',
  date: '2026-12-03',
  takenAtSource: 'exif',
  pose: 'Rücken',
  mediaId,
  thumbId,
  width: 1920,
  height: 2560,
  bytes: 2048,
  purgedAt: null,
  ...extra,
});
const pushPhotos = async (c: TestClient, records: Record<string, unknown>[]) => {
  const r = await c.post('/api/sync/push', {
    records: records.map((data) => ({ table: 'progressPhotos', data })),
  });
  expect(r.status).toBe(200);
  expect(r.json.rejected).toEqual([]);
};

/** A tiny ZIP reader for the archive: entries from the central directory, data via the local headers. */
function readZip(buf: Buffer) {
  const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  expect(eocd).toBeGreaterThan(-1);
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const out: { name: string; data: Buffer; crcOk: boolean; dosDate: number }[] = [];
  for (let i = 0; i < count; i++) {
    expect(buf.readUInt32LE(p)).toBe(0x02014b50);
    const crc = buf.readUInt32LE(p + 16);
    const size = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extra = buf.readUInt16LE(p + 30);
    const comment = buf.readUInt16LE(p + 32);
    const offset = buf.readUInt32LE(p + 42);
    const dosDate = buf.readUInt16LE(p + 14);
    const name = buf.subarray(p + 46, p + 46 + nameLen).toString('utf8');
    expect(buf.readUInt32LE(offset)).toBe(0x04034b50);
    const start = offset + 30 + buf.readUInt16LE(offset + 26) + buf.readUInt16LE(offset + 28);
    const data = buf.subarray(start, start + size);
    out.push({ name, data, crcOk: crc32(data) >>> 0 === crc, dosDate });
    p += 46 + nameLen + extra + comment;
  }
  return out;
}

describe('progress media', () => {
  it('stores a JPEG, serves it to its owner only, HEAD tells whether it is there', async () => {
    const data = jpeg();
    expect((await put(alice, 'pm-full-0001', data)).status).toBe(200);
    const back = await get(alice, 'pm-full-0001');
    expect(back.status).toBe(200);
    expect(back.headers.get('content-type')).toBe('image/jpeg');
    expect(back.headers.get('cache-control')).toContain('immutable');
    expect(back.headers.get('x-content-type-options')).toBe('nosniff');
    expect(new Uint8Array(await back.arrayBuffer())).toEqual(data);
    expect((await get(bob, 'pm-full-0001')).status).toBe(404);
    expect((await get(null, 'pm-full-0001')).status).toBe(401);
    expect((await get(alice, 'pm-full-0001', 'HEAD')).status).toBe(200);
    expect((await get(alice, 'pm-none-0001', 'HEAD')).status).toBe(404);
    expect((await get(bob, 'pm-full-0001', 'HEAD')).status).toBe(404);
  });

  it('HEAD answers with the status and headers of GET and no body', async () => {
    expect((await put(alice, 'pm-head-0001', jpeg())).status).toBe(200);
    const cases: [TestClient | null, string, number][] = [
      [alice, 'pm-head-0001', 200],
      [alice, 'pm-none-0001', 404],
      [bob, 'pm-head-0001', 404],
      [alice, 'short', 400],
      [null, 'pm-head-0001', 401],
      [alice, 'archive.zip', 200],
    ];
    for (const [client, id, status] of cases) {
      const viaGet = await get(client, id);
      const viaHead = await get(client, id, 'HEAD');
      expect(viaHead.status, id).toBe(status);
      expect(viaGet.status, id).toBe(status);
      expect([...viaHead.headers], id).toEqual([...viaGet.headers]);
      expect(viaHead.body, id).toBeNull();
      await viaGet.body?.cancel();
    }
  });

  it('is idempotent and keeps the first version of an id', async () => {
    expect((await put(alice, 'pm-full-0002', jpeg(1000))).status).toBe(200);
    expect((await put(alice, 'pm-full-0002', jpeg(3000))).status).toBe(200);
    expect((await (await get(alice, 'pm-full-0002')).arrayBuffer()).byteLength).toBe(1000);
  });

  it('takes only JPEG, refuses oversized files and bad ids', async () => {
    expect((await put(alice, 'pm-png-00001', png())).status).toBe(415);
    expect((await put(alice, 'pm-big-00001', jpeg(MAX_PROGRESS_BYTES + 10))).status).toBe(413);
    expect((await put(alice, 'short', jpeg())).status).toBe(400);
  });

  it('answers media_quota above the storage of the account', async () => {
    const c = await registeredClient(ctx, 'progress-quota@example.com');
    expect((await put(c, 'pm-quota-001', jpeg(3 * 1024 * 1024))).status).toBe(200);
    const r = await put(c, 'pm-quota-002', jpeg(2.5 * 1024 * 1024));
    expect(r.status).toBe(413);
    expect(await r.json()).toEqual({ error: 'media_quota' });
    // a repeated upload of a stored id is no new storage
    expect((await put(c, 'pm-quota-001', jpeg(3 * 1024 * 1024))).status).toBe(200);
    expect((await put(c, 'pm-quota-003', jpeg(1024 * 1024))).status).toBe(200);
  });

  it('names the file when a record points to the image', async () => {
    await put(alice, 'pm-full-0003', jpeg(500));
    await put(alice, 'pm-thumb-0003', jpeg(100));
    await pushPhotos(alice, [photoRecord('pp-0003', 'pm-full-0003', 'pm-thumb-0003')]);
    const r = await get(alice, 'pm-full-0003');
    expect(r.headers.get('content-disposition')).toBe(
      'inline; filename="fleisch-teufel_2026-12-03_0705_ruecken.jpg"',
    );
    expect((await get(alice, 'pm-thumb-0003')).headers.get('content-disposition')).toBeNull();
  });

  it('builds a ZIP of the live photos with folders by month and unique names', async () => {
    const c = await registeredClient(ctx, 'progress-zip@example.com');
    const a = jpeg(700, 3);
    const b = jpeg(900, 5);
    const d = jpeg(300, 7);
    await put(c, 'pz-full-0001', a);
    await put(c, 'pz-full-0002', b);
    await put(c, 'pz-full-0003', d);
    await put(c, 'pz-full-0004', jpeg(10));
    await pushPhotos(c, [
      photoRecord('pz-1', 'pz-full-0001', 'pz-thumb-1'),
      photoRecord('pz-2', 'pz-full-0002', 'pz-thumb-2'),
      photoRecord('pz-3', 'pz-full-0003', 'pz-thumb-3', {
        takenAt: '2026-11-30T21:00',
        date: '2026-11-30',
        pose: null,
      }),
      photoRecord('pz-4', 'pz-full-0004', 'pz-thumb-4', { deleted: true }),
      // record whose image never arrived: left out
      photoRecord('pz-5', 'pz-full-0005', 'pz-thumb-5', { takenAt: '2026-12-04T07:00', date: '2026-12-04' }),
    ]);
    const r = await get(c, 'archive.zip');
    expect(r.status).toBe(200);
    expect(r.headers.get('content-type')).toBe('application/zip');
    expect(r.headers.get('content-disposition')).toMatch(
      /^attachment; filename="fleisch-teufel_fortschrittsfotos_\d{4}-\d{2}-\d{2}\.zip"$/,
    );
    const entries = readZip(Buffer.from(await r.arrayBuffer()));
    expect(entries.map((e) => e.name)).toEqual([
      '2026-11/fleisch-teufel_2026-11-30_2100.jpg',
      '2026-12/fleisch-teufel_2026-12-03_0705_ruecken.jpg',
      '2026-12/fleisch-teufel_2026-12-03_0705_ruecken_2.jpg',
    ]);
    expect(entries.every((e) => e.crcOk)).toBe(true);
    expect(new Uint8Array(entries[0]!.data)).toEqual(d);
    expect(new Uint8Array(entries[1]!.data)).toEqual(a);
    expect(new Uint8Array(entries[2]!.data)).toEqual(b);
    expect(entries[0]!.dosDate).toBe(dosDateTime(new Date(2026, 10, 30, 21, 0)).date);
    // another account gets its own (empty) archive
    const empty = readZip(Buffer.from(await (await get(bob, 'archive.zip')).arrayBuffer()));
    expect(empty).toEqual([]);
  });

  it('uniqueName counts up before the extension', () => {
    const taken = new Set<string>();
    expect(uniqueName('a/x.jpg', taken)).toBe('a/x.jpg');
    expect(uniqueName('a/x.jpg', taken)).toBe('a/x_2.jpg');
    expect(uniqueName('a/x.jpg', taken)).toBe('a/x_3.jpg');
  });

  it('housekeeping: grace period, tombstones keep their media, purged photos free them', async () => {
    const c = await registeredClient(ctx, 'progress-maint@example.com');
    const ids = ['orphan', 'fresh', 'live', 'livethumb', 'trash', 'purged'].map(
      (n) => `${n}-${uuidv7().slice(-8)}`,
    );
    const [_orphan, fresh, live, liveThumb, trash, purged] = ids as [
      string,
      string,
      string,
      string,
      string,
      string,
    ];
    for (const id of ids) expect((await put(c, id, jpeg(64))).status).toBe(200);
    await pushPhotos(c, [
      photoRecord(`r-${live}`, live, liveThumb),
      photoRecord(`r-${trash}`, trash, 'thumb-none-1', { deleted: true }),
      photoRecord(`r-${purged}`, purged, 'thumb-none-2', { deleted: true, purgedAt: 5 }),
    ]);
    const old = ids.filter((id) => id !== fresh);
    await ctx.db.execute(
      sql`update progress_media set created_at = now() - interval '40 days' where id in ${sql.raw(`(${old.map((i) => `'${i}'`).join(',')})`)}`,
    );
    expect(await cleanupProgressMedia(ctx.db, Date.now())).toBe(2);
    const left = await ctx.db.$client`select id from progress_media where id = any(${ids}) order by id`;
    expect(left.map((r) => r.id).sort()).toEqual([fresh, live, liveThumb, trash].sort());
    // nothing is old enough with a short clock
    expect(await cleanupProgressMedia(ctx.db, Date.now() - PHOTO_GRACE_MS)).toBe(0);
  });

  it('deleting the account removes records and media', async () => {
    const own = await createTestContext({ env: { ALLOW_REGISTRATION: 'true' } });
    try {
      const c = new TestClient(own.app);
      await c.post('/api/auth/register', { email: 'bye-photos@example.com', password: 'correct horse' });
      await own.app.request('/api/progress-media/bye-full-001', {
        method: 'PUT',
        headers: { cookie: c.cookie!, 'content-type': 'image/jpeg' },
        body: jpeg(),
      });
      await c.post('/api/sync/push', {
        records: [{ table: 'progressPhotos', data: photoRecord('bye-1', 'bye-full-001', 'bye-thumb-001') }],
      });
      expect((await c.req('DELETE', '/api/auth/account', { password: 'correct horse' })).status).toBe(200);
      const [m] = await own.db.$client`select count(*)::int as n from progress_media`;
      const [p] = await own.db.$client`select count(*)::int as n from progress_photos`;
      expect(m!.n).toBe(0);
      expect(p!.n).toBe(0);
    } finally {
      await own.close();
    }
  });
});
