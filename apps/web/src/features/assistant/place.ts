/** A vertical band the assistant button must not overlap (a `[data-ai-avoid]` area in its column). */
export interface Zone {
  top: number;
  bottom: number;
}

/**
 * Where the top edge of the button goes: the free spot in [min, max] nearest to `want` (clamped),
 * the lower one on a tie. A zone blocks every top edge in (top − size − gap, bottom + gap). Null when
 * no spot is free.
 */
export function placeButton({
  want,
  size,
  min,
  max,
  zones,
  gap,
}: {
  want: number;
  size: number;
  min: number;
  max: number;
  zones: readonly Zone[];
  gap: number;
}): number | null {
  if (max < min) return null;
  const blocked = zones.map((z) => [z.top - size - gap, z.bottom + gap] as const);
  const free = (y: number) => y >= min && y <= max && blocked.every(([lo, hi]) => y <= lo || y >= hi);
  const target = Math.min(max, Math.max(min, want));
  if (free(target)) return target;
  let best: number | null = null;
  for (const y of [min, max, ...blocked.flat()]) {
    if (!free(y)) continue;
    const d = Math.abs(y - target);
    const bd = best === null ? Infinity : Math.abs(best - target);
    if (d < bd || (d === bd && y > best!)) best = y;
  }
  return best;
}

export type Edge = 'left' | 'right';

/**
 * The left side of the page is `left` (beside the navigation of the desktop variant, else 0), its right side `width`.
 * The edge a button of `size` with its left side at `x` belongs to.
 */
export const edgeOf = (x: number, size: number, left: number, width: number): Edge =>
  x + size / 2 < (left + width) / 2 ? 'left' : 'right';

/** The height at `share` (0 to 1) of the range [min, max]; min when there is none. */
export const atShare = (share: number, min: number, max: number) =>
  min + Math.min(1, Math.max(0, share)) * Math.max(0, max - min);

/** Which share of the range [min, max] the height `y` is, 0 to 1. */
export const shareOf = (y: number, min: number, max: number) =>
  max > min ? Math.min(1, Math.max(0, (y - min) / (max - min))) : 0;

/** A swipe this far towards its edge puts the button aside. */
const ASIDE_PX = 24;
/** A pull this far into the page brings it out again. */
export const PULL_PX = 16;

/**
 * Whether a drop puts the button aside: it was swiped towards the edge it rested at, or carried to either edge and pushed
 * at least 40 % over it. `x` is the left side of the button as the finger carried it, also beyond the page; `dx` and
 * `dy` the way of the finger. The page reaches from `left` to `width`.
 */
export function isDroppedAside({
  edge,
  x,
  size,
  left = 0,
  width,
  dx,
  dy,
}: {
  /** Where it rested. */
  edge: Edge;
  x: number;
  size: number;
  left?: number;
  width: number;
  dx: number;
  dy: number;
}): boolean {
  const out = edge === 'left' ? -dx : dx;
  if (out >= ASIDE_PX && out > Math.abs(dy) * 1.5) return true;
  return x <= left - 0.4 * size || x >= width - 0.6 * size;
}
