/**
 * Runs undo steps: an assistant turn, a change of a shopping list. Free of `@/` aliases (API tests import
 * `db/*`).
 */
import type { Table } from 'dexie';
import { changeTables, undoChange } from './change';
import type { UndoStep, UserDb } from './dexie';
import { undoWeightStep } from './weights';
import { deleteRecord, patchRecord, restoreRecord } from './write';

/** The synced tables the steps write, for a transaction around `runUndo`. */
export const undoTables = (db: UserDb, steps: readonly UndoStep[]): Table[] => [
  ...new Set(
    steps.flatMap((s) => (s.kind === 'change' ? changeTables(db, s.records) : [db.syncTable(s.table)])),
  ),
];

/**
 * Runs undo steps backwards in one transaction; records that are gone are skipped silently. A `change` whose
 * records changed since is left as it is, the other steps still run: returns how many were taken back and how
 * many were left.
 */
export async function runUndo(
  db: UserDb,
  steps: readonly UndoStep[],
): Promise<{ undone: number; left: number }> {
  return db.transaction('rw', [...undoTables(db, steps), db.outbox], async () => {
    let left = 0;
    for (const step of [...steps].reverse()) {
      if (step.kind === 'change') {
        if (!(await undoChange(db, step.records))) left++;
        continue;
      }
      const table = db.syncTable(step.table);
      if (step.kind === 'patch') {
        if (step.table === 'weightEntries') await undoWeightStep(db, step.id, step.fields);
        else if (await table.get(step.id)) await patchRecord(db, step.table, step.id, step.fields as never);
        continue;
      }
      for (const id of step.ids) {
        const rec = await table.get(id);
        if (!rec) continue;
        if (step.kind === 'delete' && !rec.deleted) await deleteRecord(db, step.table, id);
        if (step.kind === 'restore' && rec.deleted) await restoreRecord(db, step.table, id);
      }
    }
    return { undone: steps.length - left, left };
  });
}
