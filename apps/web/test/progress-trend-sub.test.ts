import { describe, expect, it, vi } from 'vitest';

// uPlot (imported by the progress page) asks matchMedia when it loads; jsdom has none.
vi.hoisted(() => {
  globalThis.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    onchange: null,
    dispatchEvent: () => false,
  })) as unknown as typeof matchMedia;
});

const { trendWeekSub } = await import('@/features/progress/ProgressPage');

describe('Trend / Woche', () => {
  it('its sub lines fit a third of a 375 px screen, the creatine line whole', () => {
    expect(trendWeekSub(true)).toEqual(['letzte 30 Tage', 'ohne Kreatin']);
    expect(trendWeekSub(false)).toEqual(['letzte 30 Tage']);
    // "letzte 30 Tage" is the longest line that fits (about 70 of 95 px at 11 px); nothing may be longer.
    for (const line of trendWeekSub(true)) expect(line.length).toBeLessThanOrEqual('letzte 30 Tage'.length);
  });
});
