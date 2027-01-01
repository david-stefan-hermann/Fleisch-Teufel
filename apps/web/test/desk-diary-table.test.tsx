import { DEFAULT_MEAL_NAMES, uuidv7, type DaySummary } from '@ft/shared';
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserDb } from '@/db/dexie';
import { patchRecord } from '@/db/write';
import { useDaySummary, useDayMeals } from '@/hooks/data';
import { attempt, deleteRows } from '@/features/desktop/diary/actions';
import { DiaryTable } from '@/features/desktop/diary/DiaryTable';
import { entryTarget, shownEntry } from '@/features/desktop/diary/entryTarget';
import { DATE, mealId, put, seed, shape } from './desk-diary';

const toasts = vi.hoisted(() => ({ undo: [] as [string, () => void][] }));
vi.mock('@/lib/notify', async (orig) => {
  const real = await orig<typeof import('@/lib/notify')>();
  const notify = Object.assign(() => {}, {
    success: () => {},
    error: () => {},
    undo: (m: string, fn: () => void) => void toasts.undo.push([m, fn]),
    dismiss: () => {},
  });
  return { ...real, notify };
});
let db: UserDb;
vi.mock('@/app/session', () => ({
  useDb: () => db,
  useFeatures: () => ({ bolus: false }),
  useSession: () => ({ db, sync: null }),
}));

const onOpen = vi.fn();
const onBolus = () => {};
const onMark = vi.fn<(ids: ReadonlySet<string>) => void>();
/** What the page answers before rows are changed or deleted: false when the person keeps editing beside the table. */
const mayWrite = vi.fn(async () => true);
const marked = () => onMark.mock.lastCall?.[0] ?? new Set<string>();
const NEXT = { name: 'Abendessen', slot: 2 };

function Page({ shown }: { shown: string | null }) {
  const meals = useDayMeals(DATE);
  const summary = useDaySummary(DATE) as DaySummary | undefined;
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  if (!meals || !summary) return null;
  const day = meals.flatMap((m) => m.entries);
  return (
    <DiaryTable
      date={DATE}
      meals={meals}
      summary={summary}
      next={NEXT}
      clipboard={null}
      suggestions={undefined}
      plan={undefined}
      standard={DEFAULT_MEAL_NAMES}
      selected={selected}
      onSelect={(ids) => {
        onMark(ids);
        setSelected(ids);
      }}
      shown={shown}
      onOpen={onOpen}
      onChange={async (_list, write) => (await mayWrite()) && attempt(write)}
      onRemove={async (list, name) => {
        const gone = (await mayWrite()) && (await attempt(() => deleteRows(db, list, day, name)));
        if (gone) setSelected(new Set());
        return gone;
      }}
      bolusFor={null}
      onBolus={onBolus}
    />
  );
}
async function show(shown: string | null = null) {
  const root = createRootRoute({ component: () => <Page shown={shown} /> });
  const router = createRouter({ routeTree: root, history: createMemoryHistory() });
  render(<RouterProvider router={router as never} />);
  await screen.findByRole('row', { name: 'Brei' });
}
const row = (name: string) => screen.getByRole('row', { name });
const names = () => [...document.querySelectorAll('tr[data-pick]')].map((r) => r.getAttribute('aria-label'));
const key = (k: string, more: object = {}) => fireEvent.keyDown(document.activeElement!, { key: k, ...more });
const sum = () => screen.getByRole('row', { name: /^Summe/ }).querySelectorAll('td')[0]!.textContent;

beforeEach(async () => {
  toasts.undo.length = 0;
  onOpen.mockReset();
  onMark.mockReset();
  mayWrite.mockReset().mockResolvedValue(true);
  sessionStorage.clear();
  db = new UserDb(`desk-table-${uuidv7()}`);
  await seed(db);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('rows', () => {
  it('shows meals, groups and sums, and unfolds a group with its button and with the arrows', async () => {
    await show();
    expect(names()).toEqual(['Brei', 'Bowl', 'Kaffee', 'Suppe', 'Brot']);
    expect(sum()).toBe('700');
    fireEvent.click(screen.getByRole('button', { name: 'Zutaten von Bowl' }));
    expect(names()).toEqual(['Brei', 'Bowl', 'Reis', 'Bohnen', 'Kaffee', 'Suppe', 'Brot']);
    expect(onOpen).not.toHaveBeenCalled();
    row('Bowl').focus();
    key('ArrowLeft');
    expect(names()).toHaveLength(5);
  });

  it('opens an entry and a group on their phone pages, which name them again', async () => {
    await show('g');
    expect(row('Bowl').hasAttribute('data-chosen')).toBe(true);
    fireEvent.click(row('Brei'));
    row('Bowl').focus();
    key('Enter');
    expect(onOpen.mock.calls.map(([t]) => (t as { params: object }).params)).toEqual([
      { entryId: 'Brei' },
      { groupId: 'g' },
    ]);
    expect(shownEntry('/diary-group/g?date=2026-11-19')).toBe('g');
    expect(shownEntry('/quick-add?date=2026-11-19&entryId=%22x%22')).toBe('x');
    expect(shownEntry('/photo?dm=new')).toBeNull();
    const quick = { ...(await db.foodEntries.get('Brei'))!, source: 'quick' as const };
    expect(entryTarget(quick, false).to).toBe('/quick-add');
  });

  it('logs into a meal and into the next one beside the table', async () => {
    await show();
    fireEvent.click(screen.getByRole('button', { name: 'Mahlzeit hinzufügen' }));
    expect(onOpen).toHaveBeenCalledWith({ to: '/photo', search: { date: DATE, meal: 2, dm: 'new' } });
  });
});

describe('keys and marking', () => {
  it('walks, marks with Shift, Space and Ctrl A', async () => {
    await show();
    row('Brei').focus();
    key('ArrowDown', { shiftKey: true });
    expect([...marked()].sort()).toEqual(['Bohnen', 'Brei', 'Reis']);
    expect(document.activeElement).toBe(row('Bowl'));
    key('ArrowDown');
    key(' ');
    expect(marked().has('Kaffee')).toBe(true);
    key('a', { ctrlKey: true });
    expect(marked().size).toBe(6);
    key('End');
    expect(document.activeElement).toBe(row('Brot'));
  });

  it('a click marks further rows while a selection runs', async () => {
    await show();
    fireEvent.click(row('Brei'), { ctrlKey: true });
    fireEvent.click(row('Suppe'));
    expect([...marked()]).toEqual(['Brei', 'Suppe']);
    expect(row('Suppe').hasAttribute('data-marked')).toBe(true);
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('Delete deletes the marked rows and keeps the focus in the table', async () => {
    await show();
    row('Brei').focus();
    key('Delete');
    await waitFor(() => expect(names()).toEqual(['Bowl', 'Kaffee', 'Suppe', 'Brot']));
    expect(toasts.undo.at(-1)?.[0]).toBe('„Brei“ gelöscht');
    await waitFor(() => expect(document.activeElement).toBe(row('Bowl')));
    key('ArrowDown', { shiftKey: true });
    key('Delete');
    await waitFor(() => expect(names()).toEqual(['Suppe', 'Brot']));
    expect(document.querySelector('[data-marked]')).toBeNull();
  });

  it('a key that is held down deletes no further row', async () => {
    await show();
    row('Brei').focus();
    key('Delete');
    await waitFor(() => expect(document.activeElement).toBe(row('Bowl')));
    key('Delete', { repeat: true });
    key('Backspace', { repeat: true });
    await new Promise((r) => setTimeout(r, 50));
    expect(names()).toEqual(['Bowl', 'Kaffee', 'Suppe', 'Brot']);
  });

  it('deletes with a key and the menu of the meal only when the page allows it', async () => {
    await show();
    mayWrite.mockResolvedValue(false);
    row('Brei').focus();
    key('Delete');
    await waitFor(() => expect(mayWrite).toHaveBeenCalledTimes(1));
    fireEvent.keyDown(screen.getByRole('button', { name: 'Aktionen für Mittagessen' }), { key: 'Enter' });
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Mahlzeit löschen' }));
    await waitFor(() => expect(mayWrite).toHaveBeenCalledTimes(2));
    expect(names()).toHaveLength(5);
    expect(toasts.undo).toEqual([]);
  });
});

describe('the amount in place', () => {
  const field = (name: string) => screen.getByRole('textbox', { name: `Menge, ${name}` });

  it('counts in the sums while typing, writes once when left', async () => {
    await show();
    const input = field('Brei');
    act(() => input.focus());
    fireEvent.change(input, { target: { value: '300' } });
    expect(sum()).toBe('900');
    expect((await db.foodEntries.get('Brei'))?.grams).toBe(100);
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(async () => expect((await db.foodEntries.get('Brei'))?.grams).toBe(300));
    expect(document.activeElement).toBe(row('Brei'));
    await waitFor(() => expect(sum()).toBe('900'));
    expect(toasts.undo).toHaveLength(1);
  });

  it('keeps the typed amount and its sums when a sync changes the entry, and saves what it shows', async () => {
    await show();
    const input = field('Brei') as HTMLInputElement;
    act(() => input.focus());
    fireEvent.change(input, { target: { value: '300' } });
    await act(() =>
      patchRecord(db, 'foodEntries', 'Brei', { grams: 150, quantity: 150, nutrients: { ENERCC: 150 } }),
    );
    await act(() => new Promise((r) => setTimeout(r, 50)));
    expect(input.value).toBe('300');
    expect(sum()).toBe('900');
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(async () => expect((await db.foodEntries.get('Brei'))?.grams).toBe(300));
    expect(input.value).toBe('300');
  });

  it('is not written when the page refuses', async () => {
    await show();
    mayWrite.mockResolvedValue(false);
    const input = field('Brei') as HTMLInputElement;
    act(() => input.focus());
    fireEvent.change(input, { target: { value: '300' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(input.value).toBe('100'));
    expect(sum()).toBe('700');
    expect((await db.foodEntries.get('Brei'))?.grams).toBe(100);
  });

  it('Esc and nought bring the old amount back', async () => {
    await show();
    const input = field('Brei');
    act(() => input.focus());
    fireEvent.change(input, { target: { value: '300' } });
    fireEvent.keyDown(input, { key: 'Escape' });
    expect((input as HTMLInputElement).value).toBe('100');
    act(() => input.focus());
    fireEvent.change(input, { target: { value: '0' } });
    act(() => input.blur());
    expect((input as HTMLInputElement).value).toBe('100');
    expect(sum()).toBe('700');
    expect(toasts.undo).toEqual([]);
  });

  it('has no field for a quick entry', async () => {
    await put(db, 'Schnell', 1, Date.parse(`${DATE}T12:20`), { source: 'quick', grams: null });
    await show();
    expect(within(row('Schnell')).queryByRole('textbox')).toBeNull();
  });
});

describe('dragging', () => {
  const send = (type: string, y: number) =>
    act(() => void window.dispatchEvent(new MouseEvent(type, { clientX: 0, clientY: y })));
  /** Rows 40 px high from the top, in the order of the document. */
  function layout() {
    const all = () => [...document.querySelectorAll('tbody tr')];
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const i = all().indexOf(this);
      return { top: i * 40, height: 40, bottom: i * 40 + 40 } as DOMRect;
    });
    document.elementFromPoint = (_x, y) => all()[Math.floor(y / 40)] ?? null;
    return (name: string) => all().indexOf(row(name)) * 40;
  }
  function press(name: string, y: number) {
    const e = new MouseEvent('pointerdown', { clientX: 0, clientY: y, bubbles: true });
    Object.defineProperty(e, 'pointerType', { value: 'mouse' });
    act(() => void row(name).dispatchEvent(e));
  }

  it('drops a row before another one of the next meal', async () => {
    await show();
    const top = layout();
    press('Brei', top('Brei') + 5);
    send('pointermove', top('Brot') + 5);
    expect(document.querySelector(`[data-meal="${mealId(1)}"]`)?.hasAttribute('data-drop')).toBe(true);
    expect(row('Brot').getAttribute('data-insert')).toBe('before');
    send('pointerup', top('Brot') + 5);
    // The click that follows the release is no click on the row.
    fireEvent.click(row('Brot'));
    expect(onOpen).not.toHaveBeenCalled();
    await waitFor(async () => expect((await shape(db)).Mittagessen).toEqual(['Suppe', 'Brei', 'Brot']));
  });

  it('takes all marked rows into a new meal', async () => {
    await show();
    const top = layout();
    Element.prototype.scrollIntoView = () => {};
    fireEvent.click(row('Brei'), { ctrlKey: true });
    fireEvent.click(row('Brot'), { ctrlKey: true });
    press('Brot', top('Brot') + 5);
    send('pointermove', top('Brot') + 45);
    expect(screen.getByText('Neue Mahlzeit').textContent).toBe('Neue Mahlzeit Abendessen');
    send('pointerup', top('Brot') + 45);
    await waitFor(() => expect(toasts.undo.at(-1)?.[0]).toMatch(/^2 Einträge in neue Mahlzeit „/));
  });
});
