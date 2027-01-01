/**
 * The clock of a training session: a log of events (`trainingSessions.log`) and the time beside it (`baseMs`). Pure: the
 * current time always comes as an argument.
 */
import { MAX_MINUTES } from './exercise.js';
import type { ClockEvent, TrainingSession } from './schemas.js';

type Log = readonly ClockEvent[] | null | undefined;
type Clock = Pick<TrainingSession, 'log' | 'baseMs'>;
const MINUTE = 60_000;

/** Time in ms the clock ran, up to `at` while it still does. */
export function elapsed(log: Log, at: number): number {
  let sum = 0;
  let since: number | null = null;
  for (const e of log ?? []) {
    if (e.kind === 'start' || e.kind === 'resume') since = e.t;
    else if (since !== null) {
      sum += e.t - since;
      since = null;
    }
  }
  return since === null ? sum : sum + Math.max(0, at - since);
}

/** The duration of a session in ms, with the time that is not in its log. */
export const runTime = (c: Clock, at: number): number => Math.max(0, (c.baseMs ?? 0) + elapsed(c.log, at));

export type TimerState = 'idle' | 'running' | 'paused' | 'ended';
export function timerState(log: Log): TimerState {
  const last = log?.at(-1);
  if (!last) return 'idle';
  if (last.kind === 'end') return 'ended';
  return last.kind === 'pause' ? 'paused' : 'running';
}

/** A start, then pauses and resumes in turn, at most one end and nothing after it; never backwards or in the future. */
export function validLog(log: readonly ClockEvent[], at: number): boolean {
  return log.every((e, i) => {
    const prev = log[i - 1];
    if (e.t > at + MINUTE) return false;
    if (!prev) return e.kind === 'start';
    if (e.t < prev.t || prev.kind === 'end') return false;
    if (e.kind === 'end') return true;
    if (e.kind === 'pause') return prev.kind !== 'pause';
    return e.kind === 'resume' && prev.kind === 'pause';
  });
}

/** The log with a pause that was forgotten; null when the clock did not run all that time. */
export function addPause(
  log: readonly ClockEvent[],
  from: number,
  to: number,
  at: number,
): ClockEvent[] | null {
  if (from >= to || to > at) return null;
  const i = log.findIndex((e, n) => {
    const runs = e.kind === 'start' || e.kind === 'resume';
    return runs && e.t <= from && to <= (log[n + 1]?.t ?? at);
  });
  if (i < 0) return null;
  return [...log.slice(0, i + 1), { t: from, kind: 'pause' }, { t: to, kind: 'resume' }, ...log.slice(i + 1)];
}

/** A time ("18:05") of a day of the app: before the hour its days begin at, it is on the next calendar day. */
export function atClock(date: string, time: string, dayStartHour: number): number {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const [h, min] = time.split(':').map(Number) as [number, number];
  return new Date(y, m - 1, h < dayStartHour ? d + 1 : d, h, min).getTime();
}

/** What `baseMs` can hold, either way. */
const MAX_BASE_MS = MAX_MINUTES * MINUTE;

const minutesOf = (ms: number) => Math.min(MAX_MINUTES, Math.round(ms / MINUTE));

/**
 * The clock when a session is finished. An older one that was not resumed (`isToday` false) ends with its last event,
 * not now. Without any time the duration is null.
 */
export function finishClock(
  c: Clock,
  at: number,
  isToday: boolean,
): Pick<TrainingSession, 'log' | 'minutes'> {
  const last = c.log?.at(-1);
  if (!c.log || !last) return { log: null, minutes: c.baseMs === null ? null : minutesOf(runTime(c, at)) };
  const t = !isToday && last.kind === 'pause' ? last.t : Math.max(at, last.t);
  const log: ClockEvent[] = last.kind === 'end' ? c.log : [...c.log, { t, kind: 'end' }];
  return { log, minutes: minutesOf(runTime({ log, baseMs: c.baseMs }, t)) };
}

/**
 * The clock of a finished session that goes on. On the same day the time since counts as a pause and it runs; on an
 * older one it stands until somebody resumes it. What the duration has more or less than the log goes into `baseMs`; a log
 * that ran days longer than the duration (a forgotten clock) is given up for it.
 */
export function reopenClock(
  s: Pick<TrainingSession, 'log' | 'baseMs' | 'minutes'>,
  at: number,
  isToday: boolean,
): Clock {
  const end = s.log?.at(-1);
  const log = s.log && end ? (end.kind === 'end' ? s.log.slice(0, -1) : [...s.log]) : [];
  if (end && timerState(log) === 'running') log.push({ t: end.t, kind: 'pause' });
  // The time the log does not tell: kept to the millisecond where it still gives the same minutes.
  let baseMs = s.baseMs;
  if (s.minutes === null) baseMs = null;
  else if (!log.length || minutesOf(runTime({ log, baseMs }, at)) !== s.minutes)
    baseMs = s.minutes * MINUTE - elapsed(log, at);
  if (baseMs !== null && baseMs < -MAX_BASE_MS)
    return {
      log: isToday ? [{ t: Math.max(at, end?.t ?? 0), kind: 'start' }] : null,
      baseMs: s.minutes! * MINUTE,
    };
  if (isToday && log.length) log.push({ t: Math.max(at, log.at(-1)!.t), kind: 'resume' });
  return { log: log.length ? log : null, baseMs };
}

/** Long before the events a log may have (`MAX_CLOCK_EVENTS`): what one step adds always fits. */
export const FULL_LOG = 180;

/**
 * The clock with a log that got too long cut at its beginning: the time of the first stretches goes into `baseMs`. It runs
 * or stands as before, with the same duration. Every session that is written passes here.
 */
export function shortened<C extends Clock>(c: C): C {
  const log = c.log ?? [];
  if (log.length <= FULL_LOG) return c;
  const from = log.findIndex((e, i) => i >= log.length - FULL_LOG && e.kind === 'resume');
  const cut = from < 0 ? log.length : from;
  const baseMs = Math.round((c.baseMs ?? 0) + elapsed(log.slice(0, cut), log[cut - 1]!.t));
  const rest = log.slice(cut).map((e, i) => (i === 0 ? { ...e, kind: 'start' as const } : e));
  return {
    ...c,
    log: rest.length ? rest : null,
    baseMs: Math.max(-MAX_BASE_MS, Math.min(MAX_BASE_MS, baseMs)),
  };
}
