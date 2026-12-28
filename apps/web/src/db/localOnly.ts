/**
 * What exists only on this device and would be lost by "Gerätedaten löschen": changes and photos
 * not uploaded yet (a last upload is tried), and analyses and editor drafts, which never leave the
 * device. Free of `@/` aliases on purpose (the API test suite imports `db/*`).
 */
import type { UserDb } from './dexie';

export interface LocalOnly {
  /** Outbox entries (synced records not uploaded yet). */
  changes: number;
  /** Meal photos waiting for their upload. */
  photos: number;
  /** Photo analyses not logged yet (waiting, running, failed or waiting for the review). */
  analyses: number;
  /** Unsaved meal, own food, diary group, training and training package editors; what waits in the field of a shopping list. */
  drafts: number;
  /** Utterances to the assistant not sent yet (waiting for a connection, or failed). */
  utterances: number;
}

const DRAFT_PREFIXES = [
  'mealDraft:',
  'groupDraft:',
  'trainingDraft:',
  'foodDraft:',
  'trainingGroupDraft:',
  'shoppingDraft:',
];
/**
 * Added photos of a logged group, a package or a shopping list (`draftPhotos.ts`) and a change begun on a list: a draft of
 * their own while nothing else waits.
 */
const DRAFT_PARTS = /^(groupDraft|trainingGroupDraft|shoppingDraft)(Photos|Change):/;

export async function localOnlyData(db: UserDb): Promise<LocalOnly> {
  const [changes, photos, analyses, keys, utterances] = await Promise.all([
    db.outbox.count(),
    db.photos.where('uploaded').equals(0).count(),
    db.aiQueue.count(),
    db.kv.toCollection().primaryKeys(),
    db.assistantTurns.where('status').anyOf(['waiting', 'sending', 'failed']).count(),
  ]);
  const drafts = new Set(
    keys
      .map((k) => String(k).replace(DRAFT_PARTS, '$1:'))
      .filter((k) => DRAFT_PREFIXES.some((p) => k.startsWith(p))),
  ).size;
  return { changes, photos, analyses, drafts, utterances };
}

/** Changes or photos a last upload could still save. */
export const hasUploads = (l: LocalOnly) => l.changes + l.photos > 0;

export const isEmpty = (l: LocalOnly) => l.changes + l.photos + l.analyses + l.drafts + l.utterances === 0;
