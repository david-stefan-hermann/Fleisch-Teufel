import { describe, expect, it } from 'vitest';
import {
  addPause,
  atClock,
  elapsed,
  finishClock,
  reopenClock,
  runTime,
  timerState,
  validLog,
  type ClockEvent,
} from '../src/index.js';

const MIN = 60_000;
const T0 = new Date(2026, 9, 7, 18, 0).getTime();
const at = (min: number) => T0 + min * MIN;
const log = (...events: [ClockEvent['kind'], number][]): ClockEvent[] =>
  events.map(([kind, min]) => ({ kind, t: at(min) }));

describe('the clock of a session', () => {
  it('counts the time without the pauses, up to now while it runs', () => {
    expect(elapsed([], at(9))).toBe(0);
    expect(elapsed(log(['start', 0], ['pause', 20], ['resume', 25]), at(35))).toBe(30 * MIN);
    expect(elapsed(log(['start', 0], ['pause', 20]), at(35))).toBe(20 * MIN);
    expect(elapsed(log(['start', 0], ['end', 50]), at(90))).toBe(50 * MIN);
    // A clock that was set back takes nothing away.
    expect(elapsed(log(['start', 0]), at(-5))).toBe(0);
  });

  it('adds the time that is not in the log, never below zero', () => {
    expect(runTime({ log: log(['start', 0], ['end', 10]), baseMs: 5 * MIN }, at(99))).toBe(15 * MIN);
    expect(runTime({ log: log(['start', 0], ['end', 10]), baseMs: -30 * MIN }, at(99))).toBe(0);
    expect(runTime({ log: null, baseMs: null }, at(99))).toBe(0);
  });

  it('knows its state', () => {
    expect(timerState(null)).toBe('idle');
    expect(timerState(log(['start', 0]))).toBe('running');
    expect(timerState(log(['start', 0], ['pause', 1]))).toBe('paused');
    expect(timerState(log(['start', 0], ['pause', 1], ['resume', 2]))).toBe('running');
    expect(timerState(log(['start', 0], ['end', 1]))).toBe('ended');
  });

  it.each([
    ['empty', [], true],
    ['whole', log(['start', 0], ['pause', 5], ['resume', 6], ['end', 9]), true],
    ['ended in a pause', log(['start', 0], ['pause', 5], ['end', 9]), true],
    ['without a start', log(['pause', 0]), false],
    ['two pauses', log(['start', 0], ['pause', 1], ['pause', 2]), false],
    ['resumed without a pause', log(['start', 0], ['resume', 1]), false],
    ['backwards', log(['start', 5], ['pause', 4]), false],
    ['something after the end', log(['start', 0], ['end', 1], ['resume', 2]), false],
    ['two starts', log(['start', 0], ['start', 1]), false],
    ['in the future', log(['start', 0], ['end', 200]), false],
  ] as [string, ClockEvent[], boolean][])('a log is valid or not: %s', (_name, events, valid) => {
    expect(validLog(events, at(100))).toBe(valid);
  });

  it('puts a forgotten pause into the time the clock ran, nowhere else', () => {
    const l = log(['start', 0], ['pause', 20], ['resume', 25], ['end', 60]);
    const added = addPause(l, at(30), at(40), at(100))!;
    expect(added.map((e) => e.kind)).toEqual(['start', 'pause', 'resume', 'pause', 'resume', 'end']);
    expect(elapsed(added, at(100))).toBe(45 * MIN);
    expect(addPause(log(['start', 0]), at(5), at(10), at(12))).toHaveLength(3);
    // Over another pause, backwards, before the start, after the end, in the future.
    expect(addPause(l, at(15), at(30), at(100))).toBeNull();
    expect(addPause(l, at(40), at(30), at(100))).toBeNull();
    expect(addPause(l, at(-5), at(10), at(100))).toBeNull();
    expect(addPause(l, at(50), at(70), at(100))).toBeNull();
    expect(addPause(log(['start', 0]), at(5), at(50), at(12))).toBeNull();
  });

  it('takes a time before the start of the day as the next calendar day', () => {
    expect(atClock('2026-10-07', '18:05', 5)).toBe(new Date(2026, 9, 7, 18, 5).getTime());
    expect(atClock('2026-10-07', '00:30', 5)).toBe(new Date(2026, 9, 8, 0, 30).getTime());
    expect(atClock('2026-10-07', '05:00', 5)).toBe(new Date(2026, 9, 7, 5, 0).getTime());
    expect(atClock('2026-10-31', '01:00', 5)).toBe(new Date(2026, 10, 1, 1, 0).getTime());
    expect(atClock('2026-10-07', '00:30', 0)).toBe(new Date(2026, 9, 7, 0, 30).getTime());
  });
});

describe('finishing and going on', () => {
  it('ends the clock now and rounds to whole minutes', () => {
    expect(finishClock({ log: log(['start', 0]), baseMs: null }, at(51.4), true)).toEqual({
      log: log(['start', 0], ['end', 51.4]),
      minutes: 51,
    });
    expect(finishClock({ log: null, baseMs: null }, at(51), true)).toEqual({ log: null, minutes: null });
    expect(finishClock({ log: [], baseMs: 40 * MIN }, at(51), true)).toEqual({ log: null, minutes: 40 });
  });

  it('ends an older paused session at its last event, and one left running at a day at most', () => {
    const paused = log(['start', 0], ['pause', 30]);
    expect(finishClock({ log: paused, baseMs: null }, at(5000), false).log!.at(-1)).toEqual({
      kind: 'end',
      t: at(30),
    });
    expect(finishClock({ log: log(['start', 0]), baseMs: null }, at(5000), false).minutes).toBe(1440);
  });

  it('counts the time since finishing as a pause on the same day', () => {
    const done = { log: log(['start', 0], ['end', 50]), baseMs: null, minutes: 50 };
    const again = reopenClock(done, at(60), true);
    expect(again).toEqual({ log: log(['start', 0], ['pause', 50], ['resume', 60]), baseMs: null });
    expect(finishClock(again, at(70), true).minutes).toBe(60);
  });

  it('stands still on an older session and keeps its duration', () => {
    const done = { log: log(['start', 0], ['end', 50]), baseMs: null, minutes: 50 };
    const again = reopenClock(done, at(5000), false);
    expect(timerState(again.log)).toBe('paused');
    expect(finishClock(again, at(5001), false)).toEqual({
      log: log(['start', 0], ['pause', 50], ['end', 50]),
      minutes: 50,
    });
  });

  it.each([
    ['without a clock', null, 62],
    ['typed by hand', log(['start', 0], ['end', 50]), 75],
    ['typed lower than the clock', log(['start', 0], ['end', 50]), 20],
    // 50.9 minutes show as 51; typed down to 50 they stay 50.
    ['typed one minute off', log(['start', 0], ['end', 50.9]), 50],
    ['no duration', null, null],
  ] as [string, ClockEvent[] | null, number | null][])(
    'keeps the duration through finishing again: %s',
    (_name, l, minutes) => {
      const again = reopenClock({ log: l, baseMs: null, minutes }, at(5000), false);
      expect(finishClock(again, at(5001), false).minutes).toBe(minutes);
      // And once more.
      const twice = reopenClock(
        { ...finishClock(again, at(5001), false), baseMs: again.baseMs },
        at(6000),
        false,
      );
      expect(finishClock(twice, at(6001), false).minutes).toBe(minutes);
    },
  );
});
