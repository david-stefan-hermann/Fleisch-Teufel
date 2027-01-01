/**
 * The order of rows dragged into another order: the training card's rows and the rows of a diary meal.
 * `loggedAt` is the only order key of both. A new order hands the rows' existing `loggedAt` values out
 * again, ascending, in the new order (a group's entries side by side, in their inner order), so the
 * set of times stays: the earliest and the latest entry keep their moment, and moving back restores
 * every value exactly. Pure; the callers write the changes in their transaction.
 */

/** A row as the cards show it: a single entry, or the entries logged together (a meal group, a package). */
export type OrderRow<E> =
  { kind: 'entry'; entry: E } | { kind: 'group'; groupId: string; entries: readonly E[] };

/** The key of a sortable row: the entry id, or `group:<groupId>` for a group or package. */
export const rowKey = (row: { kind: 'entry'; entry: { id: string } } | { kind: 'group'; groupId: string }) =>
  row.kind === 'entry' ? row.entry.id : `group:${row.groupId}`;

const entriesOf = <E>(row: OrderRow<E>): readonly E[] => (row.kind === 'entry' ? [row.entry] : row.entries);

/**
 * The new `loggedAt` of every entry whose value changes when `rows` (in their current order) take the
 * order of `orderedKeys`. Unknown and repeated keys are ignored; rows missing from `orderedKeys` keep
 * their relative place at the end. Equal values (two entries of the same millisecond) are made
 * distinct by a millisecond each, so the order holds. `previous` is the current key order (undo).
 */
export function renumberRows<E extends { id: string; loggedAt: number }>(
  rows: readonly OrderRow<E>[],
  orderedKeys: readonly string[],
): { previous: string[]; changes: { entry: E; loggedAt: number }[] } {
  const previous = rows.map(rowKey);
  const byKey = new Map(rows.map((r) => [rowKey(r), r]));
  const ordered: OrderRow<E>[] = [];
  for (const key of orderedKeys) {
    const row = byKey.get(key);
    if (!row) continue;
    ordered.push(row);
    byKey.delete(key);
  }
  ordered.push(...byKey.values());
  const entries = ordered.flatMap(entriesOf);
  const times = entries.map((e) => e.loggedAt).sort((a, b) => a - b);
  for (let i = 1; i < times.length; i++) times[i] = Math.max(times[i]!, times[i - 1]! + 1);
  const changes = entries.flatMap((entry, i) =>
    entry.loggedAt === times[i] ? [] : [{ entry, loggedAt: times[i]! }],
  );
  return { previous, changes };
}

/**
 * The order of `keys` when the rows `moving` go before the row `before`, or to the end (null or unknown). They keep the
 * order they are given in. Dropped on one of themselves they go before the next row that stays.
 */
export function placedKeys(
  keys: readonly string[],
  moving: readonly string[],
  before: string | null,
): string[] {
  const going = new Set(moving);
  const from = before === null ? -1 : keys.indexOf(before);
  const next = from < 0 ? undefined : keys.slice(from).find((k) => !going.has(k));
  const rest = keys.filter((k) => !going.has(k));
  const at = next === undefined ? rest.length : rest.indexOf(next);
  return [...rest.slice(0, at), ...going, ...rest.slice(at)];
}
