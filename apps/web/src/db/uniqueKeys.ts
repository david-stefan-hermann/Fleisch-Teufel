import type { Collection, IndexableType, Table } from 'dexie';

/**
 * The distinct keys of an index range. The only place that may call `uniqueKeys()`: up to iOS 26 WebKit
 * answers a cursor of the direction `nextunique` over a range without records with "UnknownError: Unable to
 * open cursor" instead of an empty result (https://bugs.webkit.org/show_bug.cgi?id=319640, fixed in 27). So
 * the range is counted first, in the same transaction, and an empty one never gets such a cursor.
 */
export function uniqueKeysOf<T, K, I>(
  table: Table<T, K, I>,
  range: (table: Table<T, K, I>) => Collection<T, K, I>,
): Promise<IndexableType[]> {
  return table.db.transaction('r', table, async () =>
    (await range(table).count()) === 0 ? [] : range(table).uniqueKeys(),
  );
}
