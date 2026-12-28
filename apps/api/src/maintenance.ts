/**
 * Housekeeping that runs at start and once a day: photos and progress media nobody references any more, sessions that
 * expired, glucose readings past their day, and cached Open Food Facts products nobody uses. All grow without bound otherwise (every
 * analysed plate stays as bytea forever, every online search keeps up to 50 products in memory).
 * The same timer renews the own product catalog once a week (`off/import.ts`).
 */
import { ASSISTANT_AUDIO_DAYS, GLUCOSE_KEEP_MS } from '@ft/shared';
import { sql } from 'drizzle-orm';
import type { Db } from './db/client.js';
import type { FoodCatalog } from './foods/catalog.js';
import { log } from './log.js';
import { importOffCatalog, offCatalogState, offImportDue } from './off/import.js';

/** A photo must be this old before it may go: a device may still be about to push the meal that uses it. */
export const PHOTO_GRACE_MS = 30 * 24 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Deletes photos older than the grace period that no meal, no saved training, no diary entry and no training entry
 * (tombstones included, so the trash can still show them) points to. A shopping list photo counts while its
 * record lives (also in a list that is in the trash: only the list is a tombstone there) and for the grace
 * period after its deletion, so an undo or a late change of another device still finds the picture.
 * Returns the number removed. The device's twin is `pruneLocalPhotos` (`apps/web/src/db/photos.ts`).
 */
export async function cleanupPhotos(db: Db, now = Date.now()): Promise<number> {
  const cutoff = new Date(now - PHOTO_GRACE_MS).toISOString();
  const result = await db.execute(sql`
    delete from photos p
    where p.created_at < ${cutoff}::timestamptz
      and not exists (select 1 from meals m where m.user_id = p.user_id and m.photo_id = p.id)
      and not exists (select 1 from exercise_templates t where t.user_id = p.user_id and t.photo_id = p.id)
      and not exists (
        select 1 from food_entries e
        where e.user_id = p.user_id
          and (e.photo_id = p.id or (e.photo_ids is not null and e.photo_ids @> to_jsonb(array[p.id])))
      )
      and not exists (
        select 1 from exercise_entries x
        where x.user_id = p.user_id and x.photo_ids is not null and x.photo_ids @> to_jsonb(array[p.id])
      )
      and not exists (
        select 1 from shopping_photos s
        where s.user_id = p.user_id and s.photo_id = p.id
          and (not s.deleted or s.updated_at > ${now - PHOTO_GRACE_MS})
      )
  `);
  return Number((result as unknown as { count?: number }).count ?? 0);
}

/**
 * Deletes progress media older than the grace period that no progress photo names as image or
 * thumbnail, unless that photo was removed from the trash for good (`purged_at`): tombstones still in
 * the trash keep their media, a purged photo frees them. Returns the number removed.
 */
export async function cleanupProgressMedia(db: Db, now = Date.now()): Promise<number> {
  const cutoff = new Date(now - PHOTO_GRACE_MS).toISOString();
  const result = await db.execute(sql`
    delete from progress_media m
    where m.created_at < ${cutoff}::timestamptz
      and not exists (
        select 1 from progress_photos p
        where p.user_id = m.user_id and p.purged_at is null and (p.media_id = m.id or p.thumb_id = m.id)
      )
  `);
  return Number((result as unknown as { count?: number }).count ?? 0);
}

/** Deletes sessions whose expiry passed (they are refused anyway, but the rows stayed). */
export async function cleanupSessions(db: Db, now = Date.now()): Promise<number> {
  const at = new Date(now).toISOString();
  const result = await db.execute(sql`delete from sessions where expires_at < ${at}::timestamptz`);
  return Number((result as unknown as { count?: number }).count ?? 0);
}

/** A cached OFF product nobody refers to goes once it was not fetched again for this long. */
export const OFF_UNUSED_MS = 90 * DAY_MS;

/**
 * Deletes cached OFF products fetched longer than `OFF_UNUSED_MS` ago that nothing refers to: no diary
 * entry (tombstones included), no saved meal, no own portion, no own food with the same barcode, no
 * learned AI choice, no live pin. Returns the ids removed (the catalog drops them from its index).
 */
export async function cleanupOffFoods(db: Db, now = Date.now()): Promise<string[]> {
  const cutoff = new Date(now - OFF_UNUSED_MS).toISOString();
  const rows = (await db.execute(sql`
    delete from foods f
    where f.source = 'off'
      and f.fetched_at < ${cutoff}::timestamptz
      and not exists (select 1 from food_entries e where e.food_id = f.id)
      and not exists (
        select 1 from meals m where m.items @> jsonb_build_array(jsonb_build_object('foodId', f.id))
      )
      and not exists (select 1 from food_portions p where p.food_id = f.id)
      and not exists (select 1 from custom_foods c where c.barcode = f.source_id)
      and not exists (select 1 from ai_food_choices a where a.food_id = f.id)
      and not exists (select 1 from pins n where n.kind = 'food' and n.ref = f.id and not n.deleted)
    returning f.id
  `)) as unknown as { id: string }[];
  return rows.map((r) => r.id);
}

/**
 * Deletes recordings of assistant utterances older than `ASSISTANT_AUDIO_DAYS`; the text of the turn
 * stays. Returns the number removed.
 */
export async function cleanupAssistantAudio(db: Db, now = Date.now()): Promise<number> {
  const cutoff = new Date(now - ASSISTANT_AUDIO_DAYS * DAY_MS).toISOString();
  const result = await db.execute(sql`delete from assistant_audio where created_at < ${cutoff}::timestamptz`);
  return Number((result as unknown as { count?: number }).count ?? 0);
}

/** Deletes glucose readings measured `GLUCOSE_KEEP_MS` ago or earlier. Returns the number removed. */
export async function cleanupGlucose(db: Db, now = Date.now()): Promise<number> {
  const result = await db.execute(
    sql`delete from glucose_readings where measured_at <= ${now - GLUCOSE_KEEP_MS}`,
  );
  return Number((result as unknown as { count?: number }).count ?? 0);
}

export async function runMaintenance(db: Db, catalog?: FoodCatalog): Promise<void> {
  try {
    // First: a failure further down must not keep health data longer.
    const glucose = await cleanupGlucose(db);
    const photos = await cleanupPhotos(db);
    const progressMedia = await cleanupProgressMedia(db);
    const sessions = await cleanupSessions(db);
    const off = await cleanupOffFoods(db);
    catalog?.dropOff(off);
    const audio = await cleanupAssistantAudio(db);
    if (glucose || photos || progressMedia || sessions || off.length || audio)
      log.info('maintenance', {
        glucose,
        photos,
        progressMedia,
        sessions,
        offFoods: off.length,
        assistantAudio: audio,
      });
  } catch (e) {
    log.warn('maintenance failed', { error: e instanceof Error ? e.message : String(e) });
  }
}

/** Where the weekly import of the product catalog reads OFF's export from. */
export interface OffImportSource {
  url: string;
  userAgent: string;
}

/** Imports OFF's export into `off_catalog` when the weekly run is due. Never throws. */
export async function runOffImport(db: Db, catalog: FoodCatalog, source: OffImportSource): Promise<void> {
  try {
    if (!(await offImportDue(db))) {
      // An import by hand (`off:import`) may have run since: the server reads its state again.
      const state = await offCatalogState(db);
      if (state?.importedAt !== catalog.catalogState?.importedAt) await catalog.refreshCatalog();
      return;
    }
    log.info('OFF catalog import started');
    await importOffCatalog(db, source.url, source.userAgent);
    await catalog.refreshCatalog();
  } catch (e) {
    log.warn('OFF catalog import failed', { error: e instanceof Error ? e.message : String(e) });
  }
}

/** Runs the housekeeping now and then daily; the timer never keeps the process alive. */
export function startMaintenance(db: Db, catalog?: FoodCatalog, offImport?: OffImportSource): () => void {
  const run = async () => {
    await runMaintenance(db, catalog);
    if (catalog && offImport) await runOffImport(db, catalog, offImport);
  };
  void run();
  const timer = setInterval(() => void run(), DAY_MS);
  timer.unref();
  return () => clearInterval(timer);
}
