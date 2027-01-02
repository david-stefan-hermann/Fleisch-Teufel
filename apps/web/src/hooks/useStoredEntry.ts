import { useState } from 'react';
import type { DraftConflict } from '@/hooks/useEditorDraft';

/**
 * The form of one stored entry while it changes underneath (a sync, "Rückgängig", a card beside it on a computer): the
 * twin of `useEditorDraft` for a form without a draft. Untouched it takes the new state over (`adopt`); once the person
 * changed something the two answers of `ConflictBanner` come back in `conflict`. Compared is what the form shows, never
 * the version: a write with the same content, a change of a field the form does not have (a pin, the group) and one that
 * went back again are none.
 *
 * `dirty`: whether the form holds something else than `base`, the state it stands on.
 */
export function useStoredEntry<V extends object>({
  stored,
  changed,
  adopt,
  undone = false,
  base: start = stored,
}: {
  /** What the form shows of the record as it is stored now (plain data). */
  stored: V;
  /** Whether the form holds something else than this state. */
  changed: (than: V) => boolean;
  /** Puts this state into the form. */
  adopt: (next: V) => void;
  /** The stored version came from "Rückgängig" on this device (`undoneHere`): what was typed stays, without a question. */
  undone?: boolean;
  /** The state a form that comes back (`foodLogDraft.ts`) was begun on. */
  base?: V;
}): { dirty: boolean; conflict: DraftConflict | null; base: V } {
  const [base, setBase] = useState(start);
  const dirty = changed(base);
  if (JSON.stringify(stored) === JSON.stringify(base)) return { dirty, conflict: null, base };
  const reload = () => {
    setBase(stored);
    adopt(stored);
  };
  const keep = () => setBase(stored);
  // Nothing of the person's own, or exactly what is stored by now (also by this form itself).
  if (!dirty || !changed(stored)) reload();
  else if (undone) keep();
  else return { dirty, conflict: { reload, keep }, base };
  return { dirty, conflict: null, base };
}
