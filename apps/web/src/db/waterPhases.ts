import { phaseConflict, SETTINGS_ID, type ISODate, type WaterPhase } from '@ft/shared';
import type { UserDb } from './dexie';
import { DEFAULT_SETTINGS, saveSettings } from './settings';

/**
 * Creatine phases live in `settings.waterPhases`: each change reads the current list inside the
 * write transaction, so an undo or another device's phase is never overwritten by a stale copy.
 */
async function changePhases(
  db: UserDb,
  change: (phases: WaterPhase[]) => WaterPhase[] | null,
): Promise<boolean> {
  return db.transaction('rw', [db.settings, db.outbox], async () => {
    const current = ((await db.settings.get(SETTINGS_ID)) ?? DEFAULT_SETTINGS).waterPhases ?? [];
    const next = change(current);
    if (!next) return false;
    next.sort((a, b) => a.start.localeCompare(b.start));
    await saveSettings(db, { waterPhases: next.length ? next : null });
    return true;
  });
}

/** Saves a phase; `replacing` is the start of the phase it replaces when editing. */
export function putWaterPhase(
  db: UserDb,
  phase: WaterPhase,
  replacing: ISODate | null = null,
): Promise<boolean> {
  return changePhases(db, (list) => [
    ...list.filter((p) => p.start !== replacing && p.start !== phase.start),
    phase,
  ]);
}

export function removeWaterPhase(db: UserDb, start: ISODate): Promise<boolean> {
  return changePhases(db, (list) => list.filter((p) => p.start !== start));
}

/** Undo of a deletion: false (nothing written) when a phase entered meanwhile overlaps it. */
export function restoreWaterPhase(db: UserDb, phase: WaterPhase): Promise<boolean> {
  return changePhases(db, (list) => (phaseConflict(list, phase) ? null : [...list, phase]));
}
