/**
 * Glucose readings for the app itself (session): the access for the program that sends them (`nightscout.ts`)
 * and the latest reading. Only for the accounts in `BOLUS_ACCOUNTS`.
 */
import { GLUCOSE_KEEP_MS, mgdlToMmol, type GlucoseLatest, type GlucoseStatus } from '@ft/shared';
import { and, desc, eq, gt } from 'drizzle-orm';
import { Hono, type MiddlewareHandler } from 'hono';
import { issueToken, listTokens, revokeTokens } from '../auth/apiToken.js';
import { requireUser } from '../auth/session.js';
import { glucoseReadings } from '../db/schema.js';
import { hasBolus } from '../env.js';
import { logGlucoseFailure } from '../glucose/readings.js';
import type { AppEnv, Deps } from '../types.js';
import { noStore } from './util.js';

export function glucoseRoutes(deps: Deps) {
  const { db } = deps;
  const app = new Hono<AppEnv>();

  app.onError((e, c) => {
    logGlucoseFailure(e, c.req.method);
    return c.json({ error: 'internal' }, 500);
  });

  app.use(noStore, requireUser(db));
  const allowed: MiddlewareHandler<AppEnv> = async (c, next) => {
    if (!hasBolus(deps.env, c.get('user').email)) return c.json({ error: 'forbidden' }, 403);
    await next();
  };

  app.get('/status', allowed, async (c) => {
    const [token] = await listTokens(db, c.get('user').id, 'glucose');
    const status: GlucoseStatus = {
      configured: !!token,
      createdAt: token?.createdAt ?? null,
      lastUsedAt: token?.lastUsedAt ?? null,
    };
    return c.json(status);
  });

  /** Creates the access or replaces it (the old token stops working); the token is in this answer only. */
  app.post('/token', allowed, async (c) => {
    const issued = await issueToken(db, c.get('user').id, 'glucose');
    return c.json({ token: issued!.token });
  });

  /** Also for an account that lost the feature: ending an access is never refused. */
  app.delete('/token', async (c) => {
    await revokeTokens(db, c.get('user').id, 'glucose');
    return c.json({ ok: true });
  });

  /** The latest reading with its time; whether it is too old to show (`GLUCOSE_STALE_MS`) is for the app to say. */
  app.get('/latest', allowed, async (c) => {
    const now = (deps.clock ?? Date.now)();
    const [row] = await db
      .select()
      .from(glucoseReadings)
      .where(
        and(
          eq(glucoseReadings.userId, c.get('user').id),
          gt(glucoseReadings.measuredAt, now - GLUCOSE_KEEP_MS),
        ),
      )
      .orderBy(desc(glucoseReadings.measuredAt))
      .limit(1);
    const out: GlucoseLatest = {
      reading: row
        ? { at: row.measuredAt, mgdl: row.mgdl, mmol: mgdlToMmol(row.mgdl), trend: row.trend }
        : null,
    };
    return c.json(out);
  });

  return app;
}
