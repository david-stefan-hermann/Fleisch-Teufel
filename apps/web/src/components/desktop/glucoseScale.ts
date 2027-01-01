/** What the glucose charts share: scale, broken lines, the reading at the pointer. */
export interface GlucosePointAt {
  min: number;
  mmol: number;
}

/** Longer than this without a value and the line breaks: what was not measured is not drawn. */
const BREAK_MIN = 20;

/** The lower end of every glucose chart, mmol/l. */
export const GLUCOSE_FLOOR = 2;
/** Every 2 mmol/l a line, on a high scale every 4. */
export function glucoseTicks(top: number): number[] {
  const step = top > 20 ? 4 : 2;
  const out: number[] = [];
  for (let v = GLUCOSE_FLOOR; v <= top; v += step) out.push(v);
  return out;
}

/** Points without a break between them. */
export function runsOf<P extends { min: number }>(points: readonly P[]): P[][] {
  const runs: P[][] = [];
  let last: P | null = null;
  for (const p of points) {
    if (last && p.min - last.min <= BREAK_MIN) runs.at(-1)!.push(p);
    else runs.push([p]);
    last = p;
  }
  return runs;
}

type Scale = (v: number) => number;
const line = (points: readonly GlucosePointAt[], x: Scale, y: Scale) =>
  points.map((p) => `${x(p.min).toFixed(1)},${y(p.mmol).toFixed(1)}`).join('L');

/** The line through the points; a value alone is a dot (round line ends). */
export const curvePath = (points: readonly GlucosePointAt[], x: Scale, y: Scale): string =>
  runsOf(points)
    .map((run) => `M${line(run, x, y)}${run.length === 1 ? 'h0' : ''}`)
    .join('');

/** The surface between `lo` and `hi`. */
export const bandPath = (
  points: readonly { min: number; lo: number; hi: number }[],
  x: Scale,
  y: Scale,
): string =>
  runsOf(points)
    .filter((run) => run.length > 1)
    .map(
      (run) =>
        `M${line(
          run.map((p) => ({ min: p.min, mmol: p.hi })),
          x,
          y,
        )}L${line(
          [...run].reverse().map((p) => ({ min: p.min, mmol: p.lo })),
          x,
          y,
        )}Z`,
    )
    .join('');

/** The point nearest to `min`, not farther than `reach` minutes; null where nothing was measured. `points` ascend. */
export function pointNear<P extends { min: number }>(points: readonly P[], min: number, reach = 8): P | null {
  let lo = 0;
  let hi = points.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (points[mid]!.min < min) lo = mid + 1;
    else hi = mid;
  }
  const [a, b] = [points[lo - 1], points[lo]];
  const best = !a ? b : !b ? a : min - a.min <= b.min - min ? a : b;
  return best && Math.abs(best.min - min) <= reach ? best : null;
}
