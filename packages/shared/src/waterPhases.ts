/**
 * Creatine phases ("water phases" in code): spans in which water moves the scale. Their days and a
 * buffer after them are left out of the expenditure estimate and the trends; the jump between the
 * weight before and after is estimated from the weigh-ins (`phaseOffsetKg`) or set by hand
 * (`offsetKg`). Pure, no storage.
 */
import { addDays, diffDays, type ISODate } from './dates.js';
import { linearTrend, segmentedTrend, type WeightPoint } from './forecast.js';
import { round } from './nutrition.js';
import type { WaterPhase } from './schemas.js';

/** Start values of the form and the jump the weight model allows (kg in total, spread over `days`). */
export const WATER_PHASE_DEFAULTS = {
  creatine_load: { days: 7, bufferDays: 3, jumpKg: 1.0, jumpSdKg: 0.7 },
  creatine_stop: { days: 28, bufferDays: 7, jumpKg: -1.0, jumpSdKg: 0.7 },
} as const;
/** Weigh-ins on the new level before the estimate runs again, and the days they must span. */
export const PHASE_SETTLE_WEIGH_INS = 6;
export const PHASE_SETTLE_SPAN_DAYS = 7;
/** What the weight model still allows around a jump set by hand (kg in total). */
export const FIXED_JUMP_SD_KG = 0.2;
/** Days of weigh-ins before and after a phase that estimate its jump. */
const OFFSET_WINDOW_DAYS = 28;
/** Weigh-ins before a phase needed for an estimate of its jump. */
const OFFSET_MIN_BEFORE = 3;

export interface PhaseSpan {
  from: ISODate;
  /** Last day the water moves. */
  lastDay: ISODate;
  /** Last day left out (end of the buffer). */
  to: ISODate;
}

export interface PhaseSettle {
  /** Enough weigh-ins on the new level for the estimate to run again. */
  settled: boolean;
  /** Weigh-in days after the span so far. */
  weighIns: number;
  /** Weigh-in days still missing (the span of days may be missing even at 0). */
  missing: number;
  /** The first day the estimate can run again. */
  earliest: ISODate;
}

export type PhaseStage = 'upcoming' | 'running' | 'buffer' | 'settling' | 'done';

/** The days a phase leaves out: `from` to `to`. */
export function phaseSpan(p: WaterPhase): PhaseSpan {
  return {
    from: p.start,
    lastDay: addDays(p.start, p.days - 1),
    to: addDays(p.start, p.days + p.bufferDays - 1),
  };
}

export function sortPhases(phases: readonly WaterPhase[]): WaterPhase[] {
  return [...phases].sort((a, b) => a.start.localeCompare(b.start));
}

/** Whether `date` lies in the span of any phase (not counted). */
export function isBlocked(phases: readonly WaterPhase[], date: ISODate): boolean {
  return phases.some((p) => {
    const s = phaseSpan(p);
    return date >= s.from && date <= s.to;
  });
}

/** The phase whose span overlaps the candidate's (the one starting at `replacingStart` does not count). */
export function phaseConflict(
  phases: readonly WaterPhase[],
  candidate: WaterPhase,
  replacingStart?: ISODate,
): WaterPhase | null {
  const c = phaseSpan(candidate);
  for (const p of sortPhases(phases)) {
    if (replacingStart !== undefined && p.start === replacingStart) continue;
    const s = phaseSpan(p);
    if (s.from <= c.to && c.from <= s.to) return p;
  }
  return null;
}

/**
 * The counted weigh-ins in segments: segment k holds those after k phase starts. Without phases
 * exactly one segment. Each segment is sorted by date.
 */
export function splitAtPhases(
  points: readonly WeightPoint[],
  phases: readonly WaterPhase[],
): WeightPoint[][] {
  const out: WeightPoint[][] = Array.from({ length: phases.length + 1 }, () => []);
  for (const pt of points) {
    if (isBlocked(phases, pt.date)) continue;
    out[phases.filter((p) => p.start <= pt.date).length]!.push(pt);
  }
  for (const seg of out) seg.sort((a, b) => a.date.localeCompare(b.date));
  return out;
}

/** The jumps set by hand, matching the segments of `splitAtPhases`. */
export function fixedJumps(phases: readonly WaterPhase[]): (number | null)[] {
  return [null, ...sortPhases(phases).map((p) => p.offsetKg)];
}

/** Whether weigh-ins have settled on the new level after the span of `p`, as of `date`. */
export function phaseSettle(
  p: WaterPhase,
  phases: readonly WaterPhase[],
  weights: readonly WeightPoint[],
  date: ISODate,
): PhaseSettle {
  const after = addDays(phaseSpan(p).to, 1);
  const next = sortPhases(phases).find((q) => q.start > p.start);
  const until = next && addDays(next.start, -1) < date ? addDays(next.start, -1) : date;
  const days = [
    ...new Set(
      weights
        .filter((w) => w.date >= after && w.date <= until && !isBlocked(phases, w.date))
        .map((w) => w.date),
    ),
  ].sort();
  const first = days[0];
  const settled =
    days.length >= PHASE_SETTLE_WEIGH_INS && diffDays(first!, days.at(-1)!) >= PHASE_SETTLE_SPAN_DAYS;
  const base = first ?? date;
  return {
    settled,
    weighIns: days.length,
    missing: Math.max(0, PHASE_SETTLE_WEIGH_INS - days.length),
    earliest: addDays(base > after ? base : after, PHASE_SETTLE_SPAN_DAYS),
  };
}

export function phaseStage(
  p: WaterPhase,
  phases: readonly WaterPhase[],
  weights: readonly WeightPoint[],
  date: ISODate,
): PhaseStage {
  const s = phaseSpan(p);
  if (date < s.from) return 'upcoming';
  if (date <= s.lastDay) return 'running';
  if (date <= s.to) return 'buffer';
  return phaseSettle(p, phases, weights, date).settled ? 'done' : 'settling';
}

/**
 * The jump of a phase estimated from the counted weigh-ins of the 28 days before its start and the
 * 28 days after its span (up to `date`), in kg with one decimal. Null until settled or with fewer
 * than three weigh-ins before. Ignores the phase's own `offsetKg`: this is the computed value.
 */
export function phaseOffsetKg(
  p: WaterPhase,
  phases: readonly WaterPhase[],
  weights: readonly WeightPoint[],
  date: ISODate,
): number | null {
  if (!phaseSettle(p, phases, weights, date).settled) return null;
  const sorted = sortPhases(phases);
  const prev = sorted.filter((q) => q.start < p.start).at(-1);
  const next = sorted.find((q) => q.start > p.start);
  const span = phaseSpan(p);
  const maxDate = (a: ISODate, b: ISODate) => (a > b ? a : b);
  const minDate = (a: ISODate, b: ISODate) => (a < b ? a : b);
  let beforeFrom = addDays(p.start, -OFFSET_WINDOW_DAYS);
  if (prev) beforeFrom = maxDate(beforeFrom, addDays(phaseSpan(prev).to, 1));
  let afterTo = minDate(addDays(span.to, OFFSET_WINDOW_DAYS), date);
  if (next) afterTo = minDate(afterTo, addDays(next.start, -1));
  const counted = weights.filter((w) => !isBlocked(phases, w.date));
  const before = counted.filter((w) => w.date >= beforeFrom && w.date < p.start);
  const after = counted.filter((w) => w.date > span.to && w.date <= afterTo);
  if (before.length < OFFSET_MIN_BEFORE) return null;
  const offset = segmentedTrend([before, after])?.offsets[1];
  if (offset === null || offset === undefined) return null;
  const v = round(offset, 1);
  return v === 0 ? 0 : v;
}

/** Which jump counts for a phase: the one set by hand, else the computed one. */
export function phaseJump(
  p: WaterPhase,
  phases: readonly WaterPhase[],
  weights: readonly WeightPoint[],
  date: ISODate,
): { kg: number | null; computedKg: number | null; edited: boolean } {
  const computedKg = phaseOffsetKg(p, phases, weights, date);
  return { kg: p.offsetKg ?? computedKg, computedKg, edited: p.offsetKg !== null };
}

/**
 * The slope of the weigh-ins with creatine phases taken out: their days are dropped and, when
 * weigh-ins lie on both sides of a phase, one common slope runs over the segments (the jump
 * estimated or set by hand). Without such a phase exactly `linearTrend`.
 */
export function phaseAdjustedTrend(
  points: readonly WeightPoint[],
  phases: readonly WaterPhase[],
): { slopePerDay: number; slopeSePerDay: number } | null {
  if (phases.length === 0) return linearTrend(points);
  const sorted = sortPhases(phases);
  const segments = splitAtPhases(points, sorted);
  const filled = segments.filter((seg) => seg.length > 0);
  if (filled.length <= 1) return linearTrend(filled[0] ?? []);
  return segmentedTrend(segments, fixedJumps(sorted));
}
