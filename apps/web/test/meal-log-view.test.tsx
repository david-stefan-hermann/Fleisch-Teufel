import type { Meal, MealItem } from '@ft/shared';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserDb } from '@/db/dexie';
import { headItem, headItems } from './headMenu';

// The view reads the session, goals and the router through hooks; the test hands them in and
// captures what would be logged and which toasts were shown or dismissed.
const logItems = vi.fn(async () => ['e1']);
const undo = vi.fn((_message: unknown, _onUndo: () => void) => `toast-${undo.mock.calls.length}`);
const dismiss = vi.fn();
const copied = vi.fn();

// A real device database: the view reads the pins (header pin, ingredient swipe) from it.
const testDb = new UserDb(`meal-log-view-${Math.random().toString(36).slice(2)}`);
vi.mock('@/app/session', () => ({ useDb: () => testDb }));
vi.mock('@/hooks/data', () => ({ useGoals: () => [], useToday: () => '2026-12-19' }));
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children: ReactNode }) => <a href="/">{children}</a>,
  useNavigate: () => vi.fn(),
  useRouter: () => ({ history: { back: vi.fn(), length: 1 } }),
}));
vi.mock('@/lib/logFlow', () => ({
  useReturnToDiary: () => vi.fn(async () => {}),
  useMealPickInUrl: () => vi.fn(),
  prepareFlowTarget: vi.fn(async () => ({ date: '2026-12-19', meal: 1, diaryMealId: null })),
}));
vi.mock('@/components/DayNote', () => ({ DayNote: () => null }));
// The target picker is held by `log-target-twin`; here the head's ⋯ alone.
vi.mock('@/components/HeaderMealPicker', () => ({ HeaderMealPicker: () => null }));
vi.mock('@/features/meals/logMeal', () => ({ logItems: (...args: unknown[]) => logItems(...(args as [])) }));
vi.mock('@/lib/notify', () => ({
  notify: Object.assign(vi.fn(), {
    success: vi.fn(),
    error: vi.fn(),
    undo: (message: unknown, onUndo: () => void) => undo(message, onUndo),
    dismiss: (id?: string | number) => dismiss(id),
  }),
  notifyCopied: (name: string) => copied(name),
}));

const { MealLogView } = await import('@/features/meals/MealLogView');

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
  return render(<MealLogView meal={meal} date="2026-12-19" mealIndex={1} />);
}

beforeEach(() => {
  logItems.mockClear();
  undo.mockClear();
  dismiss.mockClear();
});
afterEach(cleanup);

describe('MealLogView', () => {
  it('computes typed grams against the kept ingredients only', async () => {
    view();
    fireEvent.click(screen.getByRole('button', { name: '„Soße“ weglassen' }));
    const field = screen.getByLabelText('Gegessen gesamt');
    // Without the sauce the meal weighs 200 g.
    expect((field as HTMLInputElement).value).toBe('200');
    fireEvent.change(field, { target: { value: '100' } });
    fireEvent.blur(field);
    fireEvent.click(screen.getByRole('button', { name: 'Eintragen' }));
    await vi.waitFor(() => expect(logItems).toHaveBeenCalled());
    const [, items, , options] = logItems.mock.calls[0] as unknown as [
      unknown,
      MealItem[],
      unknown,
      { factor: number },
    ];
    expect(items.map((i) => i.name)).toEqual(['Nudeln']);
    // 100 g of the 200 g kept: half of the pasta, not a third.
    expect(options.factor).toBe(0.5);
  });

  it('pins the meal in the header; an ingredient row copies the amount the view would log', async () => {
    view();
    fireEvent.click(await headItem('Anpinnen'));
    // The toast follows the write and the pressed state the live query: neither is there the moment the
    // pin can be read from the table (under load that gap flaked this test), so each is waited for.
    await vi.waitFor(() => expect(undo.mock.calls.map((c) => c[0])).toContain('„Nudeln mit Soße“ angepinnt'));
    expect((await testDb.pins.get('p:meal:m1'))?.deleted).toBe(false);
    await vi.waitFor(async () => expect((await headItems()).map((i) => i.text)).toContain('Lösen'));
    // Half the amount: the copy takes the scaled ingredient.
    const field = screen.getByLabelText('Gegessen gesamt');
    fireEvent.change(field, { target: { value: '150' } });
    fireEvent.blur(field);
    fireEvent.click(screen.getByRole('button', { name: '„Nudeln“ kopieren' }));
    await vi.waitFor(() => expect(copied).toHaveBeenCalledWith('Nudeln'));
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
});
