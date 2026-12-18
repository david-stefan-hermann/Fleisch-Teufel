/**
 * Images of progress photos (big image and thumbnail). Like meal photos immutable and per user,
 * with their own size limit, a storage quota per account and the archive of all photos as ZIP.
 */
import { downloadName, MAX_PROGRESS_BYTES, takenAtDate, toISODate } from '@ft/shared';
import { and, asc, eq, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { requireUser } from '../auth/session.js';
import { progressMedia, progressPhotos } from '../db/schema.js';
import { RateLimiter } from '../rate-limit.js';
import type { AppEnv, Deps } from '../types.js';
import { zipStream, type ZipEntry } from '../zip.js';
import { sniffImage } from './photos.js';

const ID = /^[A-Za-z0-9_-]{8,64}$/;
/** 100 photos are 200 uploads (image and thumbnail). */
const UPLOADS_PER_HOUR = 600;

const IMMUTABLE = {
  'cache-control': 'private, max-age=31536000, immutable',
  'x-content-type-options': 'nosniff',
};

/** `name.jpg`, `name_2.jpg`, … for names already taken in the archive. */
export function uniqueName(name: string, taken: Set<string>): string {
  let candidate = name;
  for (let i = 2; taken.has(candidate); i++) candidate = name.replace(/(\.[a-z0-9]+)?$/i, `_${i}$1`);
  taken.add(candidate);
  return candidate;
}

export function progressMediaRoutes(deps: Deps) {
  const { db } = deps;
  const limiter = new RateLimiter(UPLOADS_PER_HOUR, 60 * 60_000);
  const quotaBytes = deps.env.MEDIA_QUOTA_MB * 1024 * 1024;
  const app = new Hono<AppEnv>();
  app.use('*', requireUser(db));

  // Before `/:id`: every live photo as JPEG, folders by month, names as the single download.
  app.get('/archive.zip', async (c) => {
    const userId = c.get('user').id;
    const list = await db
      .select({
        mediaId: progressPhotos.mediaId,
        date: progressPhotos.date,
        takenAt: progressPhotos.takenAt,
        pose: progressPhotos.pose,
      })
      .from(progressPhotos)
      .where(and(eq(progressPhotos.userId, userId), eq(progressPhotos.deleted, false)))
      .orderBy(asc(progressPhotos.date), asc(progressPhotos.takenAt), asc(progressPhotos.id));
    async function* entries(): AsyncGenerator<ZipEntry> {
      const taken = new Set<string>();
      for (const p of list) {
        // One query per photo: never all images in memory at once.
        const [row] = await db
          .select({ data: progressMedia.data })
          .from(progressMedia)
          .where(and(eq(progressMedia.userId, userId), eq(progressMedia.id, p.mediaId)));
        if (!row) continue; // not uploaded yet
        const name = uniqueName(`${p.date.slice(0, 7)}/${downloadName(p)}`, taken);
        yield { name, date: takenAtDate(p.takenAt), bytes: new Uint8Array(row.data) };
      }
    }
    const file = `fleisch-teufel_fortschrittsfotos_${toISODate(new Date())}.zip`;
    return new Response(zipStream(entries()), {
      headers: {
        'content-type': 'application/zip',
        'content-disposition': `attachment; filename="${file}"`,
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
      },
    });
  });

  app.put('/:id', async (c) => {
    const id = c.req.param('id');
    if (!ID.test(id)) return c.json({ error: 'invalid_id' }, 400);
    const user = c.get('user');
    if (limiter.take(user.id) > 0) return c.json({ error: 'too_many_requests' }, 429);
    const declared = Number(c.req.header('content-length') ?? 0);
    if (declared > MAX_PROGRESS_BYTES) return c.json({ error: 'too_large' }, 413);
    const buf = new Uint8Array(await c.req.arrayBuffer());
    if (buf.length > MAX_PROGRESS_BYTES) return c.json({ error: 'too_large' }, 413);
    if (sniffImage(buf) !== 'image/jpeg') return c.json({ error: 'unsupported_image_type' }, 415);
    const [existing] = await db
      .select({ id: progressMedia.id })
      .from(progressMedia)
      .where(and(eq(progressMedia.userId, user.id), eq(progressMedia.id, id)));
    if (existing) return c.json({ ok: true, id }); // idempotent: the first version stays
    const [{ used }] = (await db
      .select({ used: sql<string>`coalesce(sum(${progressMedia.bytes}), 0)` })
      .from(progressMedia)
      .where(eq(progressMedia.userId, user.id))) as [{ used: string }];
    if (Number(used) + buf.length > quotaBytes) return c.json({ error: 'media_quota' }, 413);
    await db
      .insert(progressMedia)
      .values({ userId: user.id, id, mime: 'image/jpeg', bytes: buf.length, data: Buffer.from(buf) })
      .onConflictDoNothing();
    return c.json({ ok: true, id });
  });

  app.on('HEAD', '/:id', async (c) => {
    const id = c.req.param('id');
    if (!ID.test(id)) return c.body(null, 400);
    const [row] = await db
      .select({ bytes: progressMedia.bytes })
      .from(progressMedia)
      .where(and(eq(progressMedia.userId, c.get('user').id), eq(progressMedia.id, id)));
    return c.body(null, row ? 200 : 404);
  });

  app.get('/:id', async (c) => {
    const id = c.req.param('id');
    if (!ID.test(id)) return c.json({ error: 'invalid_id' }, 400);
    const userId = c.get('user').id;
    const [row] = await db
      .select({ mime: progressMedia.mime, data: progressMedia.data })
      .from(progressMedia)
      .where(and(eq(progressMedia.userId, userId), eq(progressMedia.id, id)));
    if (!row) return c.json({ error: 'not_found' }, 404);
    const [photo] = await db
      .select({ date: progressPhotos.date, takenAt: progressPhotos.takenAt, pose: progressPhotos.pose })
      .from(progressPhotos)
      .where(and(eq(progressPhotos.userId, userId), eq(progressPhotos.mediaId, id)))
      .limit(1);
    return c.body(new Uint8Array(row.data), 200, {
      'content-type': row.mime,
      ...IMMUTABLE,
      ...(photo ? { 'content-disposition': `inline; filename="${downloadName(photo)}"` } : {}),
    });
  });

  return app;
}
