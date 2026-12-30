import { uniformWeek, uuidv7, type StripMark } from '@ft/shared';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MonthGrid } from '@/components/MonthGrid';
import { YearGrid } from '@/components/YearGrid';
import { firstMarkedDay } from '@/db/calendar';
import { UserDb } from '@/db/dexie';
import { saveSettings } from '@/db/settings';
import { deleteRecord, saveRecord } from '@/db/write';
import { CalendarPage } from '@/features/diary/calendar/CalendarPage';
import { resetCalendarScroll } from '@/features/diary/calendar/calendarScroll';
import { clearScrollPlaces } from '@/lib/scrollPlaces';
import { YearsPage } from '@/features/diary/calendar/YearsPage';
import { today as appToday } from '@/lib/day';

vi.mock('@/app/session', () => ({ useDb: () => sessionDb }));
let sessionDb: UserDb;
beforeEach(() => {
  sessionDb = new UserDb(`cal-${uuidv7()}`);
  window.scrollTo = vi.fn() as typeof window.scrollTo;
  window.scrollBy = vi.fn() as typeof window.scrollBy;
});
afterEach(() => {
  cleanup();
  resetCalendarScroll();
  clearScrollPlaces();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const mark = (over: Partial<StripMark>): StripMark => ({
  food: true,
  training: false,
  verdict: 'ok',
  level: null,
  eatenKcal: 1800,
  budgetKcal: 2000,
  trainingKcal: 0,
  ...over,
});

const food = (date: string, kcal: number) => ({
  id: uuidv7(),
  date,
  meal: 0,
  loggedAt: 1,
  foodId: null,
  source: 'quick' as const,
  name: 'Joghurt',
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
const training = (date: string, typeKey = 'running') => ({
  id: typeKey === 'steps' ? `s:${date}` : uuidv7(),
  date,
  typeKey,
  name: 'Laufen',
  minutes: 40,
  intensity: 'moderate' as const,
  met: 9.8,
  weightKg: 78,
  kcal: 380,
  loggedAt: 1,
  note: null,
  templateId: null,
  groupId: null,
  groupName: null,
  photoIds: null,
  steps: typeKey === 'steps' ? 5000 : null,
  distanceM: null,
});

describe('MonthGrid', () => {
  const marks = new Map([
    ['2026-12-14', mark({ training: true, trainingKcal: 300 })],
    ['2026-12-22', mark({})],
  ]);
  const grid = (props: Partial<Parameters<typeof MonthGrid>[0]> = {}) =>
    render(
      <MonthGrid
        month="2026-12"
        marks={marks}
        selected="2026-12-21"
        today="2026-12-22"
        variant="ringArc"
        onPick={() => {}}
        {...props}
      />,
    );
  const day = (name: string) => screen.getByRole('button', { name });

  it('names the month, the days as the week strip does, today and the shown day', () => {
    grid();
    expect(screen.getByRole('grid', { name: 'Dezember 2026' })).toBeTruthy();
    expect(screen.getAllByRole('row')).toHaveLength(5);
    expect(screen.getAllByRole('gridcell')).toHaveLength(31);
    day('Montag, 14. Dezember, Essen eingetragen, im Ziel, Training eingetragen');
    const today = day('Heute, Dienstag, 22. Dezember, Essen eingetragen, im Ziel');
    expect(today.getAttribute('aria-current')).toBe('date');
    const chosen = screen.getByRole('gridcell', { selected: true });
    expect(within(chosen).getByRole('button').textContent).toContain('21. Dezember');
    expect(chosen.querySelector('.bg-primary')).not.toBeNull();
    expect(today.querySelector('.bg-primary.text-primary-foreground')).toBeNull();
  });

  it('puts the first day under its weekday', () => {
    grid();
    // 1 December 2026 is a Tuesday.
    expect(screen.getAllByRole('gridcell')[0]!.style.gridColumnStart).toBe('2');
  });

  it('marks today on a tinted field with a circle, where red text would not read', () => {
    grid({ variant: 'fieldFrame' });
    expect(
      day('Heute, Dienstag, 22. Dezember, Essen eingetragen, im Ziel').querySelector('.border-current'),
    ).not.toBeNull();
    expect(document.querySelectorAll('.border-current')).toHaveLength(1);
  });

  it('is one tab stop; keys walk, a step out of the month is handed on', () => {
    const onLeave = vi.fn();
    const onPick = vi.fn();
    grid({ onLeave, onPick });
    const stops = () =>
      [...document.querySelectorAll<HTMLElement>('[data-date][tabindex="0"]')].map((e) => e.dataset.date);
    expect(stops()).toEqual(['2026-12-21']);
    act(() => day('Montag, 21. Dezember').focus());
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
    expect((document.activeElement as HTMLElement).dataset.date).toBe('2026-12-28');
    expect(stops()).toEqual(['2026-12-28']);
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
    expect(onLeave).toHaveBeenCalledWith('2027-01-04');
    fireEvent.click(day('Freitag, 25. Dezember'));
    expect(onPick).toHaveBeenCalledWith('2026-12-25');
  });
});

describe('YearGrid', () => {
  const kinds = (month: string) =>
    [...document.querySelectorAll(`[data-month="${month}"] [data-kind]`)].map((e) =>
      e.getAttribute('data-kind'),
    );

  it('says the figures of a month, marks the chosen and the current one', () => {
    const marks = new Map([
      [
        '2026-03',
        new Map([
          ['2026-03-02', mark({})],
          ['2026-03-03', mark({})],
          ['2026-03-04', mark({ verdict: 'over' })],
          ['2026-03-05', mark({ verdict: 'under' })],
          ['2026-03-06', mark({ verdict: null })],
        ]),
      ],
      ['2026-04', new Map([['2026-04-02', mark({ food: false, verdict: null, training: true })]])],
    ]);
    const props = {
      year: 2026,
      marks,
      selected: '2026-03',
      today: '2026-12-22',
      first: '2026-03-02',
      onPick: () => {},
    };
    const { rerender } = render(<YearGrid {...props} variant="ringArc" />);
    const march = screen.getByRole('button', {
      name: 'März 2026, 2 Tage im Ziel, 1 über dem Ziel, 1 unter dem Ziel',
    });
    expect(march.getAttribute('aria-current')).toBe('true');
    screen.getByRole('button', { name: 'Dezember 2026, aktueller Monat' });
    expect(kinds('2026-03').sort()).toEqual(['empty', 'ok', 'over', 'pale', 'plain', 'under']);
    expect(kinds('2026-04').sort()).toEqual(['empty', 'training']);
    expect(kinds('2026-01')).toEqual(['pale']);
    expect(kinds('2026-12')).toContain('today');
    rerender(<YearGrid {...props} variant="dots" />);
    screen.getByRole('button', { name: 'März 2026, 5 Tage mit Essen' });
    expect(kinds('2026-03')).toContain('food');
  });
});

describe('the calendar pages', () => {
  // jsdom has no layout: every rectangle is 0, so every month counted as near the view and thousands of days
  // were drawn at once, longer than a wait lasts under load. Here the cards stand below each other and
  // `scrollBy` moves them, so the page fills the months near the view, as in a browser.
  const CARD = 400;
  beforeEach(() => {
    let scrolled = 0;
    window.scrollBy = vi.fn((to: ScrollToOptions) => {
      scrolled += to.top ?? 0;
    }) as unknown as typeof window.scrollBy;
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const card = this.closest('[data-card]');
      if (!card) return new DOMRect();
      return new DOMRect(0, [...card.parentElement!.children].indexOf(card) * CARD - scrolled, 390, CARD);
    });
  });
  // By address, not by role: still hundreds of days.
  const cell = (date: string) => document.querySelector<HTMLElement>(`[data-date="${date}"]`);
  const name = (date: string) => cell(date)?.querySelector('.sr-only')?.textContent ?? '';
  function open(entries: string[], index = entries.length - 1) {
    const root = createRootRoute();
    const authed = createRoute({ getParentRoute: () => root, id: 'authed' });
    const search = (s: Record<string, unknown>) => s as { date?: string; month?: string };
    const at = (path: string, component: () => React.ReactNode) =>
      createRoute({ getParentRoute: () => authed, path, validateSearch: search, component });
    const router = createRouter({
      routeTree: root.addChildren([
        authed.addChildren([
          at('/', () => <p>Tagebuch</p>),
          at('/calendar', CalendarPage),
          at('/calendar/years', YearsPage),
        ]),
      ]),
      history: createMemoryHistory({ initialEntries: entries, initialIndex: index }),
    });
    render(<RouterProvider router={router as never} />);
    return router;
  }

  it('hold whole years, also empty ones, and more once older entries are known', async () => {
    await saveRecord(sessionDb, 'foodEntries', food('2021-05-03', 500));
    open(['/calendar']);
    const year = Number(appToday().slice(0, 4));
    await waitFor(() => expect(document.querySelector('[data-card="2021-01"]')).not.toBeNull());
    const cards = [...document.querySelectorAll<HTMLElement>('[data-card]')].map((c) => c.dataset.card);
    expect(cards[0]).toBe('2021-01');
    expect(cards.at(-1)).toBe(`${year + 2}-12`);
    expect(cards).toHaveLength((year + 2 - 2021 + 1) * 12);
  });

  it('draw what is logged, and a new entry at once', async () => {
    await saveSettings(sessionDb, { goalKind: 'maintain' });
    await saveRecord(sessionDb, 'goals', {
      id: 'g:2026-01-01',
      validFrom: '2026-01-01',
      days: uniformWeek({ kcal: 2000, proteinG: 150, fatG: 70, carbsG: 200 }),
      micros: {},
    });
    const day = appToday();
    await saveRecord(sessionDb, 'foodEntries', food(day, 2200));
    open(['/calendar']);
    await waitFor(() => expect(name(day)).toMatch(/^Heute, .*, Essen eingetragen, über dem Ziel$/), {
      timeout: 5000,
    });
    await act(async () => void (await saveRecord(sessionDb, 'exerciseEntries', training(day))));
    // The training raises the budget: no longer over, and the running day has no other verdict until it is closed.
    await waitFor(() => expect(name(day)).toMatch(/, Essen eingetragen, Training eingetragen$/), {
      timeout: 5000,
    });
    await act(
      async () =>
        void (await saveRecord(sessionDb, 'dayNotes', {
          id: `n:${day}`,
          date: day,
          note: '',
          completedAt: 1,
        })),
    );
    await waitFor(() => expect(name(day)).toMatch(/unter dem Ziel, Training eingetragen$/), {
      timeout: 5000,
    });
    // The goal becomes losing weight: the same day is in the target.
    await act(async () => void (await saveSettings(sessionDb, { goalKind: 'lose' })));
    await waitFor(() => expect(name(day)).toMatch(/, im Ziel, Training eingetragen$/), { timeout: 5000 });
  });

  it('a day replaces the calendar in the history, the shown day only closes it', async () => {
    const router = open(['/?date=2026-06-10', '/calendar?date=2026-06-10']);
    await waitFor(() => expect(name('2026-06-12')).toMatch(/^Freitag, 12\. Juni/));
    fireEvent.click(cell('2026-06-12')!);
    await screen.findByText('Tagebuch');
    expect(router.state.location.search).toEqual({ date: '2026-06-12' });
    act(() => router.history.back());
    await waitFor(() => expect(router.state.location.search).toEqual({ date: '2026-06-10' }));
    expect(router.state.location.pathname).toBe('/');
  });

  it('Escape goes from the years to the months to the diary', async () => {
    const router = open(['/', '/calendar', '/calendar/years']);
    await screen.findByRole('heading', { level: 1, name: 'Jahre' });
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(router.state.location.pathname).toBe('/calendar'));
    await waitFor(() => expect(document.querySelector('[role=grid]')).not.toBeNull());
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
  });
});

describe('firstMarkedDay', () => {
  it('is the first live entry or training; steps, weights and deleted records are none', async () => {
    expect(await firstMarkedDay(sessionDb)).toBeNull();
    await saveRecord(sessionDb, 'exerciseEntries', training('2020-01-01', 'steps'));
    await saveRecord(sessionDb, 'weightEntries', { id: 'w:2019-01-01', date: '2019-01-01', kg: 80 });
    const gone = await saveRecord(sessionDb, 'foodEntries', food('2020-06-01', 100));
    await deleteRecord(sessionDb, 'foodEntries', gone.id);
    expect(await firstMarkedDay(sessionDb)).toBeNull();
    await saveRecord(sessionDb, 'foodEntries', food('2023-06-01', 100));
    await saveRecord(sessionDb, 'exerciseEntries', training('2022-02-02'));
    expect(await firstMarkedDay(sessionDb)).toBe('2022-02-02');
  });
});
