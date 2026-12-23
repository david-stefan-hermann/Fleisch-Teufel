import { uuidv7 } from '@ft/shared';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { aiFoodChoices } from '../src/db/schema.js';
import {
  cleanupOffFoods,
  cleanupPhotos,
  cleanupSessions,
  OFF_UNUSED_MS,
  PHOTO_GRACE_MS,
  runMaintenance,
} from '../src/maintenance.js';
import { createTestContext, offFood, registeredClient, type TestClient, type TestCtx } from './helpers.js';

let ctx: TestCtx;
let alice: TestClient;
beforeAll(async () => {
  ctx = await createTestContext({ env: { ALLOW_REGISTRATION: 'true' } });
  alice = await registeredClient(ctx, 'maint@example.com');
});
afterAll(() => ctx.close());

const jpeg = () => {
  const b = new Uint8Array(64);
  b.set([0xff, 0xd8, 0xff, 0xe0]);
  return b;
};
const put = (id: string) =>
  ctx.app.request(`/api/photos/${id}`, {
    method: 'PUT',
    headers: { cookie: alice.cookie!, 'content-type': 'image/jpeg' },
    body: jpeg(),
  });
const entry = (id: string, photoId: string | null, photoIds: string[] | null, deleted = false) => ({
  id,
  updatedAt: 1000,
  deleted,
  date: '2026-10-07',
  meal: 0,
  loggedAt: 1000,
  foodId: null,
  source: 'quick',
  name: 'x',
  brand: null,
  grams: null,
  portionLabel: null,
  portionGrams: null,
  quantity: 1,
  per100: null,
  nutrients: { ENERCC: 1 },
  mealId: null,
  aiAnalysisId: null,
  groupId: null,
  groupName: null,
  photoId,
  photoIds,
});

describe('maintenance', () => {
  it('removes only old photos that nothing references (tombstones count as references)', async () => {
    const ids = ['orphan', 'fresh', 'onmeal', 'onentry', 'inlist', 'ondeleted'].map(
      (n) => `${n}${uuidv7().slice(-6)}`,
    );
    const [orphan, fresh, onMeal, onEntry, inList, onDeleted] = ids as [
      string,
      string,
      string,
      string,
      string,
      string,
    ];
    for (const id of ids) expect((await put(id)).status).toBe(200);
    const meal = {
      id: uuidv7(),
      updatedAt: 1000,
      deleted: false,
      name: 'M',
      photoId: onMeal,
      items: [entry('i', null, null)].map(({ photoId: _p, photoIds: _q, ...rest }) => rest),
    };
    const r = await alice.post('/api/sync/push', {
      records: [
        { table: 'meals', data: meal },
        { table: 'foodEntries', data: entry(uuidv7(), onEntry, null) },
        { table: 'foodEntries', data: entry(uuidv7(), null, ['other', inList]) },
        { table: 'foodEntries', data: entry(uuidv7(), onDeleted, null, true) },
      ],
    });
    expect(r.json.rejected).toEqual([]);
    // Everything but "fresh" is older than the grace period.
    await ctx.db.execute(sql`update photos set created_at = now() - interval '40 days' where id <> ${fresh}`);
    const removed = await cleanupPhotos(ctx.db);
    expect(removed).toBe(1);
    const left = (await ctx.db.execute(sql`select id from photos order by id`)) as unknown as {
      id: string;
    }[];
    expect(left.map((p) => p.id).sort()).toEqual([fresh, onMeal, onEntry, inList, onDeleted].sort());
    expect(left.some((p) => p.id === orphan)).toBe(false);
    // Later, with nothing new: the fresh one is past the grace period too, still an orphan.
    expect(await cleanupPhotos(ctx.db, Date.now() + PHOTO_GRACE_MS + 1000)).toBe(1);
  });

  it('keeps photos a saved training names, also a deleted one', async () => {
    const [onTemplate, onDeleted, orphan] = ['ontpl', 'ontpldel', 'orph'].map(
      (n) => `${n}${uuidv7().slice(-6)}`,
    ) as [string, string, string];
    for (const id of [onTemplate, onDeleted, orphan]) expect((await put(id)).status).toBe(200);
    const template = (id: string, photoId: string, deleted: boolean) => ({
      id,
      updatedAt: 1000,
      deleted,
      name: 'Push',
      typeKey: 'running',
      typeName: 'Laufen',
      minutes: 30,
      intensity: 'moderate',
      note: null,
      extraItems: null,
      pinned: null,
      photoId,
      purgedAt: null,
    });
    const r = await alice.post('/api/sync/push', {
      records: [
        { table: 'exerciseTemplates', data: template(uuidv7(), onTemplate, false) },
        { table: 'exerciseTemplates', data: template(uuidv7(), onDeleted, true) },
      ],
    });
    expect(r.json.rejected).toEqual([]);
    await ctx.db.execute(
      sql`update photos set created_at = now() - interval '40 days' where id in (${onTemplate}, ${onDeleted}, ${orphan})`,
    );
    await cleanupPhotos(ctx.db);
    const left = (await ctx.db.execute(sql`select id from photos`)) as unknown as { id: string }[];
    const ids = left.map((p) => p.id);
    expect(ids).toContain(onTemplate);
    expect(ids).toContain(onDeleted);
    expect(ids).not.toContain(orphan);
  });

  it('keeps photos only a training entry names, also a deleted one', async () => {
    const [onEntry, onDeleted, orphan] = ['ontrain', 'ontraindel', 'orph2'].map(
      (n) => `${n}${uuidv7().slice(-6)}`,
    ) as [string, string, string];
    for (const id of [onEntry, onDeleted, orphan]) expect((await put(id)).status).toBe(200);
    const training = (photoIds: string[] | null, deleted: boolean) => ({
      table: 'exerciseEntries',
      data: {
        id: uuidv7(),
        updatedAt: 1000,
        deleted,
        date: '2026-10-07',
        typeKey: 'running',
        name: 'Laufen',
        minutes: 30,
        intensity: 'moderate',
        met: 8,
        weightKg: 80,
        kcal: 280,
        loggedAt: 1000,
        note: null,
        templateId: 'gone-training',
        groupId: 'package-1',
        photoIds,
      },
    });
    const r = await alice.post('/api/sync/push', {
      records: [
        training([onEntry], false),
        training([onDeleted], true),
        training([], false),
        training(null, false),
      ],
    });
    expect(r.json.rejected).toEqual([]);
    await ctx.db.execute(
      sql`update photos set created_at = now() - interval '40 days' where id in (${onEntry}, ${onDeleted}, ${orphan})`,
    );
    await cleanupPhotos(ctx.db);
    const left = (await ctx.db.execute(sql`select id from photos`)) as unknown as { id: string }[];
    const ids = left.map((p) => p.id);
    expect(ids).toContain(onEntry);
    expect(ids).toContain(onDeleted);
    expect(ids).not.toContain(orphan);
  });

  it('keeps the photos of shopping lists: living ones always, deleted ones for 30 days', async () => {
    const other = await registeredClient(ctx, 'maint-shopping@example.com');
    const names = ['living', 'trashed', 'justgone', 'longgone', 'reused', 'foreign'] as const;
    const pic = Object.fromEntries(names.map((n) => [n, `${n}${uuidv7().slice(-6)}`])) as Record<
      (typeof names)[number],
      string
    >;
    for (const id of Object.values(pic)) expect((await put(id)).status).toBe(200);
    const now = Date.now();
    const old = now - PHOTO_GRACE_MS - 60_000;
    const [open, trashed] = [uuidv7(), uuidv7()];
    const list = (id: string, deleted: boolean) => ({
      table: 'shoppingLists',
      data: { id, updatedAt: old, deleted, name: 'Markt', position: 1, purgedAt: null },
    });
    const itemIn = (listId: string) => ({
      table: 'shoppingItems',
      data: { id: `i-${listId}`, updatedAt: old, deleted: false, listId, text: 'Fotos', position: 1 },
    });
    const photo = (photoId: string, listId: string, deleted = false, updatedAt = old) => ({
      table: 'shoppingPhotos',
      data: { id: uuidv7(), updatedAt, deleted, itemId: `i-${listId}`, photoId, position: 1 },
    });
    const r = await alice.post('/api/sync/push', {
      records: [
        list(open, false),
        // In the trash for longer than the grace period: restoring it brings its pictures back.
        list(trashed, true),
        itemIn(open),
        itemIn(trashed),
        photo(pic.living, open),
        photo(pic.trashed, trashed),
        photo(pic.justgone, open, true, now - 60_000),
        photo(pic.longgone, open, true),
        photo(pic.reused, open, true),
        photo(pic.reused, open),
      ],
    });
    expect(r.json).toMatchObject({ applied: 10, rejected: [] });
    // Another account naming the same picture id does not keep it.
    await other.post('/api/sync/push', { records: [photo(pic.foreign, open)] });
    await ctx.db.execute(
      sql`update photos set created_at = now() - interval '400 days' where id in (${sql.join(
        Object.values(pic).map((id) => sql`${id}`),
        sql`, `,
      )})`,
    );
    const left = async () => {
      const rows = (await ctx.db.execute(sql`select id from photos`)) as unknown as { id: string }[];
      return names.filter((n) => rows.some((p) => p.id === pic[n]));
    };
    await cleanupPhotos(ctx.db, now);
    expect(await left()).toEqual(['living', 'trashed', 'justgone', 'reused']);
    await cleanupPhotos(ctx.db, now + PHOTO_GRACE_MS);
    expect(await left()).toEqual(['living', 'trashed', 'reused']);
  });

  it('removes expired sessions', async () => {
    const other = await registeredClient(ctx, 'maint2@example.com').catch(() => null);
    void other;
    await ctx.db.execute(
      sql`update sessions set expires_at = now() - interval '1 day' where user_id in (select id from users where email = 'maint@example.com')`,
    );
    expect(await cleanupSessions(ctx.db)).toBeGreaterThanOrEqual(1);
    expect((await alice.get('/api/auth/me')).status).toBe(401);
  });

  it('removes cached OFF products nobody uses once they are old, also from the search index', async () => {
    const eans = [
      '4000000000001',
      '4000000000002',
      '4000000000003',
      '4000000000004',
      '4000000000005',
      '4000000000006',
      '4000000000007',
    ];
    const [unused, onEntry, inMeal, ownBarcode, chosen, pinned, unpinned] = eans as [
      string,
      string,
      string,
      string,
      string,
      string,
      string,
    ];
    const fresh = '4000000000009';
    const own = await createTestContext({
      off: { search: async () => [...eans, fresh].map((e) => offFood(e, `Riegel ${e}`)) },
    });
    try {
      const c = await registeredClient(own, 'off-maint@example.com');
      await own.deps.catalog.searchOff('riegel');
      expect(own.deps.catalog.offCount).toBe(8);
      const meal = {
        id: uuidv7(),
        updatedAt: 1000,
        deleted: true,
        name: 'M',
        photoId: null,
        items: [{ ...entry('i', null, null), foodId: `off:${inMeal}` }].map(
          ({ photoId: _p, photoIds: _q, ...rest }) => rest,
        ),
      };
      const r = await c.post('/api/sync/push', {
        records: [
          { table: 'meals', data: meal },
          { table: 'foodEntries', data: { ...entry(uuidv7(), null, null, true), foodId: `off:${onEntry}` } },
          {
            table: 'customFoods',
            data: {
              id: uuidv7(),
              updatedAt: 1000,
              deleted: false,
              name: 'Eigener Riegel',
              brand: null,
              barcode: ownBarcode,
              unit: 'g',
              nutrients: { ENERCC: 400 },
              portions: [],
            },
          },
        ],
      });
      expect(r.json.rejected).toEqual([]);
      // A live pin keeps a product; a pin that was taken back (tombstone) does not.
      const pins = await c.post('/api/sync/push', {
        records: [
          {
            table: 'pins',
            data: {
              id: `p:food:off:${pinned}`,
              updatedAt: 1000,
              deleted: false,
              kind: 'food',
              ref: `off:${pinned}`,
              name: 'Riegel',
            },
          },
          {
            table: 'pins',
            data: {
              id: `p:food:off:${unpinned}`,
              updatedAt: 1000,
              deleted: true,
              kind: 'food',
              ref: `off:${unpinned}`,
              name: 'Riegel',
            },
          },
        ],
      });
      expect(pins.json.rejected).toEqual([]);
      const userId = (await c.get('/api/auth/me')).json.user.id as string;
      await own.db.insert(aiFoodChoices).values({ userId, term: 'riegel', foodId: `off:${chosen}` });
      await own.db.execute(
        sql`update foods set fetched_at = now() - interval '100 days' where id <> ${'off:' + fresh}`,
      );

      await runMaintenance(own.db, own.deps.catalog);
      const left = (await own.db.execute(
        sql`select id from foods where source = 'off' order by id`,
      )) as unknown as { id: string }[];
      expect(left.map((f) => f.id)).toEqual(
        [onEntry, inMeal, ownBarcode, chosen, pinned, fresh].map((e) => `off:${e}`).sort(),
      );
      expect(left.some((f) => f.id === `off:${unused}`)).toBe(false);
      expect(left.some((f) => f.id === `off:${unpinned}`)).toBe(false);
      expect(own.deps.catalog.offCount).toBe(6);
      // BLS rows are never touched; later the fresh one is old and unused too.
      expect(await cleanupOffFoods(own.db, Date.now() + OFF_UNUSED_MS + 1000)).toEqual([`off:${fresh}`]);
    } finally {
      await own.close();
    }
  });
});
