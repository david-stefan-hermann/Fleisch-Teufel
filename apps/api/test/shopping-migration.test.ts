/** The migration that adds the shopping lists runs on a database of the version before, with data in it. */
import { SYNC_TABLES } from '@ft/shared';
import { sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import postgres from 'postgres';
import { afterAll, beforeAll, expect, inject, it } from 'vitest';
import { createDb, migrationsFolder, runMigrations, type Db } from '../src/db/client.js';

const TAG = '0029_shopping-lists';
let db: Db;
let dir: string;

beforeAll(async () => {
  const name = `t_${randomBytes(6).toString('hex')}`;
  const admin = postgres(`${inject('pgUrl')}/postgres`, { max: 1, onnotice: () => {} });
  await admin.unsafe(`create database ${name}`);
  await admin.end();
  db = createDb(`${inject('pgUrl')}/${name}`, { max: 2 });
  // The migrations as the previous version had them.
  dir = mkdtempSync(join(tmpdir(), 'ft-migrations-'));
  cpSync(migrationsFolder(), dir, { recursive: true });
  const path = join(dir, 'meta/_journal.json');
  const journal = JSON.parse(readFileSync(path, 'utf8')) as { entries: { tag: string }[] };
  const at = journal.entries.findIndex((e) => e.tag === TAG);
  expect(at).toBe(29);
  journal.entries = journal.entries.slice(0, at);
  writeFileSync(path, JSON.stringify(journal));
});
afterAll(async () => {
  await db.$client.end({ timeout: 1 });
  rmSync(dir, { recursive: true, force: true });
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
  await migrate(db, { migrationsFolder: dir });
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

  await runMigrations(db);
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
  await migrate(db, { migrationsFolder: dir });
  expect(await snapshot()).toEqual(after);
  await db.execute(sql`delete from users`);
  expect([...(await db.execute(sql`select * from weight_entries`))]).toEqual([]);
});
