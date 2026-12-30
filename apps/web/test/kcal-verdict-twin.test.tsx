import {
  addDays,
  dailyBudgets,
  dailyKcal,
  dailyRows,
  dayId,
  exponentialTrend,
  isLosing,
  summarizeDay,
  uniformWeek,
  uuidv7,
  weeklyKcal,
  type DayNote,
  type ExerciseEntry,
  type FoodEntry,
  type Goal,
  type Settings,
} from '@ft/shared';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { YearGrid } from '@/components/YearGrid';
import { UserDb } from '@/db/dexie';
import { DEFAULT_SETTINGS } from '@/db/settings';
import { saveRecord } from '@/db/write';
import { CalorieCard } from '@/features/diary/CalorieCard';
import { WeekStrip } from '@/features/diary/WeekStrip';
import type { VerlaufData } from '@/features/progress/verlauf/useVerlaufData';
import { VerlaufView } from '@/features/progress/verlauf/VerlaufView';
import { ReportsPage } from '@/features/reports/ReportsPage';
import { useMonthMarks } from '@/hooks/calendarData';

/*
 * One rule for "im Ziel" (`kcalVerdict`): the week strip, the year of the calendar, the calorie card, the
 * reports and both bar charts of the history view say the same about the same day.
 */

const DAY = '2026-12-02';
const TODAY = '2026-12-06';
const GOAL: Goal = {
  id: dayId.goal('2026-11-01'),
  updatedAt: 1,
  deleted: false,
  validFrom: '2026-11-01',
  days: uniformWeek({ kcal: 2000, proteinG: 150, fatG: 70, carbsG: 200 }),
  micros: {},
};
const settingsOf = (goalKind: Settings['goalKind']): Settings => ({
  ...DEFAULT_SETTINGS,
  updatedAt: 1,
  goalKind,
});
let sessionDb: UserDb;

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
  useToday: () => TODAY,
}));
vi.mock('@/components/Chart', async (original) => ({
  ...(await original<object>()),
  Chart: () => null,
}));

beforeEach(() => {
  sessionDb = new UserDb(`v-${uuidv7()}`);
  // The day details under the calorie card are open.
  localStorage.setItem('ft.diary.detailsOpen', '1');
});
afterEach(() => {
  // The switch of the kcal chart is kept for the device.
  const week = screen.queryByRole('radio', { name: 'Woche', checked: false });
  if (week) fireEvent.click(week);
  cleanup();
  void sessionDb.delete();
});

const base = { updatedAt: 1, deleted: false };
const food = (kcal: number, meal: number): FoodEntry => ({
  ...base,
  id: `f${meal}`,
  date: DAY,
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
const run: ExerciseEntry = {
  ...base,
  id: 'run',
  purgedAt: null,
  date: DAY,
  typeKey: 'running',
  name: 'Laufen',
  minutes: 40,
  intensity: 'moderate',
  met: 9.8,
  weightKg: 80,
  kcal: 400,
  loggedAt: 1,
  note: null,
  templateId: null,
  groupId: null,
  groupName: null,
  photoIds: null,
  steps: null,
  distanceM: null,
};

function Year({ settings }: { settings: Settings }) {
  const marks = useMonthMarks(['2026-12'], true, [GOAL], settings, TODAY);
  return (
    <YearGrid
      year={2026}
      marks={marks}
      selected={null}
      today={TODAY}
      first={DAY}
      variant="ringArc"
      onPick={() => {}}
    />
  );
}

/** Everything that judges the day, on one page. */
function show(children: ReactNode) {
  const root = createRootRoute();
  const authed = createRoute({ getParentRoute: () => root, id: 'authed' });
  const at = (path: string) =>
    createRoute({ getParentRoute: () => authed, path, component: () => <>{children}</> });
  const router = createRouter({
    routeTree: root.addChildren([authed.addChildren([at('/reports'), at('/')])]),
    history: createMemoryHistory({ initialEntries: ['/reports'] }),
  });
  render(<RouterProvider router={router as never} />);
}

const WORD = { ok: 'im Ziel', over: 'über dem Ziel', under: 'unter dem Ziel' } as const;

// Budget 2000 + 400 kcal of training.
describe.each([
  ['maintain', '94,9 %', 2277, true, 'under'],
  ['maintain', '95 %', 2280, true, 'ok'],
  ['maintain', '105 %', 2520, true, 'ok'],
  ['maintain', '105,1 %', 2523, true, 'over'],
  ['maintain', '95 % of half a day', 2280, false, null],
  ['maintain', '50 % of half a day', 1200, false, null],
  ['maintain', '105,1 % of half a day', 2523, false, 'over'],
  ['gain_beginner', '94,9 %', 2277, true, 'under'],
  ['lose', '74,9 %', 1797, true, 'under'],
  ['lose', '75 %', 1800, true, 'ok'],
  ['lose', '94,9 %', 2277, true, 'ok'],
  ['lose', '105 %', 2520, true, 'ok'],
  ['lose', '105,1 %', 2523, true, 'over'],
  ['lose', '75 % of half a day', 1800, false, null],
] as const)('%s, %s', (goalKind, _name, kcal, complete, verdict) => {
  it(`is ${verdict ?? 'without a verdict'} everywhere`, async () => {
    const entries = complete ? [food(1000, 0), food(kcal - 1000, 2)] : [food(kcal, 0)];
    const settings = settingsOf(goalKind);
    await saveRecord(sessionDb, 'settings', settings);
    await saveRecord(sessionDb, 'goals', GOAL);
    for (const e of entries) await saveRecord(sessionDb, 'foodEntries', e);
    await saveRecord(sessionDb, 'exerciseEntries', run);

    const rows = dailyRows({
      from: addDays(TODAY, -6),
      to: TODAY,
      entries,
      diaryMeals: [],
      exercises: [run],
      weights: [],
      goals: [GOAL],
      notes: [] as DayNote[],
    });
    const opts = { today: TODAY, losing: isLosing(settings) };
    const data: VerlaufData = {
      today: TODAY,
      range: '1m',
      from: addDays(TODAY, -6),
      settings,
      goals: [GOAL],
      weights: [],
      trend: exponentialTrend([]),
      photos: [],
      rows,
      weeks: weeklyKcal(rows, opts),
      kcal: { days: dailyKcal(rows, opts), budgets: dailyBudgets(rows, opts) },
      regions: [],
      forecast: [],
    };
    show(
      <>
        <WeekStrip date={TODAY} today={TODAY} />
        <Year settings={settings} />
        <CalorieCard
          summary={summarizeDay({
            date: DAY,
            entries,
            exercises: [run],
            goals: [GOAL],
            settings,
          })}
          exerciseCredited
        />
        <ReportsPage />
        <VerlaufView data={data} />
      </>,
    );

    const strip = () => screen.getByRole('link', { name: /^Mittwoch, 2\. Dezember, Essen eingetragen/ });
    await waitFor(() => expect(strip().getAttribute('data-verdict')).toBe(verdict), { timeout: 5000 });
    expect(strip().textContent!.includes(verdict ? WORD[verdict] : 'dem Ziel')).toBe(verdict !== null);

    const month = await screen.findByRole('button', { name: /^Dezember 2026/ });
    await waitFor(() =>
      expect(month.querySelector(`[data-kind="${verdict ?? 'plain'}"]`), 'year').not.toBeNull(),
    );

    const card = screen.getByText(kcal > 2400 ? 'Zu viel' : 'Übrig').closest('div')!;
    expect(card.innerHTML.includes('text-over')).toBe(verdict === 'over');
    const details = document.querySelector('#day-details')!.querySelector('.text-stat-lg')!;
    expect(details.textContent).toContain('/ 2.400');
    expect(details.innerHTML.includes('text-over')).toBe(verdict === 'over');

    await screen.findByText(
      `${verdict === 'ok' ? 1 : 0} im Ziel (${goalKind === 'lose' ? '75 bis 105' : '±5'} %)`,
    );
    const average = screen.getByText('Ø pro Tag').parentElement!;
    expect(average.textContent).toContain('/ 2.400');
    expect(average.innerHTML.includes('text-over')).toBe(verdict === 'over');

    // The history view: the week of this one day, then the day itself.
    const bars = () =>
      [...document.querySelectorAll('[data-testid=verlauf-kcal] [data-verdict]')].map((b) =>
        b.getAttribute('data-verdict'),
      );
    const table = (caption: RegExp) =>
      screen.getByText(caption, { selector: 'caption' }).closest('table')!.textContent;
    const word = verdict ? WORD[verdict] : 'unvollständig';
    // Losing, a grey day does not count: its week has no whole day.
    const grey = goalKind === 'lose' && verdict === 'under';
    expect(bars()).toEqual([grey ? 'none' : (verdict ?? 'none')]);
    expect(table(/^Kalorien pro Woche/)).toContain(grey ? 'unvollständig' : word);
    fireEvent.click(screen.getByRole('radio', { name: 'Tag' }));
    expect(bars()).toEqual([verdict ?? 'none']);
    expect(table(/^Kalorien pro Tag/)).toContain(word);
  }, 15_000);
});
