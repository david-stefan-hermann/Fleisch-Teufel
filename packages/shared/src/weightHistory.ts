/**
 * Earlier values of a day's weight (`weightEntries.history`). One weight per day has one record (`w:<date>`), so
 * a value that is replaced would be gone; it is kept here, once per value, with the time it was replaced.
 *
 * A value taken back with "Rückgängig" stays as a `hidden` entry: nobody sees it, but it tells the server that
 * whoever wrote the record knew the value. Without it `absorbWeight` could not tell a change that was undone from
 * one that another device made and this one never saw.
 */
import type { WeightEntry, WeightHistoryEntry } from './schemas.js';
import { stableStringify } from './sync.js';

/** Kept per record, shown and hidden ones each; the oldest go first. */
export const MAX_WEIGHT_HISTORY = 10;

type Entries = Iterable<WeightHistoryEntry>;

const byKg = (entries: Entries | null | undefined) =>
  new Map([...(entries ?? [])].map((e) => [e.kg, e] as const));

/** Oldest first and cut to the limit; null when there is none. */
function tidy(entries: Entries): WeightHistoryEntry[] | null {
  const sorted = [...entries].sort((a, b) => a.replacedAt - b.replacedAt || a.kg - b.kg);
  const kept = new Set([
    ...sorted.filter((e) => !e.hidden).slice(-MAX_WEIGHT_HISTORY),
    ...sorted.filter((e) => e.hidden).slice(-MAX_WEIGHT_HISTORY),
  ]);
  return kept.size > 0 ? sorted.filter((e) => kept.has(e)) : null;
}

/** The earlier values a person sees, the last replaced one first; never the value the day has now. */
export function earlierWeights(w: Pick<WeightEntry, 'kg' | 'history'>): WeightHistoryEntry[] {
  return (w.history ?? []).filter((e) => !e.hidden && e.kg !== w.kg).reverse();
}

/**
 * The history of a day whose weight becomes `kg` at `at`, over the stored record. What was removed from the trash
 * for good does not come back with a new weight of that day: it is kept hidden.
 */
export function historyAfter(
  prev: WeightEntry | undefined,
  kg: number,
  at: number,
): WeightHistoryEntry[] | null {
  if (!prev) return null;
  const entries = byKg(prev.history);
  if (prev.kg !== kg) entries.set(prev.kg, { kg: prev.kg, replacedAt: at });
  entries.delete(kg);
  return tidy(
    prev.purgedAt
      ? [...entries.values()].map((e) => ({ ...e, replacedAt: at, hidden: true }))
      : entries.values(),
  );
}

/** Entries of `now` that `record` does not have like this: each is the reason for at most one `absorbWeight`. */
export function absorbedCount(record: WeightEntry, now: WeightEntry): number {
  const known = new Set((record.history ?? []).map(stableStringify));
  return (now.history ?? []).filter((e) => !known.has(stableStringify(e))).length;
}

/** Earlier values that `now` shows and `record`, the version a change wrote, did not: from another device. */
export function absorbedShown(record: WeightEntry, now: WeightEntry): WeightHistoryEntry[] {
  const own = new Set((record.history ?? []).filter((e) => !e.hidden).map((e) => e.kg));
  return (now.history ?? []).filter((e) => !e.hidden && !own.has(e.kg));
}

/**
 * The history once the change from `prev` to `record`, stored as `now`, is taken back: that of `prev` with what other
 * devices added since, the undone value hidden.
 */
export function historyUndone(
  prev: WeightEntry,
  now: WeightEntry,
  record: WeightEntry = now,
): WeightHistoryEntry[] | null {
  const entries = byKg([
    ...(prev.history ?? []).filter((e) => e.hidden),
    ...(now.history ?? []).filter((e) => e.hidden),
    { kg: now.kg, replacedAt: now.updatedAt, hidden: true },
    ...absorbedShown(record, now),
    ...(prev.history ?? []).filter((e) => !e.hidden),
  ]);
  entries.delete(prev.kg);
  return tidy(entries.values());
}

/**
 * Last write wins keeps one record of a day: this takes over what only the losing one knew, its value and its
 * earlier ones. The winner comes back unchanged when it knew all of it, else as a version 1 ms newer, so every
 * device gets it with its next pull. Nothing passes to or from a record that was removed for good.
 */
export function absorbWeight(winner: WeightEntry, loser: WeightEntry): WeightEntry {
  if (winner.purgedAt || loser.purgedAt) return winner;
  const entries = byKg(winner.history);
  for (const e of loser.history ?? []) {
    const own = entries.get(e.kg);
    // Known to both: whether it is hidden is decided by the later of the two.
    if (!own || (!own.hidden !== !e.hidden && e.replacedAt > own.replacedAt)) entries.set(e.kg, e);
  }
  const own = entries.get(loser.kg);
  // A full list has cut off what is older than it: nothing the winner did not know.
  const shown = [...entries.values()].filter((e) => !e.hidden);
  const cut = shown.length >= MAX_WEIGHT_HISTORY && shown.every((e) => e.replacedAt >= loser.updatedAt);
  // A hidden value counts as known only if it was taken back after the loser had been written.
  if (own ? own.hidden && own.replacedAt < loser.updatedAt : !cut)
    entries.set(loser.kg, { kg: loser.kg, replacedAt: winner.updatedAt });
  entries.delete(winner.kg);
  const history = tidy(entries.values());
  if (stableStringify(history) === stableStringify(tidy(winner.history ?? []))) return winner;
  return { ...winner, history, updatedAt: winner.updatedAt + 1 };
}
