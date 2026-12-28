import { dayId, uuidv7, type Goal, type Settings } from '@ft/shared';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserDb } from '@/db/dexie';
import { DEFAULT_SETTINGS } from '@/db/settings';
import { ReportsPage } from '@/features/reports/ReportsPage';

/*
 * Reading from the device database shows nothing (design system, loading rule): "Keine Daten in
 * diesem Zeitraum" is only for a period that was read and holds nothing, and another period keeps the
 * old content on screen until its own is read.
 */

const EMPTY = 'Keine Daten in diesem Zeitraum';
let sessionDb: UserDb;
let settings: Settings | undefined;
let goals: Goal[] | undefined;
let search: Record<string, string> = {};

// jsdom has no matchMedia; uPlot (imported by the chart module) asks it when it loads.
vi.hoisted(() => {
  globalThis.matchMedia ??= (() => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  })) as unknown as typeof matchMedia;
});

vi.mock('@/app/session', () => ({ useDb: () => sessionDb }));
vi.mock('@/hooks/data', async (original) => ({
  ...(await original<object>()),
  useSettings: () => settings,
  useGoals: () => goals,
  useToday: () => '2026-12-06',
}));
vi.mock('@/components/Chart', async (original) => ({
  ...(await original<object>()),
  Chart: () => <div data-testid="chart" />,
}));
vi.mock('@tanstack/react-router', async (original) => ({
  ...(await original<object>()),
  useSearch: () => search,
  useNavigate: () => vi.fn(() => Promise.resolve()),
  useRouter: () => ({ history: {} }),
}));

beforeEach(() => {
  sessionDb = new UserDb(`s-${uuidv7()}`);
  search = {};
  settings = { ...DEFAULT_SETTINGS, updatedAt: 1 };
  goals = [
    {
      id: dayId.goal('2026-11-01'),
      updatedAt: 1,
      deleted: false,
      validFrom: '2026-11-01',
      days: Array.from({ length: 7 }, () => ({ kcal: 2200, proteinG: 150, carbsG: 250, fatG: 70 })),
      micros: {},
    },
  ];
});
afterEach(() => {
  cleanup();
  void sessionDb.delete();
});

describe('ReportsPage', () => {
  it('shows nothing of the content while the device database is read', async () => {
    render(<ReportsPage />);
    expect(screen.queryByText(EMPTY)).toBeNull();
    expect(screen.queryByText('Verlauf')).toBeNull();
    expect(screen.queryByText('Export (CSV)')).toBeNull();
    // Read and empty: now the sentence.
    expect(await screen.findByText(EMPTY)).toBeTruthy();
    expect(screen.getByText('Export (CSV)')).toBeTruthy();
  });

  it('keeps the content while another period loads', async () => {
    const { rerender } = render(<ReportsPage />);
    await screen.findByText(EMPTY);
    search = { range: 'month' };
    rerender(<ReportsPage />);
    expect(screen.getByText('Verlauf')).toBeTruthy();
    expect(screen.getByText('Export (CSV)')).toBeTruthy();
  });
});
