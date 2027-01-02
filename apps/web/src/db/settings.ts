import {
  absorbLook,
  DEFAULT_MEAL_NAMES,
  mergeLook,
  sameLook,
  SETTINGS_ID,
  stableStringify,
  type Look,
  type Settings,
} from '@ft/shared';
import type { UserDb } from './dexie';
import { backfillRecord, saveRecord } from './write';

/** What the app assumes before the person saved anything (`updatedAt: 0` marks "no record yet"). */
export const DEFAULT_SETTINGS: Settings = {
  id: SETTINGS_ID,
  updatedAt: 0,
  deleted: false,
  sex: null,
  birthDate: null,
  heightCm: null,
  activityLevel: 'light',
  targetWeightKg: null,
  weeklyRateKg: -0.5,
  goalKind: null,
  goalSince: null,
  mealNames: [...DEFAULT_MEAL_NAMES],
  addExerciseCalories: true,
  onboardedAt: null,
  macroPlan: null,
  weightStepKg: null,
  weightRangeKg: null,
  stepsMinimum: null,
  addStepsCalories: null,
  customMealNames: null,
  legacyMealNames: null,
  dayStartHour: null,
  waterPhases: null,
  poses: null,
  glucoseLowMmol: null,
  glucoseHighMmol: null,
  look: null,
};

/**
 * The one way to change settings: only the given fields, on top of the current record (or the
 * defaults when there is none yet), read inside the write transaction. A page that saved the whole
 * copy it loaded would overwrite what another device changed meanwhile (meal names, plan).
 */
export async function saveSettings(
  db: UserDb,
  patch: Partial<Omit<Settings, 'id' | 'updatedAt' | 'deleted' | 'look'>>,
): Promise<Settings> {
  return db.transaction('rw', [db.settings, db.outbox], async () => {
    const prev = await db.settings.get(SETTINGS_ID);
    // Fields an older app version did not store are written as their defaults.
    const { updatedAt: _u, deleted: _d, ...base } = { ...DEFAULT_SETTINGS, ...prev };
    return saveRecord(db, 'settings', { ...base, ...patch, look: base.look, id: SETTINGS_ID });
  });
}

/** When this device's last sync was through (its own clock); undefined: never. */
export const lastSync = async (db: UserDb) =>
  (await db.kv.get('sync.lastSyncAt'))?.value as number | undefined;

/**
 * Lays choices of how the app looks over the stored ones (`mergeLook`: of each the later one). False when there is
 * nothing to lay them on yet: this device has no settings record, or its first sync is not through; a record made of
 * defaults here would replace the person's settings. Choices that change nothing write nothing.
 *
 * The version moves by 1 ms only (`backfillRecord`): a setting another device changed earlier and has not uploaded yet
 * still wins, and the server lays the look over it (`absorbLook`). Nobody loses a setting to a change of the look.
 */
export async function saveLook(db: UserDb, look: Look): Promise<boolean> {
  return db.transaction('rw', [db.settings, db.outbox, db.kv], async () => {
    const prev = await db.settings.get(SETTINGS_ID);
    if (!prev || (await lastSync(db)) === undefined) return false;
    const next = mergeLook(prev.look, look);
    if (!sameLook(next, prev.look)) await backfillRecord(db, 'settings', SETTINGS_ID, { look: next });
    return true;
  });
}

/** The settings a pull brings, with the choices of the look only this device knows (`absorbLook`). */
export function takeSettings(local: Settings | undefined, incoming: Settings): Settings {
  if (!local) return incoming;
  // A server from before the field (rolled back) sends none: this device keeps its own, without a new version, which
  // that server would strip again.
  if (incoming.look === undefined) return local.look ? { ...incoming, look: local.look } : incoming;
  return absorbLook(incoming, local);
}

/** Whether two versions of the settings say the same but for the look (which has readers of its own). */
export const sameButLook = (a: Settings, b: Settings) =>
  stableStringify({ ...a, look: null, updatedAt: 0 }) === stableStringify({ ...b, look: null, updatedAt: 0 });
