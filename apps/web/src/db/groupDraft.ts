/**
 * Unsaved edits of one diary group (entries logged together from a saved meal or an AI analysis),
 * edited on `/diary-group/$groupId`. Like the meal editor, nothing touches the synced entries until
 * "Änderungen übernehmen"; the draft lives on this device in `kv` so it survives the way through the
 * ingredient search (`/add?into=group:<id>` → food page → back) and a reload.
 *
 * Saving changes only these diary entries, never the saved meal they came from; only "Als Meal
 * speichern" (`saveGroupAsMeal`) writes a saved meal, on purpose.
 *
 * Free of `@/` aliases on purpose (the API test suite imports `db/*`).
 */
import {
  groupPicture,
  ownPhotoIds,
  uuidv7,
  type AiAnalysisResult,
  type Food,
  type FoodEntry,
  type Meal,
  type MealItem,
} from '@ft/shared';
import { draftFromResult } from './aiDraft';
import type { UserDb } from './dexie';
import { aiMealItems } from './entries';
import { mealItem } from './mealDraft';
import { storePhotoBytes } from './photos';
import { deleteRecord, patchRecord, saveRecord } from './write';

/** An ingredient of the draft; `entryId` links it to its diary entry, null for one added in the editor. */
export type GroupDraftItem = MealItem & { entryId: string | null };

export interface GroupDraft {
  groupId: string;
  /** Day of the group (the entries are looked up by date). */
  date: string;
  name: string;
  items: GroupDraftItem[];
  /** Set by "Neu analysieren": the analysis the new ingredients come from. */
  aiAnalysisId?: string;
  /** `groupVersion` of the entries the draft started from (see `MealDraft.baseUpdatedAt`). */
  baseUpdatedAt?: number;
  /** Saved photos of the group removed in the editor (the photo itself stays until the server cleanup). */
  removedPhotoIds?: string[];
}

/**
 * The version of a group: the sum of its live entries' versions. Any change to any entry bumps it,
 * and so does an entry leaving (deleted on another device) or joining, even when the remaining ones
 * share the newest version (two ingredients logged in the same millisecond, the newer one deleted:
 * the maximum would not move). Epoch milliseconds times a handful of entries stay exact in a double.
 * Also the version of a logged training package (`trainingGroupDraft.ts`).
 */
export function groupVersion(entries: readonly { updatedAt: number }[]): number {
  return entries.reduce((s, e) => s + e.updatedAt, 0);
}

/** Whether the group's entries changed since the draft was started (another device, or a pull). */
export function isGroupDraftStale(
  draft: GroupDraft,
  entries: readonly Pick<FoodEntry, 'updatedAt'>[],
): boolean {
  return draft.baseUpdatedAt !== undefined && draft.baseUpdatedAt !== groupVersion(entries);
}

export const groupDraftKey = (groupId: string) => `groupDraft:${groupId}`;

/**
 * A photo added in the group editor, waiting for "Änderungen übernehmen" (like `mealDraftPhoto`):
 * bytes under their own key, because the draft itself is rewritten on every keystroke, and only
 * saving puts them into `photos` (which queues the upload).
 */
export interface GroupDraftPhoto {
  bytes: ArrayBuffer;
  type: string;
  /** When it was added; its identity (removing, keys in the photo strip). */
  at: number;
}

export const groupDraftPhotosKey = (groupId: string) => `groupDraftPhotos:${groupId}`;

/** The photos added to a group's draft, in order. */
export async function readGroupDraftPhotos(db: UserDb, groupId: string): Promise<GroupDraftPhoto[]> {
  const row = await db.kv.get(groupDraftPhotosKey(groupId));
  return (row?.value as GroupDraftPhoto[] | undefined) ?? [];
}

/** Adds photos (already compressed) to the group's draft; saved with the draft. */
export async function addGroupDraftPhotos(
  db: UserDb,
  groupId: string,
  images: readonly Blob[],
): Promise<void> {
  // Read before the transaction: it would close while waiting for `arrayBuffer()`.
  const at = Date.now();
  const added = await Promise.all(
    images.map(async (b, i) => ({ bytes: await b.arrayBuffer(), type: b.type || 'image/jpeg', at: at + i })),
  );
  await db.transaction('rw', db.kv, async () => {
    const now = await readGroupDraftPhotos(db, groupId);
    await db.kv.put({ key: groupDraftPhotosKey(groupId), value: [...now, ...added] });
  });
}

export async function removeGroupDraftPhoto(db: UserDb, groupId: string, at: number): Promise<void> {
  await db.transaction('rw', db.kv, async () => {
    const left = (await readGroupDraftPhotos(db, groupId)).filter((p) => p.at !== at);
    if (left.length) await db.kv.put({ key: groupDraftPhotosKey(groupId), value: left });
    else await db.kv.delete(groupDraftPhotosKey(groupId));
  });
}

/** Live entries of a group on its day, in diary order. */
export async function groupEntries(db: UserDb, groupId: string, date: string): Promise<FoodEntry[]> {
  return db.foodEntries
    .where('date')
    .equals(date)
    .filter((e) => e.groupId === groupId && !e.deleted)
    .sortBy('loggedAt');
}

/** Draft of the group as logged; `name` is the name the diary row shows. */
export function draftFromEntries(entries: readonly FoodEntry[], name: string): GroupDraft {
  const first = entries[0]!;
  return {
    groupId: first.groupId!,
    date: first.date,
    name,
    items: entries.map((e) => ({ ...mealItem(e), entryId: e.id })),
    baseUpdatedAt: groupVersion(entries),
  };
}

export async function readGroupDraft(db: UserDb, groupId: string): Promise<GroupDraft | null> {
  const row = await db.kv.get(groupDraftKey(groupId));
  return (row?.value as GroupDraft | undefined) ?? null;
}

export async function writeGroupDraft(db: UserDb, draft: GroupDraft): Promise<void> {
  await db.kv.put({ key: groupDraftKey(draft.groupId), value: draft });
}

/**
 * After a pin attached the group's entries to something (`db/pins.ts`: a saved meal, an own food) or
 * its undo took that back, an open draft of the group follows: its items take the changed fields
 * (`fields` by entry id) and, when it was based on the entries as they were before (`before`, their
 * `groupVersion`), its base moves along. So the editor neither shows the conflict banner for it nor
 * writes the old fields (an estimate's `foodId: null`) back on saving. Runs inside the caller's
 * transaction (`kv`, `foodEntries`).
 */
export async function followGroupDraft(
  db: UserDb,
  groupId: string,
  date: string,
  before: number,
  fields: ReadonlyMap<string, Partial<MealItem>>,
): Promise<void> {
  const draft = await readGroupDraft(db, groupId);
  if (!draft) return;
  const items = draft.items.map((i) => {
    const f = i.entryId ? fields.get(i.entryId) : undefined;
    return f ? { ...i, ...f } : i;
  });
  const baseUpdatedAt =
    draft.baseUpdatedAt === before
      ? groupVersion(await groupEntries(db, groupId, date))
      : draft.baseUpdatedAt;
  await writeGroupDraft(db, { ...draft, items, baseUpdatedAt });
}

/**
 * Runs a change of the group's entries that is no edit of the draft (moving the group into another diary
 * meal from its page, and its undo): an open draft based on the entries as they were follows along
 * (`followGroupDraft`), so the editor shows no conflict banner for it.
 */
export async function withGroupDraftFollowing<T>(
  db: UserDb,
  groupId: string,
  date: string,
  change: () => Promise<T>,
): Promise<T> {
  const before = groupVersion(await groupEntries(db, groupId, date));
  const result = await change();
  await followGroupDraft(db, groupId, date, before, new Map());
  return result;
}

/** Drops the draft and its added photos. */
export async function clearGroupDraft(db: UserDb, groupId: string): Promise<void> {
  await db.kv.bulkDelete([groupDraftKey(groupId), groupDraftPhotosKey(groupId)]);
}

/**
 * "Neu analysieren" in the group editor: the ingredients of the draft are replaced by the result of
 * a new analysis of the group's photo, like an unchanged review (first candidate of every item, the
 * model's grams). The name follows the recognised dish unless the group belongs to a saved meal.
 * Returns null when the analysis has no usable item (the draft then stays as it is), else the new
 * draft and the chosen foods.
 */
export function groupDraftFromAnalysis(
  draft: GroupDraft,
  result: AiAnalysisResult,
  keepName: boolean,
): { draft: GroupDraft; foods: Food[] } | null {
  const review = draftFromResult({ meal: 0, result });
  const chosen = review.rows.flatMap((r) => {
    const food = r.candidates.find((c) => c.id === r.foodId);
    return food && r.grams && r.grams > 0 ? [{ food, grams: r.grams }] : [];
  });
  if (chosen.length === 0) return null;
  return {
    draft: {
      ...draft,
      name: keepName || !result.dishName ? draft.name : review.mealName.slice(0, 120),
      items: aiMealItems(chosen).map((i) => ({ ...i, entryId: null })),
      aiAnalysisId: result.analysisId,
    },
    foods: chosen.map((c) => c.food),
  };
}

const itemKey = (i: GroupDraftItem) => JSON.stringify([i.entryId, mealItem(i)]);

/** The draft without its base version, for comparing with the entries. */
const comparable = (d: GroupDraft) => d.items.map(itemKey);

/** The saved meal a group stands on, as far as its picture needs it (`groupPicture`). */
export type GroupSavedMeal = Pick<Meal, 'photoId' | 'deleted'> | null | undefined;

/**
 * Whether the draft differs from the logged entries (name, ingredients and amounts, a removed photo of
 * those the group shows: its own, or its saved meal's standing in).
 */
export function isGroupDirty(
  draft: GroupDraft,
  entries: readonly FoodEntry[],
  name: string,
  meal?: GroupSavedMeal,
): boolean {
  const saved = draftFromEntries(entries, name);
  const shown = groupPicture(entries[0], meal).ids;
  return (
    (draft.name.trim() || name) !== name ||
    JSON.stringify(comparable(draft)) !== JSON.stringify(comparable(saved)) ||
    (draft.removedPhotoIds ?? []).some((id) => shown.includes(id))
  );
}

/** The identity of a part for "equal" (plan 2026-12-koepfe-ein-menue, H2): its food, else its name. */
const partKey = (i: Pick<MealItem, 'foodId' | 'name'>) => i.foodId ?? `name:${i.name.trim().toLowerCase()}`;
const amountOf = (i: Pick<MealItem, 'grams' | 'quantity'>) => i.grams ?? i.quantity;

/**
 * Whether logged ingredients are their saved meal (H2: no save or update offered then): the same parts in
 * the same order (food id, else name) and the amounts in one common proportion (a group logged at 50 % of a
 * meal is still that meal: `TotalAmount` makes exactly such a factor), within 1 % or half a gram. The name
 * does not count (a group's own name is its diary label).
 */
export function itemsMatchSaved(
  items: readonly Pick<MealItem, 'foodId' | 'name' | 'grams' | 'quantity'>[],
  saved: readonly Pick<MealItem, 'foodId' | 'name' | 'grams' | 'quantity'>[],
): boolean {
  if (items.length === 0 || items.length !== saved.length) return false;
  let ratio: number | null = null;
  for (let k = 0; k < items.length; k++) {
    const [a, b] = [items[k]!, saved[k]!];
    if (partKey(a) !== partKey(b)) return false;
    const [x, y] = [amountOf(a), amountOf(b)];
    if (x === 0 || y === 0) {
      if (x !== y) return false;
      continue;
    }
    ratio ??= x / y;
    if (Math.abs(x - ratio * y) > Math.max(0.5, ratio * y * 0.01)) return false;
  }
  return true;
}

/** Whether a diary group's draft equals the saved meal it is attached to (`itemsMatchSaved`). */
export function groupMatchesMeal(draft: Pick<GroupDraft, 'items'>, meal: Pick<Meal, 'items'>): boolean {
  return itemsMatchSaved(draft.items, meal.items);
}

/**
 * Appends an ingredient to the draft ("Zutat hinzufügen" through the food search), starting a draft
 * from the logged entries when there is none. Returns false when the group is gone.
 */
export async function addItemToGroupDraft(
  db: UserDb,
  groupId: string,
  date: string,
  item: MealItem,
): Promise<boolean> {
  return addItemsToGroupDraft(db, groupId, date, [item]);
}

/** Like `addItemToGroupDraft` for several ingredients at once (a saved meal taken apart). */
export async function addItemsToGroupDraft(
  db: UserDb,
  groupId: string,
  date: string,
  items: readonly MealItem[],
): Promise<boolean> {
  return db.transaction('rw', [db.foodEntries, db.meals, db.kv], async () => {
    const entries = await groupEntries(db, groupId, date);
    if (entries.length === 0) return false;
    const draft =
      (await readGroupDraft(db, groupId)) ?? draftFromEntries(entries, await groupName(db, entries));
    const added = items.map((i) => ({ ...mealItem(i), entryId: null }));
    await writeGroupDraft(db, { ...draft, items: [...draft.items, ...added] });
    return true;
  });
}

/** The name the diary shows for the group: its own name, else the saved meal's, else "Meal". */
export async function groupName(db: UserDb, entries: readonly FoodEntry[]): Promise<string> {
  const first = entries[0];
  if (!first) return 'Meal';
  if (first.groupName) return first.groupName;
  const meal = first.mealId ? await db.meals.get(first.mealId) : undefined;
  return meal?.name ?? 'Meal';
}

/**
 * Writes the draft to the diary entries of the group and drops it:
 * - kept ingredients get their new amount (and the name of the group),
 * - removed ones are deleted (soft, like every delete),
 * - added ones become new entries of the same group (same meal and photos; the analysis of the draft
 *   after "Neu analysieren", else the group's), after the last one,
 * - photos added in the editor are stored (and uploaded) and appended to the photos of every entry;
 *   saved photos removed in the editor leave every entry (`removedPhotoIds`, the saved meal's photo
 *   standing in too); with none left the entries keep an empty list (`groupPicture`); a group of a saved
 *   meal without a list of its own writes what it shows as its own (while the meal is on this device).
 * The saved meal is never touched. A name equal to the saved meal's name stays unset (`groupName`
 * null), so the row keeps following the meal. Returns false when the group is gone.
 */
export async function saveGroupDraft(db: UserDb, draft: GroupDraft): Promise<boolean> {
  return (await writeGroup(db, draft, null)) !== null;
}

/** How "Als Meal speichern" in the group editor treats the saved meal. */
export interface GroupAsMeal {
  /** `new`: a new meal; `update`: the meal the group was logged from takes over name and ingredients. */
  mode: 'new' | 'update';
  name: string;
}

/**
 * "Als Meal speichern" in the group editor: what the editor shows (the draft) becomes a saved meal and
 * the group's entries take over the draft like `saveGroupDraft`, now attached to that meal (`mealId`;
 * the own name is dropped when it equals the meal's, analysis and photos stay). `update` replaces name
 * and ingredients of the group's meal and keeps its photo (without one: the
 * group's first) and cooked weight; `new`, and `update` of a meal deleted meanwhile (a deletion is never
 * undone from a draft), creates a meal with the group's first photo. Days logged
 * before stay as they are. Returns the meal id, or null when the group is gone.
 */
export async function saveGroupAsMeal(
  db: UserDb,
  draft: GroupDraft,
  asMeal: GroupAsMeal,
): Promise<string | null> {
  return writeGroup(db, draft, asMeal);
}

/** `saveGroupDraft` and `saveGroupAsMeal` in one transaction; returns the group's meal id ('' without). */
async function writeGroup(db: UserDb, draft: GroupDraft, asMeal: GroupAsMeal | null): Promise<string | null> {
  if (draft.items.length === 0) throw new Error('A group needs at least one ingredient');
  const added = await readGroupDraftPhotos(db, draft.groupId);
  return db.transaction('rw', [db.foodEntries, db.meals, db.outbox, db.kv, db.photos], async () => {
    const entries = await groupEntries(db, draft.groupId, draft.date);
    const first = entries[0];
    if (!first) return null;
    const meal = first.mealId ? await db.meals.get(first.mealId) : undefined;
    const typed = draft.name.trim().slice(0, 120);

    // Photos (`groupPicture`): unchanged without added or removed ones; else what the group showed (its
    // own, or the saved meal's standing in) without the removed ones, plus the new. None left is an empty
    // list: the group stays without a photo, the saved meal's does not stand in again.
    let photos: { photoId: string | null; photoIds: string[] | null } = {
      photoId: first.photoId,
      photoIds: first.photoIds ?? null,
    };
    const shown = groupPicture(first, meal).ids;
    const removed = new Set((draft.removedPhotoIds ?? []).filter((id) => shown.includes(id)));
    // A group of a saved meal logged before it got a list of its own takes what it shows as its own
    // (`adoptGroupPhotos`), and so does a group that becomes one ("Als Meal speichern"). While its meal is
    // not on this device yet, what it shows is not known: it stays without a list.
    const photosChanged =
      added.length > 0 || removed.size > 0 || (ownPhotoIds(first) === null && (!!meal || !!asMeal));
    if (photosChanged) {
      const ids = shown.filter((id) => !removed.has(id));
      for (const p of added) ids.push(await storePhotoBytes(db, p.bytes, p.type));
      photos = { photoId: ids[0] ?? null, photoIds: ids };
    }

    let mealId = first.mealId;
    let groupNameValue: string | null;
    if (asMeal) {
      const mealName = asMeal.name.trim().slice(0, 120);
      const items = draft.items.map(mealItem);
      // The new meal takes the photo the group shows.
      const groupPhoto = groupPicture(photos, meal).ids[0] ?? null;
      // A deleted meal is never revived from a draft: "update" of a meal deleted meanwhile saves a new one.
      if (asMeal.mode === 'update' && first.mealId && meal && !meal.deleted) {
        await patchRecord(db, 'meals', meal.id, {
          name: mealName,
          items,
          photoId: meal.photoId ?? groupPhoto,
        });
      } else {
        mealId = uuidv7();
        await saveRecord(db, 'meals', {
          id: mealId,
          name: mealName,
          items,
          photoId: groupPhoto,
          cookedGrams: null,
        });
      }
      const own = typed || first.groupName;
      groupNameValue = !own || own === mealName ? null : own;
    } else {
      // A name equal to the saved meal's is no own name: the row follows the meal again (also when the
      // group had its own name before).
      groupNameValue = !typed ? first.groupName : meal && typed === meal.name ? null : typed;
    }

    const byId = new Map(entries.map((e) => [e.id, e]));
    const kept = new Set<string>();
    let loggedAt = Math.max(...entries.map((e) => e.loggedAt));
    for (const item of draft.items) {
      const prev = item.entryId ? byId.get(item.entryId) : undefined;
      if (prev) {
        kept.add(prev.id);
        const next = {
          ...mealItem(item),
          groupName: groupNameValue,
          mealId,
          ...(photosChanged ? photos : {}),
        };
        const changed =
          JSON.stringify(mealItem(prev)) !== JSON.stringify(mealItem(item)) ||
          prev.groupName !== groupNameValue ||
          prev.mealId !== mealId ||
          photosChanged;
        if (changed) await patchRecord(db, 'foodEntries', prev.id, next);
        continue;
      }
      // Its entry was deleted meanwhile (another device): a deletion is never undone from a draft.
      if (item.entryId) continue;
      // Added in the editor: a new entry of the same group.
      await saveRecord(db, 'foodEntries', {
        ...mealItem(item),
        id: uuidv7(),
        date: first.date,
        meal: first.meal,
        loggedAt: ++loggedAt,
        mealId,
        aiAnalysisId: draft.aiAnalysisId ?? first.aiAnalysisId,
        groupId: first.groupId,
        groupName: groupNameValue,
        ...photos,
        note: null,
        diaryMealId: first.diaryMealId ?? null,
      });
    }
    for (const e of entries) if (!kept.has(e.id)) await deleteRecord(db, 'foodEntries', e.id);
    await clearGroupDraft(db, draft.groupId);
    return mealId ?? '';
  });
}
