/** Accesses for programs and the shopping list API they open. */
import {
  formerGroups,
  MAX_SHOPPING_TEXT,
  uuidv7,
  SYNC_SCHEMAS,
  type ShoppingItem,
  type ShoppingList,
  type SyncTable,
} from '@ft/shared';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { apiTokens, shoppingItems } from '../src/db/schema.js';
import { API_REQUESTS_PER_HOUR } from '../src/shopping/access.js';
import { MAX_API_LIST_ENTRIES } from '../src/shopping/service.js';
import { createTestContext, registeredClient, TestClient, type TestCtx } from './helpers.js';

let ctx: TestCtx;
let alice: TestClient;
let bob: TestClient;
let program: TestClient;

beforeAll(async () => {
  ctx = await createTestContext({ env: { ALLOW_REGISTRATION: 'true' } });
  alice = await registeredClient(ctx, 'shop-alice@example.com');
  bob = await registeredClient(ctx, 'shop-bob@example.com');
  program = withToken((await newToken(alice, 'Küche')).token);
});
afterAll(() => ctx.close());

const withToken = (token: string, ip = '10.0.0.1') =>
  new TestClient(ctx.app, { authorization: `Bearer ${token}`, 'x-forwarded-for': ip });

async function newToken(c: TestClient, name: string): Promise<{ id: string; token: string }> {
  const r = await c.post('/api/shopping/tokens', { name });
  expect(r.status).toBe(201);
  return r.json;
}

async function pullAll(c: TestClient, since = 0) {
  const out: { table: SyncTable; data: any }[] = [];
  for (let cursor = since; ;) {
    const r = await c.get(`/api/sync/pull?since=${cursor}`);
    expect(r.status).toBe(200);
    out.push(...r.json.changes);
    cursor = r.json.cursor;
    if (!r.json.hasMore) return { changes: out, cursor };
  }
}

const push = async (c: TestClient, ...records: { table: SyncTable; data: object }[]) => {
  const r = await c.post('/api/sync/push', { records });
  expect(r.json).toMatchObject({ applied: records.length, stale: [], rejected: [] });
};

async function newList(name = 'Wochenende', texts: string[] = []) {
  const { id } = (await program.post('/api/shopping/lists', { name })).json as { id: string };
  if (texts.length === 0) return { id, ids: [] as string[] };
  const r = await program.post(`/api/shopping/lists/${id}/items`, { items: texts.map((text) => ({ text })) });
  expect(r.status).toBe(201);
  return { id, ids: r.json.items.map((i: { id: string }) => i.id) as string[] };
}

const read = async (id: string) => (await program.get(`/api/shopping/lists/${id}`)).json;
const texts = (entries: { text: string }[]) => entries.map((e) => e.text);

describe('accesses', () => {
  it('shows a token once, stores only its hash, and ends one without the others', async () => {
    const c = await registeredClient(ctx, 'shop-tokens@example.com');
    const first = await newToken(c, '  Home\nAssistant ');
    const second = await newToken(c, 'Claude');
    expect(first.token).toMatch(/^ftsl_[\w-]{43}$/);

    let { tokens } = (await c.get('/api/shopping/tokens')).json;
    expect(tokens).toHaveLength(2);
    expect(tokens.map((t: { name: string }) => t.name).sort()).toEqual(['Claude', 'Home Assistant']);
    expect(JSON.stringify(tokens)).not.toContain('ftsl_');
    const [row] = await ctx.db.select().from(apiTokens).where(eq(apiTokens.id, first.id));
    expect(JSON.stringify(row)).not.toContain(first.token.slice(5));

    expect((await withToken(first.token).get('/api/shopping/lists')).status).toBe(200);
    ({ tokens } = (await c.get('/api/shopping/tokens')).json);
    const used = (id: string) => tokens.find((t: { id: string }) => t.id === id).lastUsedAt;
    expect(used(first.id)).toEqual(expect.any(Number));
    expect(used(second.id)).toBeNull();

    expect((await c.req('DELETE', `/api/shopping/tokens/${first.id}`)).status).toBe(200);
    expect((await withToken(first.token).get('/api/shopping/lists')).status).toBe(401);
    expect((await withToken(second.token).get('/api/shopping/lists')).status).toBe(200);
    expect((await c.req('DELETE', `/api/shopping/tokens/${first.id}`)).status).toBe(404);
  });

  it('replaces an access: the old one ends with the new one, also at the limit, never one of another account', async () => {
    const c = await registeredClient(ctx, 'shop-replace@example.com');
    const old = await newToken(c, 'Home Assistant');
    for (let i = 1; i < 20; i++) await newToken(c, `Programm ${i}`);
    const foreign = await newToken(alice, 'fremd');
    const replace = (id: string) => c.post('/api/shopping/tokens', { name: 'Home Assistant', replaces: id });
    const refused = await replace(foreign.id);
    expect(refused.status).toBe(404);
    expect(refused.json).toEqual({ error: 'not_found' });
    expect((await withToken(foreign.token).get('/api/shopping/lists')).status).toBe(200);
    const made = await replace(old.id);
    expect(made.status).toBe(201);
    expect((await withToken(old.token).get('/api/shopping/lists')).status).toBe(401);
    expect((await withToken(made.json.token).get('/api/shopping/lists')).status).toBe(200);
    // The answer holds the new token, as without `replaces`, and nothing of the one before; the list holds none at all.
    expect(Object.keys(made.json).sort()).toEqual(['id', 'name', 'token']);
    expect(made.json.token).not.toBe(old.token);
    expect(JSON.stringify(made.json)).not.toContain(old.token);
    const list = (await c.get('/api/shopping/tokens')).json;
    expect(list.tokens).toHaveLength(20);
    for (const row of list.tokens)
      expect(Object.keys(row).sort()).toEqual(['createdAt', 'id', 'lastUsedAt', 'name']);
    const text = JSON.stringify([refused.json, list]);
    for (const secret of [old.token, foreign.token, made.json.token]) expect(text).not.toContain(secret);
  });

  it('creates nothing when the access to replace is gone, also for two calls at once', async () => {
    const c = bob;
    const names = async () =>
      ((await c.get('/api/shopping/tokens')).json.tokens as { name: string }[]).map((t) => t.name);
    const old = await newToken(c, 'Skript');
    const replace = () => c.post('/api/shopping/tokens', { name: 'Skript', replaces: old.id });
    const both = await Promise.all([replace(), replace()]);
    expect(both.map((r) => r.status).sort()).toEqual([201, 404]);
    expect(await names()).toEqual(['Skript']);
    // The answer was lost and the person tries once more.
    const again = await replace();
    expect(again.status).toBe(404);
    expect(again.json).toEqual({ error: 'not_found' });
    expect(await names()).toEqual(['Skript']);
    for (const { id } of (await c.get('/api/shopping/tokens')).json.tokens)
      await c.req('DELETE', `/api/shopping/tokens/${id}`);
  });

  it('opens the shopping lists and nothing else', async () => {
    const { token } = await newToken(alice, 'nur Listen');
    const c = withToken(token);
    for (const path of [
      '/api/sync/pull?since=0',
      '/api/auth/me',
      '/api/auth/sessions',
      '/api/steps/status',
      '/api/shopping/tokens',
      '/api/photos/x',
      '/api/ai/status',
    ])
      expect((await c.get(path)).status, path).toBe(401);
    expect((await c.post('/api/shopping/tokens', { name: 'mehr' })).status).toBe(401);
    expect((await c.post('/api/steps/import', {})).status).toBe(401);
    expect((await c.post('/api/ai/shopping-sort', {})).status).toBe(401);
    expect((await c.post('/api/sync/push', { records: [] })).status).toBe(401);
  });

  it('takes neither a session nor a steps token, and revokes no steps token', async () => {
    expect((await alice.get('/api/shopping/lists')).status).toBe(401);
    const session = alice.cookie!.replace('ft_session=', '');
    expect((await withToken(session, '10.0.0.2').get('/api/shopping/lists')).status).toBe(401);
    const steps = (await alice.post('/api/steps/token')).json.token as string;
    expect((await withToken(steps, '10.0.0.2').get('/api/shopping/lists')).status).toBe(401);

    const [row] = await ctx.db.select().from(apiTokens).where(eq(apiTokens.kind, 'steps'));
    expect((await alice.req('DELETE', `/api/shopping/tokens/${row!.id}`)).status).toBe(404);
    // A new steps token replaces the old one and leaves the shopping tokens alone.
    const before = (await alice.get('/api/shopping/tokens')).json.tokens.length;
    const next = (await alice.post('/api/steps/token')).json.token as string;
    const importWith = (t: string) =>
      withToken(t, '10.0.0.3').post('/api/steps/import', { stepDates: [], stepValues: [] });
    expect((await importWith(steps)).status).toBe(401);
    expect((await importWith(next)).status).toBe(200);
    expect((await alice.get('/api/shopping/tokens')).json.tokens).toHaveLength(before);
  });

  it('keeps accounts apart', async () => {
    const { id } = await newToken(alice, 'von Alice');
    expect((await bob.req('DELETE', `/api/shopping/tokens/${id}`)).status).toBe(404);
    expect((await bob.get('/api/shopping/tokens')).json.tokens).toEqual([]);
  });

  it('allows 20 per account, also when asked at once', async () => {
    const c = await registeredClient(ctx, 'shop-many@example.com');
    const all = await Promise.all(
      Array.from({ length: 23 }, (_, i) => c.post('/api/shopping/tokens', { name: `P${i}` })),
    );
    expect(all.filter((r) => r.status === 201)).toHaveLength(20);
    expect(all.find((r) => r.status !== 201)).toMatchObject({ status: 409, json: { error: 'token_limit' } });
    for (const name of ['', '  ', 'x'.repeat(61), 5])
      expect((await c.post('/api/shopping/tokens', { name })).status).toBe(400);
  });

  it('locks an address after 20 wrong tokens', async () => {
    const wrong = withToken('ftsl_falsch', '10.9.9.9');
    for (let i = 0; i < 20; i++) expect((await wrong.get('/api/shopping/lists')).status).toBe(401);
    expect(await wrong.get('/api/shopping/lists')).toMatchObject({
      status: 429,
      json: { error: 'too_many_requests' },
    });
    expect((await program.get('/api/shopping/lists')).status).toBe(200);
  });

  it('limits the requests of one access per hour', async () => {
    const c = withToken((await newToken(alice, 'eifrig')).token);
    for (let i = 0; i < API_REQUESTS_PER_HOUR; i += 50)
      await Promise.all(Array.from({ length: 50 }, () => c.get('/api/shopping/lists/none')));
    const r = await c.get('/api/shopping/lists');
    expect(r).toMatchObject({ status: 429, json: { error: 'too_many_requests' } });
    expect(Number(r.headers.get('retry-after'))).toBeGreaterThan(0);
    expect((await program.get('/api/shopping/lists')).status).toBe(200);
  });
});

describe('shopping lists for programs', () => {
  it('creates a list, adds, ticks, takes back and deletes; the devices get valid records', async () => {
    const { cursor } = await pullAll(alice);
    const { id, ids } = await newList('Grillen', ['Kohle', ' Senf\nmittelscharf ', 'Brot']);
    expect(await read(id)).toEqual({
      id,
      name: 'Grillen',
      openCount: 3,
      doneCount: 0,
      items: [
        { id: ids[0], text: 'Kohle', photoCount: 0 },
        { id: ids[1], text: 'Senf mittelscharf', photoCount: 0 },
        { id: ids[2], text: 'Brot', photoCount: 0 },
      ],
      groups: [],
      done: [],
    });

    const tick = (item: string, done: boolean) =>
      program.req('PUT', `/api/shopping/items/${item}/done`, { done });
    expect((await tick(ids[0]!, true)).json).toEqual({
      id: ids[0],
      done: true,
      doneAt: expect.any(Number),
    });
    let list = await read(id);
    expect(list).toMatchObject({ openCount: 2, doneCount: 1 });
    expect(list.done).toMatchObject([{ id: ids[0], text: 'Kohle', doneAt: expect.any(Number) }]);
    expect((await program.get('/api/shopping/lists')).json.lists).toContainEqual({
      id,
      name: 'Grillen',
      openCount: 2,
      doneCount: 1,
    });

    // Where the app shows a ticked entry is no matter of the program: put away it reads the same.
    const before = await read(id);
    const check = (await pullAll(alice)).changes.find((c) => c.data.id === `sc:${ids[0]}`)!.data as Record<
      string,
      number
    >;
    const away = { ...check, hiddenAt: check.doneAt!, updatedAt: check.updatedAt! + 1 };
    await alice.post('/api/sync/push', { records: [{ table: 'shoppingChecks', data: away }] });
    expect(await read(id)).toEqual(before);

    // Ticking again writes nothing, so no device has to pull.
    const after = (await pullAll(alice)).cursor;
    expect((await tick(ids[0]!, true)).json.doneAt).toBe(list.done[0].doneAt);
    expect((await pullAll(alice, after)).changes).toEqual([]);
    expect((await tick(ids[0]!, false)).json).toEqual({ id: ids[0], done: false, doneAt: null });
    const back = (await pullAll(alice)).changes.find((c) => c.data.id === `sc:${ids[0]}`)!;
    expect(back.data).toMatchObject({ doneAt: null, hiddenAt: null });
    // Back at its old place.
    expect(texts((await read(id)).items)[0]).toBe('Kohle');

    expect((await program.req('DELETE', `/api/shopping/items/${ids[2]}`)).status).toBe(200);
    list = await read(id);
    expect(texts(list.items)).toEqual(['Kohle', 'Senf mittelscharf']);

    const { changes } = await pullAll(alice, cursor);
    expect(changes.map((c) => c.table).sort()).toEqual([
      'shoppingChecks',
      'shoppingItems',
      'shoppingItems',
      'shoppingItems',
      'shoppingLists',
    ]);
    for (const c of changes) expect(SYNC_SCHEMAS[c.table].safeParse(c.data).success).toBe(true);
    expect(changes.find((c) => c.data.id === ids[2])!.data.deleted).toBe(true);
  });

  it('moves a list to the trash: its entries stay and come back with it', async () => {
    const { id, ids } = await newList('Alt', ['Reis']);
    expect((await program.req('DELETE', `/api/shopping/lists/${id}`)).status).toBe(200);
    for (const r of [
      await program.get(`/api/shopping/lists/${id}`),
      await program.req('DELETE', `/api/shopping/lists/${id}`),
      await program.post(`/api/shopping/lists/${id}/items`, { items: [{ text: 'x' }] }),
      await program.req('PUT', `/api/shopping/items/${ids[0]}/done`, { done: true }),
      await program.req('DELETE', `/api/shopping/items/${ids[0]}`),
      await program.post('/api/shopping/lists', { id, name: 'Alt' }),
    ])
      expect(r).toMatchObject({ status: 404, json: { error: 'not_found' } });
    const { changes } = await pullAll(alice);
    const list = changes.find((c) => c.data.id === id)!.data as ShoppingList;
    expect(list).toMatchObject({ deleted: true, purgedAt: null });
    expect(changes.find((c) => c.data.id === ids[0])!.data.deleted).toBe(false);

    await push(alice, {
      table: 'shoppingLists',
      data: { ...list, deleted: false, updatedAt: list.updatedAt + 1 },
    });
    expect(texts((await read(id)).items)).toEqual(['Reis']);
  });

  it('is safe to repeat with ids of its own', async () => {
    const create = () => program.post('/api/shopping/lists', { id: 'ha:list-1', name: 'Vorrat' });
    expect(await create()).toMatchObject({ status: 201, json: { id: 'ha:list-1', created: true } });
    expect(await create()).toMatchObject({ status: 200, json: { created: false, name: 'Vorrat' } });

    const add = (...items: object[]) => program.post('/api/shopping/lists/ha:list-1/items', { items });
    const milk = { id: 'ha:1', text: 'Milch' };
    expect(await add(milk)).toMatchObject({ status: 201, json: { items: [{ id: 'ha:1', created: true }] } });
    const { cursor } = await pullAll(alice);
    expect(await add({ ...milk, text: 'Anderes' })).toMatchObject({
      status: 200,
      json: { items: [{ id: 'ha:1', created: false }] },
    });
    expect((await pullAll(alice, cursor)).changes).toEqual([]);
    // A deleted entry is not brought back by a late repetition, a new one beside it is added.
    await program.req('DELETE', '/api/shopping/items/ha:1');
    expect((await add(milk, { id: 'ha:2', text: 'Eier' })).json.items).toEqual([
      { id: 'ha:1', created: false },
      { id: 'ha:2', created: true },
    ]);
    expect(texts((await read('ha:list-1')).items)).toEqual(['Eier']);
    expect((await add({ id: 'ha:3', text: 'a' }, { id: 'ha:3', text: 'b' })).status).toBe(400);
  });

  it('shows groups, adds into one and counts photos without showing them', async () => {
    const { id, ids } = await newList('Mit Gruppen', ['Apfel']);
    const other = await newList('Andere');
    const base = { updatedAt: Date.now(), deleted: false };
    const group = (gid: string, listId: string, name: string, position: number) => ({
      table: 'shoppingGroups' as const,
      data: { ...base, id: gid, listId, name, position },
    });
    const photo = (pid: string, itemId: string) => ({
      table: 'shoppingPhotos' as const,
      data: { ...base, id: pid, itemId, photoId: `pic-${pid}`, position: 1 },
    });
    const hidden = { ...base, listId: id, groupId: null, text: 'Fotos', autoNamed: true, position: 9 };
    await push(
      alice,
      group('g-obst', id, 'Obst', 1),
      group('g-leer', id, 'Leer', 2),
      group('g-fremd', other.id, 'Fremd', 1),
      photo('ph1', ids[0]!),
      photo('ph2', ids[0]!),
      { table: 'shoppingItems', data: { ...hidden, id: 'auto-1' } },
    );

    const add = (groupId: string) =>
      program.post(`/api/shopping/lists/${id}/items`, { groupId, items: [{ text: 'Birne' }] });
    expect((await add('g-obst')).status).toBe(201);
    for (const g of ['g-fremd', 'g-gibtsnicht'])
      expect(await add(g)).toMatchObject({ status: 404, json: { error: 'group_not_found' } });

    const list = await read(id);
    expect(list.items).toEqual([{ id: ids[0], text: 'Apfel', photoCount: 2 }]);
    expect(list.groups).toMatchObject([
      { id: 'g-obst', name: 'Obst', items: [{ text: 'Birne' }] },
      { id: 'g-leer', name: 'Leer', items: [] },
    ]);
    expect(JSON.stringify(list)).not.toContain('pic-');
    // An entry made for photos that has none is not there, as in the app.
    expect((await program.req('DELETE', '/api/shopping/items/auto-1')).status).toBe(404);

    expect((await program.req('DELETE', `/api/shopping/items/${ids[0]}`)).status).toBe(200);
    const { changes } = await pullAll(alice);
    expect(changes.filter((c) => c.table === 'shoppingPhotos').map((c) => c.data.deleted)).toEqual([
      true,
      true,
    ]);
  });

  it('beats a version from a device whose clock runs ahead', async () => {
    const { id, ids } = await newList('Uhr', ['Tee']);
    const item = (await pullAll(alice)).changes.find((c) => c.data.id === ids[0])!.data as ShoppingItem;
    const ahead = Date.now() + 2 * 60_000;
    const check = { id: `sc:${ids[0]}`, itemId: ids[0], doneAt: ahead, updatedAt: ahead, deleted: false };
    await push(
      alice,
      { table: 'shoppingItems', data: { ...item, text: 'Kaffee', updatedAt: ahead } },
      { table: 'shoppingChecks', data: check },
    );
    await program.req('PUT', `/api/shopping/items/${ids[0]}/done`, { done: false });
    expect(texts((await read(id)).items)).toEqual(['Kaffee']);
    await program.req('DELETE', `/api/shopping/items/${ids[0]}`);
    const [row] = await ctx.db.select().from(shoppingItems).where(eq(shoppingItems.id, ids[0]!));
    expect(row).toMatchObject({ deleted: true, text: 'Kaffee', updatedAt: ahead + 1 });
  });

  it('shows and changes nothing of another account', async () => {
    const { id, ids } = await newList('Privat', ['Geheim']);
    const other = withToken((await newToken(bob, 'Bob')).token);
    expect((await other.get('/api/shopping/lists')).json).toEqual({ lists: [] });
    for (const r of [
      await other.get(`/api/shopping/lists/${id}`),
      await other.req('DELETE', `/api/shopping/lists/${id}`),
      await other.post(`/api/shopping/lists/${id}/items`, { items: [{ text: 'x' }] }),
      await other.req('PUT', `/api/shopping/items/${ids[0]}/done`, { done: true }),
      await other.req('DELETE', `/api/shopping/items/${ids[0]}`),
    ])
      expect(r.status).toBe(404);
    // The same id in two accounts are two lists.
    expect((await other.post('/api/shopping/lists', { id, name: 'Bobs' })).status).toBe(201);
    expect(await read(id)).toMatchObject({ name: 'Privat', openCount: 1 });
  });

  it('checks and limits what it is given', async () => {
    const { id } = await newList('Grenzen');
    const add = (body: unknown) => program.post(`/api/shopping/lists/${id}/items`, body);
    const bad = [
      {},
      { items: [] },
      { items: Array.from({ length: 101 }, () => ({ text: 'x' })) },
      { items: [{ text: ' \n ' }] },
      { items: [{ text: 'x'.repeat(MAX_SHOPPING_TEXT + 1) }] },
      { items: [{ text: 'a\0b' }] },
      { items: [{ text: 'halb \ud83c' }] },
      { items: [{ text: 5 }] },
      { items: [{ id: 'mit leer', text: 'x' }] },
      { items: [{ id: 'x'.repeat(61), text: 'x' }] },
    ];
    for (const body of bad)
      expect(await add(body), JSON.stringify(body).slice(0, 60)).toMatchObject({
        status: 400,
        json: { error: 'validation' },
      });
    expect((await add({ items: [{ text: 'x'.repeat(MAX_SHOPPING_TEXT) }, { text: '🍎' }] })).status).toBe(
      201,
    );
    expect((await add({ items: [{ text: 'x'.repeat(600_000) }] })).status).toBe(413);
    for (const name of ['', 'x'.repeat(121)])
      expect((await program.post('/api/shopping/lists', { name })).status).toBe(400);
    for (const path of ['lists/%00', `lists/${'x'.repeat(80)}`])
      expect((await program.get(`/api/shopping/${path}`)).status).toBe(404);
    expect((await program.req('PUT', '/api/shopping/items/x/done', { done: 'ja' })).status).toBe(400);
  });

  it('stops filling a list at its limit', async () => {
    const { id } = await newList('Voll');
    const add = (n: number) =>
      program.post(`/api/shopping/lists/${id}/items`, {
        items: Array.from({ length: n }, () => ({ text: 'x' })),
      });
    for (let i = 0; i < MAX_API_LIST_ENTRIES; i += 100) expect((await add(100)).status).toBe(201);
    expect(await add(1)).toMatchObject({ status: 409, json: { error: 'limit_reached' } });
  });

  it('an entry added without a group does not make the app forget the group it learned', async () => {
    const { id } = await newList('Gelernt');
    const base = { updatedAt: Date.now(), deleted: false };
    const gid = uuidv7();
    await push(
      alice,
      { table: 'shoppingGroups', data: { ...base, id: gid, listId: id, name: 'Kühlregal', position: 1 } },
      {
        table: 'shoppingItems',
        data: {
          ...base,
          id: uuidv7(),
          listId: id,
          groupId: gid,
          text: 'Milch',
          autoNamed: null,
          position: 2,
        },
      },
    );
    const r = await program.post(`/api/shopping/lists/${id}/items`, { items: [{ text: 'milch' }] });
    expect(r.status).toBe(201);
    const { changes } = await pullAll(alice);
    const mine = <T>(table: SyncTable) => changes.filter((c) => c.table === table).map((c) => c.data as T);
    const items = mine<ShoppingItem>('shoppingItems').filter((i) => i.listId === id);
    expect(items).toHaveLength(2);
    const groups = mine<any>('shoppingGroups');
    expect(formerGroups(id, { groups, items }).get('milch')).toBe(gid);
  });

  it('logs no text when the database fails', async () => {
    const { id } = await newList('Fehler');
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    const failing = vi.spyOn(ctx.db, 'transaction').mockImplementationOnce(() => {
      const cause = new Error('connection lost');
      return Promise.reject(new Error('Failed query: insert … params: Geheimtext', { cause }));
    });
    const r = await program.post(`/api/shopping/lists/${id}/items`, { items: [{ text: 'Geheimtext' }] });
    expect(r).toMatchObject({ status: 500, json: { error: 'internal' } });
    const output = JSON.stringify(logged.mock.calls);
    failing.mockRestore();
    logged.mockRestore();
    expect(output).toContain('connection lost');
    expect(output).not.toContain('Geheimtext');
  });
});
