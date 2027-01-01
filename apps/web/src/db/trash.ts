/**
 * Trash ("Papierkorb"): deleted weight entries, steps, own foods, saved meals, own sports, saved trainings,
 * progress photos, shopping lists (whole lists only, never single entries) and the training plans: deleted plans and
 * sessions and, unlike all others living records, the changes of finished sessions (`trashedTraining`). Deletes are soft
 * (tombstones that sync), so the trash is just a view on them; restoring is `restoreRecord`.
 * "Endgültig löschen" does not remove the tombstone (the sync protocol has no purge): it sets the synced
 * `purgedAt`, which hides the record from the trash on every device; own foods and own sports, which have no such
 * field, lose their content instead (`purgedFields`).
 */
import {
  isStepsEntry,
  type AnySyncRecord,
  type CustomExerciseType,
  type CustomFood,
  type ExerciseEntry,
  type ExerciseTemplate,
  type Meal,
  type ProgressPhoto,
  type ShoppingList,
  type SyncTable,
  type WeightEntry,
} from '@ft/shared';
import type { UserDb } from './dexie';
import { deleteShoppingContent, SHOPPING_CONTENT } from './shopping';
import { currentTrainings } from './sports';
import { purgeTraining, TRAINING_TRASH, trashedTraining } from './trainingPlan';
import { deleteRecord, isPurged, patchRecord, purgedFields, type TrashTable } from './write';

/** The table of an item of `trashedTraining`. */
export const TRAINING_TABLE = {
  change: 'trainingChanges',
  session: 'trainingSessions',
  plan: 'trainingPlans',
} as const satisfies Record<string, TrashTable>;

/** A deleted record that is still shown in the trash. */
const inTrash = (table: TrashTable) => (r: AnySyncRecord) => r.deleted && !isPurged(table, r);

/** Deleted weight entries, most recently deleted first. */
export async function trashedWeights(db: UserDb): Promise<WeightEntry[]> {
  return db.weightEntries.filter(inTrash('weightEntries')).reverse().sortBy('updatedAt');
}

/**
 * Deleted steps entries (Apple Health), most recently deleted first. They stay deleted when the next
 * import comes; restoring brings the day back and the import updates it again.
 */
export async function trashedSteps(db: UserDb): Promise<ExerciseEntry[]> {
  return db.exerciseEntries
    .filter((e) => inTrash('exerciseEntries')(e) && isStepsEntry(e))
    .reverse()
    .sortBy('updatedAt');
}

/** Deleted own foods, most recently deleted first. The portions added on the food page live on and come back with it. */
export async function trashedFoods(db: UserDb): Promise<CustomFood[]> {
  return db.customFoods.filter(inTrash('customFoods')).reverse().sortBy('updatedAt');
}

/** Deleted own sports, most recently deleted first. */
export async function trashedSports(db: UserDb): Promise<CustomExerciseType[]> {
  return db.exerciseTypes.filter(inTrash('exerciseTypes')).reverse().sortBy('updatedAt');
}

/** Deleted saved meals, most recently deleted first. */
export async function trashedMeals(db: UserDb): Promise<Meal[]> {
  return db.meals.filter(inTrash('meals')).reverse().sortBy('updatedAt');
}

/** Deleted saved trainings, most recently deleted first, their own sports named as they are now. */
export async function trashedTrainings(db: UserDb): Promise<ExerciseTemplate[]> {
  return currentTrainings(
    db,
    await db.exerciseTemplates.filter(inTrash('exerciseTemplates')).reverse().sortBy('updatedAt'),
  );
}

/** Deleted progress photos, most recently deleted first. */
export async function trashedProgressPhotos(db: UserDb): Promise<ProgressPhoto[]> {
  return db.progressPhotos.filter(inTrash('progressPhotos')).reverse().sortBy('updatedAt');
}

/** Deleted shopping lists, most recently deleted first. What is in them lives on and comes back with the list. */
export async function trashedShoppingLists(db: UserDb): Promise<ShoppingList[]> {
  return db.shoppingLists.filter(inTrash('shoppingLists')).reverse().sortBy('updatedAt');
}

/** Number of items in the trash. */
export async function trashCount(db: UserDb): Promise<number> {
  const count = (table: TrashTable) => db.syncTable(table).filter(inTrash(table)).count();
  const counts = await Promise.all([
    count('weightEntries'),
    db.exerciseEntries.filter((r) => inTrash('exerciseEntries')(r) && isStepsEntry(r)).count(),
    count('customFoods'),
    count('meals'),
    count('exerciseTypes'),
    count('exerciseTemplates'),
    count('progressPhotos'),
    count('shoppingLists'),
    trashedTraining(db).then((items) => items.length),
  ]);
  return counts.reduce((sum, n) => sum + n, 0);
}

type TrainingTable = Exclude<(typeof TRAINING_TRASH)[number], 'trainingRows'>;
const isTraining = (table: TrashTable): table is TrainingTable =>
  (TRAINING_TRASH as readonly string[]).includes(table);

export interface TrashItem {
  table: TrashTable;
  id: string;
}

/**
 * Removes records from the trash for good ("Endgültig löschen"): each gets `purgedFields` (a normal synced
 * write) in one transaction. The groups, entries and photos of a shopping list become tombstones with it,
 * otherwise its pictures would stay for good, and so do the portions added to an own food and the rows and changes of a
 * training session. Records restored or purged in the meantime (e.g. by a pull) are skipped, and so is a training plan that
 * still holds finished sessions: they could not be reached without it.
 * Returns how many were purged.
 */
export async function purgeRecords(db: UserDb, items: readonly TrashItem[]): Promise<number> {
  const tables = new Set<SyncTable>(items.map((i) => i.table));
  if (tables.size === 0) return 0;
  if (tables.has('shoppingLists')) for (const t of SHOPPING_CONTENT) tables.add(t);
  if (tables.has('customFoods')) tables.add('foodPortions');
  if (items.some((i) => isTraining(i.table))) for (const t of TRAINING_TRASH) tables.add(t);
  // Plans last: the sessions that go in the same step hold them no more.
  const ordered = [...items].sort(
    (a, b) => Number(a.table === 'trainingPlans') - Number(b.table === 'trainingPlans'),
  );
  return db.transaction('rw', [...[...tables].map((t) => db.syncTable(t)), db.outbox], async () => {
    let purged = 0;
    for (const { table, id } of ordered) {
      if (isTraining(table)) {
        if (await purgeTraining(db, table, id)) purged++;
        continue;
      }
      const record = await db.syncTable(table).get(id);
      if (!record || !inTrash(table)(record)) continue;
      await patchRecord(db, table, id, purgedFields(db, table) as never);
      if (table === 'shoppingLists') await deleteShoppingContent(db, id);
      if (table === 'customFoods')
        for (const p of await db.foodPortions.where('foodId').equals(id).toArray())
          if (!p.deleted) await deleteRecord(db, 'foodPortions', p.id);
      purged++;
    }
    return purged;
  });
}

/** Empties the whole trash ("Papierkorb leeren"); returns how many records were purged. */
export async function purgeTrash(db: UserDb): Promise<number> {
  const [weights, steps, foods, meals, sports, trainings, photos, lists, plans] = await Promise.all([
    trashedWeights(db),
    trashedSteps(db),
    trashedFoods(db),
    trashedMeals(db),
    trashedSports(db),
    trashedTrainings(db),
    trashedProgressPhotos(db),
    trashedShoppingLists(db),
    trashedTraining(db),
  ]);
  const of = (table: TrashTable, rows: readonly { id: string }[]) => rows.map(({ id }) => ({ table, id }));
  return purgeRecords(db, [
    ...of('weightEntries', weights),
    ...of('exerciseEntries', steps),
    ...of('customFoods', foods),
    ...of('meals', meals),
    ...of('exerciseTypes', sports),
    ...of('exerciseTemplates', trainings),
    ...of('progressPhotos', photos),
    ...of('shoppingLists', lists),
    ...plans.map(({ kind, id }) => ({ table: TRAINING_TABLE[kind], id })),
  ]);
}
