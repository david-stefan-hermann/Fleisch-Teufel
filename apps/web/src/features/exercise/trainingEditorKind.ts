import { uuidv7 } from '@ft/shared';
import type { UserDb } from '@/db/dexie';
import { trainingFormVersion } from '@/db/trainingDraft';
import type { KeyedActivity } from '@/db/trainingLogDraft';

/** How both modes of the training editor read the training. */
export const trainingSource = {
  tables: (db: UserDb) => [db.exerciseTemplates],
  stored: (db: UserDb, id: string) => db.exerciseTemplates.get(id),
  // The pin is a field of the record: it changes `updatedAt`, but nothing the form shows.
  version: trainingFormVersion,
};

/** Every activity gets a stable key when the form loads: the open one stays open while others go or come. */
export const withKeys = (items: readonly KeyedActivity[]): KeyedActivity[] =>
  items.map((it) => ({ ...it, key: it.key ?? uuidv7() }));

export const isTrainingSearch = (pathname: string) =>
  pathname === '/exercise' || pathname.startsWith('/sport/');
