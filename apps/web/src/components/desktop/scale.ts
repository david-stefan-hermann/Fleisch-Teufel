/** Round axes: range and ticks for a range of values. */
export function niceTicks(lo: number, hi: number, count = 3): { range: [number, number]; ticks: number[] } {
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return { range: [0, 1], ticks: [0, 1] };
  if (hi - lo < 1e-9) hi = lo + 1;
  const raw = (hi - lo) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  // 2.5 only from 25 on: below that the labels round (85.25 to 85.3) and the steps look uneven.
  const step = (mag >= 10 ? [1, 2, 2.5, 5, 10] : [1, 2, 5, 10])
    .map((k) => k * mag)
    .find((s) => s >= raw - 1e-9)!;
  const from = Math.floor(lo / step + 1e-9) * step;
  const to = Math.ceil(hi / step - 1e-9) * step;
  const ticks: number[] = [];
  for (let v = from; v <= to + step * 1e-6; v += step) ticks.push(Math.round(v * 1e6) / 1e6);
  return { range: [from, to], ticks };
}
/** Bar with round upper corners, flat at the bottom. */
export function barPath(x: number, y: number, w: number, h: number, r = 3): string {
  const k = Math.min(r, w / 2, h);
  if (h <= 0) return '';
  return `M${x},${y + h}V${y + k}Q${x},${y} ${x + k},${y}H${x + w - k}Q${x + w},${y} ${x + w},${y + k}V${y + h}Z`;
}
/**
 * The period before behind the bars: pale, with a grey top edge and as wide as the whole room. It shows above
 * where it was higher, and at both sides where it was lower; the bar in front stays whole.
 */
export const BEFORE_FILL = 'color-mix(in oklab, var(--foreground) 20%, var(--card))';
export const BEFORE_EDGE = 'color-mix(in oklab, var(--foreground) 60%, var(--card))';
export const EDGE = 1.5;
/** Share of a bar (or group of bars) in its room. */
export const BAR_SHARE = 0.72;
/**
 * How wide a bar stands in its room: just under three quarters of it, so wide with few bars. The outer ones
 * are flush with the edge (`TimeChart`, `ColumnChart`), so there is no upper limit except for a single bar.
 */
export const barWidth = (slot: number, min = 1): number => Math.max(min, slot * BAR_SHARE);
