/**
 * Shopping lists for programs outside the app (Home Assistant, scripts), described in
 * `docs/features/shopping-api.md`. The person creates one access per program in the app (`/tokens`, session
 * only); with it a program works on the lists and nothing else of the account. What happens is in
 * `shopping/service.ts`, also behind the MCP server (`mcp.ts`). Texts never reach the log.
 */
import { idSchema } from '@ft/shared';
import { Hono } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import { z } from 'zod';
import { issueToken, listTokens, revokeTokens, type TokenEnv } from '../auth/apiToken.js';
import { requireUser } from '../auth/session.js';
import { logShoppingFailure, shoppingBodyLimit, type ShoppingAccess } from '../shopping/access.js';
import {
  addItems,
  createList,
  deleteItem,
  deleteList,
  lineSchema,
  newItemsSchema,
  newListSchema,
  readList,
  readLists,
  setItemDone,
  ShoppingError,
  type ShoppingErrorCode,
} from '../shopping/service.js';
import type { AppEnv, Deps } from '../types.js';
import { parseJson } from './util.js';

/** `replaces`: the id of the access this one takes the place of. */
const tokenSchema = z.object({ name: lineSchema(60), replaces: z.string().max(100).optional() });
const doneSchema = z.object({ done: z.boolean() });

const STATUS: Record<ShoppingErrorCode, ContentfulStatusCode> = {
  not_found: 404,
  group_not_found: 404,
  limit_reached: 409,
  name_mismatch: 409,
};

export function shoppingRoutes(deps: Deps, access: ShoppingAccess) {
  const { db } = deps;
  const app = new Hono<AppEnv & TokenEnv>();

  app.onError((e, c) => {
    if (e instanceof ShoppingError) return c.json({ error: e.code }, STATUS[e.code]);
    logShoppingFailure(e, { method: c.req.method });
    return c.json({ error: 'internal' }, 500);
  });

  // ---- the accesses (session only)

  const user = requireUser(db);

  app.get('/tokens', user, async (c) =>
    c.json({ tokens: await listTokens(db, c.get('user').id, 'shopping') }),
  );

  /** The token is in this answer only. */
  app.post('/tokens', user, shoppingBodyLimit, async (c) => {
    const body = await parseJson(c, tokenSchema);
    if (!body.ok) return body.response;
    const issued = await issueToken(db, c.get('user').id, 'shopping', body.data.name, body.data.replaces);
    if (issued === 'gone') return c.json({ error: 'not_found' }, 404);
    if (!issued) return c.json({ error: 'token_limit' }, 409);
    return c.json({ ...issued, name: body.data.name }, 201);
  });

  app.delete('/tokens/:id', user, async (c) => {
    const gone = await revokeTokens(db, c.get('user').id, 'shopping', c.req.param('id'));
    return gone ? c.json({ ok: true }) : c.json({ error: 'not_found' }, 404);
  });

  // ---- with an access

  const api = new Hono<TokenEnv>();
  api.use('*', access);
  // An id no record can have is simply not there.
  api.use('/:kind/:id/*', async (c, next) =>
    idSchema.safeParse(c.req.param('id')).success ? next() : c.json({ error: 'not_found' }, 404),
  );

  api.get('/lists', async (c) => c.json({ lists: await readLists(db, c.get('tokenUser')) }));

  api.post('/lists', async (c) => {
    const body = await parseJson(c, newListSchema);
    if (!body.ok) return body.response;
    const out = await createList(db, c.get('tokenUser'), body.data);
    return c.json(out, out.created ? 201 : 200);
  });

  api.get('/lists/:id', async (c) => c.json(await readList(db, c.get('tokenUser'), c.req.param('id'))));

  api.delete('/lists/:id', async (c) => {
    await deleteList(db, c.get('tokenUser'), c.req.param('id'));
    return c.json({ ok: true });
  });

  api.post('/lists/:id/items', async (c) => {
    const body = await parseJson(c, newItemsSchema);
    if (!body.ok) return body.response;
    const out = await addItems(db, c.get('tokenUser'), c.req.param('id'), body.data);
    const items = out.items.map(({ id, created }) => ({ id, created }));
    return c.json({ items }, out.created ? 201 : 200);
  });

  api.put('/items/:id/done', async (c) => {
    const body = await parseJson(c, doneSchema);
    if (!body.ok) return body.response;
    return c.json(await setItemDone(db, c.get('tokenUser'), c.req.param('id'), body.data.done));
  });

  api.delete('/items/:id', async (c) => {
    await deleteItem(db, c.get('tokenUser'), c.req.param('id'));
    return c.json({ ok: true });
  });

  app.route('/', api);
  return app;
}
