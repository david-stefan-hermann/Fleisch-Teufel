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

/** Days of a period on the x axis: every day has the same width, half a day of air on both ends. */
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

export function dayAxis(from: ISODate, to: ISODate, pad: Pad = WEIGHT_PAD, width = CHART_W): DayAxis {
  const span = Math.max(0, diffDays(from, to));
  const plotW = width - pad.left - pad.right;
  const dayW = plotW / (span + 1);
  return {
    from,
    to,
    span,
    plotW,
    dayW,
    x: (date) => pad.left + (diffDays(from, date) + 0.5) * dayW,
    dayAt: (x, last = to) => {
      const i = Math.round((x - pad.left) / dayW - 0.5);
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

/** The kcal axis of the week bars: from a round value below the lowest bar or budget, steps of 500 (250 when tight). */
export function kcalRange(values: readonly number[]): { range: [number, number]; step: number } {
  if (values.length === 0) return { range: [0, 2500], step: 500 };
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const step = hi - lo < 600 ? 250 : 500;
  return {
    range: [
      Math.max(0, Math.floor((lo - step * 0.8) / step) * step),
      Math.ceil((hi + step * 0.2) / step) * step,
    ],
    step,
  };
}

/** Where a week's bar sits on the axis: the days of the week inside [from, to]. */
export function weekSpan(weekStart: ISODate, axis: DayAxis): { x0: number; x1: number } | null {
  return daySpan(weekStart, addDays(weekStart, 6), axis);
}

/** Where a bar over the days [from, to] sits on the axis (cut to the axis); null when outside. */
export function daySpan(from: ISODate, to: ISODate, axis: DayAxis): { x0: number; x1: number } | null {
  const first = from < axis.from ? axis.from : from;
  const last = to > axis.to ? axis.to : to;
  if (first > last) return null;
  return { x0: axis.x(first) - axis.dayW / 2, x1: axis.x(last) + axis.dayW / 2 };
}
