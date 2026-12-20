import { uuidv7 } from '@ft/shared';
import type { ExerciseEntry, ISODate } from '@ft/shared';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserDb } from '@/db/dexie';
import { ExerciseCard } from '@/features/diary/ExerciseCard';

vi.mock('@/app/session', () => ({ useDb: () => sessionDb }));
vi.mock('@tanstack/react-router', () => ({
  Link: ({
    children,
    to,
    params,
    search,
    'aria-label': label,
    className,
  }: {
    children?: React.ReactNode;
    to?: string;
    params?: Record<string, string>;
    search?: Record<string, string>;
    'aria-label'?: string;
    className?: string;
  }) => (
    <a
      href="#"
      data-to={to}
      data-params={params ? JSON.stringify(params) : undefined}
      data-search={search ? JSON.stringify(search) : undefined}
      aria-label={label}
      className={className}
    >
      {children}
    </a>
  ),
  useNavigate: () => navigate,
  useRouter: () => ({ history: { length: 1, back: vi.fn(), go: vi.fn() } }),
}));
vi.mock('@/hooks/data', () => ({
  useTrainingWeight: () => ({ kg: 80, standard: false }),
  useDayExercises: () => [],
}));
vi.mock('@/lib/steps', () => ({ useStepsRefreshAvailable: () => false }));
vi.mock('@/lib/logFlow', () => ({ useRememberLogStart: () => vi.fn() }));
vi.mock('@/features/exercise/TrainingSuggestions', () => ({ TrainingSuggestions: () => null }));
vi.mock('@/features/diary/TrainingCardMenu', () => ({ TrainingCardMenu: () => null }));

let sessionDb: UserDb;
const navigate = vi.fn();
const date = '2026-12-20' as ISODate;

function entry(
  name: string,
  typeKey: string,
  minutes: number,
  kcal: number,
  loggedAt: number,
): ExerciseEntry {
  return {
    id: uuidv7(),
    date,
    typeKey,
    name,
    minutes,
    intensity: 'moderate',
    kcal,
    note: null,
    groupId: 'g1',
    templateId: null,
    loggedAt,
    updatedAt: loggedAt,
    deleted: false,
  } as unknown as ExerciseEntry;
}

beforeEach(() => {
  sessionDb = new UserDb(`dtg-${uuidv7()}`);
  sessionStorage.clear();
  navigate.mockReset();
});
afterEach(() => cleanup());

const pkg = () => [entry('Krafttraining', 'strength', 45, 300, 1), entry('Dehnen', 'stretching', 15, 40, 2)];

describe('diary training package row', () => {
  it('the title opens the package page; only the parts line opens the activities', () => {
    const entries = pkg();
    render(<ExerciseCard date={date} exercises={entries} credited stepsCredited={false} clipboard={null} />);
    const title = screen.getByRole('link', { name: 'Krafttraining · Dehnen' });
    expect(title.getAttribute('data-to')).toBe('/diary-training/$groupId');
    expect(JSON.parse(title.getAttribute('data-params')!)).toEqual({ groupId: 'g1' });
    expect(JSON.parse(title.getAttribute('data-search')!)).toEqual({ date });
    // The row itself is no button any more: the one control with a state is the toggle.
    expect(screen.queryByRole('button', { name: /^Krafttraining · Dehnen\s*2 Aktivitäten/ })).toBeNull();
    const toggle = screen.getByRole('button', { name: '2 Aktivitäten · 1 Std. von Krafttraining · Dehnen' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(navigate).not.toHaveBeenCalled();
    const list = screen.getByRole('list', { name: 'Aktivitäten von Krafttraining · Dehnen' });
    expect(toggle.getAttribute('aria-controls')).toBe(list.id);
    const links = within(list).getAllByRole('link');
    expect(links.map((a) => a.getAttribute('data-to'))).toEqual([
      '/exercise-entry/$entryId',
      '/exercise-entry/$entryId',
    ]);
    expect(links.map((a) => JSON.parse(a.getAttribute('data-params')!).entryId)).toEqual(
      entries.map((e) => e.id),
    );
    // Like the meal group row: no delete-all inside the opened list (the swipe and the page delete).
    expect(within(list).queryByRole('button', { name: /löschen/ })).toBeNull();
    expect(screen.queryByText(/Aktivitäten löschen/)).toBeNull();
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('list', { name: 'Aktivitäten von Krafttraining · Dehnen' })).toBeNull();
  });
});
