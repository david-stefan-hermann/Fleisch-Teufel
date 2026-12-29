/** The connection pool after the database was away: a TCP proxy in front of PostgreSQL plays its restart. */
import { sql } from 'drizzle-orm';
import { connect, createServer, type AddressInfo, type Server, type Socket } from 'node:net';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createDb, type Db } from '../src/db/client.js';
import { createTestContext, type TestCtx } from './helpers.js';

let ctx: TestCtx;
let db: Db;
let proxy: Server;
let port = 0;
const sockets = new Set<Socket>();

async function openProxy() {
  const target = new URL(ctx.deps.env.DATABASE_URL);
  proxy = createServer((client) => {
    const server = connect(Number(target.port), target.hostname);
    for (const s of [client, server]) {
      sockets.add(s);
      s.on('error', () => {});
      s.on('close', () => {
        client.destroy();
        server.destroy();
        sockets.delete(s);
      });
    }
    client.pipe(server).pipe(client);
  });
  await new Promise<void>((done) => proxy.listen(port, '127.0.0.1', done));
  port = (proxy.address() as AddressInfo).port;
}

async function closeProxy() {
  const closed = new Promise((done) => proxy.close(done));
  for (const s of sockets) s.destroy();
  await closed;
}

beforeAll(async () => {
  ctx = await createTestContext();
  await openProxy();
  const url = new URL(ctx.deps.env.DATABASE_URL);
  url.port = String(port);
  db = createDb(url.href);
});
afterAll(async () => {
  await db.$client.end({ timeout: 1 });
  await closeProxy();
  await ctx.close();
});

const ping = () => db.execute(sql`select 1`);

it('answers again within seconds after the database was away under load', async () => {
  await Promise.all(Array.from({ length: 20 }, ping));

  await closeProxy();
  // Every failed attempt lengthens the pool's wait, and up to ten connections try at once.
  const until = Date.now() + 5_000;
  while (Date.now() < until) {
    const tried = await Promise.allSettled(Array.from({ length: 20 }, ping));
    expect(tried.every((r) => r.status === 'rejected')).toBe(true);
    await new Promise((done) => setTimeout(done, 50));
  }

  await openProxy();
  const start = Date.now();
  await expect
    .poll(
      () =>
        ping().then(
          () => true,
          () => false,
        ),
      { timeout: 20_000, interval: 100 },
    )
    .toBe(true);
  expect(Date.now() - start).toBeLessThan(3_000);
}, 40_000);
