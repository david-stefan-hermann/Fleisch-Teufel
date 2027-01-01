import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LOGIN_SLOWDOWN_MS } from '../src/routes/auth.js';
import { createTestContext, registeredClient, TestClient, type TestCtx } from './helpers.js';

let ctx: TestCtx;
beforeAll(async () => {
  ctx = await createTestContext();
});
afterAll(() => ctx.close());

describe('auth', () => {
  it('lets the first user register while registration is closed, then closes it', async () => {
    const info1 = await new TestClient(ctx.app).get('/api/info');
    expect(info1.json.registrationOpen).toBe(true);

    const a = new TestClient(ctx.app);
    const r = await a.post('/api/auth/register', { email: 'Owner@Example.com ', password: 'correct horse' });
    expect(r.status).toBe(201);
    expect(r.json.user.email).toBe('owner@example.com');
    expect(a.cookie).toMatch(/^ft_session=/);

    const r2 = await new TestClient(ctx.app).post('/api/auth/register', {
      email: 'other@example.com',
      password: 'whatever123',
    });
    expect(r2.status).toBe(403);
    expect((await new TestClient(ctx.app).get('/api/info')).json.registrationOpen).toBe(false);
  });

  it('validates credentials', async () => {
    const r = await new TestClient(ctx.app).post('/api/auth/login', { email: 'not-an-email', password: 'x' });
    expect(r.status).toBe(400);
    expect(r.json.error).toBe('validation');
  });

  it('logs in, reports the session user, and logs out', async () => {
    const c = new TestClient(ctx.app);
    expect((await c.get('/api/auth/me')).status).toBe(401);
    expect(
      (await c.post('/api/auth/login', { email: 'owner@example.com', password: 'wrong-password' })).status,
    ).toBe(401);
    expect(
      (await c.post('/api/auth/login', { email: 'owner@example.com', password: 'correct horse' })).status,
    ).toBe(200);
    expect((await c.get('/api/auth/me')).json.user.email).toBe('owner@example.com');
    const token = c.cookie!.split('=')[1]!;
    // Bearer works as well (scripts).
    expect(
      (await new TestClient(ctx.app, { authorization: `Bearer ${token}` }).get('/api/auth/me')).status,
    ).toBe(200);
    await c.post('/api/auth/logout');
    expect(
      (await new TestClient(ctx.app, { authorization: `Bearer ${token}` }).get('/api/auth/me')).status,
    ).toBe(401);
  });

  it('switches the bolus advice on only for the accounts in BOLUS_ACCOUNTS', async () => {
    const own = await createTestContext({
      env: { ALLOW_REGISTRATION: 'true', BOLUS_ACCOUNTS: ' Owner@Example.com, ,x@example.com' },
    });
    try {
      const owner = await registeredClient(own, 'owner@example.com');
      expect((await owner.get('/api/auth/me')).json.features).toEqual({ bolus: true });
      const other = await registeredClient(own, 'other@example.com');
      expect((await other.get('/api/auth/me')).json.features).toEqual({ bolus: false });
    } finally {
      await own.close();
    }
    expect(
      (await (await registeredClient(ctx, 'owner@example.com', 'correct horse')).get('/api/auth/me')).json
        .features,
    ).toEqual({ bolus: false });
  });

  it('marks the cookie Secure behind an HTTPS proxy', async () => {
    const c = new TestClient(ctx.app, { 'x-forwarded-proto': 'https' });
    const res = await ctx.app.request('/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-proto': 'https' },
      body: JSON.stringify({ email: 'owner@example.com', password: 'correct horse' }),
    });
    const cookie = res.headers.get('set-cookie')!;
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/Secure/);
    expect(cookie).toMatch(/SameSite=Lax/);
    void c;
  });

  it('rejects cross-origin state changes', async () => {
    const r = await new TestClient(ctx.app, {
      origin: 'https://evil.example',
      host: 'fleisch-teufel.avernus.cloud',
    }).post('/api/auth/login', {
      email: 'owner@example.com',
      password: 'correct horse',
    });
    expect(r.status).toBe(403);
    const ok = await new TestClient(ctx.app, {
      origin: 'https://fleisch-teufel.avernus.cloud',
      host: 'fleisch-teufel.avernus.cloud',
    }).post('/api/auth/login', { email: 'owner@example.com', password: 'correct horse' });
    expect(ok.status).toBe(200);
  });

  it('changes the password and signs out other devices', async () => {
    const phone = new TestClient(ctx.app);
    const laptop = new TestClient(ctx.app);
    await phone.post('/api/auth/login', { email: 'owner@example.com', password: 'correct horse' });
    await laptop.post('/api/auth/login', { email: 'owner@example.com', password: 'correct horse' });
    expect(
      (await phone.post('/api/auth/password', { currentPassword: 'nope', newPassword: 'battery staple' }))
        .status,
    ).toBe(401);
    expect(
      (
        await phone.post('/api/auth/password', {
          currentPassword: 'correct horse',
          newPassword: 'battery staple',
        })
      ).status,
    ).toBe(200);
    expect((await phone.get('/api/auth/me')).status).toBe(200);
    expect((await laptop.get('/api/auth/me')).status).toBe(401);
    expect(
      (
        await new TestClient(ctx.app).post('/api/auth/login', {
          email: 'owner@example.com',
          password: 'battery staple',
        })
      ).status,
    ).toBe(200);
  });

  it('lists the devices of an account and signs one out', async () => {
    const own = await createTestContext({ env: { ALLOW_REGISTRATION: 'true' } });
    try {
      const phone = new TestClient(own.app, { 'user-agent': 'iPhone Safari' });
      expect(
        (await phone.post('/api/auth/register', { email: 'devices@example.com', password: 'correct horse' }))
          .status,
      ).toBe(201);
      const laptop = new TestClient(own.app, { 'user-agent': 'Firefox' });
      await laptop.post('/api/auth/login', { email: 'devices@example.com', password: 'correct horse' });
      const list = (await phone.get('/api/auth/sessions')).json.sessions as {
        id: string;
        current: boolean;
        userAgent: string;
      }[];
      expect(list).toHaveLength(2);
      expect(list.find((s) => s.current)?.userAgent).toBe('iPhone Safari');
      const other = list.find((s) => !s.current)!;
      expect((await phone.req('DELETE', `/api/auth/sessions/${other.id}`)).status).toBe(200);
      expect((await laptop.get('/api/auth/me')).status).toBe(401);
      expect((await phone.get('/api/auth/me')).status).toBe(200);
      expect((await phone.req('DELETE', `/api/auth/sessions/${other.id}`)).status).toBe(404);
    } finally {
      await own.close();
    }
  });

  it('deletes an account with its data after the password is typed again', async () => {
    const own = await createTestContext({ env: { ALLOW_REGISTRATION: 'true' } });
    try {
      const c = new TestClient(own.app);
      await c.post('/api/auth/register', { email: 'bye@example.com', password: 'correct horse' });
      await c.post('/api/sync/push', {
        records: [
          {
            table: 'weightEntries',
            data: { id: 'w:2026-10-07', updatedAt: 1, deleted: false, date: '2026-10-07', kg: 80 },
          },
          {
            table: 'trainingPlans',
            data: { id: 'plan', updatedAt: 1, deleted: false, name: 'Plan', units: [], cycle: [] },
          },
          {
            table: 'trainingSessions',
            data: {
              ...{ id: 'ts:unitaaaaaa:2026-10-07:0', updatedAt: 1, deleted: false, planId: 'plan' },
              ...{ unitId: 'unitaaaaaa', date: '2026-10-07', state: 'done' },
            },
          },
          {
            table: 'trainingRows',
            data: {
              ...{ id: 'tr:unitaaaaaa:2026-10-07:0:exrowing00', updatedAt: 1, deleted: false },
              ...{ sessionId: 'ts:unitaaaaaa:2026-10-07:0', exerciseId: 'exrowing00', name: 'Rudern' },
              ...{ position: 0, extra: false, skipped: false, sets: {} },
            },
          },
          {
            table: 'trainingChanges',
            data: {
              ...{ id: 'change', updatedAt: 1, deleted: false, sessionId: 'ts:unitaaaaaa:2026-10-07:0' },
              ...{ kind: 'date', place: 'date', label: 'Datum', at: 1 },
            },
          },
        ],
      });
      const tables = [
        'weight_entries',
        'training_plans',
        'training_sessions',
        'training_rows',
        'training_changes',
      ];
      const count = async (t: string) =>
        (await own.db.$client`select count(*)::int as n from ${own.db.$client(t)}`)[0]!.n as number;
      for (const t of tables) expect(await count(t), t).toBe(1);
      expect((await c.req('DELETE', '/api/auth/account', { password: 'wrong' })).status).toBe(401);
      expect((await c.req('DELETE', '/api/auth/account', { password: 'correct horse' })).status).toBe(200);
      expect((await c.get('/api/auth/me')).status).toBe(401);
      expect(
        (
          await new TestClient(own.app).post('/api/auth/login', {
            email: 'bye@example.com',
            password: 'correct horse',
          })
        ).status,
      ).toBe(401);
      for (const t of tables) expect(await count(t), t).toBe(0);
    } finally {
      await own.close();
    }
  });

  it('ends a session two years after it was created, however active it is', async () => {
    const c = new TestClient(ctx.app);
    expect(
      (await c.post('/api/auth/login', { email: 'owner@example.com', password: 'battery staple' })).status,
    ).toBe(200);
    expect((await c.get('/api/auth/me')).status).toBe(200);
    await ctx.db.execute(
      sql`update sessions set created_at = now() - interval '3 years', last_seen_at = now() - interval '2 days' where user_id in (select id from users where email = 'owner@example.com')`,
    );
    expect((await c.get('/api/auth/me')).status).toBe(401);
  });

  it('rate-limits repeated failed logins', async () => {
    const c = new TestClient(ctx.app, { 'x-forwarded-for': '203.0.113.9' });
    const statuses: number[] = [];
    for (let i = 0; i < 12; i++)
      statuses.push(
        (await c.post('/api/auth/login', { email: 'brute@example.com', password: 'guess-' + i })).status,
      );
    expect(statuses.slice(0, 10)).toEqual(Array(10).fill(401));
    expect(statuses.at(-1)).toBe(429);
  });

  it('slows the account down after failures from elsewhere but never locks out the right password', async () => {
    const own = await createTestContext({ env: { ALLOW_REGISTRATION: 'true' } });
    try {
      const c = new TestClient(own.app, { 'x-forwarded-for': '203.0.113.10' });
      expect(
        (await c.post('/api/auth/register', { email: 'locked@example.com', password: 'correct horse' }))
          .status,
      ).toBe(201);
      const other = new TestClient(own.app, { 'x-forwarded-for': '203.0.113.11' });
      for (let i = 0; i < 10; i++)
        await other.post('/api/auth/login', { email: 'locked@example.com', password: 'guess-' + i });
      // The guessing IP is locked for this account (and as an IP).
      expect(
        (await other.post('/api/auth/login', { email: 'locked@example.com', password: 'correct horse' }))
          .status,
      ).toBe(429);
      // The owner from another IP gets in, only slower.
      const owner = new TestClient(own.app, { 'x-forwarded-for': '203.0.113.12' });
      const started = Date.now();
      const res = await owner.post('/api/auth/login', {
        email: 'locked@example.com',
        password: 'correct horse',
      });
      expect(res.status).toBe(200);
      expect(Date.now() - started).toBeGreaterThanOrEqual(LOGIN_SLOWDOWN_MS - 50);
      // Another account is not slowed down.
      const quick = Date.now();
      expect(
        (await owner.post('/api/auth/login', { email: 'nobody@example.com', password: 'x'.repeat(10) }))
          .status,
      ).toBe(401);
      expect(Date.now() - quick).toBeLessThan(LOGIN_SLOWDOWN_MS);
    } finally {
      await own.close();
    }
  });

  it('limits password guesses with a signed-in session (password change, account deletion)', async () => {
    const own = await createTestContext({ env: { ALLOW_REGISTRATION: 'true' } });
    try {
      const c = new TestClient(own.app);
      await c.post('/api/auth/register', { email: 'guess@example.com', password: 'correct horse' });
      const statuses: number[] = [];
      for (let i = 0; i < 6; i++)
        statuses.push(
          (await c.post('/api/auth/password', { currentPassword: 'guess-' + i, newPassword: 'new password' }))
            .status,
        );
      for (let i = 0; i < 5; i++)
        statuses.push((await c.req('DELETE', '/api/auth/account', { password: 'guess-x' + i })).status);
      expect(statuses.slice(0, 10)).toEqual(Array(10).fill(401));
      expect(statuses.at(-1)).toBe(429);
      // The right password is refused as well while the limit holds.
      expect(
        (
          await c.post('/api/auth/password', {
            currentPassword: 'correct horse',
            newPassword: 'new password',
          })
        ).status,
      ).toBe(429);
    } finally {
      await own.close();
    }
  });
});

describe('registration', () => {
  it('answers a duplicate email with 409 and a simultaneous first user with 403', async () => {
    const own = await createTestContext();
    try {
      const results = await Promise.all(
        ['a@example.com', 'b@example.com', 'c@example.com'].map((email) =>
          new TestClient(own.app).post('/api/auth/register', { email, password: 'correct horse' }),
        ),
      );
      expect(results.map((r) => r.status).sort()).toEqual([201, 403, 403]);
      const winner = results.find((r) => r.status === 201)!.json.user.email as string;
      expect(
        (
          await new TestClient(own.app).post('/api/auth/register', {
            email: winner,
            password: 'correct horse',
          })
        ).status,
      ).toBe(403);
    } finally {
      await own.close();
    }
    const open = await createTestContext({ env: { ALLOW_REGISTRATION: 'true' } });
    try {
      const reg = (email: string) =>
        new TestClient(open.app).post('/api/auth/register', { email, password: 'correct horse' });
      expect((await reg('dup@example.com')).status).toBe(201);
      const dup = await reg('dup@example.com');
      expect(dup.status).toBe(409);
      expect(dup.json.error).toBe('email_taken');
    } finally {
      await open.close();
    }
  });

  it('counts registrations by the address the proxy appended, not by a forged first hop', async () => {
    const own = await createTestContext({ env: { ALLOW_REGISTRATION: 'true', REGISTER_RATE_LIMIT: '2' } });
    try {
      const reg = (i: number, xff: string) =>
        new TestClient(own.app, { 'x-forwarded-for': xff }).post('/api/auth/register', {
          email: `spam${i}@example.com`,
          password: 'correct horse',
        });
      expect((await reg(1, '198.51.100.7')).status).toBe(201);
      expect((await reg(2, '198.51.100.7')).status).toBe(201);
      expect((await reg(3, '198.51.100.7')).status).toBe(429);
      // A client-set first hop changes nothing: the proxy's entry is the last one.
      expect((await reg(4, '2.2.2.2, 198.51.100.7')).status).toBe(429);
      expect((await reg(5, '3.3.3.3,198.51.100.7')).status).toBe(429);
      expect((await reg(6, '198.51.100.8')).status).toBe(201);
    } finally {
      await own.close();
    }
  });
});

describe('registration flag', () => {
  it('allows further users when ALLOW_REGISTRATION=true', async () => {
    const open = await createTestContext({ env: { ALLOW_REGISTRATION: 'true' } });
    try {
      expect(
        (await new TestClient(open.app).post('/api/auth/register', { email: 'a@x.de', password: '12345678' }))
          .status,
      ).toBe(201);
      expect(
        (await new TestClient(open.app).post('/api/auth/register', { email: 'b@x.de', password: '12345678' }))
          .status,
      ).toBe(201);
      expect(
        (await new TestClient(open.app).post('/api/auth/register', { email: 'b@x.de', password: '12345678' }))
          .status,
      ).toBe(409);
    } finally {
      await open.close();
    }
  });
});
