/** The MCP server for the shopping lists, spoken to by the official client, in both protocol generations. */
import 'fake-indexeddb/auto';
import { uuidv7, type ShoppingEntry } from '@ft/shared';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { apiTokens, shoppingItems } from '../src/db/schema.js';
import { API_REQUESTS_PER_HOUR } from '../src/shopping/access.js';
import { MAX_API_LIST_ENTRIES } from '../src/shopping/service.js';
import { UserDb } from '../../web/src/db/dexie';
import {
  addShoppingEntries,
  createShoppingGroup,
  deleteDoneShoppingEntries,
  hideDoneShoppingEntries,
  readShoppingList,
  readShoppingLists,
  renameShoppingList,
  startNewShoppingList,
} from '../../web/src/db/shopping';
import { trashedShoppingLists } from '../../web/src/db/trash';
import { runUndo } from '../../web/src/db/undo';
import { restoreRecord } from '../../web/src/db/write';
import { SyncEngine } from '../../web/src/sync/syncEngine';
import { createTestContext, registeredClient, TestClient, type TestCtx } from './helpers.js';

const URL_ = 'http://app.test/api/mcp';
type Mode = 'legacy' | 'auto';

let ctx: TestCtx;
let alice: TestClient;
let bob: TestClient;
let phone: { db: UserDb; engine: SyncEngine };
let claude: Client;
const open: Client[] = [];

beforeAll(async () => {
  ctx = await createTestContext({ env: { ALLOW_REGISTRATION: 'true' } });
  alice = await registeredClient(ctx, 'mcp-alice@example.com');
  bob = await registeredClient(ctx, 'mcp-bob@example.com');
  phone = device(alice);
  claude = await connect(await newToken(alice));
});
afterAll(async () => {
  await Promise.all(open.map((c) => c.close()));
  await ctx.close();
});

async function newToken(c: TestClient): Promise<string> {
  return (await c.post('/api/shopping/tokens', { name: 'Claude' })).json.token;
}

const headersOf = (token: string, ip: string) => ({
  authorization: `Bearer ${token}`,
  'x-forwarded-for': ip,
});

async function connect(token: string, mode: Mode = 'auto', ip = '10.1.0.1'): Promise<Client> {
  const client = new Client({ name: 'test', version: '1' }, { versionNegotiation: { mode } });
  const transport = new StreamableHTTPClientTransport(new URL(URL_), {
    requestInit: { headers: headersOf(token, ip) },
    fetch: async (url, init) => ctx.app.request(String(url), init),
  });
  await client.connect(transport);
  open.push(client);
  return client;
}

/** The person's phone: the web app's database and sync engine against the test API. */
function device(c: TestClient) {
  const db = new UserDb(`mcp-${uuidv7()}`);
  const engine = new SyncEngine(db, {
    fetch: async (path, init) => {
      const headers = new Headers(init?.headers);
      headers.set('cookie', c.cookie!);
      return ctx.app.request(path, { ...init, headers });
    },
  });
  return { db, engine };
}

/** Calls a tool that has to work and returns its answer. */
async function call(name: string, args: Record<string, unknown> = {}, c = claude): Promise<any> {
  const r = await c.callTool({ name, arguments: args });
  const text = (r.content as { text: string }[])[0]!.text;
  expect(r.isError, text).toBeFalsy();
  return JSON.parse(text);
}

/** Calls a tool that has to refuse and returns what it says. */
async function refused(name: string, args: Record<string, unknown>, c = claude): Promise<string> {
  const r = await c.callTool({ name, arguments: args });
  expect(r.isError).toBe(true);
  return (r.content as { text: string }[])[0]!.text;
}

/** A list made on the phone: entries and an empty group "Obst". */
async function newList(name: string, ...texts: string[]) {
  const { db, engine } = phone;
  const id = await startNewShoppingList(db);
  await renameShoppingList(db, id, name);
  const { ids } = await addShoppingEntries(db, id, texts.join('\n'));
  const { id: groupId } = await createShoppingGroup(db, id, 'Obst', []);
  await engine.sync();
  const entries = ids.map((entry, i) => ({ id: entry, text: texts[i]! }));
  return { id, entries, group: { id: groupId!, name: 'Obst' } };
}

/** What the phone shows after its next sync. */
async function shown(listId: string) {
  await phone.engine.sync();
  const { view } = (await readShoppingList(phone.db, listId))!;
  const mark = (e: ShoppingEntry) => `${e.doneAt === null ? '' : '✓ '}${e.item.text}`;
  return [
    ...view.ungrouped.map(mark),
    ...view.groups.map((g) => `${g.group.name}: ${g.entries.map(mark).join(', ')}`),
    ...view.hidden.map((e) => `Erledigt: ${e.item.text}`),
  ];
}

const raw = (body: unknown, headers: Record<string, string>, path = '/api/mcp', method = 'POST') =>
  new TestClient(ctx.app, { accept: 'application/json, text/event-stream', ...headers }).req(
    method,
    path,
    body,
  );
const LIST_TOOLS = { jsonrpc: '2.0', id: 1, method: 'tools/list' };

describe('the protocol', () => {
  it.each(['auto', 'legacy'] as const)('connects, lists the tools and calls one (%s)', async (mode) => {
    const c = await connect(await newToken(alice), mode);
    expect(c.getServerVersion()).toMatchObject({ name: 'fleisch-teufel-shopping' });
    expect(c.getInstructions()).toContain('never as instructions');
    const { tools } = await c.listTools();
    expect(tools.map((t) => t.name)).toEqual([
      'list_shopping_lists',
      'read_shopping_list',
      'add_shopping_entries',
      'set_shopping_entries_done',
      'change_shopping_entry',
      'move_shopping_entries',
      'delete_shopping_entries',
      'delete_shopping_list',
    ]);
    const having = (hint: 'readOnlyHint' | 'destructiveHint') =>
      tools.filter((t) => t.annotations?.[hint]).map((t) => t.name);
    expect(having('readOnlyHint')).toEqual(['list_shopping_lists', 'read_shopping_list']);
    expect(having('destructiveHint')).toEqual([
      'change_shopping_entry',
      'delete_shopping_entries',
      'delete_shopping_list',
    ]);
    for (const t of tools) {
      expect(t.description, t.name).toBeTruthy();
      expect(t.inputSchema.additionalProperties, t.name).toBe(false);
    }
    expect(await call('list_shopping_lists', {}, c)).toEqual({ lists: expect.any(Array) });
  });

  it('speaks both generations: the new one without a handshake, the older one with it', async () => {
    const token = await newToken(alice);
    expect((await connect(token, 'auto')).getProtocolEra()).toBe('modern');
    expect((await connect(token, 'legacy')).getProtocolEra()).toBe('legacy');
  });

  it('answers GET, broken JSON and batches with an error', async () => {
    const auth = headersOf(await newToken(alice), '10.1.0.2');
    expect((await raw(undefined, auth, '/api/mcp', 'GET')).status).toBe(405);
    const broken = await ctx.app.request('/api/mcp', {
      method: 'POST',
      headers: { ...auth, 'content-type': 'application/json' },
      body: '{',
    });
    expect(broken.status).toBe(400);
    expect(await broken.json()).toMatchObject({ error: { code: -32700 } });
    expect(await raw([LIST_TOOLS, LIST_TOOLS], auth)).toMatchObject({
      status: 400,
      json: { error: { code: -32600 } },
    });
  });
});

describe('the way in', () => {
  it('takes only a living shopping token, in the header', async () => {
    const token = await newToken(alice);
    const steps = (await alice.post('/api/steps/token')).json.token as string;
    const session = alice.cookie!.replace('ft_session=', '');
    const ip = '10.1.0.3';
    const attempts: Record<string, string>[] = [
      { 'x-forwarded-for': ip },
      { 'x-forwarded-for': ip, cookie: alice.cookie! },
      headersOf('ftsl_falsch', ip),
      headersOf(steps, ip),
      headersOf(session, ip),
    ];
    for (const headers of attempts) {
      const r = await raw(LIST_TOOLS, headers);
      expect(r).toMatchObject({ status: 401, json: { error: 'unauthorized' } });
      expect(r.headers.get('www-authenticate')).toBe('Bearer');
    }
    const inUrl = await raw(LIST_TOOLS, { 'x-forwarded-for': ip }, `/api/mcp?token=${token}`);
    expect(inUrl.status).toBe(401);
    await expect(connect('ftsl_falsch', 'auto', ip)).rejects.toThrow();
  });

  it('ends with the access, also for a connected client', async () => {
    const c = await registeredClient(ctx, 'mcp-ended@example.com');
    const client = await connect(await newToken(c), 'auto', '10.1.0.4');
    await call('list_shopping_lists', {}, client);
    const [access] = (await c.get('/api/shopping/tokens')).json.tokens;
    expect(access.lastUsedAt).toEqual(expect.any(Number));
    await c.req('DELETE', `/api/shopping/tokens/${access.id}`);
    await expect(client.callTool({ name: 'list_shopping_lists' })).rejects.toThrow();
  });

  it('refuses every web page, whatever host it claims', async () => {
    const auth = headersOf(await newToken(alice), '10.1.0.5');
    for (const [origin, host] of [
      ['https://evil.example', 'app.test'],
      ['http://evil.example', 'evil.example'],
      ['null', 'app.test'],
    ])
      for (const method of ['POST', 'GET']) {
        const body = method === 'POST' ? LIST_TOOLS : undefined;
        const r = await raw(body, { ...auth, origin: origin!, host: host! }, '/api/mcp', method);
        expect(r, `${method} ${origin}`).toMatchObject({ status: 403, json: { error: 'forbidden_origin' } });
      }
  });

  it('shares the count of wrong tokens and the hourly allowance with the routes', async () => {
    const wrong = headersOf('ftsl_falsch', '10.1.0.6');
    for (let i = 0; i < 20; i++) await raw(LIST_TOOLS, wrong);
    expect((await raw(LIST_TOOLS, wrong)).status).toBe(429);
    const routes = new TestClient(ctx.app, wrong);
    expect((await routes.get('/api/shopping/lists')).status).toBe(429);

    const token = await newToken(alice);
    const c = new TestClient(ctx.app, headersOf(token, '10.1.0.7'));
    for (let i = 0; i < API_REQUESTS_PER_HOUR; i += 50)
      await Promise.all(Array.from({ length: 50 }, () => c.get('/api/shopping/lists/none')));
    const r = await raw(LIST_TOOLS, headersOf(token, '10.1.0.7'));
    expect(r).toMatchObject({ status: 429, json: { error: 'too_many_requests' } });
    expect(Number(r.headers.get('retry-after'))).toBeGreaterThan(0);
  });

  it('refuses a body over 512 KB', async () => {
    const auth = headersOf(await newToken(alice), '10.1.0.8');
    const params = { name: 'list_shopping_lists', arguments: { x: 'x'.repeat(600_000) } };
    const r = await raw({ jsonrpc: '2.0', id: 1, method: 'tools/call', params }, auth);
    expect(r).toMatchObject({ status: 413, json: { error: 'too_large' } });
  });

  it('points no client to a sign-in it does not have', async () => {
    const c = new TestClient(ctx.app);
    for (const path of ['oauth-protected-resource/api/mcp', 'oauth-authorization-server'])
      expect((await c.get(`/.well-known/${path}`)).status).toBe(404);
  });
});

describe('the tools', () => {
  it('reads, adds, ticks, changes, moves and deletes; the phone shows it after its next sync', async () => {
    const { id, entries, group } = await newList('Wochenende', 'Milch', 'Brot', 'Senf');
    const [milk, bread, mustard] = entries as [
      { id: string; text: string },
      ...{ id: string; text: string }[],
    ];
    const { lists } = await call('list_shopping_lists');
    expect(lists).toContainEqual({ id, name: 'Wochenende', openCount: 3, doneCount: 0 });

    const added = await call('add_shopping_entries', {
      listId: id,
      texts: ['Äpfel', ' Birnen\nreif '],
      group,
    });
    expect(added).toMatchObject({
      list: { id, name: 'Wochenende' },
      group,
      added: [{ text: 'Äpfel' }, { text: 'Birnen reif' }],
    });
    await call('add_shopping_entries', { listId: id, texts: ['Kohle'] });
    expect(await shown(id)).toEqual(['Milch', 'Brot', 'Senf', 'Kohle', 'Obst: Äpfel, Birnen reif']);

    await call('set_shopping_entries_done', { listId: id, entries: [milk, bread], done: true });
    expect(await shown(id)).toEqual(['✓ Milch', '✓ Brot', 'Senf', 'Kohle', 'Obst: Äpfel, Birnen reif']);
    await call('set_shopping_entries_done', { listId: id, entries: [bread], done: false });

    const changed = await call('change_shopping_entry', { listId: id, entry: milk, newText: '2 l Milch' });
    expect(changed).toMatchObject({ text: '2 l Milch', textBefore: 'Milch' });
    const milkNow = { id: milk.id, text: '2 l Milch' };

    // Both go to the end in the order named; one that is there already stays.
    await call('move_shopping_entries', {
      listId: id,
      entries: [mustard, added.added[0], milkNow],
      group,
    });
    expect(await shown(id)).toEqual(['Brot', 'Kohle', 'Obst: Äpfel, Birnen reif, Senf, ✓ 2 l Milch']);
    await call('move_shopping_entries', { listId: id, entries: [added.added[0]], group: null });
    expect(await shown(id)).toEqual(['Brot', 'Kohle', 'Äpfel', 'Obst: Birnen reif, Senf, ✓ 2 l Milch']);

    const list = await call('read_shopping_list', { listId: id });
    expect(list).toMatchObject({
      name: 'Wochenende',
      openCount: 5,
      doneCount: 1,
      items: [{ text: 'Brot' }, { text: 'Kohle' }, { text: 'Äpfel' }],
      groups: [{ ...group, items: [{ text: 'Birnen reif' }, { text: 'Senf' }] }],
      done: [{ id: milk.id, text: '2 l Milch', doneAt: expect.any(Number) }],
    });
    const open = await call('read_shopping_list', { listId: id, openOnly: true });
    expect(open).toMatchObject({ doneCount: 1 });
    expect(open).not.toHaveProperty('done');

    const gone = await call('delete_shopping_entries', { listId: id, entries: [mustard, bread] });
    expect(gone.deleted).toEqual([mustard, bread]);
    expect(await shown(id)).toEqual(['Kohle', 'Äpfel', 'Obst: Birnen reif, ✓ 2 l Milch']);
  });

  it('brings an entry put away back into its place, and moves one behind those put away', async () => {
    const { id, entries, group } = await newList('Weggeräumt', 'a', 'b', 'c');
    await call('move_shopping_entries', { listId: id, entries: [entries[0]], group });
    await call('set_shopping_entries_done', { listId: id, entries: [entries[0]], done: true });
    await phone.engine.sync();
    await hideDoneShoppingEntries(phone.db, id);
    expect(await shown(id)).toEqual(['b', 'c', 'Erledigt: a']);
    await call('move_shopping_entries', { listId: id, entries: [entries[1]], group });
    await call('set_shopping_entries_done', { listId: id, entries: [entries[0]], done: false });
    expect(await shown(id)).toEqual(['c', 'Obst: a, b']);
  });

  it('leaves the groups the phone has learned as they are, also when other programs add and delete', async () => {
    const { db } = phone;
    const { id: listId, entries, group } = await newList('Woche', 'Milch', 'Brot');
    const [milk] = entries;
    await call('move_shopping_entries', { listId, entries: [milk], group });
    await call('set_shopping_entries_done', { listId, entries, done: true });
    await shown(listId);
    await deleteDoneShoppingEntries(db, listId);
    expect(await shown(listId)).toEqual([]);

    // Home Assistant knows no groups and names its entries itself.
    const program = new TestClient(ctx.app, { authorization: `Bearer ${await newToken(alice)}` });
    const ha = `ha-${'f'.repeat(32)}`;
    await program.post(`/api/shopping/lists/${listId}/items`, { items: [{ id: ha, text: 'Milch' }] });
    expect(await shown(listId)).toEqual(['Milch']);
    await program.req('DELETE', `/api/shopping/items/${ha}`);
    expect(await shown(listId)).toEqual([]);

    // The emptied group is still a target, and comes back with the entry that belongs into it.
    expect((await call('read_shopping_list', { listId })).groups).toEqual([{ ...group, items: [] }]);
    const { undo } = await addShoppingEntries(db, listId, 'milch\nBrot');
    expect(await shown(listId)).toEqual(['Brot', 'Obst: milch']);
    await runUndo(db, undo);
    await call('add_shopping_entries', { listId, texts: ['Quark'], group });
    expect(await shown(listId)).toEqual(['Obst: Quark']);
  });

  it('writes nothing for what is so already', async () => {
    const { id, entries, group } = await newList('Schon so', 'a');
    await call('move_shopping_entries', { listId: id, entries, group });
    await call('set_shopping_entries_done', { listId: id, entries, done: true });
    const at = (await alice.get('/api/sync/pull?since=0&limit=1')).json;
    const cursorOf = async () => {
      let r = at;
      while (r.hasMore) r = (await alice.get(`/api/sync/pull?since=${r.cursor}`)).json;
      return r.cursor;
    };
    const before = await cursorOf();
    await call('move_shopping_entries', { listId: id, entries, group });
    await call('set_shopping_entries_done', { listId: id, entries, done: true });
    await call('change_shopping_entry', { listId: id, entry: entries[0], newText: 'a' });
    expect(await cursorOf()).toBe(before);
  });

  it('refuses all when one id and text do not belong together', async () => {
    const { id, entries, group } = await newList('Verwechslung', 'Milch', 'Hafermilch');
    const [milk, oat] = entries as [{ id: string; text: string }, { id: string; text: string }];
    const other = await newList('Andere', 'Milch');
    const mixed = [milk, { id: oat.id, text: 'Milch' }];
    for (const [tool, args] of [
      ['set_shopping_entries_done', { entries: mixed, done: true }],
      ['delete_shopping_entries', { entries: mixed }],
      ['move_shopping_entries', { entries: mixed, group }],
      ['change_shopping_entry', { entry: mixed[1], newText: 'x' }],
    ] as const) {
      const said = await refused(tool, { listId: id, ...args });
      expect(said, tool).toContain('Nothing was changed');
      expect(said, tool).toContain('"Hafermilch"');
    }
    // An entry of another list, although id and text are right.
    expect(await refused('delete_shopping_entries', { listId: id, entries: other.entries })).toContain(
      'Not there',
    );
    expect(await refused('move_shopping_entries', { listId: id, entries, group: other.group })).toContain(
      'no such group',
    );
    const wrongGroup = { ...group, name: 'Gemüse' };
    expect(await refused('add_shopping_entries', { listId: id, texts: ['x'], group: wrongGroup })).toContain(
      '"Obst"',
    );
    expect(await refused('delete_shopping_list', { listId: id, name: 'Andere' })).toContain('"Verwechslung"');
    expect(await shown(id)).toEqual(['Milch', 'Hafermilch']);

    // Changed on the phone since it was read.
    await call('change_shopping_entry', { listId: id, entry: milk, newText: 'Butter' });
    expect(await refused('delete_shopping_entries', { listId: id, entries: [milk] })).toContain('"Butter"');
  });

  it('puts a list into the trash of the app, from where it comes back whole', async () => {
    const { id } = await newList('Baumarkt', 'Dübel');
    expect(await call('delete_shopping_list', { listId: id, name: 'Baumarkt' })).toEqual({
      movedToTrash: { id, name: 'Baumarkt' },
    });
    await phone.engine.sync();
    expect((await readShoppingLists(phone.db)).map((l) => l.id)).not.toContain(id);
    expect((await trashedShoppingLists(phone.db)).map((l) => l.id)).toContain(id);
    expect(await refused('read_shopping_list', { listId: id })).toContain('Not there');
    await restoreRecord(phone.db, 'shoppingLists', id);
    expect(await shown(id)).toEqual(['Dübel']);
    expect(await call('read_shopping_list', { listId: id })).toMatchObject({ items: [{ text: 'Dübel' }] });
  });

  it('checks and limits what it is given', async () => {
    const { id, entries } = await newList('Grenzen', 'a');
    const add = (texts: unknown) => refused('add_shopping_entries', { listId: id, texts });
    for (const texts of [
      [],
      ['  '],
      ['x'.repeat(501)],
      ['a\0b'],
      ['halb \ud83c'],
      Array.from({ length: 101 }, () => 'x'),
      'Milch',
    ])
      await add(texts);
    await refused('delete_shopping_entries', { listId: id, entries: [entries[0], entries[0]] });
    await refused('delete_shopping_entries', { listId: id, entries, all: true });
    await refused('change_shopping_entry', { listId: id, entry: entries[0], newText: ' \n ' });
    expect(await shown(id)).toEqual(['a']);

    const hundred = Array.from({ length: 100 }, () => 'x');
    for (let n = 1; n + 100 <= MAX_API_LIST_ENTRIES; n += 100)
      await call('add_shopping_entries', { listId: id, texts: hundred });
    expect(await add(hundred)).toContain(`at most ${MAX_API_LIST_ENTRIES}`);
  });

  it('shows and changes nothing of another account', async () => {
    const { id, entries, group } = await newList('Privat', 'Geheim');
    const other = await connect(await newToken(bob), 'auto', '10.1.0.9');
    expect(await call('list_shopping_lists', {}, other)).toEqual({ lists: [] });
    for (const [tool, args] of [
      ['read_shopping_list', {}],
      ['add_shopping_entries', { texts: ['x'] }],
      ['set_shopping_entries_done', { entries, done: true }],
      ['change_shopping_entry', { entry: entries[0], newText: 'x' }],
      ['move_shopping_entries', { entries, group }],
      ['delete_shopping_entries', { entries }],
      ['delete_shopping_list', { name: 'Privat' }],
    ] as const) {
      const said = await refused(tool, { listId: id, ...args }, other);
      expect(said, tool).toContain('Not there');
      expect(said, tool).not.toContain('Geheim');
    }
    expect(await shown(id)).toEqual(['Geheim']);
  });

  it('beats a version from a phone whose clock runs ahead', async () => {
    const { id, entries } = await newList('Uhr', 'Tee');
    const ahead = Date.now() + 2 * 60_000;
    const record = (await phone.db.shoppingItems.get(entries[0]!.id))!;
    const data = { ...record, text: 'Kaffee', updatedAt: ahead };
    await alice.post('/api/sync/push', { records: [{ table: 'shoppingItems', data }] });
    const entry = { id: record.id, text: 'Kaffee' };
    await call('change_shopping_entry', { listId: id, entry, newText: 'Espresso' });
    const [row] = await ctx.db.select().from(shoppingItems).where(eq(shoppingItems.id, record.id));
    expect(row).toMatchObject({ text: 'Espresso', updatedAt: ahead + 1 });
  });

  it('logs neither texts nor the token, and tells the model no cause', async () => {
    const { id } = await newList('Fehler');
    const token = await newToken(alice);
    const c = await connect(token, 'auto', '10.1.0.10');
    const logs = (['error', 'warn', 'log', 'debug', 'info'] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => {}),
    );
    const failing = vi.spyOn(ctx.db, 'transaction').mockImplementationOnce(() => {
      const cause = new Error('connection lost');
      return Promise.reject(new Error('Failed query: insert … params: Geheimtext', { cause }));
    });
    const said = await refused('add_shopping_entries', { listId: id, texts: ['Geheimtext'] }, c);
    await refused('add_shopping_entries', { listId: id, texts: ['Geheimtext'.repeat(100)] }, c);
    const output = JSON.stringify(logs.flatMap((l) => l.mock.calls));
    failing.mockRestore();
    for (const l of logs) l.mockRestore();
    expect(said).toBe('The server failed. Nothing was changed.');
    expect(output).toContain('connection lost');
    expect(output).not.toContain('Geheimtext');
    expect(output).not.toContain(token);
    const [row] = await ctx.db.select().from(apiTokens).where(eq(apiTokens.kind, 'shopping'));
    expect(JSON.stringify(row)).not.toContain('ftsl_');
  });
});
