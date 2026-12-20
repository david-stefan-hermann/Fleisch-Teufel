import { uuidv7, type Goal, type Settings, type WaterPhase } from '@ft/shared';
import { cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserDb } from '@/db/dexie';
import { DEFAULT_SETTINGS } from '@/db/settings';
import type { ExpenditureState } from '@/hooks/useExpenditure';
import { RecalcGoalCard } from '@/features/goals/RecalcGoalCard';

// The card reads settings, goals, weight and the expenditure through hooks; the test hands them in.
let sessionDb: UserDb;
let expenditure: ExpenditureState;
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
} as NonNullable<ExpenditureState['estimate']>;

beforeEach(() => {
  sessionDb = new UserDb(`s-${uuidv7()}`);
});
afterEach(() => {
  cleanup();
  void sessionDb.delete();
});

describe('RecalcGoalCard', () => {
  it('says on which day the estimate stands while a creatine phase holds it', async () => {
    expenditure = {
      estimate,
      reason: null,
      completeDays: 20,
      weighIns: 10,
      hold: { phase: load, settle: { settled: false, weighIns: 0, missing: 6, earliest: '2026-12-22' } },
      asOf: '2026-12-04',
      excluded: [],
    };
    render(<RecalcGoalCard today={TODAY} />);
    expect(await screen.findByText('Bedarf Stand 4. Dez. · Kreatin-Ladephase · Tag 2 von 7')).toBeTruthy();
    expect(screen.getByText('Neu')).toBeTruthy();
  });

  it('shows no such line without a hold', async () => {
    expenditure = {
      estimate,
      reason: null,
      completeDays: 20,
      weighIns: 10,
      hold: null,
      asOf: TODAY,
      excluded: [],
    };
    render(<RecalcGoalCard today={TODAY} />);
    expect(await screen.findByText('Neu')).toBeTruthy();
    expect(screen.queryByText(/^Bedarf Stand/)).toBeNull();
  });
});
