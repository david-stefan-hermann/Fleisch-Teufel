import { GLUCOSE_STALE_MS, type GlucoseLatest, type GlucoseReading } from '@ft/shared';
import { act, cleanup, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { GlucoseValue } from '@/components/GlucoseValue';
import { useLiveGlucose } from '@/hooks/useLiveGlucose';
import { ApiError, OfflineError } from '@/lib/api';
import { fmtMinutesAgo } from '@/lib/format';
import { glucoseApi, holdReading, liveGlucose, type Clocks } from '@/lib/glucose';

/** The current glucose reading: shown while fresh, silent otherwise. Every value here is invented. */

const db = { clockOffset: 0 };
vi.mock('@/app/session', () => ({ useDb: () => db }));

const MIN = 60_000;
const T0 = new Date('2026-12-28T12:00:00Z').getTime();
const reading = (minutesOld: number, over: Partial<GlucoseReading> = {}): GlucoseReading => ({
  at: Date.now() - minutesOld * MIN,
  mgdl: 123,
  mmol: 6.8,
  trend: 'Flat',
  ...over,
});

describe('liveGlucose', () => {
  const at = (wall: number, steady = wall): Clocks => ({ wall: T0 + wall, steady });
  const held = (ageMs: number, offset = 0) =>
    holdReading({ at: T0 + offset - ageMs, mgdl: 123, mmol: 6.8, trend: 'Flat' }, offset, at(0));

  it('shows a reading up to exactly 10 minutes old', () => {
    expect(liveGlucose(null, at(0))).toBeNull();
    expect(liveGlucose(held(2 * MIN), at(0))).toEqual({ mmol: 6.8, trend: 'Flat', minutes: 2 });
    expect(liveGlucose(held(GLUCOSE_STALE_MS), at(0))?.minutes).toBe(10);
    expect(liveGlucose(held(GLUCOSE_STALE_MS), at(1))).toBeNull();
    expect(liveGlucose(held(14 * MIN), at(0))).toBeNull();
  });

  it('counts by the clock of the server, however wrong the one of the device is', () => {
    for (const offset of [-3 * 60 * MIN, 3 * 60 * MIN]) {
      expect(liveGlucose(held(2 * MIN, offset), at(0))?.minutes).toBe(2);
      expect(liveGlucose(held(12 * MIN, offset), at(0))).toBeNull();
    }
  });

  it('a clock set back and a device that slept do not make it younger', () => {
    // The wall clock went back by an hour while 9 minutes passed.
    expect(liveGlucose(held(2 * MIN), at(-51 * MIN, 9 * MIN))).toBeNull();
    // The steady clock stood still while the phone slept.
    expect(liveGlucose(held(2 * MIN), at(9 * MIN, 0))).toBeNull();
  });

  it('a reading from the future shows only within a minute of tolerance', () => {
    expect(liveGlucose(held(-30_000), at(0))?.minutes).toBe(0);
    expect(liveGlucose(held(-4 * MIN), at(0))).toBeNull();
    // Even then it leaves on time.
    expect(liveGlucose(held(-30_000), at(GLUCOSE_STALE_MS + 31_000))).toBeNull();
  });

  it('a time that is no number shows nothing', () => {
    expect(liveGlucose(held(Number.NaN), at(0))).toBeNull();
  });
});

describe('useLiveGlucose', () => {
  let latest: Mock<(signal: AbortSignal) => Promise<GlucoseLatest>>;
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
    latest = vi.fn(async () => ({ reading: reading(2) }));
    vi.spyOn(glucoseApi, 'latest').mockImplementation((s) => latest(s));
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('asks at once and every minute, and the age counts on in between', async () => {
    latest.mockResolvedValue({ reading: reading(2) });
    const { result } = renderHook(() => useLiveGlucose(true));
    expect(result.current).toBeNull();
    await wait(0);
    expect(result.current).toEqual({ mmol: 6.8, trend: 'Flat', minutes: 2 });
    await wait(59_000);
    expect(latest).toHaveBeenCalledTimes(1);
    expect(result.current?.minutes).toBe(2);
    await wait(1000);
    expect(latest).toHaveBeenCalledTimes(2);
    expect(result.current?.minutes).toBe(3);
  });

  it('without a new answer the value ages and leaves when it is stale', async () => {
    const { result } = renderHook(() => useLiveGlucose(true));
    await wait(0);
    latest.mockRejectedValue(new OfflineError());
    await wait(8 * MIN);
    expect(result.current?.minutes).toBe(10);
    await wait(1000);
    expect(result.current).toBeNull();
  });

  it('old, missing or refused: nothing', async () => {
    const { result } = renderHook(() => useLiveGlucose(true));
    for (const next of [{ reading: reading(14) }, { reading: null }]) {
      latest.mockResolvedValueOnce(next);
      await wait(MIN);
      expect(result.current).toBeNull();
      latest.mockResolvedValueOnce({ reading: reading(0) });
      await wait(MIN);
      expect(result.current).not.toBeNull();
    }
    for (const status of [401, 403]) {
      latest.mockRejectedValueOnce(new ApiError(status, 'x'));
      await wait(MIN);
      expect(result.current).toBeNull();
      latest.mockResolvedValueOnce({ reading: reading(0) });
      await wait(MIN);
      expect(result.current).not.toBeNull();
    }
    // A server in trouble says nothing about the account: the held value stays while fresh.
    latest.mockRejectedValueOnce(new ApiError(500, 'internal'));
    await wait(MIN);
    expect(result.current).not.toBeNull();
  });

  it('in the background it does not ask; back in the foreground it does, and nothing stale is left', async () => {
    const { result } = renderHook(() => useLiveGlucose(true));
    await wait(0);
    visible = 'hidden';
    await wait(5 * MIN);
    expect(latest).toHaveBeenCalledTimes(1);
    // The app slept: no timer ran, only the wall clock went on, and the request hangs.
    vi.setSystemTime(Date.now() + 60 * MIN);
    latest.mockReturnValueOnce(new Promise(() => {}));
    await comeBack();
    expect(latest).toHaveBeenCalledTimes(2);
    expect(result.current).toBeNull();
    // The hanging request does not hold up the next one.
    latest.mockResolvedValueOnce({ reading: reading(1, { mmol: 9.4, trend: 'SingleUp' }) });
    await comeBack();
    expect(latest.mock.calls[1]![0].aborted).toBe(true);
    expect(result.current).toEqual({ mmol: 9.4, trend: 'SingleUp', minutes: 1 });
  });

  it('online again: asks', async () => {
    latest.mockRejectedValueOnce(new OfflineError());
    const { result } = renderHook(() => useLiveGlucose(true));
    await wait(0);
    expect(result.current).toBeNull();
    await act(async () => {
      window.dispatchEvent(new Event('online'));
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(result.current?.mmol).toBe(6.8);
  });

  it('switched off it never asks, and switching off takes the value and the request away', async () => {
    const { result, rerender } = renderHook(({ on }) => useLiveGlucose(on), { initialProps: { on: false } });
    await wait(3 * MIN);
    expect(latest).not.toHaveBeenCalled();
    rerender({ on: true });
    await wait(0);
    expect(result.current).not.toBeNull();
    rerender({ on: false });
    expect(result.current).toBeNull();
    expect(latest.mock.calls[0]![0].aborted).toBe(true);
    await wait(3 * MIN);
    expect(latest).toHaveBeenCalledTimes(1);
  });
});

describe('GlucoseValue', () => {
  afterEach(cleanup);

  it('writes one decimal with a comma, the trend by its name and the age', () => {
    render(<GlucoseValue mmol={7} trend="FortyFiveDown" minutes={2} />);
    expect(screen.getByText('7,0').className).toContain('text-bolus');
    expect(screen.getByRole('img', { name: 'leicht fallend' }).textContent).toBe('↘');
    expect(screen.getByText('vor 2 Min.')).toBeTruthy();
  });

  it('an unknown trend has no arrow', () => {
    render(<GlucoseValue mmol={6.8} trend="unknown" minutes={0} />);
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.getByText('gerade eben')).toBeTruthy();
  });

  it('the age never breaks', () => {
    expect(fmtMinutesAgo(10)).toBe('vor\u00a010\u00a0Min.');
  });
});
