import { addDays, diffDays, startOfWeek, type ISODate } from '@ft/shared';
import { niceRange } from '../forecastChart';

/**
 * The width the charts are drawn for on a computer; the `viewBox` takes the measured width of the box
 * (`useChartWidth`), and the heights below follow it (`chartHeight`).
 */
export const CHART_W = 900;
export const WEIGHT_H = 420;
export const KCAL_H = 200;
/** The photo bar sits above the plot of the weight chart. */
export const THUMB = { w: 44, h: 59, top: 8 } as const;
/** Least space between the centres of two x labels ("22.12." is about 30 px). */
const MIN_LABEL_GAP = 40;
/** Room a centred x label needs right of its centre; January may carry its year. */
const LABEL_HALF = 18;
const YEAR_LABEL_HALF = 28;
/** The same for the days of a block ("28.11. bis 04.12."). */
const SPAN_LABEL_HALF = 46;
/** Closer photo days than this (px) share one picture: the first keeps it, the points stay. */
export const MIN_THUMB_GAP = 50;
/** Days the forecast reaches beyond today. */
export const AHEAD_DAYS = 14;

export interface Pad {
  left: number;
  right: number;
  top: number;
  bottom: number;
}
export const WEIGHT_PAD: Pad = { left: 44, right: 14, top: THUMB.top + THUMB.h + 18, bottom: 28 };
export const KCAL_PAD: Pad = { left: 44, right: 14, top: 12, bottom: 28 };

/** Days of a period on the x axis: every day has the same width. */
export interface DayAxis {
  from: ISODate;
  to: ISODate;
  /** Days from `from` to `to`. */
  span: number;
  plotW: number;
  /** x of the middle of a day. */
  x: (date: ISODate) => number;
  /** Width of one day. */
  dayW: number;
  /** The day under an x position, clamped to [`from`, `last`] (`last` defaults to `to`). */
  dayAt: (x: number, last?: ISODate) => ISODate;
}

/**
 * The axis of [from, to]. `air`: half a day on both ends, for bars and what shares the axis with them; without bars
 * the first day stands on the y axis and the last one at the right edge.
 */
export function dayAxis(
  from: ISODate,
  to: ISODate,
  pad: Pad = WEIGHT_PAD,
  width = CHART_W,
  air = true,
): DayAxis {
  const span = Math.max(0, diffDays(from, to));
  const plotW = width - pad.left - pad.right;
  const edge = air || span === 0 ? 0.5 : 0;
  const dayW = plotW / (span + 2 * edge);
  return {
    from,
    to,
    span,
    plotW,
    dayW,
    x: (date) => pad.left + (diffDays(from, date) + edge) * dayW,
    dayAt: (x, last = to) => {
      const i = Math.round((x - pad.left) / dayW - edge);
      const max = Math.min(span, diffDays(from, last));
      return addDays(from, Math.max(0, Math.min(max, i)));
    },
  };
}

/** A linear y scale from a value range onto [top, bottom] pixels (higher values higher up). */
export function yScale([lo, hi]: readonly [number, number], top: number, bottom: number) {
  return (v: number) => top + ((hi - v) / (hi - lo || 1)) * (bottom - top);
}

/**
 * Which photo days get a picture in the photo bar (old to new): the first always, then only a day at least
 * `MIN_THUMB_GAP` px right of the last day that got one.
 */
export function thinThumbs<T extends { date: ISODate }>(
  days: readonly T[],
  x: (date: ISODate) => number,
  gap = MIN_THUMB_GAP,
): (T & { thumb: boolean })[] {
  let lastX = -Infinity;
  return days.map((d) => {
    const at = x(d.date);
    const thumb = at - lastX >= gap;
    if (thumb) lastX = at;
    return { ...d, thumb };
  });
}

/**
 * Labels of the x axis: the first of each month for longer periods (more than 75 days), else every Monday
 * (every second one above 35 days). Only days inside [from, to].
 */
export function axisTicks(from: ISODate, to: ISODate): { date: ISODate; kind: 'month' | 'day' }[] {
  const span = diffDays(from, to);
  const out: { date: ISODate; kind: 'month' | 'day' }[] = [];
  if (span > 75) {
    let d = `${from.slice(0, 8)}01`;
    if (d < from) d = nextMonth(d);
    // Above two years only every third month.
    const every = span > 730 ? 3 : 1;
    for (let k = 0; d <= to; d = nextMonth(d), k++) if (k % every === 0) out.push({ date: d, kind: 'month' });
    return out;
  }
  const step = span > 35 ? 14 : 7;
  let d = startOfWeek(from);
  if (d < from) d = addDays(d, 7);
  for (; d <= to; d = addDays(d, step)) out.push({ date: d, kind: 'day' });
  return out;
}

function nextMonth(firstOfMonth: ISODate): ISODate {
  const y = Number(firstOfMonth.slice(0, 4));
  const m = Number(firstOfMonth.slice(5, 7));
  return m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`;
}

/**
 * The height of a chart of a given width: the proportion of the computer's drawing, never above its height
 * there and never below `min` (a phone).
 */
export function chartHeight(width: number, base: number, min: number): number {
  return Math.round(Math.max(min, Math.min(base, (width * base) / CHART_W)));
}

/**
 * The x labels that fit side by side: a label closer than `MIN_LABEL_GAP` to the one before is left out,
 * and one at the right edge is moved inside.
 */
export function fitTicks<T extends { date: ISODate; kind?: 'month' | 'day' }>(
  ticks: readonly T[],
  x: (date: ISODate) => number,
  width: number,
): (T & { x: number })[] {
  const out: (T & { x: number })[] = [];
  for (const t of ticks) {
    const year = t.kind === 'month' && t.date.slice(5, 7) === '01';
    const at = Math.min(x(t.date), width - (year ? YEAR_LABEL_HALF : LABEL_HALF));
    if (at - (out.at(-1)?.x ?? -Infinity) >= MIN_LABEL_GAP) out.push({ ...t, x: at });
  }
  return out;
}

/** Grid lines of a value range with the given step. */
export function gridLines([lo, hi]: readonly [number, number], step: number): number[] {
  const out: number[] = [];
  for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + 1e-9; v += step)
    out.push(Math.round(v * 100) / 100);
  return out;
}

/** The weight axis: weigh-ins, trend and forecast band with a little air (`niceRange`). */
export function weightRange(values: readonly number[]): [number, number] {
  return values.length ? niceRange(values) : [0, 1];
}

/**
 * The blocks whose days ("24. bis 30.12.") fit under their bars side by side: every one, else every second, …, counted
 * back from the newest. One at the right edge is moved inside.
 */
export function blockTicks<T extends { from: ISODate; to: ISODate }>(
  blocks: readonly T[],
  axis: DayAxis,
  left: number,
  width: number,
): (T & { x: number })[] {
  const middle = (b: T) => (axis.x(b.from) + axis.x(b.to)) / 2;
  const newest = blocks.at(-1);
  const moved = newest ? Math.max(0, middle(newest) - (width - SPAN_LABEL_HALF)) : 0;
  const every = Math.max(1, Math.ceil((2 * SPAN_LABEL_HALF + 12 + moved) / (7 * axis.dayW)));
  return blocks
    .filter((_, k) => (blocks.length - 1 - k) % every === 0)
    .map((b) => ({ ...b, x: Math.min(middle(b), width - SPAN_LABEL_HALF) }))
    .filter((b) => b.x - SPAN_LABEL_HALF >= left - 8);
}

/** Where a bar over the days [from, to] sits on the axis (cut to the axis); null when outside. */
export function daySpan(from: ISODate, to: ISODate, axis: DayAxis): { x0: number; x1: number } | null {
  const first = from < axis.from ? axis.from : from;
  const last = to > axis.to ? axis.to : to;
  if (first > last) return null;
  return { x0: axis.x(first) - axis.dayW / 2, x1: axis.x(last) + axis.dayW / 2 };
}
