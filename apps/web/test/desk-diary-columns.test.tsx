import { addDays, dayId, uuidv7, type ISODate } from '@ft/shared';
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useState, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserDb } from '@/db/dexie';
import { saveDayNote, completeDays } from '@/db/notes';
import { DeskDataProvider, DeskGate } from '@/features/desktop/data/DeskDataProvider';
import { DiaryCalendar } from '@/features/desktop/diary/DiaryCalendar';
import { DiarySide } from '@/features/desktop/diary/DiarySide';
import { WeekTile } from '@/features/desktop/diary/WeekTile';
import { useDayExercises, useDayMeals, useDaySummary } from '@/hooks/data';
import { NO_VALUE } from '@/lib/format';
import { account, food } from './desk-records';

/** A Wednesday: the week began two days ago. */
const TODAY = '2026-12-09';
const MONDAY = '2026-12-07';
let sessionDb: UserDb;
vi.hoisted(() => {
  globalThis.matchMedia ??= (() => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  })) as unknown as typeof matchMedia;
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});
vi.mock('@/app/session', () => ({ useDb: () => sessionDb, useFeatures: () => ({ bolus: false }) }));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 9, 14, 20) });
  sessionDb = new UserDb(`desk-columns-${uuidv7()}`);
  window.scrollTo = vi.fn() as typeof window.scrollTo;
});
afterEach(async () => {
  cleanup();
  vi.useRealTimers();
  await new Promise((r) => setTimeout(r, 0));
});

async function store(from: ISODate) {
  const a = account(from, TODAY);
  await Promise.all([
    sessionDb.settings.put(a.settings),
    sessionDb.goals.bulkPut(a.goals),
    sessionDb.weightEntries.bulkPut(a.weights),
    sessionDb.foodEntries.bulkPut(a.entries),
    sessionDb.exerciseEntries.bulkPut(a.exercises),
  ]);
  return a;
}

function inApp(node: ReactNode) {
  const router = createRouter({
    routeTree: createRootRoute({ component: () => node }),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  return render(<RouterProvider router={router} />);
}

const figure = (label: string) => screen.getByText(label).nextElementSibling!.textContent;

describe('the week in figures', () => {
  const tile = (day: ISODate) => (
    <DeskDataProvider>
      <DeskGate>
        <WeekTile day={day} />
      </DeskGate>
    </DeskDataProvider>
  );
  const minutes = (a: Awaited<ReturnType<typeof store>>, from: ISODate, to: ISODate) =>
    a.exercises
      .filter((e) => e.date >= from && e.date <= to && e.steps === null)
      .reduce((s, e) => s + e.minutes, 0);

  it('counts a past week from Monday to Sunday', async () => {
    const a = await store('2026-11-01');
    render(tile('2026-11-25'));
    await screen.findByText('Woche');
    expect(figure('Training')).toBe(`${minutes(a, '2026-11-23', '2026-11-29')}\u00a0Min.`);
    expect(figure('Kalorien, Ø am Tag')).toMatch(/kcal$/);
    expect(figure('Trend')).toMatch(/kg$/);
  });

  it('stops at today in the running week and leaves the running day out of the means', async () => {
    const a = await store('2026-11-01');
    render(tile(TODAY));
    await screen.findByText('Woche');
    expect(figure('Training')).toBe(`${minutes(a, MONDAY, TODAY)}\u00a0Min.`);
  });

  it('takes the means over whole days alone', async () => {
    // Two meals make a day whole; the running day is whole only once closed.
    await sessionDb.foodEntries.bulkPut([
      food(1, MONDAY, 0, 1000),
      food(2, MONDAY, 1, 1000),
      food(3, '2026-12-08', 0, 1500),
      food(4, '2026-12-08', 1, 900),
      food(5, TODAY, 0, 300),
    ]);
    render(tile(TODAY));
    await screen.findByText('Woche');
    expect(figure('Kalorien, Ø am Tag')).toBe('2.200\u00a0kcal');
  });

  it('shows no figures for an empty account or a week ahead', async () => {
    render(tile('2026-12-21'));
    await screen.findByText('Woche');
    for (const label of ['Kalorien, Ø am Tag', 'Protein, Ø am Tag', 'Training', 'Trend'])
      expect(figure(label)).toBe(NO_VALUE);
  });
});

describe('the right column', () => {
  let show: (day: ISODate) => void;
  const opened = vi.fn();
  function Harness({ start, pick }: { start: ISODate; pick: boolean }) {
    const [date, setDate] = useState(start);
    show = setDate;
    const summary = useDaySummary(date);
    const meals = useDayMeals(date);
    const exercises = useDayExercises(date);
    if (!summary || !meals || !exercises) return null;
    return (
      <DiarySide
        date={date}
        meals={meals}
        summary={summary}
        exercises={exercises}
        selection={pick ? meals.flatMap((m) => m.entries).slice(0, 2) : []}
        bolus={null}
        onBolusDone={() => {}}
        onOpen={opened}
      />
    );
  }
  const side = (date: ISODate, pick = false) =>
    inApp(
      <DeskDataProvider>
        <DeskGate>
          <Harness start={date} pick={pick} />
        </DeskGate>
      </DeskDataProvider>,
    );
  const note = () => screen.findByLabelText<HTMLTextAreaElement>('Notiz');
  const stored = (date: ISODate) => sessionDb.dayNotes.get(dayId.note(date));

  it('shows the day with movement and weight and opens pages beside it', async () => {
    await store('2026-11-01');
    side('2026-12-07');
    expect(await screen.findByText('Tag')).toBeTruthy();
    expect(screen.getByText('Gegessen')).toBeTruthy();
    expect(screen.getByText('Bewegung', { selector: 'h3' })).toBeTruthy();
    expect(screen.getByText('Gewogen')).toBeTruthy();
    expect(screen.getByText('Ballaststoffe')).toBeTruthy();
    fireEvent.click(await screen.findByRole('button', { name: 'Tag abschließen' }));
    expect(opened).toHaveBeenLastCalledWith({ to: '/day/$date/complete', params: { date: '2026-12-07' } });
  });

  it('hands the page of a training over instead of leaving the diary', async () => {
    const a = await store('2026-11-01');
    const training = a.exercises.find((e) => e.steps === null && !e.groupId)!;
    side(training.date);
    const link = (await screen.findByText('Bewegung', { selector: 'h3' }))
      .closest('section')!
      .querySelector<HTMLAnchorElement>(`[data-row="${training.id}"] a`)!;
    fireEvent.click(link);
    expect(opened).toHaveBeenLastCalledWith({
      to: '/exercise-entry/$entryId',
      params: { entryId: training.id },
    });
  });

  it('shows the sums of a selection and its share', async () => {
    await store('2026-11-01');
    side('2026-12-07', true);
    expect(await screen.findByText('Auswahl', { selector: 'h2 *' })).toBeTruthy();
    expect(screen.getByText('2 Einträge, 200 g')).toBeTruthy();
    expect(screen.getByText('Anteil am Tag')).toBeTruthy();
    expect(screen.queryByText('Gegessen')).toBeNull();
  });

  it('has neither movement nor weight nor completion on a day ahead', async () => {
    await store('2026-11-01');
    side(addDays(TODAY, 2));
    await note();
    expect(screen.queryByText('Bewegung', { selector: 'h3' })).toBeNull();
    expect(screen.queryByText('Gewogen')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Tag abschließen' })).toBeNull();
  });

  it('keeps what was typed when the day changes', async () => {
    await saveDayNote(sessionDb, '2026-12-06', 'Gestern');
    side('2026-12-07');
    fireEvent.change(await note(), { target: { value: 'Müde' } });
    act(() => show('2026-12-06'));
    await waitFor(async () => expect((await note()).value).toBe('Gestern'));
    await waitFor(async () => expect((await stored('2026-12-07'))?.note).toBe('Müde'));
    expect((await stored('2026-12-06'))?.note).toBe('Gestern');
  });

  it('opens a completed day again and keeps its note', async () => {
    await saveDayNote(sessionDb, '2026-12-07', 'Gut');
    await completeDays(sessionDb, ['2026-12-07']);
    side('2026-12-07');
    fireEvent.click(await screen.findByRole('button', { name: 'Wieder öffnen' }));
    expect(await screen.findByRole('button', { name: 'Tag abschließen' })).toBeTruthy();
    expect(await stored('2026-12-07')).toMatchObject({ completedAt: null, note: 'Gut' });
  });
});

describe('the calendar column', () => {
  const drawn = () => screen.queryAllByRole('grid').map((g) => g.getAttribute('aria-label'));

  it('draws only the months near the chosen day and picks a day', async () => {
    await store('2026-11-01');
    const pick = vi.fn();
    render(<DiaryCalendar day="2026-12-07" onPick={pick} tall={false} />);
    await screen.findByRole('grid', { name: 'Dezember 2026' });
    expect(drawn()).toEqual([
      'Oktober 2026',
      'November 2026',
      'Dezember 2026',
      'Januar 2027',
      'Februar 2027',
    ]);
    const month = within(screen.getByRole('grid', { name: 'Dezember 2026' }));
    const cell = month.getByRole('button', { name: /^Dienstag, 8\. Dezember/ });
    // With the marks of the phone's calendar.
    await waitFor(() =>
      expect(month.getByRole('button', { name: /^Dienstag, 8\. Dezember, Essen eingetragen/ })).toBeTruthy(),
    );
    fireEvent.click(cell);
    expect(pick).toHaveBeenCalledWith('2026-12-08');
    expect(screen.queryByText('Woche')).toBeNull();
  });

  it('goes to a month picked among the years', async () => {
    render(<DiaryCalendar day="2026-12-07" onPick={() => {}} tall={false} />);
    await screen.findByRole('grid', { name: 'Dezember 2026' });
    fireEvent.click(screen.getByRole('radio', { name: 'Jahr' }));
    const year = await screen.findByRole('group', { name: '2025' });
    fireEvent.click(year.querySelector('[data-month="2025-03"]')!);
    expect(await screen.findByRole('grid', { name: 'März 2025' })).toBeTruthy();
    expect(screen.queryByRole('grid', { name: 'Dezember 2026' })).toBeNull();
  });
});
