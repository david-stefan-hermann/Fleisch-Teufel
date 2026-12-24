import { act, waitFor } from '@testing-library/react';
import { expect } from 'vitest';
import type { UserDb } from '@/db/dexie';
import { ALL_LISTS, historyOf } from '@/features/shopping/actions';

/** What a shopping page would take back next: a list's own, or the overview's (`ALL_LISTS`). */
export const lastUndo = (db: UserDb, scope: string) => historyOf(db).last(scope)?.label;

/** Takes back the last action of the list or of the overview, which has to be called `label`. */
export async function takeBack(db: UserDb, listId: string, label: string): Promise<void> {
  const history = historyOf(db);
  const scope = () => [listId, ALL_LISTS].find((s) => history.last(s)?.label === label);
  await waitFor(() =>
    expect([lastUndo(db, listId), lastUndo(db, ALL_LISTS)], `last: ${label}`).toContain(label),
  );
  const at = scope()!;
  await act(async () => history.run(at, history.last(at)!));
}
