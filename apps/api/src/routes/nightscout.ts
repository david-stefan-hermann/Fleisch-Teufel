/**
 * The small part of the Nightscout API (v1) that an iPhone app based on xDrip4iOS needs to upload glucose
 * readings, with a token of the kind `glucose` (its SHA-1 in the header `api-secret`). Readings go in and are
 * never given out here: the app reads them by its session (`glucose.ts`).
 *
 * Everything else the program sends is accepted and dropped. The lists are always empty, on purpose also the
 * answer to new treatments: with an id in it the program would count a treatment as stored here, miss it in the
 * next (empty) list and delete it on the phone.
 */
import { and, between, eq, inArray, sql } from 'drizzle-orm';
import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { requireApiToken, touchToken, type TokenEnv } from '../auth/apiToken.js';
import { glucoseReadings } from '../db/schema.js';
import { hasBolus } from '../env.js';
import { deleteQuery, logGlucoseFailure, readingsOf } from '../glucose/readings.js';
import { log } from '../log.js';
import { RateLimiter } from '../rate-limit.js';
import type { Deps } from '../types.js';
import { noStore } from './util.js';

/** The program sends at most 300 readings at once, about 100 KB. */
const MAX_ENTRIES = 1000;
const MAX_BODY_BYTES = 512 * 1024;

export function nightscoutRoutes(deps: Deps) {
  const { db } = deps;
  const now = () => (deps.clock ?? Date.now)();
  const app = new Hono<TokenEnv>();
  const failures = new RateLimiter(20, 15 * 60_000);

  app.onError((e, c) => {
    logGlucoseFailure(e, c.req.method);
    return c.json({ error: 'internal' }, 500);
  });

  app.use(
    noStore,
    requireApiToken(db, 'glucose', failures, (email) => hasBolus(deps.env, email)),
    bodyLimit({ maxSize: MAX_BODY_BYTES, onError: (c) => c.json({ error: 'too_large' }, 413) }),
    async (c, next) => {
      await touchToken(db, c.get('tokenId'), now());
      await next();
    },
  );

  /** The connection test: whoever gets here has the right secret. */
  app.get('/experiments/test', (c) => c.json({ status: 'ok' }));

  const entries = ['/entries', '/entries.json'];

  app.on('POST', entries, async (c) => {
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: 'invalid_json' }, 400);
    }
    if (typeof body !== 'object' || body === null) return c.json({ error: 'validation' }, 400);
    const list: unknown[] = Array.isArray(body) ? body : [body];
    if (list.length > MAX_ENTRIES) return c.json({ error: 'too_large' }, 413);
    const { readings, invalid } = readingsOf(list, now());
    if (invalid > 0) log.warn('glucose upload: entries left out', { entries: list.length, invalid });
    if (readings.length > 0) {
      const userId = c.get('tokenUser');
      await db
        .insert(glucoseReadings)
        .values(readings.map((r) => ({ userId, ...r })))
        .onConflictDoUpdate({
          target: [glucoseReadings.userId, glucoseReadings.measuredAt],
          set: { mgdl: sql`excluded.mgdl`, trend: sql`excluded.trend` },
        });
    }
    return c.json([]);
  });

  app.on('DELETE', entries, async (c) => {
    const query = deleteQuery(new URL(c.req.url).searchParams);
    if (!query) return c.json({ error: 'validation' }, 400);
    if ('none' in query) return c.json({ n: 0 });
    const { measuredAt, userId } = glucoseReadings;
    const gone = await db
      .delete(glucoseReadings)
      .where(
        and(
          eq(userId, c.get('tokenUser')),
          'times' in query ? inArray(measuredAt, query.times) : between(measuredAt, query.from, query.to),
        ),
      )
      .returning({ measuredAt });
    return c.json({ n: gone.length });
  });

  const nothing = (c: Context) => c.json([]);
  app.on('GET', [...entries, '/entries/sgv.json'], nothing);
  app.on(['GET', 'POST', 'PUT'], ['/treatments', '/treatments.json'], nothing);
  app.delete('/treatments/:id', (c) => c.json({ n: 0 }));
  app.on(['GET', 'POST'], ['/devicestatus', '/devicestatus.json'], nothing);
  app.on('GET', ['/profile', '/profile.json'], nothing);

  return app;
}
