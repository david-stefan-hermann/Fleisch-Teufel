import { dayId, uuidv7, type Goal, type Settings } from '@ft/shared';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserDb } from '@/db/dexie';
import { DEFAULT_SETTINGS } from '@/db/settings';
import { saveRecord } from '@/db/write';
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
  settings = { ...DEFAULT_SETTINGS, updatedAt: 1, goalKind: 'maintain' };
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

  it('measures the average at the average budget and counts the trainings without the steps', async () => {
    const at = (date: string, meal: number, kcal: number) =>
      saveRecord(sessionDb, 'foodEntries', {
        id: uuidv7(),
        date,
        meal,
        loggedAt: 1,
        foodId: null,
        source: 'quick',
        name: 'Essen',
        brand: null,
        grams: null,
        portionLabel: null,
        portionGrams: null,
        quantity: 1,
        per100: null,
        nutrients: { ENERCC: kcal },
        mealId: null,
        aiAnalysisId: null,
        groupId: null,
        groupName: null,
        photoId: null,
        photoIds: null,
        note: null,
        diaryMealId: null,
      });
    const move = (id: string, date: string, kcal: number, over: object = {}) =>
      saveRecord(sessionDb, 'exerciseEntries', {
        id,
        purgedAt: null,
        date,
        typeKey: 'running',
        name: 'Laufen',
        minutes: 30,
        intensity: 'moderate',
        met: 9.8,
        weightKg: 80,
        kcal,
        loggedAt: 1,
        note: null,
        templateId: null,
        groupId: null,
        groupName: null,
        photoIds: null,
        steps: null,
        distanceM: null,
        ...over,
      });
    // 2 December: goal 2200, a package of two activities (400 kcal) and steps (200), so a budget of 2800.
    for (const meal of [0, 2]) await at('2026-12-02', meal, 1400);
    await move('a', '2026-12-02', 200, { groupId: 'p' });
    await move('b', '2026-12-02', 200, { groupId: 'p' });
    await move('s:2026-12-02', '2026-12-02', 200, { typeKey: 'steps', name: 'Schritte', steps: 5000 });
    // From the 3rd on the goal is 2400, with an own fibre target.
    goals = [
      goals![0]!,
      {
        ...goals![0]!,
        id: dayId.goal('2026-12-03'),
        validFrom: '2026-12-03',
        days: Array.from({ length: 7 }, () => ({ kcal: 2400, proteinG: 170, carbsG: 270, fatG: 70 })),
        micros: { FIBT: 40 },
      },
    ];
    for (const meal of [0, 2]) await at('2026-12-03', meal, 1200);
    await move('c', '2026-12-03', 0);
    render(<ReportsPage />);
    // Values and units are held together by spaces that do not break.
    const textOf = (el: HTMLElement) => el.textContent!.replace(/\s/g, ' ');
    const stat = async (label: string) =>
      (await screen.findByText(label, { ignore: 'button, button *' })).parentElement!;
    expect((await stat('Ø kcal')).textContent).toBe('Ø kcal2.600Budget Ø 2.600');
    expect((await stat('Vollständige Tage')).textContent).toContain('2 im Ziel (±5 %)');
    expect(textOf(await stat('Training'))).toBe('Training90 Min.2 Trainings · 400 kcalSchritte 200 kcal');
    // The same scale below: 2.600 of 2.600, not of the 2.300 without training, and not red.
    const average = (await stat('Ø pro Tag')).parentElement!;
    expect(textOf(average)).toContain('2.600 / 2.600 kcal');
    expect(textOf(average)).toContain('/ 160 g');
    expect(screen.getByText('2.600', { selector: 'span' }).className).not.toContain('text-over');
    fireEvent.click(screen.getByRole('button', { name: 'Weitere Nährstoffe' }));
    // 30 and 40 g of fibre, not the 40 of the last day.
    expect(textOf(average)).toContain('von mind. 35 g');
  });
});
