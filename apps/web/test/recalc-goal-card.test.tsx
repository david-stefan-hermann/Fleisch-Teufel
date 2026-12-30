import { uuidv7, type Expenditure, type Goal, type Settings, type WaterPhase } from '@ft/shared';
import { cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserDb } from '@/db/dexie';
import { DEFAULT_SETTINGS } from '@/db/settings';
import { RecalcGoalCard } from '@/features/goals/RecalcGoalCard';

// The card reads settings, goals, weight and the expenditure through hooks; the test hands them in.
let sessionDb: UserDb;
let expenditure: Expenditure;
const TODAY = '2026-12-06';
const settings: Settings = {
  ...DEFAULT_SETTINGS,
  updatedAt: 1,
  sex: 'male',
  birthDate: '1990-01-01',
  heightCm: 180,
  onboardedAt: 1,
  goalKind: null,
};
const goal: Goal = {
  id: uuidv7(),
  updatedAt: 1,
  deleted: false,
  validFrom: '2026-11-01',
  days: Array.from({ length: 7 }, () => ({ kcal: 2200, proteinG: 150, carbsG: 250, fatG: 70 })),
} as Goal;
const load: WaterPhase = {
  kind: 'creatine_load',
  start: '2026-12-05',
  days: 7,
  bufferDays: 3,
  offsetKg: null,
};

vi.mock('@/app/session', () => ({ useDb: () => sessionDb }));
vi.mock('@/hooks/data', () => ({
  useSettings: () => settings,
  useGoals: () => [goal],
  useCurrentWeight: () => 85,
}));
vi.mock('@/hooks/useExpenditure', () => ({ useExpenditure: () => expenditure }));
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children: ReactNode }) => <a href="/onboarding">{children}</a>,
}));

const estimate = {
  kcal: 2450,
  uncertaintyKcal: 60,
} as NonNullable<Expenditure['estimate']>;

beforeEach(() => {
  sessionDb = new UserDb(`s-${uuidv7()}`);
});
afterEach(() => {
  cleanup();
  void sessionDb.delete();
});

const measured = (hold: Expenditure['hold']) => ({ estimate, reason: null, hold }) as Expenditure;

describe('RecalcGoalCard', () => {
  it('names a creatine phase that has not settled', async () => {
    expenditure = measured({
      phase: load,
      settle: { settled: false, weighIns: 0, missing: 6, earliest: '2026-12-22' },
    });
    render(<RecalcGoalCard today={TODAY} />);
    expect(await screen.findByText('Kreatin-Ladephase · Tag 2 von 7')).toBeTruthy();
    expect(screen.getByText('Neu')).toBeTruthy();
  });

  it('names the average day of a goal with targets per weekday, as "Bedarf am Tag" does', async () => {
    expenditure = measured(null);
    const same = goal.days;
    goal.days = same.map((d, k) => (k > 4 ? { ...d, kcal: 2340, proteinG: 164 } : d));
    render(<RecalcGoalCard today={TODAY} />);
    expect(await screen.findByText('2.240')).toBeTruthy();
    expect(screen.getByText('154 g Eiweiß')).toBeTruthy();
    goal.days = same;
  });

  it('shows no such line without a hold', async () => {
    expenditure = measured(null);
    render(<RecalcGoalCard today={TODAY} />);
    expect(await screen.findByText('Neu')).toBeTruthy();
    expect(screen.queryByText(/^Kreatin/)).toBeNull();
  });
});
