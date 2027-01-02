import type { Change, UserDb } from '@/db/dexie';
import { replaces, undoChange } from '@/db/change';
import { isDesktopNow } from '@/hooks/useDesktop';
import { errorMessage } from './api';
import { notify } from './notify';

/** Said when "Rückgängig" leaves a newer change alone. */
export const notifyNewer = (what: string) => notify(`${what} inzwischen neu geändert`);

/**
 * The one toast after a save wrote over stored values: `what` (a name in „…“, or the thing: "Ziele") and
 * "geändert", with "Rückgängig". `undo` is what the save wrote (`undoChange`), or a function that answers false
 * when a newer change stays: then the toast says so. `message` for a change that names both values ("Schritte
 * von 320 auf 300 kcal geändert").
 */
export function notifyChanged(
  db: UserDb,
  what: string,
  undo: Change | (() => Promise<boolean>),
  { message = `${what} geändert`, description }: { message?: string; description?: string } = {},
): void {
  const run = typeof undo === 'function' ? undo : () => undoChange(db, undo);
  notify.undo(
    message,
    () =>
      void run().then(
        (undone) => {
          if (!undone) notifyNewer(what);
        },
        (e: unknown) => notify.error(errorMessage(e)),
      ),
    ...(description ? [{ description }] : []),
  );
}

/**
 * After "Speichern" or „„…“ aktualisieren“ of a thing kept for reuse (saved meal, saved training, own food, own sport):
 * "geändert" with "Rückgängig" when it wrote other values over stored ones, "gespeichert" for a new thing and for a save that
 * changed nothing.
 */
export function notifySaved(db: UserDb, name: string, change: Change): void {
  if (replaces(change)) notifyChanged(db, `„${name}“`, change);
  else notify.success(`„${name}“ gespeichert`);
}

/**
 * After a meal or training was newly saved from what is there ("Als Meal speichern", "Als neues Training speichern"):
 * "gespeichert", on the desktop with "Rückgängig", as its lists have it. `undo` is what the save wrote, or how to take it
 * back. The phone has no undo here.
 */
export function notifyNewSaved(db: UserDb, name: string, undo: Change | (() => unknown)): void {
  const message = `„${name}“ gespeichert`;
  if (!isDesktopNow()) notify.success(message);
  else if (typeof undo === 'function') notify.undo(message, () => void undo());
  else notifyChanged(db, `„${name}“`, undo, { message });
}
