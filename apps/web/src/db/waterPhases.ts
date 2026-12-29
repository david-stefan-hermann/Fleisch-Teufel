import { phaseConflict, SETTINGS_ID, stableStringify, type ISODate, type WaterPhase } from '@ft/shared';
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

/**
 * Saves a phase; `replacing` is the start of the phase it replaces when editing. Returns the phases it was
 * written over, for `undoWaterPhase`.
 */
export async function putWaterPhase(
  db: UserDb,
  phase: WaterPhase,
  replacing: ISODate | null = null,
): Promise<WaterPhase[]> {
  const isOver = (p: WaterPhase) => p.start === replacing || p.start === phase.start;
  let over: WaterPhase[] = [];
  await changePhases(db, (list) => {
    over = list.filter(isOver);
    return [...list.filter((p) => !isOver(p)), phase];
  });
  return over;
}

/**
 * Undo of `putWaterPhase` over stored phases: `over` back in place of `phase`, the other phases stay as they are
 * now. False (nothing written) when `phase` changed since or one entered meanwhile overlaps. The phases are one
 * field of the settings, so `undoChange` would refuse for any other phase, too.
 */
export function undoWaterPhase(db: UserDb, phase: WaterPhase, over: readonly WaterPhase[]): Promise<boolean> {
  const written = stableStringify(phase);
  return changePhases(db, (list) => {
    const rest = list.filter((p) => stableStringify(p) !== written);
    if (rest.length === list.length || over.some((p) => phaseConflict(rest, p))) return null;
    return [...rest, ...over];
  });
}

export function removeWaterPhase(db: UserDb, start: ISODate): Promise<boolean> {
  return changePhases(db, (list) => list.filter((p) => p.start !== start));
}

/** Undo of a deletion: false (nothing written) when a phase entered meanwhile overlaps it. */
export function restoreWaterPhase(db: UserDb, phase: WaterPhase): Promise<boolean> {
  return changePhases(db, (list) => (phaseConflict(list, phase) ? null : [...list, phase]));
}
