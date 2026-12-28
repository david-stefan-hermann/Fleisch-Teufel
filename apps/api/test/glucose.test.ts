/** Glucose readings from the iPhone (Nightscout protocol) and the routes the app reads them with. Invented values. */
import { GLUCOSE_KEEP_MS, GLUCOSE_RECENT_MS, type GlucoseRecent } from '@ft/shared';
import { eq } from 'drizzle-orm';
import { createHash } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { apiTokens, glucoseReadings, users } from '../src/db/schema.js';
import { cleanupGlucose, runMaintenance } from '../src/maintenance.js';
import { createTestContext, registeredClient, TestClient, type TestCtx } from './helpers.js';

const NOW = Date.UTC(2026, 11, 28, 12, 0, 0);
const MIN = 60_000;
const HOUR = 60 * MIN;

let now = NOW;
let ctx: TestCtx;
let alice: TestClient;
let bob: TestClient;
let mallory: TestClient;
let phone: TestClient;
let secret: string;
let nextIp = 1;

const sha1 = (s: string) => createHash('sha1').update(s).digest('hex');
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

/** The client as the iPhone app speaks: SHA-1 of the secret in `api-secret`, an address of its own. */
const zukka = (token: string, app = ctx.app) =>
  new TestClient(app, {
    'api-secret': sha1(token),
    accept: 'application/json',
    'x-forwarded-for': `10.1.0.${nextIp++}`,
  });

const newToken = async (c: TestClient) => {
  const r = await c.post('/api/glucose/token');
  expect(r.status).toBe(200);
  return r.json.token as string;
};

/** One entry as the client builds it. */
const sgv = (minutesAgo: number, value: unknown, direction: unknown = 'Flat', more: object = {}) => {
  const date = now - minutesAgo * MIN;
  const iso = new Date(date).toISOString();
  return {
    _id: `id-${minutesAgo}`,
    device: 'Test',
    date,
    dateString: iso,
    type: 'sgv',
    sgv: value,
    direction,
    filtered: 100000,
    unfiltered: 100000,
    noise: 1,
    sysTime: iso,
    ...more,
  };
};

const upload = (entries: unknown, c = phone) => c.post('/api/v1/entries', entries);
const recent = async (c = alice) => {
  const r = await c.get('/api/glucose/recent');
  expect(r.status).toBe(200);
  return (r.json as GlucoseRecent).readings;
};
const latest = async (c = alice) => (await recent(c)).at(-1) ?? null;
const stored = () => ctx.db.select().from(glucoseReadings).orderBy(glucoseReadings.measuredAt);

beforeAll(async () => {
  ctx = await createTestContext({
    env: { ALLOW_REGISTRATION: 'true', BOLUS_ACCOUNTS: 'alice@example.com,bob@example.com' },
    clock: () => now,
  });
  alice = await registeredClient(ctx, 'alice@example.com');
  bob = await registeredClient(ctx, 'bob@example.com');
  mallory = await registeredClient(ctx, 'mallory@example.com');
});
afterAll(() => ctx.close());

beforeEach(async () => {
  now = NOW;
  await ctx.db.delete(glucoseReadings);
  await ctx.db.delete(apiTokens);
  secret = await newToken(alice);
  phone = zukka(secret);
});

describe('access', () => {
  it('passes the connection test with the hash of the secret only', async () => {
    const ok = await phone.get('/api/v1/experiments/test');
    expect(ok.status).toBe(200);
    expect(ok.headers.get('cache-control')).toBe('no-store');
    // The header name comes in both spellings.
    const upper = new TestClient(ctx.app, { 'API-SECRET': sha1(secret), 'x-forwarded-for': '10.2.0.1' });
    expect((await upper.get('/api/v1/experiments/test')).status).toBe(200);

    const raw = (value: string) =>
      new TestClient(ctx.app, { 'api-secret': value, 'x-forwarded-for': '10.2.0.2' }).get(
        '/api/v1/experiments/test',
      );
    expect((await zukka('wrong').get('/api/v1/experiments/test')).status).toBe(401);
    expect((await raw(secret)).status).toBe(401);
    expect((await raw('')).status).toBe(401);
  });

  it('stores nothing the secret or its SHA-1 could be read from', async () => {
    const [row] = await ctx.db.select().from(apiTokens).where(eq(apiTokens.kind, 'glucose'));
    expect(secret).toMatch(/^ftgl_[\w-]{43}$/);
    expect(row!.id).toBe(sha256(sha1(secret)));
    expect(JSON.stringify(row)).not.toContain(sha1(secret));
  });

  it('takes no session and no token of another kind', async () => {
    const steps = (await alice.post('/api/steps/token')).json.token as string;
    const shopping = (await alice.post('/api/shopping/tokens', { name: 'x' })).json.token as string;
    const session = alice.cookie!.replace('ft_session=', '');
    expect((await alice.get('/api/v1/experiments/test')).status).toBe(401);
    for (const t of [steps, shopping, session]) {
      expect((await zukka(t).get('/api/v1/experiments/test')).status).toBe(401);
      const plain = new TestClient(ctx.app, {
        'api-secret': t,
        authorization: `Bearer ${t}`,
        'x-forwarded-for': `10.3.0.${nextIp++}`,
      });
      expect((await plain.post('/api/v1/entries', [sgv(1, 111)])).status).toBe(401);
    }
    expect(await stored()).toEqual([]);
  });

  it('opens nothing else', async () => {
    for (const t of [secret, sha1(secret)]) {
      const c = new TestClient(ctx.app, {
        authorization: `Bearer ${t}`,
        'api-secret': sha1(secret),
        'x-forwarded-for': `10.4.0.${nextIp++}`,
      });
      for (const path of [
        '/api/glucose/recent',
        '/api/glucose/status',
        '/api/auth/me',
        '/api/sync/pull?since=0',
        '/api/steps/status',
        '/api/shopping/lists',
      ])
        expect((await c.get(path)).status, path).toBe(401);
      expect((await c.post('/api/steps/import', { stepDates: [], stepValues: [] })).status).toBe(401);
      expect((await c.post('/api/glucose/token')).status).toBe(401);
    }
  });

  it('is only for the accounts in BOLUS_ACCOUNTS, also after the token was made', async () => {
    expect((await mallory.post('/api/glucose/token')).status).toBe(403);
    expect((await mallory.get('/api/glucose/status')).status).toBe(403);
    expect((await mallory.get('/api/glucose/recent')).status).toBe(403);
    expect((await new TestClient(ctx.app).get('/api/glucose/recent')).status).toBe(401);

    await upload([sgv(1, 111)]);
    const without = createApp({ ...ctx.deps, env: { ...ctx.deps.env, BOLUS_ACCOUNTS: ['bob@example.com'] } });
    expect((await zukka(secret, without).get('/api/v1/experiments/test')).status).toBe(401);
    expect((await upload([sgv(0, 122)], zukka(secret, without))).status).toBe(401);
    const session = new TestClient(without);
    session.cookie = alice.cookie;
    expect((await session.get('/api/glucose/recent')).status).toBe(403);
    // Ending an access is always possible.
    expect((await session.req('DELETE', '/api/glucose/token')).status).toBe(200);
    expect(await stored()).toHaveLength(1);
  });

  it('shows the state, replaces the token and ends it, next to the tokens of other kinds', async () => {
    const steps = (await alice.post('/api/steps/token')).json.token as string;
    expect((await alice.get('/api/glucose/status')).json).toEqual({
      configured: true,
      createdAt: expect.any(Number),
      lastUsedAt: null,
    });
    await phone.get('/api/v1/experiments/test');
    expect((await alice.get('/api/glucose/status')).json.lastUsedAt).toBe(NOW);

    const second = await newToken(alice);
    expect((await phone.get('/api/v1/experiments/test')).status).toBe(401);
    expect((await zukka(second).get('/api/v1/experiments/test')).status).toBe(200);
    expect((await ctx.db.select().from(apiTokens).where(eq(apiTokens.kind, 'glucose'))).length).toBe(1);

    const gone = await alice.req('DELETE', '/api/glucose/token');
    expect(gone.status).toBe(200);
    expect((await zukka(second).get('/api/v1/experiments/test')).status).toBe(401);
    expect((await alice.get('/api/glucose/status')).json).toEqual({
      configured: false,
      createdAt: null,
      lastUsedAt: null,
    });
    const shortcut = new TestClient(ctx.app, {
      authorization: `Bearer ${steps}`,
      'x-forwarded-for': '10.5.0.1',
    });
    expect((await shortcut.post('/api/steps/import', { stepDates: [], stepValues: [] })).status).toBe(200);
  });

  it('keeps one token per account in the database too', async () => {
    const [row] = await ctx.db.select().from(apiTokens).where(eq(apiTokens.kind, 'glucose'));
    await expect(
      ctx.db.insert(apiTokens).values({ id: 'second', userId: row!.userId, kind: 'glucose' }),
    ).rejects.toThrow();
  });

  it('locks an address after 20 wrong secrets, not the others', async () => {
    const wrong = zukka('wrong');
    for (let i = 0; i < 20; i++) expect((await wrong.get('/api/v1/experiments/test')).status).toBe(401);
    const locked = await wrong.get('/api/v1/experiments/test');
    expect(locked.status).toBe(429);
    expect(locked.json.error).toBe('too_many_requests');
    expect((await phone.get('/api/v1/experiments/test')).status).toBe(200);
  });
});

describe('upload', () => {
  it('stores the readings and answers the latest', async () => {
    expect(await latest()).toBeNull();
    const r = await upload([sgv(10, 104), sgv(5, 111, 'FortyFiveUp'), sgv(15, 99)]);
    expect(r.status).toBe(200);
    expect(r.json).toEqual([]);
    expect(await latest()).toEqual({ at: now - 5 * MIN, mgdl: 111, mmol: 6.2, trend: 'FortyFiveUp' });
    const res = await alice.get('/api/glucose/recent');
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect((await stored()).map((x) => x.mgdl)).toEqual([99, 104, 111]);
  });

  it('answers the readings of the last 25 minutes, oldest first, also one a little ahead', async () => {
    expect(GLUCOSE_RECENT_MS).toBe(25 * MIN);
    await upload([sgv(5, 111), sgv(26, 90), sgv(25, 95), sgv(-2, 120), sgv(15, 99, 'NONE')]);
    expect(await recent()).toEqual([
      { at: now - 25 * MIN, mgdl: 95, mmol: 5.3, trend: 'Flat' },
      { at: now - 15 * MIN, mgdl: 99, mmol: 5.5, trend: 'unknown' },
      { at: now - 5 * MIN, mgdl: 111, mmol: 6.2, trend: 'Flat' },
      { at: now + 2 * MIN, mgdl: 120, mmol: 6.7, trend: 'Flat' },
    ]);
  });

  it('takes the path with .json and a single entry', async () => {
    expect((await phone.post('/api/v1/entries.json', sgv(3, 120))).status).toBe(200);
    expect((await latest())?.mgdl).toBe(120);
  });

  it('keeps a repeated upload once, and a corrected value replaces the old one', async () => {
    await upload([sgv(10, 104), sgv(5, 111)]);
    await upload([sgv(10, 104), sgv(5, 111)]);
    expect(await stored()).toHaveLength(2);
    // The client leaves out `_id` in a correction.
    const correction = { ...sgv(5, 118, 'SingleUp'), _id: undefined };
    expect((await upload([correction])).status).toBe(200);
    expect(await stored()).toHaveLength(2);
    expect(await latest()).toMatchObject({ mgdl: 118, trend: 'SingleUp' });
    // The same time twice in one batch: the last one counts.
    expect((await upload([sgv(5, 119), sgv(5, 121)])).status).toBe(200);
    expect(await latest()).toMatchObject({ mgdl: 121 });
  });

  it('leaves out bad entries and other types without refusing the batch', async () => {
    const r = await upload([
      null,
      'x',
      42,
      [],
      {},
      sgv(1, 'high'),
      sgv(2, null),
      sgv(3, 38),
      sgv(4, 601),
      { ...sgv(5, 100), date: 'yesterday' },
      { ...sgv(6, 100), date: 1e300 },
      { ...sgv(7, 100), type: 'cal' },
      { ...sgv(8, 100), type: 'mbg', mbg: 100 },
      { ...sgv(9, 100), type: undefined },
      sgv(20, 39),
      sgv(21, 600),
      sgv(22, 100),
    ]);
    expect(r.status).toBe(200);
    expect((await stored()).map((x) => x.mgdl)).toEqual([100, 600, 39]);
  });

  it('does not take readings from the future beyond a small tolerance', async () => {
    expect((await upload([sgv(-6, 150), sgv(-4, 140), sgv(1, 130)])).status).toBe(200);
    expect((await stored()).map((x) => x.mgdl)).toEqual([130, 140]);
  });

  it('turns a direction it does not know into unknown', async () => {
    for (const direction of ['NOT COMPUTABLE', 'NONE', 'toString', '', undefined, 7]) {
      await upload([{ ...sgv(1, 100), direction }]);
      expect((await latest())?.trend, String(direction)).toBe('unknown');
    }
  });

  it('takes a full batch of the client, and refuses broken and oversized bodies', async () => {
    const batch = Array.from({ length: 300 }, (_, i) => sgv(i, 100 + (i % 50)));
    expect((await upload(batch)).status).toBe(200);
    expect(await stored()).toHaveLength(300);
    const broken = await ctx.app.request('/api/v1/entries', {
      method: 'POST',
      headers: { 'api-secret': sha1(secret), 'x-forwarded-for': '10.6.0.1' },
      body: '[{',
    });
    expect(broken.status).toBe(400);
    expect((await upload('text')).status).toBe(400);
    expect((await upload(Array.from({ length: 1001 }, () => ({})))).status).toBe(413);
    expect((await upload([sgv(1, 100, 'Flat', { device: 'x'.repeat(600_000) })])).status).toBe(413);
  });
});

describe('delete', () => {
  // The queries are encoded as URLComponents does it: brackets escaped, the dollar sign not.
  const del = (query: string, c = phone) => c.req('DELETE', `/api/v1/entries.json${query}`);
  const range = (from: number, to: number, type = 'sgv') =>
    `?find%5Btype%5D=${type}&find%5Bdate%5D%5B$gte%5D=${from}&find%5Bdate%5D%5B$lte%5D=${to}`;

  it('removes a range of times, both ends included', async () => {
    await upload([sgv(15, 101), sgv(10, 102), sgv(5, 103)]);
    const r = await del(range(now - 10 * MIN, now - 5 * MIN));
    expect(r.status).toBe(200);
    expect(r.json).toEqual({ n: 2 });
    expect((await stored()).map((x) => x.mgdl)).toEqual([101]);
    expect((await del(range(now - 10 * MIN, now))).json).toEqual({ n: 0 });
  });

  it('removes a list of times', async () => {
    await upload([sgv(15, 101), sgv(10, 102), sgv(5, 103)]);
    const times = [15, 5, 99].map((m) => `&find%5Bdate%5D%5B$in%5D%5B%5D=${now - m * MIN}`).join('');
    expect((await del(`?find%5Btype%5D=sgv${times}`)).json).toEqual({ n: 2 });
    expect((await stored()).map((x) => x.mgdl)).toEqual([102]);
  });

  it('never removes more than was asked for', async () => {
    await upload([sgv(5, 103)]);
    expect((await del(range(0, now, 'mbg'))).json).toEqual({ n: 0 });
    for (const q of [
      '',
      '?find%5Btype%5D=sgv',
      '?find%5Bdate%5D%5B$gte%5D=0',
      '?find%5Bdate%5D%5B$gte%5D=abc&find%5Bdate%5D%5B$lte%5D=9999999999999',
      '?find%5Bdate%5D%5B$gte%5D=&find%5Bdate%5D%5B$lte%5D=9999999999999',
      `${range(0, now)}&find%5Bsgv%5D%5B$gt%5D=300`,
      `${range(0, now)}&find%5Bdate%5D%5B$in%5D%5B%5D=1`,
    ])
      expect((await del(q)).status, q).toBe(400);
    expect(await stored()).toHaveLength(1);
  });

  it('touches only the own account', async () => {
    const other = zukka(await newToken(bob));
    await upload([sgv(5, 103)]);
    await upload([sgv(5, 140)], other);
    expect((await del(range(0, now), other)).json).toEqual({ n: 1 });
    expect((await latest())?.mgdl).toBe(103);
    expect(await latest(bob)).toBeNull();
  });
});

describe('24 hours', () => {
  it('accepts older readings without keeping them', async () => {
    const r = await upload([sgv(24 * 60, 101), sgv(7 * 24 * 60, 102), sgv(24 * 60 - 1, 103)]);
    expect(r.status).toBe(200);
    expect((await stored()).map((x) => x.mgdl)).toEqual([103]);
  });

  it('never answers an older reading, and the housekeeping deletes it', async () => {
    await upload([sgv(60, 101), sgv(5, 102)]);
    expect((await recent()).map((r) => r.mgdl)).toEqual([102]);
    now = NOW + 25 * HOUR;
    expect(await recent()).toEqual([]);
    expect(await cleanupGlucose(ctx.db, NOW - 5 * MIN + GLUCOSE_KEEP_MS - 1)).toBe(1);
    expect((await stored()).map((x) => x.mgdl)).toEqual([102]);
    expect(await cleanupGlucose(ctx.db, now)).toBe(1);
    expect(await stored()).toEqual([]);
  });

  it('is part of the daily run', async () => {
    const [row] = await ctx.db.select({ userId: apiTokens.userId }).from(apiTokens);
    await ctx.db
      .insert(glucoseReadings)
      .values({ userId: row!.userId, measuredAt: Date.now() - 25 * HOUR, mgdl: 100, trend: 'Flat' });
    await runMaintenance(ctx.db);
    expect(await stored()).toEqual([]);
  });
});

describe('the rest of the protocol', () => {
  it('answers empty lists and keeps nothing', async () => {
    for (const path of [
      '/api/v1/entries',
      '/api/v1/entries.json?count=10',
      '/api/v1/entries/sgv.json?count=10',
      '/api/v1/treatments?find%5Bcreated_at%5D%5B$gte%5D=2026-12-27T12:00:00.000Z',
      '/api/v1/treatments.json',
      '/api/v1/devicestatus',
      '/api/v1/devicestatus.json',
      '/api/v1/profile',
    ]) {
      const r = await phone.get(path);
      expect(r.status, path).toBe(200);
      expect(r.json, path).toEqual([]);
      expect(r.headers.get('cache-control')).toBe('no-store');
    }
    const treatment = { eventType: 'Note', created_at: '2026-12-28T12:00:00.000Z', notes: 'x' };
    expect((await phone.post('/api/v1/treatments', [treatment])).json).toEqual([]);
    expect((await phone.post('/api/v1/treatments', treatment)).json).toEqual([]);
    expect((await phone.req('PUT', '/api/v1/treatments', treatment)).status).toBe(200);
    expect((await phone.req('DELETE', '/api/v1/treatments/abc')).status).toBe(200);
    expect((await phone.post('/api/v1/devicestatus', { uploader: { battery: 50 } })).json).toEqual([]);
    expect(await stored()).toEqual([]);
  });

  it('asks for the secret there too, and knows no other path', async () => {
    const nobody = new TestClient(ctx.app, { 'x-forwarded-for': '10.7.0.1' });
    for (const path of ['entries', 'treatments', 'devicestatus', 'profile'])
      expect((await nobody.get(`/api/v1/${path}`)).status, path).toBe(401);
    expect((await phone.get('/api/v1/food')).status).toBe(404);
  });
});

describe('privacy', () => {
  it('keeps accounts apart and goes with the account', async () => {
    const carol = await createTestContext({
      env: { ALLOW_REGISTRATION: 'true', BOLUS_ACCOUNTS: 'carol@example.com' },
    });
    try {
      const c = await registeredClient(carol, 'carol@example.com');
      const token = (await c.post('/api/glucose/token')).json.token as string;
      const entry = { type: 'sgv', date: Date.now(), sgv: 100, direction: 'Flat' };
      expect((await zukka(token, carol.app).post('/api/v1/entries', [entry])).status).toBe(200);
      expect(await carol.db.select().from(glucoseReadings)).toHaveLength(1);
      await carol.db.delete(users);
      expect(await carol.db.select().from(glucoseReadings)).toEqual([]);
    } finally {
      await carol.close();
    }
    await upload([sgv(5, 103)]);
    expect(await latest(bob)).toBeNull();
  });

  it('logs neither values nor the secret when the database fails', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      await ctx.db.execute('alter table glucose_readings rename column mgdl to gone');
      expect((await upload([sgv(5, 237)])).status).toBe(500);
      expect((await alice.get('/api/glucose/recent')).status).toBe(500);
      const lines = error.mock.calls.flat().join('\n');
      expect(lines).toContain('glucose request failed');
      expect(lines).not.toContain('237');
      expect(lines).not.toContain(String(now - 5 * MIN));
      expect(lines).not.toContain(sha1(secret));
    } finally {
      await ctx.db.execute('alter table glucose_readings rename column gone to mgdl');
      error.mockRestore();
    }
  });
});
