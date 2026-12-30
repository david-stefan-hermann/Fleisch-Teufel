import type { Meal, MealItem } from '@ft/shared';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserDb } from '@/db/dexie';
import { mealDrafts, readMealDraft } from '@/db/mealDraft';
import { headItem, untilHeadItem } from './headMenu';

// The view reads the session, goals and the router through hooks; the test hands them in and
// captures which toasts were shown or dismissed.
const undo = vi.fn((_message: unknown, _onUndo: () => void) => `toast-${undo.mock.calls.length}`);
const dismiss = vi.fn();
const copied = vi.fn();

// A real device database: the view reads the pins (header pin, ingredient swipe) from it.
const testDb = new UserDb(`meal-log-view-${Math.random().toString(36).slice(2)}`);
vi.mock('@/app/session', () => ({ useDb: () => testDb }));
vi.mock('@/hooks/data', async () => {
  const { targetsForDate } = await import('@ft/shared');
  return { useDayTargets: (date: string) => targetsForDate([], date), useToday: () => '2026-12-19' };
});
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children: ReactNode }) => <a href="/">{children}</a>,
  useNavigate: () => vi.fn(),
  useRouter: () => ({ history: { back: vi.fn(), length: 1 } }),
}));
vi.mock('@/components/DayNote', () => ({ DayNote: () => null }));
vi.mock('@/lib/notify', () => ({
  notify: Object.assign(vi.fn(), {
    success: vi.fn(),
    error: vi.fn(),
    undo: (message: unknown, onUndo: () => void) => undo(message, onUndo),
    dismiss: (id?: string | number) => dismiss(id),
  }),
  notifyCopied: (name: string) => copied(name),
}));

const { MealAddView } = await import('@/features/meals/MealAddView');

function item(name: string, grams: number, kcal: number): MealItem {
  return {
    foodId: null,
    name,
    brand: null,
    quantity: grams / 100,
    portionLabel: '100 g',
    portionGrams: 100,
    grams,
    nutrients: { kcal },
    per100: null,
  } as unknown as MealItem;
}

const meal = {
  id: 'm1',
  updatedAt: 1,
  deleted: false,
  name: 'Nudeln mit Soße',
  items: [item('Nudeln', 200, 300), item('Soße', 100, 100)],
  photoId: null,
  cookedGrams: null,
} as unknown as Meal;

function view() {
  return render(
    <MealAddView meal={meal} date="2026-12-19" mealIndex={1} into={{ kind: 'meal', mealId: 'm2' }} />,
  );
}

beforeEach(async () => {
  await testDb.meals.put({ ...meal, id: 'm2', name: 'Auflauf', items: [] });
  await mealDrafts.clear(testDb, 'm2');
  undo.mockClear();
  dismiss.mockClear();
});
afterEach(cleanup);

describe('MealAddView', () => {
  it('computes typed grams against the kept ingredients only', async () => {
    view();
    fireEvent.click(screen.getByRole('button', { name: '„Soße“ weglassen' }));
    const field = screen.getByLabelText('Gegessen gesamt');
    // Without the sauce the meal weighs 200 g.
    expect((field as HTMLInputElement).value).toBe('200');
    fireEvent.change(field, { target: { value: '100' } });
    fireEvent.blur(field);
    fireEvent.click(screen.getByRole('button', { name: 'Hinzufügen' }));
    await waitFor(async () => expect(await readMealDraft(testDb, 'm2')).not.toBeNull());
    const added = (await readMealDraft(testDb, 'm2'))!.items;
    // 100 g of the 200 g kept: half of the pasta, not a third.
    expect(added.map((i) => [i.name, i.grams])).toEqual([['Nudeln', 100]]);
  });

  it('pins the meal in the header; an ingredient row copies the amount the view would add', async () => {
    view();
    fireEvent.click(await headItem('Anpinnen'));
    // The toast follows the write and the pressed state the live query: neither is there the moment the
    // pin can be read from the table (under load that gap flaked this test), so each is waited for.
    await waitFor(() => expect(undo.mock.calls.map((c) => c[0])).toContain('„Nudeln mit Soße“ angepinnt'));
    expect((await testDb.pins.get('p:meal:m1'))?.deleted).toBe(false);
    await untilHeadItem('Lösen');
    // Half the amount: the copy takes the scaled ingredient.
    const field = screen.getByLabelText('Gegessen gesamt');
    fireEvent.change(field, { target: { value: '150' } });
    fireEvent.blur(field);
    fireEvent.click(screen.getByRole('button', { name: '„Nudeln“ kopieren' }));
    await waitFor(() => expect(copied).toHaveBeenCalledWith('Nudeln'));
    const clip = (await testDb.kv.get('clipboard'))?.value as { items: MealItem[] };
    expect(clip.items[0]).toMatchObject({ name: 'Nudeln', grams: 100 });
  });

  it('dismisses the undo toast of a left-out ingredient when the view goes', () => {
    const { unmount } = view();
    fireEvent.click(screen.getByRole('button', { name: '„Soße“ weglassen' }));
    expect(undo).toHaveBeenCalledTimes(1);
    const id = undo.mock.results[0]!.value;
    unmount();
    expect(dismiss).toHaveBeenCalledWith(id);
  });

  it('the last ingredient can go: adding waits, "Wiederherstellen" brings every one back', async () => {
    view();
    for (const name of ['Nudeln', 'Soße'])
      fireEvent.click(screen.getByRole('button', { name: `„${name}“ weglassen` }));
    const add = screen.getByRole<HTMLButtonElement>('button', { name: 'Hinzufügen' });
    expect(add.disabled).toBe(true);
    fireEvent.click(await headItem('Wiederherstellen'));
    await waitFor(() => expect(add.disabled).toBe(false));
    expect(screen.getAllByRole('button', { name: /“ weglassen$/ })).toHaveLength(2);
  });
});
