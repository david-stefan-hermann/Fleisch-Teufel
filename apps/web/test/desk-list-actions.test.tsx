/** The lists of meals and foods on a computer: many at once, pasting right after copying, a deletion from elsewhere. */
import { cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { uuidv7, type Meal } from '@ft/shared';
import { liveQuery } from 'dexie';
import { toast } from 'sonner';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HeadMenu } from '@/components/HeadMenu';
import { NameDialog } from '@/components/NameDialog';
import { readClipboard, whileCopying } from '@/db/clipboard';
import { UserDb } from '@/db/dexie';
import { draftFromMeal, readMealDraft, writeMealDraft } from '@/db/mealDraft';
import { deleteRecord, restoreRecords, saveRecord } from '@/db/write';
import { copyMeals, deleteMeals } from '@/features/desktop/meals/actions';
import { useLeaveDeleted } from '@/features/desktop/shared/useLeaveDeleted';
import { readListPaste } from '@/features/more/useListPaste';

let db: UserDb;
vi.mock('@/app/session', () => ({ useDb: () => db }));
vi.mock('sonner', () => ({
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), getToasts: () => [] }),
}));

const store = (name: string): Promise<Meal> =>
  saveRecord(db, 'meals', {
    id: uuidv7(),
    name,
    items: [
      {
        ...{ foodId: null, source: 'quick', name: 'Reis', brand: null, grams: 100, quantity: 100 },
        ...{ portionLabel: 'g', portionGrams: 1, per100: { ENERCC: 100 }, nutrients: { ENERCC: 100 } },
      },
    ],
    photoId: null,
    cookedGrams: null,
  });

beforeEach(() => {
  db = new UserDb(`desk-list-${uuidv7()}`);
  vi.mocked(toast).mockClear();
});
afterEach(cleanup);

describe('many meals at once', () => {
  it('come back in one transaction', async () => {
    const meals = await Promise.all(Array.from({ length: 30 }, (_, i) => store(`Meal ${i}`)));
    await deleteMeals(db, meals);
    expect(await db.meals.filter((m) => m.deleted).count()).toBe(30);
    // As a page watches it: never only some of them.
    const seen: number[] = [];
    const watch = liveQuery(() => db.meals.filter((m) => !m.deleted).count()).subscribe((n) => seen.push(n));
    await waitFor(() => expect(seen).toEqual([0]));
    const undo = vi.mocked(toast).mock.lastCall![1]!.action as { onClick: (e: unknown) => void };
    undo.onClick({});
    await waitFor(() => expect(seen.at(-1)).toBe(30));
    watch.unsubscribe();
    expect(seen).toEqual([0, 30]);
  });

  it('counts what came back and queues it for the sync', async () => {
    const meal = await store('Bowl');
    await deleteRecord(db, 'meals', meal.id);
    const { updatedAt } = (await db.meals.get(meal.id))!;
    expect(await restoreRecords(db, 'meals', [meal.id, 'unknown'])).toBe(1);
    const now = (await db.meals.get(meal.id))!;
    expect(now.deleted).toBe(false);
    expect(now.updatedAt).toBeGreaterThan(updatedAt);
    expect((await db.outbox.get(`meals:${meal.id}`))?.updatedAt).toBe(now.updatedAt);
  });
});

describe('pasting right after copying', () => {
  it('takes what is being copied, not what was there before', async () => {
    const [before, now] = [await store('Bowl'), await store('Curry')];
    await copyMeals(db, [before]);
    const open = vi.fn();
    const copying = copyMeals(db, [now]);
    const paste = await readListPaste(db, 'meals', open);
    await paste!();
    const { params } = open.mock.lastCall![0] as { params: { mealId: string } };
    expect((await readMealDraft(db, params.mealId))!.name).toBe('Curry');
    await copying;
    expect((await readClipboard(db))?.name).toBe('Curry');
  });

  it('waits for the copy when there was nothing, and takes nothing that does not fit', async () => {
    const meal = await store('Bowl');
    const slow = whileCopying(new Promise((r) => setTimeout(r, 20)).then(() => copyMeals(db, [meal])));
    expect(await readListPaste(db, 'meals', vi.fn())).not.toBeNull();
    await slow;
    expect(await readListPaste(db, 'foods', vi.fn())).toBeNull();
  });
});

describe('a record deleted while its editor stands beside the list', () => {
  const deleted = async (meal: Meal) => ({ ...meal, deleted: true, updatedAt: meal.updatedAt + 1 });
  const stand = (meal: Meal) => {
    const close = vi.fn(async () => {});
    renderHook(() => useLeaveDeleted('meals', meal.id, close));
    return close;
  };

  it('is said when another device did it over unsaved changes', async () => {
    const meal = await store('Bowl');
    await db.outbox.clear();
    await writeMealDraft(db, { ...draftFromMeal(meal), name: 'Bowl neu' });
    const close = stand(meal);
    await db.meals.put(await deleted(meal));
    await waitFor(() => expect(close).toHaveBeenCalled());
    expect(vi.mocked(toast).mock.calls.map((c) => c[0])).toEqual([
      '„Bowl“ wurde auf einem anderen Gerät gelöscht',
    ]);
  });

  it('is not said without changes, nor for a deletion here', async () => {
    const [clean, own] = [await store('Bowl'), await store('Curry')];
    await db.outbox.clear();
    const first = stand(clean);
    await db.meals.put(await deleted(clean));
    await waitFor(() => expect(first).toHaveBeenCalled());
    await writeMealDraft(db, draftFromMeal(own));
    const second = stand(own);
    await deleteRecord(db, 'meals', own.id);
    await waitFor(() => expect(second).toHaveBeenCalled());
    expect(toast).not.toHaveBeenCalled();
  });
});

describe('Enter held down', () => {
  it('confirms no name', async () => {
    const onConfirm = vi.fn();
    render(
      <NameDialog
        open
        onOpenChange={() => {}}
        title="Meal speichern"
        confirmLabel="Meal speichern"
        defaultName="Bowl"
        onConfirm={onConfirm}
      />,
    );
    const field = screen.getByRole('textbox');
    fireEvent.keyDown(field, { key: 'Enter', repeat: true });
    expect(onConfirm).not.toHaveBeenCalled();
    fireEvent.keyDown(field, { key: 'Enter' });
    await waitFor(() => expect(onConfirm).toHaveBeenCalledTimes(1));
  });

  it('opens no menu', () => {
    render(<HeadMenu label="Aktionen" items={[{ kind: 'copy', label: 'Kopieren', onSelect: () => {} }]} />);
    const button = screen.getByRole('button', { name: 'Aktionen' });
    fireEvent.keyDown(button, { key: 'Enter', repeat: true });
    fireEvent.keyDown(button, { key: ' ', repeat: true });
    expect(screen.queryByRole('menu')).toBeNull();
    fireEvent.keyDown(button, { key: 'Enter' });
    expect(screen.getByRole('menu')).toBeDefined();
  });
});
