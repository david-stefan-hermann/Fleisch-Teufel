/** The migrations since the shopping lists run on a database of the version before, with data in it. */
import { SYNC_TABLES } from '@ft/shared';
import { sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import postgres from 'postgres';
import { afterAll, beforeAll, expect, inject, it } from 'vitest';
import { createDb, migrationsFolder, type Db } from '../src/db/client.js';

let db: Db;
const dirs: string[] = [];

/** A folder with the first `count` migrations: what an image of that version knows. */
function migrationsUpTo(count: number, last: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'ft-migrations-'));
  dirs.push(dir);
  cpSync(migrationsFolder(), dir, { recursive: true });
  const path = join(dir, 'meta/_journal.json');
  const journal = JSON.parse(readFileSync(path, 'utf8')) as { entries: { tag: string }[] };
  journal.entries = journal.entries.slice(0, count);
  expect(journal.entries.at(-1)!.tag).toBe(last);
  writeFileSync(path, JSON.stringify(journal));
  return dir;
}

beforeAll(async () => {
  const name = `t_${randomBytes(6).toString('hex')}`;
  const admin = postgres(`${inject('pgUrl')}/postgres`, { max: 1, onnotice: () => {} });
  await admin.unsafe(`create database ${name}`);
  await admin.end();
  db = createDb(`${inject('pgUrl')}/${name}`, { max: 2 });
});
afterAll(async () => {
  await db.$client.end({ timeout: 1 });
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

/** Every table with its columns and rows. */
async function snapshot() {
  const tables = (await db.execute(
    sql`select table_name as name from information_schema.tables where table_schema = 'public' order by 1`,
  )) as unknown as { name: string }[];
  const out: Record<string, unknown> = {};
  for (const { name } of tables) {
    out[name] = {
      columns: [
        ...(await db.execute(
          sql`select column_name, data_type, is_nullable, column_default from information_schema.columns where table_schema = 'public' and table_name = ${name} order by 1`,
        )),
      ],
      rows: [...(await db.execute(sql`select * from ${sql.identifier(name)}`))],
    };
  }
  return out;
}

it('only adds the five tables: every older table keeps its columns and rows', async () => {
  const old = migrationsUpTo(29, '0028_training-photos');
  await migrate(db, { migrationsFolder: old });
  const [user] = (await db.execute(
    sql`insert into users (email, password_hash) values ('old@example.com', 'x') returning id`,
  )) as unknown as { id: string }[];
  await db.execute(
    sql`insert into weight_entries (user_id, id, updated_at, date, kg) values (${user!.id}, 'w:2026-12-01', 1, '2026-12-01', 80)`,
  );
  await db.execute(
    sql`insert into photos (user_id, id, mime, bytes, data) values (${user!.id}, 'p1', 'image/jpeg', 1, '\\x01')`,
  );
  const before = await snapshot();
  expect(Object.keys(before)).not.toContain('shopping_lists');

  await migrate(db, { migrationsFolder: migrationsUpTo(30, '0029_shopping-lists') });
  const after = await snapshot();
  const added = Object.keys(after).filter((t) => !(t in before));
  expect(added).toEqual([
    'shopping_checks',
    'shopping_groups',
    'shopping_items',
    'shopping_lists',
    'shopping_photos',
  ]);
  for (const table of Object.keys(before)) expect(after[table], table).toEqual(before[table]);
  expect(SYNC_TABLES.filter((t) => t.startsWith('shopping'))).toHaveLength(added.length);

  // The previous image knows fewer migrations: starting it again changes nothing.
  await migrate(db, { migrationsFolder: old });
  expect(await snapshot()).toEqual(after);
  await db.execute(sql`delete from users`);
  expect([...(await db.execute(sql`select * from weight_entries`))]).toEqual([]);
});

it('keeps the steps token, still one per account, and allows several shopping tokens beside it', async () => {
  const [user] = (await db.execute(
    sql`insert into users (email, password_hash) values ('tokens@example.com', 'x') returning id`,
  )) as unknown as { id: string }[];
  const add = (id: string, kind: string) =>
    db.execute(sql`insert into api_tokens (id, user_id, kind) values (${id}, ${user!.id}, ${kind})`);
  await add('steps-1', 'steps');
  const [before] = await db.execute(sql`select * from api_tokens`);

  await migrate(db, { migrationsFolder: migrationsUpTo(31, '0030_shopping-tokens') });
  expect([...(await db.execute(sql`select * from api_tokens`))]).toEqual([{ ...before, name: null }]);
  await add('shop-1', 'shopping');
  await add('shop-2', 'shopping');
  await expect(add('steps-2', 'steps')).rejects.toThrow();
});

it('adds the mark of a tick that was put away; older ticks have none', async () => {
  const [user] = (await db.execute(
    sql`insert into users (email, password_hash) values ('ticks@example.com', 'x') returning id`,
  )) as unknown as { id: string }[];
  await db.execute(
    sql`insert into shopping_checks (user_id, id, updated_at, item_id, done_at) values (${user!.id}, 'sc:a', 1, 'a', 5)`,
  );
  const before = await snapshot();
  await migrate(db, { migrationsFolder: migrationsUpTo(32, '0031_shopping-hidden') });
  const after = await snapshot();
  for (const table of Object.keys(before))
    if (table !== 'shopping_checks') expect(after[table], table).toEqual(before[table]);
  expect([...(await db.execute(sql`select * from shopping_checks`))]).toMatchObject([
    { id: 'sc:a', done_at: '5', hidden_at: null },
  ]);
});

it('adds the earlier values of a weight; the image before runs on with the column', async () => {
  const before33 = migrationsUpTo(33, '0032_glucose-readings');
  await migrate(db, { migrationsFolder: before33 });
  const [user] = (await db.execute(
    sql`insert into users (email, password_hash) values ('weights@example.com', 'x') returning id`,
  )) as unknown as { id: string }[];
  const write = (kg: number, version: number) =>
    // The upsert of an image that does not know the column.
    db.execute(sql`insert into weight_entries (user_id, id, updated_at, date, kg)
      values (${user!.id}, 'w:2026-12-01', ${version}, '2026-12-01', ${kg})
      on conflict (user_id, id) do update set updated_at = excluded.updated_at, kg = excluded.kg`);
  await write(80, 1);
  const before = await snapshot();
  await migrate(db, { migrationsFolder: migrationsUpTo(34, '0033_weight-history') });
  const after = await snapshot();
  for (const table of Object.keys(before))
    if (table !== 'weight_entries') expect(after[table], table).toEqual(before[table]);
  const rows = async () => [...(await db.execute(sql`select kg, history from weight_entries`))];
  expect(await rows()).toEqual([{ kg: 80, history: null }]);

  const history = [{ kg: 80, replacedAt: 2 }];
  await db.execute(sql`update weight_entries set history = ${JSON.stringify(history)}::jsonb`);
  await migrate(db, { migrationsFolder: before33 });
  await write(79, 3);
  expect(await rows()).toEqual([{ kg: 79, history }]);
  await db.execute(sql`delete from users`);
  expect(await rows()).toEqual([]);
});

it('adds the week plan and what a shopping entry is for; the image before runs on with both', async () => {
  const before35 = migrationsUpTo(35, '0034_look');
  await migrate(db, { migrationsFolder: before35 });
  const [user] = (await db.execute(
    sql`insert into users (email, password_hash) values ('plan@example.com', 'x') returning id`,
  )) as unknown as { id: string }[];
  const write = (text: string, version: number) =>
    // The upsert of an image that does not know the column.
    db.execute(sql`insert into shopping_items (user_id, id, updated_at, list_id, text, position)
      values (${user!.id}, 'i', ${version}, 'l', ${text}, 1)
      on conflict (user_id, id) do update set updated_at = excluded.updated_at, text = excluded.text`);
  await write('Milch', 1);
  const before = await snapshot();
  await migrate(db, { migrationsFolder: migrationsUpTo(36, '0035_week-plan') });
  const after = await snapshot();
  expect(Object.keys(after).filter((t) => !(t in before))).toEqual(['plan_entries']);
  for (const table of Object.keys(before))
    if (table !== 'shopping_items') expect(after[table], table).toEqual(before[table]);
  const rows = async () => [...(await db.execute(sql`select text, origin from shopping_items`))];
  expect(await rows()).toEqual([{ text: 'Milch', origin: null }]);

  await migrate(db, { migrationsFolder: before35 });
  await write('Hafermilch', 2);
  expect(await rows()).toEqual([{ text: 'Hafermilch', origin: null }]);
  await db.execute(sql`insert into plan_entries (user_id, id, updated_at, date, slot, name, portions, position)
    values (${user!.id}, 'p', 1, '2026-12-01', 1, 'Chili', 1, 1)`);
  await db.execute(sql`delete from users`);
  expect([...(await db.execute(sql`select * from plan_entries`))]).toEqual([]);
});

it('adds the four tables of the training plan to a database of 0036; the image before runs on', async () => {
  const before37 = migrationsUpTo(37, '0036_glucose-range');
  await migrate(db, { migrationsFolder: before37 });
  const [user] = (await db.execute(
    sql`insert into users (email, password_hash) values ('training@example.com', 'x') returning id`,
  )) as unknown as { id: string }[];
  await db.execute(
    sql`insert into weight_entries (user_id, id, updated_at, date, kg) values (${user!.id}, 'w:2026-12-01', 1, '2026-12-01', 80)`,
  );
  await db.execute(
    sql`insert into exercise_entries (user_id, id, updated_at, date, logged_at, type_key, name, minutes, intensity, met, weight_kg, kcal)
      values (${user!.id}, 'e1', 1, '2026-12-01', 1, 'strength', 'Krafttraining', 50, 'moderate', 5, 80, 300)`,
  );
  const before = await snapshot();
  await migrate(db, { migrationsFolder: migrationsUpTo(38, '0037_training-plan') });
  const after = await snapshot();
  const added = Object.keys(after).filter((t) => !(t in before));
  expect(added).toEqual(['training_changes', 'training_plans', 'training_rows', 'training_sessions']);
  // And what the diary entry of a session notes of it, empty in every entry there is.
  const fromPlan = { column_name: 'from_plan', data_type: 'jsonb', is_nullable: 'YES', column_default: null };
  for (const table of Object.keys(before)) {
    const { columns, rows } = before[table] as { columns: { column_name: string }[]; rows: unknown[] };
    const more = table === 'exercise_entries' ? [fromPlan] : [];
    const byName = (list: { column_name: string }[]) =>
      [...list].sort((x, y) => (x.column_name < y.column_name ? -1 : 1));
    const now = after[table] as { columns: { column_name: string }[]; rows: unknown[] };
    if (table === 'exercise_entries') expect(rows).toHaveLength(1);
    expect(byName(now.columns), table).toEqual(byName([...columns, ...more]));
    const empty = more.length ? { from_plan: null } : {};
    expect(now.rows, table).toEqual(rows.map((r) => ({ ...(r as object), ...empty })));
  }

  await migrate(db, { migrationsFolder: before37 });
  expect(await snapshot()).toEqual(after);
  await db.execute(sql`insert into training_plans (user_id, id, updated_at, name, units, cycle)
    values (${user!.id}, 'p', 1, 'Plan', '[]', '[]')`);
  await db.execute(sql`delete from users`);
  expect([...(await db.execute(sql`select * from training_plans`))]).toEqual([]);
});
