import { fmt2 } from '@/lib/format';

/**
 * The change of a row of the weight list against the entry before it ("+0,15", "-0,2"), shown by
 * `ItemValue.delta` on the line of the value; none for the first entry or no change.
 */
export function weightDelta(diff: number | null): string | undefined {
  return diff !== null && diff !== 0 ? `${diff > 0 ? '+' : ''}${fmt2(diff)}` : undefined;
}
