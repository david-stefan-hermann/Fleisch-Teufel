/**
 * AI photo queue: photos taken offline are stored in IndexedDB and analyzed as soon as the
 * server is reachable (app start, coming online, opening the photo screen). Until then they show
 * as placeholder rows in the diary (`PendingAnalysisRow`), afterwards they are logged by themselves.
 * The same happens to an analysis the person left the photo page during (`leaveAnalysis`).
 *
 * An item has one to `MAX_ANALYSIS_PHOTOS` photos in `aiPhotos` (bytes, by `localId`), not on the
 * item itself: the item is rewritten on every status change and review edit, which on WebKit made an
 * inline Blob read earlier unreadable (see `AiImage` in `db/dexie.ts`).
 */
import {
  cleanTypedValues,
  MAX_ANALYSIS_PHOTOS,
  uuidv7,
  type AiAnalysisResult,
  type AiTypedValues,
} from '@ft/shared';
import { notify } from '@/lib/notify';
import { notifyLogged } from '@/lib/notifyLogged';
import { draftFromResult, type AiItem } from '@/db/aiDraft';
import type { AiPhoto, AiQueueItem, UserDb } from '@/db/dexie';
import { prepareMealTarget, type MealRef } from '@/db/diaryMeals';
import { dropPhotoJob } from '@/db/photoJobs';
import { logAiItemsRows, logAiMeal, readPhotoBytes } from '@/db/entries';
import { deleteRecord } from '@/db/write';
import { rememberFood } from '@/foods/foodService';
import { api, ApiError, OfflineError, TimeoutError, errorMessage } from '@/lib/api';

/**
 * One meal analysis: all photos in one request (field `image` repeated), with the optional hint and
 * the values the person typed for the whole meal (field `typed`, JSON; a clue for the amounts).
 * `requestId` makes a repeated request free: the server answers it with the stored result. `signal` drops the
 * answer (the server finishes the call).
 */
export async function analyzePhotos(
  images: readonly Blob[],
  text: string,
  typed?: AiTypedValues | null,
  requestId?: string,
  signal?: AbortSignal,
): Promise<AiAnalysisResult> {
  const form = new FormData();
  images.forEach((image, i) =>
    form.append('image', new File([image], `meal-${i + 1}.jpg`, { type: image.type || 'image/jpeg' })),
  );
  if (text.trim()) form.set('text', text.trim());
  const values = cleanTypedValues(typed);
  if (values) form.set('typed', JSON.stringify(values));
  if (requestId) form.set('requestId', requestId);
  return api<AiAnalysisResult>('/api/ai/analyze', {
    method: 'POST',
    body: form,
    timeoutMs: 120_000,
    ...(signal && { signal }),
  });
}

/** A stored photo as an in-memory Blob (a fresh object, always readable). */
export function imageBlob(row: { bytes: ArrayBuffer; type: string }): Blob {
  return new Blob([row.bytes], { type: row.type || 'image/jpeg' });
}

/** A photo of a queue item; `id` is its `aiPhotos` id (0 for a not yet migrated one). */
export interface QueuePhoto {
  id: number;
  blob: Blob;
}

/**
 * Photos of a queue item in order: its `aiPhotos` rows, else (not migrated yet) the `aiImages` row
 * or the inline Blob of an item from an older app version.
 */
export async function loadQueuePhotos(
  db: UserDb,
  item: Pick<AiQueueItem, 'localId' | 'image'>,
): Promise<QueuePhoto[]> {
  if (item.localId === undefined) return item.image ? [{ id: 0, blob: item.image }] : [];
  const rows = await db.aiPhotos.where('localId').equals(item.localId).sortBy('id');
  if (rows.length > 0) return rows.map((r) => ({ id: r.id!, blob: imageBlob(r) }));
  const old = await db.aiImages.get(item.localId);
  if (old) return [{ id: 0, blob: imageBlob(old) }];
  return item.image ? [{ id: 0, blob: item.image }] : [];
}

export async function loadQueueImages(
  db: UserDb,
  item: Pick<AiQueueItem, 'localId' | 'image'>,
): Promise<Blob[]> {
  return (await loadQueuePhotos(db, item)).map((p) => p.blob);
}

/**
 * Moves photos of older app versions into `aiPhotos`: inline Blobs (before Dexie v4) and `aiImages`
 * rows (v4). An analysed item records its moved photo as analysed. Photos whose queue item is gone are
 * removed. Blobs are read before the write transaction: an IndexedDB transaction closes while it waits
 * for a non-IndexedDB promise such as `arrayBuffer()`.
 */
export async function migrateLegacyImages(db: UserDb): Promise<void> {
  const legacy = await db.aiQueue.filter((i) => i.image !== undefined).toArray();
  for (const item of legacy) {
    let bytes: ArrayBuffer | null = null;
    try {
      bytes = await item.image!.arrayBuffer();
    } catch {
      // Unreadable (the WebKit bug this table works around). A finished analysis stays reviewable
      // without its photo; one that still needs the photo cannot be analyzed any more.
    }
    await db.transaction('rw', [db.aiQueue, db.aiPhotos], async () => {
      const has = (await db.aiPhotos.where('localId').equals(item.localId!).count()) > 0;
      let id: number | undefined;
      if (bytes && !has)
        id = (await db.aiPhotos.add({
          localId: item.localId!,
          bytes,
          type: item.image!.type || 'image/jpeg',
          createdAt: item.createdAt,
        })) as number;
      // Dexie removes a property that is updated to undefined.
      await db.aiQueue.update(
        item.localId!,
        bytes || item.status === 'done' || item.status === 'failed'
          ? { image: undefined, ...(id && item.result ? { analyzedPhotoIds: [id] } : {}) }
          : { image: undefined, status: 'failed', error: 'Foto nicht mehr lesbar' },
      );
    });
  }
  await db.transaction('rw', [db.aiQueue, db.aiImages, db.aiPhotos], async () => {
    const items = new Map((await db.aiQueue.toArray()).map((i) => [i.localId!, i]));
    // v4 rows: one photo per item, into aiPhotos (unless the item has photos there already).
    for (const row of await db.aiImages.toArray()) {
      const item = items.get(row.localId);
      if (item && (await db.aiPhotos.where('localId').equals(row.localId).count()) === 0) {
        const id = (await db.aiPhotos.add({
          localId: row.localId,
          bytes: row.bytes,
          type: row.type,
          createdAt: item.createdAt,
        })) as number;
        if (item.result && !item.analyzedPhotoIds)
          await db.aiQueue.update(row.localId, { analyzedPhotoIds: [id] });
      }
    }
    await db.aiImages.clear();
    const orphans = (await db.aiPhotos.toArray()).filter((p) => !items.has(p.localId)).map((p) => p.id!);
    if (orphans.length) await db.aiPhotos.bulkDelete(orphans);
  });
}

let current: Promise<void> | null = null;
let again = false;

/**
 * Processes pending items one by one; stops at the first network failure. A call while a run is
 * going on makes that run look for pending items once more and resolves with it, so an item queued
 * meanwhile (e.g. a re-analysis) is never left waiting.
 */
export async function processQueue(db: UserDb): Promise<void> {
  if (current) {
    again = true;
    return current;
  }
  current = (async () => {
    try {
      do {
        again = false;
        await runQueue(db);
      } while (again);
    } finally {
      current = null;
    }
  })();
  return current;
}

/**
 * "Meal eintragen" of a review: the entries (and the saved meal), their photos and the removal of the
 * queue item in one transaction, so the app being killed in between can never log an analysis twice
 * or leave a meal without its entries. With `savedMealId` the meal takes over the ingredients and
 * the entries are attached to it (`logAiMeal`), otherwise they are one named group (`logAiItemsRows`).
 * Entries the photos replace (`replaces`) are deleted in the same transaction. The meal is the one
 * picked in the review, else the one the analysis was queued for; an item without either (queued by
 * an older app version) goes by its index `meal`.
 * Returns the new entries and the ones it replaced (both for "Rückgängig").
 * Null when the item is gone (logged already, discarded): the caller then shows nothing twice.
 */
export async function logReview(
  db: UserDb,
  args: {
    item: AiQueueItem;
    name: string;
    items: AiItem[];
    meal: number;
    diaryMealId?: string | null;
    /** With `diaryMealId: 'new'`: the name of the new meal (`AiDraft.newMealName`). */
    newMealName?: string | null;
    savedMealId: string | null;
  },
): Promise<{ ids: string[]; replaced: string[] } | null> {
  const { item, name, items, meal, savedMealId } = args;
  // Bytes and target first: the transaction would close while it waits for `arrayBuffer()`, and it
  // does not hold the tables the target is read from.
  const photos = await readPhotoBytes(await loadQueueImages(db, item));
  const dm = args.diaryMealId ?? item.diaryMealId ?? undefined;
  const newMealName = dm === 'new' ? (args.newMealName ?? undefined) : undefined;
  const target = await prepareMealTarget(db, { date: item.date, meal, dm, name: newMealName });
  const analysis = { analysisId: item.result!.analysisId };
  return db.transaction(
    'rw',
    [db.foodEntries, db.diaryMeals, db.meals, db.outbox, db.photos, db.aiQueue, db.aiPhotos, db.aiImages],
    async () => {
      const now = await db.aiQueue.get(item.localId!);
      if (!now) return null;
      const ids = savedMealId
        ? await logAiMeal(db, savedMealId, name, items, target, analysis, photos)
        : await logAiItemsRows(db, name, items, target, analysis, photos);
      // The entries the photos were taken to replace go now that the replacement is in.
      const replaced: string[] = [];
      for (const id of now.replaces ?? []) {
        const old = await db.foodEntries.get(id);
        if (!old || old.deleted) continue;
        await deleteRecord(db, 'foodEntries', id);
        replaced.push(id);
      }
      await discardQueueItem(db, item.localId!);
      return { ids, replaced };
    },
  );
}

/**
 * Logs the analyses that had to wait for a connection or were left on the photo page (`deferred`)
 * into the diary, as a named group with all photos, exactly like "Meal eintragen" of an unchanged
 * review: first candidate of every item, the model's grams. The diary row leads to the group editor
 * for changes. An analysis without any usable item stays in the queue as a normal review.
 *
 * Runs only inside `runQueue` (serialized by `processQueue`), so an item is never logged twice.
 */
async function logDeferred(db: UserDb): Promise<void> {
  const ready = (await db.aiQueue.toArray()).filter((i) => i.status === 'done' && i.deferred && i.result);
  for (const item of ready) {
    const draft = item.draft ?? draftFromResult(item);
    const items: AiItem[] = draft.rows.flatMap((r) => {
      const food = r.candidates.find((c) => c.id === r.foodId);
      return food && r.grams && r.grams > 0 ? [{ food, grams: r.grams, portion: r.portion }] : [];
    });
    if (items.length === 0) {
      await db.aiQueue.update(item.localId!, { deferred: false });
      // Its placeholder row leaves the diary; say where it went.
      notify('Kein Essen erkannt', { description: 'Das Foto liegt unter „Analysen“ auf der Foto-Seite' });
      continue;
    }
    try {
      // Entries, photos and the removal of the queue item in one transaction: the app being killed
      // in between can never log the analysis twice.
      const logged = await logReview(db, {
        item,
        name: draft.mealName,
        items,
        meal: draft.meal,
        diaryMealId: draft.diaryMealId,
        newMealName: draft.newMealName,
        savedMealId: null,
      });
      if (logged === null) continue; // discarded meanwhile
      for (const i of items) await rememberFood(db, i.food);
      notifyLogged(db, 'foodEntries', logged.ids, `„${draft.mealName}“ analysiert und`, logged.replaced);
    } catch (e) {
      // One item that cannot be written (storage full, invalid data) must not stop the queue: it
      // shows as failed in the diary with "Wiederholen", the others go on.
      await db.aiQueue.update(item.localId!, { status: 'failed', error: errorMessage(e) });
    }
  }
}

async function runQueue(db: UserDb): Promise<void> {
  await migrateLegacyImages(db);
  // Analysed but not logged yet (app closed in between).
  await logDeferred(db);
  // Items stuck in "analyzing" (app closed mid-request) are retried. Nobody waits on the photo page
  // for a first analysis any more then: it is logged by itself, like one the person left.
  await db.aiQueue
    .where('localId')
    .above(0)
    .modify((i) => {
      if (i.status !== 'analyzing') return;
      i.status = 'pending';
      if (!i.result) i.deferred = true;
    });
  for (;;) {
    const item = (await db.aiQueue.toArray()).find((i) => i.status === 'pending');
    if (!item) break;
    // Items of older app versions get their key here, stored before the request is sent.
    if (!item.requestId) {
      item.requestId = uuidv7();
      await db.aiQueue.update(item.localId!, { requestId: item.requestId });
    }
    const photos = await loadQueuePhotos(db, item);
    // A described meal has no photos on purpose; anything else without them cannot be analysed.
    if (photos.length === 0 && !(item.textOnly && item.text.trim())) {
      await db.aiQueue.update(item.localId!, { status: 'failed', error: 'Foto nicht mehr vorhanden' });
      continue;
    }
    await db.aiQueue.update(item.localId!, { status: 'analyzing' });
    try {
      const result = await analyzePhotos(
        photos.map((p) => p.blob),
        item.text,
        item.typed,
        item.requestId,
      );
      await db.transaction('rw', db.aiQueue, async () => {
        const now = await db.aiQueue.get(item.localId!);
        if (!now) return; // discarded meanwhile
        // A re-analysis replaces the review rows. The meal choice stays, and a review already saved
        // as a meal stays linked to it (with its name); the meal itself changes when it is logged.
        const old = now.draft;
        const draft = old
          ? {
              ...draftFromResult({ meal: old.meal, diaryMealId: old.diaryMealId, result }),
              ...(old.savedMealId ? { savedMealId: old.savedMealId, mealName: old.mealName } : {}),
            }
          : undefined;
        await db.aiQueue.update(item.localId!, {
          status: 'done',
          result,
          error: undefined,
          draft,
          analyzedPhotoIds: photos.map((p) => p.id),
        });
      });
      await logDeferred(db);
    } catch (e) {
      if (e instanceof OfflineError) {
        // A first analysis that has to wait is logged by itself later; a re-analysis keeps its review.
        await db.aiQueue.update(item.localId!, {
          status: 'pending',
          ...(item.result ? {} : { deferred: true }),
        });
        break;
      }
      // A timeout is not "offline": the server may have finished (and paid for) the analysis, so
      // it is never repeated by itself. A failed re-analysis keeps the previous result and rows.
      await db.aiQueue.update(item.localId!, {
        status: 'failed',
        error: e instanceof TimeoutError ? 'Die Analyse hat zu lange gedauert' : errorMessage(e),
      });
      // Without session or budget the next items would fail the same way; they wait (budget: until
      // "Wiederholen", never by themselves).
      if (e instanceof ApiError && (e.status === 401 || e.code === 'ai_budget')) break;
    }
  }
}

/**
 * "Neu analysieren" from the review: all current photos with the (edited) hint, as one more Claude
 * call. Nothing happens while the item is still waiting or being analyzed. Resolves with the item's
 * status afterwards ('pending': offline, it runs once connected).
 */
export async function reanalyze(
  db: UserDb,
  localId: number,
  text: string,
): Promise<AiQueueItem['status'] | 'busy' | 'missing'> {
  const started = await db.transaction('rw', db.aiQueue, async () => {
    const item = await db.aiQueue.get(localId);
    if (!item) return 'missing' as const;
    if (item.status === 'pending' || item.status === 'analyzing') return 'busy' as const;
    // A new question (hint, photos): a new key, so the server does not answer with the last result.
    await db.aiQueue.update(localId, {
      text: text.trim(),
      status: 'pending',
      error: undefined,
      requestId: uuidv7(),
    });
    return 'started' as const;
  });
  if (started !== 'started') return started;
  await processQueue(db);
  return (await db.aiQueue.get(localId))?.status ?? 'missing';
}

/** Reads the bytes of `images` (before any transaction, see `migrateLegacyImages`). */
async function photoRows(localId: number, images: readonly Blob[]): Promise<AiPhoto[]> {
  const now = Date.now();
  return Promise.all(
    images.map(async (image) => ({
      localId,
      bytes: await image.arrayBuffer(),
      type: image.type || 'image/jpeg',
      createdAt: now,
    })),
  );
}

/**
 * Where a queued analysis will be logged, fixed now: a new meal gets its id, name and time at this
 * moment, so they stay however long the analysis waits, and the next analysis can join it.
 */
async function queuedMeal(
  db: UserDb,
  ref: MealRef,
): Promise<Pick<AiQueueItem, 'meal' | 'diaryMealId' | 'newMeal'>> {
  if (!ref.dm) return { meal: ref.meal };
  const target = await prepareMealTarget(db, ref);
  return {
    meal: target.meal,
    diaryMealId: target.diaryMealId ?? null,
    ...(target.create && { newMeal: { ...target.create, slot: target.meal } }),
  };
}

/**
 * Queues the photos of one meal for analysis (`dm`: the meal picked, `mealName` the name of a new one);
 * returns the new item's `localId`.
 */
export async function enqueuePhotos(
  db: UserDb,
  item: Omit<
    AiQueueItem,
    'localId' | 'status' | 'createdAt' | 'image' | 'requestId' | 'diaryMealId' | 'newMeal'
  > & { dm?: string; mealName?: string },
  images: readonly Blob[],
): Promise<number> {
  const { dm, mealName, ...fields } = item;
  const rows = await photoRows(0, images);
  const place = await queuedMeal(db, { date: item.date, meal: item.meal, dm, name: mealName });
  return db.transaction('rw', [db.aiQueue, db.aiPhotos], async () => {
    const localId = (await db.aiQueue.add({
      ...fields,
      ...place,
      status: 'pending',
      createdAt: Date.now(),
      requestId: uuidv7(),
    })) as number;
    await db.aiPhotos.bulkAdd(rows.map((r) => ({ ...r, localId })));
    return localId;
  });
}

/**
 * Queues a meal described in words (no photo) for analysis; returns the new item's `localId`. The
 * description is the item's `text`: the review shows and edits it like the hint of a photo. Values
 * typed next to it (`typed`) go along with every analysis of the item as a clue.
 */
export async function enqueueDescription(
  db: UserDb,
  item: Pick<AiQueueItem, 'date' | 'meal' | 'text' | 'typed'> & { dm?: string; mealName?: string },
): Promise<number> {
  const typed = cleanTypedValues(item.typed);
  const place = await queuedMeal(db, { date: item.date, meal: item.meal, dm: item.dm, name: item.mealName });
  return (await db.aiQueue.add({
    date: item.date,
    ...place,
    ...(typed && { typed }),
    text: item.text.trim(),
    textOnly: true,
    status: 'pending',
    createdAt: Date.now(),
    requestId: uuidv7(),
  })) as number;
}

/** The photo job (`db/photoJobs.ts`) of the photos on their way into a queue item. */
export const queuePhotosKey = (localId: number) => `aiPhotos:${localId}`;

/**
 * Adds photos to a queue item (review "Fotos hinzufügen"); they are analysed with the next ↻. Never
 * more than `MAX_ANALYSIS_PHOTOS` in total (two quick shutter taps could overshoot the sheet's count), and none
 * to an item that is gone. Returns how many were added.
 */
export async function addQueuePhotos(db: UserDb, localId: number, images: readonly Blob[]): Promise<number> {
  const rows = await photoRows(localId, images);
  return db.transaction('rw', [db.aiQueue, db.aiPhotos], async () => {
    if (!(await db.aiQueue.get(localId))) return 0;
    const have = await db.aiPhotos.where('localId').equals(localId).count();
    const taken = rows.slice(0, Math.max(0, MAX_ANALYSIS_PHOTOS - have));
    if (taken.length) await db.aiPhotos.bulkAdd(taken);
    return taken.length;
  });
}

/** Removes one photo of a queue item (review); returns the row so `restoreQueuePhoto` can undo it. */
export async function removeQueuePhoto(db: UserDb, id: number): Promise<AiPhoto | null> {
  return db.transaction('rw', db.aiPhotos, async () => {
    const row = (await db.aiPhotos.get(id)) ?? null;
    if (row) await db.aiPhotos.delete(id);
    return row;
  });
}

/** Puts a removed photo back (same id, so it keeps its place in the order). */
export async function restoreQueuePhoto(db: UserDb, row: AiPhoto): Promise<void> {
  await db.aiPhotos.put(row);
}

/**
 * The person left the photo page while the first analysis of this item ran: it is logged by itself
 * once done (like an offline photo) and its review never opens. The queue run does the logging, so
 * a result arriving at the same moment is not logged twice.
 */
export async function leaveAnalysis(db: UserDb, localId: number): Promise<void> {
  await db.aiQueue.update(localId, { deferred: true });
  void processQueue(db);
}

/** Removes a queue item and its photos, also ones on their way (discarded, or saved to the diary). */
export async function discardQueueItem(db: UserDb, localId: number): Promise<void> {
  dropPhotoJob(queuePhotosKey(localId));
  await db.transaction('rw', [db.aiQueue, db.aiPhotos, db.aiImages], async () => {
    await db.aiQueue.delete(localId);
    await db.aiPhotos.where('localId').equals(localId).delete();
    await db.aiImages.delete(localId);
  });
}

/**
 * "Wiederholen" of a failed analysis: back into the line, analysed right away when connected. A first
 * analysis (no result yet) is logged by itself once done: nobody waits for it on the photo page any
 * more, and without `deferred` the diary row would vanish without an entry. A failed logging
 * (`logDeferred`) is a done item: it is logged again, not analysed again.
 */
export async function retryQueueItem(db: UserDb, localId: number): Promise<void> {
  await db.transaction('rw', db.aiQueue, async () => {
    const item = await db.aiQueue.get(localId);
    if (!item) return;
    if (item.result && item.deferred) await db.aiQueue.update(localId, { status: 'done', error: undefined });
    else
      await db.aiQueue.update(localId, {
        status: 'pending',
        error: undefined,
        ...(item.result ? {} : { deferred: true }),
      });
  });
  void processQueue(db);
}

/** A discarded queue item with its photos, for the undo of the diary's swipe delete. */
export interface DiscardedQueueItem {
  item: AiQueueItem;
  photos: AiPhoto[];
}

/** Discards a queue item and returns what `restoreQueueItem` needs to bring it back. */
export async function takeQueueItem(db: UserDb, localId: number): Promise<DiscardedQueueItem | null> {
  return db.transaction('rw', [db.aiQueue, db.aiPhotos, db.aiImages], async () => {
    const item = await db.aiQueue.get(localId);
    if (!item) return null;
    let photos = await db.aiPhotos.where('localId').equals(localId).sortBy('id');
    const old = await db.aiImages.get(localId);
    // Not migrated yet: the v4 photo comes back as an aiPhotos row.
    if (photos.length === 0 && old)
      photos = [{ localId, bytes: old.bytes, type: old.type, createdAt: item.createdAt }];
    await db.aiQueue.delete(localId);
    await db.aiPhotos.where('localId').equals(localId).delete();
    await db.aiImages.delete(localId);
    return { item, photos };
  });
}

/** Undo of `takeQueueItem`: the item waits again (a run it was in is gone) and is analysed when connected. */
export async function restoreQueueItem(db: UserDb, taken: DiscardedQueueItem): Promise<void> {
  const { item, photos } = taken;
  await db.transaction('rw', [db.aiQueue, db.aiPhotos], async () => {
    await db.aiQueue.put({ ...item, status: item.status === 'analyzing' ? 'pending' : item.status });
    if (photos.length) await db.aiPhotos.bulkPut(photos);
  });
  void processQueue(db);
}

export function startQueueProcessing(db: UserDb): () => void {
  const run = () => void processQueue(db);
  window.addEventListener('online', run);
  document.addEventListener('visibilitychange', run);
  run();
  return () => {
    window.removeEventListener('online', run);
    document.removeEventListener('visibilitychange', run);
  };
}
