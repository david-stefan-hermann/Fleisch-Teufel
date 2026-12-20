/**
 * Pins (food search, training search, list pages): what can be pinned and the order among pinned things.
 * The synced record is `pinSchema` in `schemas.ts` (with `pinId`); a saved training is pinned through its
 * field `exerciseTemplates.pinned` instead (older app versions read and write it).
 */
import { searchKey } from './search.js';

/** A thing a row can pin: a food, a saved meal, a sport (`typeKey`) or a saved training (template id). */
export interface PinTarget {
  kind: 'food' | 'meal' | 'sport' | 'training';
  ref: string;
  /** The thing's name (what the toast says, and the pin record's `name`). */
  name: string;
}

/** How a pinned thing was used, for `comparePinned`. The caller counts within its window (90 days, `SUGGESTION_DAYS`). */
export interface PinUsage {
  name: string;
  /** Loggings within the window. */
  uses: number;
  /** Epoch ms of the last logging (any time), null when never logged. */
  lastAt: number | null;
}

/**
 * Order among pinned things: used more often first, then logged more recently, then never logged ones
 * by name. No manual order.
 */
export function comparePinned(a: PinUsage, b: PinUsage): number {
  if (a.uses !== b.uses) return b.uses - a.uses;
  const la = a.lastAt ?? -1;
  const lb = b.lastAt ?? -1;
  if (la !== lb) return lb - la;
  const ka = searchKey(a.name);
  const kb = searchKey(b.name);
  return ka < kb ? -1 : ka > kb ? 1 : 0;
}

/**
 * A list with its pinned things first (plan "What pinned means in each list"): `usage` returns how a
 * pinned item was used (null for one that is not pinned); the pinned ones follow `comparePinned`, the
 * others keep the order they came in (by name, by recency). On the list pages (`/meals`,
 * `/custom-foods`, `/trainings`) every pinned item gets `uses: 0, lastAt: null`, so they stand by name.
 */
export function pinnedFirst<T>(items: readonly T[], usage: (item: T) => PinUsage | null): T[] {
  const pinned: { item: T; use: PinUsage }[] = [];
  const rest: T[] = [];
  for (const item of items) {
    const use = usage(item);
    if (use) pinned.push({ item, use });
    else rest.push(item);
  }
  pinned.sort((a, b) => comparePinned(a.use, b.use));
  return [...pinned.map((p) => p.item), ...rest];
}
