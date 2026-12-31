import { addDays, diffDays, type ISODate } from '@ft/shared';

export interface Block {
  from: ISODate;
  to: ISODate;
}

/**
 * Weeks (`size` 7) and months (30) of a period, counted backwards from its end, so no block is cut off at the edge:
 * 90 days are thirteen weeks, 365 days fifty-two. The first block may begin a few days before `from` (or after it).
 * One division for charts, figures and tables.
 */
export function blocksOf(from: ISODate, to: ISODate, size: 7 | 30 = 7): Block[] {
  const n = Math.max(1, Math.round((diffDays(from, to) + 1) / size));
  return Array.from({ length: n }, (_, i) => {
    const end = addDays(to, -(n - 1 - i) * size);
    return { from: addDays(end, 1 - size), to: end };
  });
}
