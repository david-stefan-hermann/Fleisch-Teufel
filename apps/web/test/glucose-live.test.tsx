import {
  currentBolusRules,
  type BolusGlucose,
  type GlucoseReading,
  type GlucoseRecent,
  type GlucoseTrend,
} from '@ft/shared';
import { act, cleanup, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { GlucoseValue } from '@/components/GlucoseValue';
import { useLiveGlucose } from '@/hooks/useLiveGlucose';
import { ApiError, OfflineError } from '@/lib/api';
import { fmtMinutesAgo } from '@/lib/format';
import { glucoseApi, holdReadings, liveGlucose, type Clocks } from '@/lib/glucose';

/** The current glucose value and its row: there while fresh, gone otherwise. Every value here is invented. */

const db = { clockOffset: 0 };
vi.mock('@/app/session', () => ({ useDb: () => db }));

const MIN = 60_000;
const T0 = new Date('2026-12-28T12:00:00Z').getTime();
const rules = currentBolusRules('2026-12-28');
/** Four readings of the same value, the last one `minutesOld`. */
const series = (minutesOld: number, over: Partial<GlucoseReading> = {}): GlucoseReading[] =>
  [15, 10, 5, 0].map((before) => ({
    at: Date.now() - (minutesOld + before) * MIN,
    mgdl: 123,
    mmol: 6.8,
    trend: 'Flat',
    ...over,
  }));
const live = (mmol: number, trend: GlucoseTrend, minutes: number, row: BolusGlucose) => ({
  value: { mmol, trend, minutes },
  row,
  reason: null,
});
const TOO_OLD = { value: null, row: null, reason: 'hoechstalter_min' };

describe('liveGlucose', () => {
  const at = (wall: number, steady = wall): Clocks => ({ wall: T0 + wall, steady });
  const held = (ageMs: number, offset = 0, step = 0, trend: GlucoseTrend = 'Flat') =>
    holdReadings(
      [3, 2, 1, 0].map((n) => {
        const mgdl = 123 - n * step;
        return { at: T0 + offset - ageMs - n * 5 * MIN, mgdl, mmol: Math.round(mgdl * 0.555) / 10, trend };
      }),
      offset,
      at(0),
    );

  it('value and row up to exactly 10 minutes, then neither', () => {
    expect(liveGlucose(null, at(0), rules)).toEqual(TOO_OLD);
    expect(liveGlucose(held(2 * MIN), at(0), rules)).toEqual(live(6.8, 'Flat', 2, 'steady'));
    expect(liveGlucose(held(10 * MIN), at(0), rules).value?.minutes).toBe(10);
    expect(liveGlucose(held(10 * MIN), at(1), rules)).toEqual(TOO_OLD);
  });

  it('counts by the clock of the server, however wrong the one of the device is', () => {
    for (const offset of [-3 * 60 * MIN, 3 * 60 * MIN]) {
      expect(liveGlucose(held(2 * MIN, offset), at(0), rules).value?.minutes).toBe(2);
      expect(liveGlucose(held(12 * MIN, offset), at(0), rules)).toEqual(TOO_OLD);
    }
  });

  it('a clock set back and a device that slept do not make it younger', () => {
    // The wall clock went back by an hour while 9 minutes passed.
    expect(liveGlucose(held(2 * MIN), at(-51 * MIN, 9 * MIN), rules)).toEqual(TOO_OLD);
    // The steady clock stood still while the phone slept.
    expect(liveGlucose(held(2 * MIN), at(9 * MIN, 0), rules)).toEqual(TOO_OLD);
  });

  it('a last reading a few seconds ahead counts as new and leaves on time; a time that is no number does not', () => {
    expect(liveGlucose(held(-30_000), at(0), rules).value?.minutes).toBe(0);
    expect(liveGlucose(held(-30_000), at(10 * MIN + 31_000), rules)).toEqual(TOO_OLD);
    expect(liveGlucose(held(Number.NaN), at(0), rules)).toEqual(TOO_OLD);
  });

  it('the arrow never contradicts the row', () => {
    const trendOf = (step: number, phone: GlucoseTrend) => {
      const l = liveGlucose(held(MIN, 0, step, phone), at(0), rules);
      return [l.row, l.value?.trend];
    };
    expect(trendOf(-7, 'Flat')).toEqual(['falling', 'FortyFiveDown']);
    expect(trendOf(-7, 'SingleDown')).toEqual(['falling', 'SingleDown']);
    expect(trendOf(0, 'SingleDown')).toEqual(['steady', 'Flat']);
    expect(trendOf(3, 'FortyFiveUp')).toEqual(['steady', 'FortyFiveUp']);
  });

  it('too few readings: the value without an arrow and without a row', () => {
    const one = holdReadings(held(MIN).readings.slice(-1), 0, at(0));
    expect(liveGlucose(one, at(0), rules)).toEqual({
      value: { mmol: 6.8, trend: 'unknown', minutes: 1 },
      row: null,
      reason: 'trend_unbekannt',
    });
  });
});

describe('useLiveGlucose', () => {
  let recent: Mock<(signal: AbortSignal) => Promise<GlucoseRecent>>;
  let visible: DocumentVisibilityState;
  const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
  const comeBack = async () => {
    visible = 'visible';
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
      await vi.advanceTimersByTimeAsync(0);
    });
  };

  beforeEach(() => {
    vi.useFakeTimers({ now: T0 });
    db.clockOffset = 0;
    visible = 'visible';
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visible);
    recent = vi.fn(async () => ({ readings: series(2) }));
    vi.spyOn(glucoseApi, 'recent').mockImplementation((s) => recent(s));
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('asks at once and every minute, and the age counts on in between', async () => {
    recent.mockResolvedValue({ readings: series(2) });
    const { result } = renderHook(() => useLiveGlucose(rules));
    expect(result.current).toBeNull();
    await wait(0);
    expect(result.current).toEqual(live(6.8, 'Flat', 2, 'steady'));
    await wait(59_000);
    expect(recent).toHaveBeenCalledTimes(1);
    expect(result.current?.value?.minutes).toBe(2);
    await wait(1000);
    expect(recent).toHaveBeenCalledTimes(2);
    expect(result.current?.value?.minutes).toBe(3);
  });

  it('without a new answer the value ages and leaves when it is stale', async () => {
    const { result } = renderHook(() => useLiveGlucose(rules));
    await wait(0);
    recent.mockRejectedValue(new OfflineError());
    await wait(8 * MIN);
    expect(result.current?.value?.minutes).toBe(10);
    await wait(1000);
    expect(result.current).toEqual(TOO_OLD);
  });

  it('old, missing or refused: nothing', async () => {
    const { result } = renderHook(() => useLiveGlucose(rules));
    for (const next of [{ readings: series(14) }, { readings: [] }]) {
      recent.mockResolvedValueOnce(next);
      await wait(MIN);
      expect(result.current).toEqual(TOO_OLD);
      recent.mockResolvedValueOnce({ readings: series(0) });
      await wait(MIN);
      expect(result.current?.value).toBeTruthy();
    }
    for (const status of [401, 403]) {
      recent.mockRejectedValueOnce(new ApiError(status, 'x'));
      await wait(MIN);
      expect(result.current).toEqual(TOO_OLD);
      recent.mockResolvedValueOnce({ readings: series(0) });
      await wait(MIN);
      expect(result.current?.value).toBeTruthy();
    }
    // A server in trouble says nothing about the account: the held value stays while fresh.
    recent.mockRejectedValueOnce(new ApiError(500, 'internal'));
    await wait(MIN);
    expect(result.current?.value).toBeTruthy();
  });

  it('in the background it does not ask; back in the foreground it does, and nothing stale is left', async () => {
    const { result } = renderHook(() => useLiveGlucose(rules));
    await wait(0);
    visible = 'hidden';
    await wait(5 * MIN);
    expect(recent).toHaveBeenCalledTimes(1);
    // The app slept: no timer ran, only the wall clock went on, and the request hangs.
    vi.setSystemTime(Date.now() + 60 * MIN);
    recent.mockReturnValueOnce(new Promise(() => {}));
    await comeBack();
    expect(recent).toHaveBeenCalledTimes(2);
    expect(result.current).toEqual(TOO_OLD);
    // The hanging request does not hold up the next one.
    recent.mockResolvedValueOnce({ readings: series(1, { mgdl: 169, mmol: 9.4, trend: 'SingleUp' }) });
    await comeBack();
    expect(recent.mock.calls[1]![0].aborted).toBe(true);
    expect(result.current).toEqual(live(9.4, 'SingleUp', 1, 'high'));
  });

  it('online again: asks', async () => {
    recent.mockRejectedValueOnce(new OfflineError());
    const { result } = renderHook(() => useLiveGlucose(rules));
    await wait(0);
    expect(result.current).toEqual(TOO_OLD);
    await act(async () => {
      window.dispatchEvent(new Event('online'));
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(result.current?.value?.mmol).toBe(6.8);
  });

  it('switched off it never asks, and switching off takes the value and the request away', async () => {
    const { result, rerender } = renderHook(({ on }) => useLiveGlucose(on ? rules : null), {
      initialProps: { on: false },
    });
    await wait(3 * MIN);
    expect(recent).not.toHaveBeenCalled();
    rerender({ on: true });
    await wait(0);
    expect(result.current?.value).toBeTruthy();
    rerender({ on: false });
    expect(result.current).toBeNull();
    expect(recent.mock.calls[0]![0].aborted).toBe(true);
    await wait(3 * MIN);
    expect(recent).toHaveBeenCalledTimes(1);
  });
});

describe('GlucoseValue', () => {
  afterEach(cleanup);
  const value = () => document.querySelector('[data-glucose-value]')!;

  it('writes one decimal with a comma, the unit for screen readers only, the trend by its name', () => {
    render(<GlucoseValue mmol={7} trend="FortyFiveDown" />);
    expect(value().textContent).toBe('7,0\u00a0mmol/l');
    expect(screen.getByText(/mmol/).className).toBe('sr-only');
    expect(screen.getByRole('img', { name: 'leicht fallend' }).querySelectorAll('svg')).toHaveLength(1);
  });

  it('a strong trend has two arrows, an unknown one none', () => {
    render(<GlucoseValue mmol={6.8} trend="DoubleUp" />);
    expect(screen.getByRole('img', { name: 'stark steigend' }).querySelectorAll('svg')).toHaveLength(2);
    cleanup();
    render(<GlucoseValue mmol={6.8} trend="unknown" />);
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('the age never breaks', () => {
    expect(fmtMinutesAgo(10)).toBe('vor\u00a010\u00a0Min.');
  });
});
