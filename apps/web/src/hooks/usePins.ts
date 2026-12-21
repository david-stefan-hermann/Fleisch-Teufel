import type { Food } from '@ft/shared';
import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useState } from 'react';
import { useDb } from '@/app/session';
import type { SwipePin } from '@/components/SwipeRow';
import type { UserDb } from '@/db/dexie';
import {
  isPinSource,
  pinCreating,
  readPinIndex,
  setPinned,
  type PinCreated,
  type PinIndex,
  type PinSource,
  type PinTarget,
} from '@/db/pins';
import { errorMessage } from '@/lib/api';
import { notify } from '@/lib/notify';

/**
 * What is pinned, live (`readPinIndex`): one query per page or card, never one per row. `undefined`
 * while it loads (rows then have no pin yet).
 */
export function usePinIndex(): PinIndex | undefined {
  const db = useDb();
  return useLiveQuery(() => readPinIndex(db), [db]);
}

/**
 * The pins as they were when the list was shown (plan D5): the order of a list uses this snapshot, the
 * marks and the gesture the live index. It is taken when `showKey` changes (the page mounts, the tab,
 * the scope or the debounced text changes) and when the index first arrives, never because a pin
 * changed: a row pinned or unpinned stays under the finger and moves the next time the list opens.
 * One per list; `showKey` names what was opened (`'mount'` for a list page without tabs).
 */
export function usePinSnapshot(index: PinIndex | undefined, showKey: string): PinIndex | undefined {
  const [shown, setShown] = useState<{ key: string; index: PinIndex } | null>(null);
  if (index && (shown === null || shown.key !== showKey)) {
    setShown({ key: showKey, index });
    return index;
  }
  return shown?.index;
}

/** The toast after `pinCreating`, by what it did (plan "Toasts and words"). */
export function pinCreatedMessage(source: PinSource, done: Pick<PinCreated, 'target' | 'outcome'>): string {
  const name = `„${done.target.name}“`;
  if (done.outcome === 'restored') return `${name} wiederhergestellt und angepinnt`;
  if (done.outcome === 'reused') return `${name} angepinnt`;
  const as = { meal: 'als Meal', food: 'als eigenes Lebensmittel', training: 'als Training' }[source.create];
  return `${name} ${as} gespeichert und angepinnt`;
}

/** Pins or unpins a target and says so, with "Rückgängig". */
async function toggleTarget(db: UserDb, target: PinTarget, on: boolean, food?: Food) {
  await setPinned(db, target, on, food);
  const name = `„${target.name}“`;
  notify.undo(
    on ? `${name} angepinnt` : `${name} nicht mehr angepinnt`,
    () => void setPinned(db, target, !on, food).catch((e) => notify.error(errorMessage(e))),
  );
}

/** Saves what a row stands for, pins it and says so; "Rückgängig" removes both. */
async function pinSource(db: UserDb, source: PinSource) {
  const done = await pinCreating(db, source);
  notify.undo(
    pinCreatedMessage(source, done),
    () => void done.undo().catch((e) => notify.error(errorMessage(e))),
  );
}

/**
 * The `pin` of a row or of the pin item of a head menu (`HeadMenu`), from what a resolver of `db/pins.ts`
 * returned for it: a target (pin or unpin), a source (save it, then pin) or null (D9: nothing to pin, so
 * no pin at all). `food` is the row's food, so a pinned catalog product is kept on the device. Every row
 * and every header pin goes through this, so the toasts and words are the same everywhere.
 */
export function usePinAction(index: PinIndex | undefined) {
  const db = useDb();
  return useCallback(
    (resolved: PinTarget | PinSource | null | undefined, food?: Food): SwipePin | undefined => {
      if (!resolved || !index) return undefined;
      const guarded = (fn: () => Promise<void>) => () =>
        fn().catch((e: unknown) => {
          notify.error(errorMessage(e));
        });
      if (isPinSource(resolved)) {
        return {
          pinned: false,
          label: `„${resolved.name}“ anpinnen`,
          onToggle: guarded(() => pinSource(db, resolved)),
        };
      }
      const pinned = index.isPinned(resolved);
      return {
        pinned,
        label: pinned ? `„${resolved.name}“ nicht mehr anpinnen` : `„${resolved.name}“ anpinnen`,
        onToggle: guarded(() => toggleTarget(db, resolved, !pinned, food)),
      };
    },
    [db, index],
  );
}
