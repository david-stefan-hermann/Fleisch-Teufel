import { pinId, uuidv7 } from '@ft/shared';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KeyValueList, KeyValueRow } from '@/components/KeyValueList';
import { UserDb } from '@/db/dexie';
import {
  addShoppingEntries,
  deleteShoppingLists,
  readShoppingCounts,
  setShoppingDone,
  startNewShoppingList,
} from '@/db/shopping';
import { setPinned } from '@/db/pins';
import { saveUserPortion } from '@/db/portions';
import { deleteSport } from '@/db/sports';
import { purgeTrash, trashCount } from '@/db/trash';
import { deleteRecord, EMPTIED_NAME, restoreRecord, saveRecord } from '@/db/write';
import { lookupBarcode, userPortions } from '@/foods/foodService';
import { deletedOn, TrashPage } from '@/features/more/TrashPage';

let db: UserDb;
vi.mock('@/app/session', () => ({ useDb: () => db }));
// The page frame needs a router; the cards inside it are the real ones.
vi.mock('@/components/Page', async (importActual) => ({
  ...(await importActual<typeof import('@/components/Page')>()),
  Page: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));

const DELETED = new Date(2026, 11, 19, 10, 0).getTime();

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 19, 12, 0));
  db = new UserDb(`t-${uuidv7()}`);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  void db.delete();
});

describe('deletedOn', () => {
  it('leaves the year out in the current year and keeps it otherwise', () => {
    expect(deletedOn(DELETED, '2026-12-19')).toBe('gelöscht am 19.12.');
    expect(deletedOn(DELETED, '2027-01-03')).toBe('gelöscht am 19.12.2026');
  });
});

describe('TrashPage', () => {
  it('shows the deletion date on a line of its own that is never cut off', async () => {
    await db.meals.put({
      id: uuidv7(),
      name: 'Alter Nudelsalat',
      items: [{}],
      deleted: true,
      purgedAt: null,
      updatedAt: DELETED,
    } as never);
    render(<TrashPage />);
    const date = await screen.findByText(/^gelöscht am\s19\.12\.$/);
    expect(date.className).not.toMatch(/truncate/);
    expect(screen.getByText(/^1\sZutat$/)).toBeTruthy();
  });

  it('shows a deleted shopping list with what it holds and brings it back whole', async () => {
    const id = await startNewShoppingList(db);
    const { ids } = await addShoppingEntries(db, id, 'Milch\nEier\nBrot');
    await setShoppingDone(db, [ids[2]!], true);
    await deleteShoppingLists(db, [id]);
    render(<TrashPage />);
    // Never named: called like everywhere else.
    expect(await screen.findByText('Neue Liste')).toBeTruthy();
    expect(screen.getByText(/^2\soffen · 1\serledigt$/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Neue Liste wiederherstellen' }));
    await waitFor(() => expect(screen.getByText('Keine gelöschten Einkaufslisten')).toBeTruthy());
    expect((await db.shoppingLists.get(id))!.deleted).toBe(false);
    expect((await readShoppingCounts(db)).get(id)).toEqual({ open: 2, done: 1 });
  });
});

describe('own foods and own sports in the trash', () => {
  const food = {
    name: 'Riegel',
    brand: 'Hof',
    barcode: '4006040000001',
    unit: 'g' as const,
    nutrients: { ENERCC: 385 },
    portions: [{ label: 'Stück', grams: 45 }],
  };

  /** A deleted food with a portion of the food page and a pin, and a deleted sport. */
  async function seed() {
    const [foodId, sportId] = [uuidv7(), uuidv7()];
    await saveRecord(db, 'customFoods', { id: foodId, ...food });
    await saveUserPortion(db, foodId, { label: 'Halber', grams: 22 });
    await setPinned(db, { kind: 'food', ref: foodId, name: food.name }, true);
    await saveRecord(db, 'exerciseTypes', { id: sportId, name: 'Bouldern', met: 5.8 });
    await deleteRecord(db, 'customFoods', foodId);
    await deleteSport(db, sportId);
    return { foodId, sportId };
  }

  it('shows them with what they held and brings them back whole', async () => {
    const { foodId, sportId } = await seed();
    expect(await trashCount(db)).toBe(2);
    render(<TrashPage />);
    expect(await screen.findByText(/^385\skcal\/100\sg · Hof$/)).toBeTruthy();
    expect(await screen.findByText(/^5,8\sMET$/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Riegel wiederherstellen' }));
    await waitFor(() => expect(screen.getByText('Keine gelöschten Lebensmittel')).toBeTruthy());
    fireEvent.click(await screen.findByRole('button', { name: 'Bouldern wiederherstellen' }));
    await waitFor(() => expect(screen.getByText('Keine gelöschten Sportarten')).toBeTruthy());
    expect(await db.customFoods.get(foodId)).toMatchObject({ ...food, deleted: false });
    expect((await userPortions(db, foodId)).map((p) => p.label)).toEqual(['Halber']);
    expect((await db.pins.get(pinId('food', foodId)))!.deleted).toBe(false);
    expect(await db.exerciseTypes.get(sportId)).toMatchObject({ name: 'Bouldern', met: 5.8, deleted: false });
  });

  it('"Endgültig löschen" empties them, with the portions; no undo brings an empty one back', async () => {
    const { foodId, sportId } = await seed();
    await db.outbox.clear();
    expect(await purgeTrash(db)).toBe(2);
    expect(await trashCount(db)).toBe(0);
    expect(await purgeTrash(db)).toBe(0);
    expect(await db.customFoods.get(foodId)).toMatchObject({
      name: EMPTIED_NAME,
      brand: null,
      barcode: null,
      nutrients: {},
      portions: [],
      deleted: true,
    });
    expect(await db.exerciseTypes.get(sportId)).toMatchObject({ name: EMPTIED_NAME, deleted: true });
    expect(await userPortions(db, foodId)).toEqual([]);
    expect(await db.outbox.count()).toBe(3);
    expect(await restoreRecord(db, 'customFoods', foodId)).toBe(false);
    expect(await restoreRecord(db, 'exerciseTypes', sportId)).toBe(false);
    expect((await db.customFoods.get(foodId))!.deleted).toBe(true);
    expect((await db.exerciseTypes.get(sportId))!.deleted).toBe(true);
  });

  it('a new food made in place of a deleted one keeps the scan of its barcode when the old one comes back', async () => {
    const { foodId } = await seed();
    vi.setSystemTime(Date.now() + 1000);
    const again = uuidv7();
    await saveRecord(db, 'customFoods', { id: again, ...food });
    expect(await restoreRecord(db, 'customFoods', foodId)).toBe(true);
    expect(await db.customFoods.filter((f) => !f.deleted).count()).toBe(2);
    expect(await lookupBarcode(db, food.barcode)).toMatchObject({ status: 'found', food: { id: again } });
  });
});

describe('KeyValueRow', () => {
  it('keeps the key whole and lets a long value wrap', () => {
    render(
      <KeyValueList>
        <KeyValueRow label="E-Mail" value="routes-1797664293149-6pw2gi72ati@example.com" />
      </KeyValueList>,
    );
    const key = screen.getByText('E-Mail');
    expect(key.className).toMatch(/\bshrink-0\b/);
    expect(key.className).not.toMatch(/\bmin-w-0\b/);
    const value = screen.getByText(/@example\.com/);
    expect(value.className).toMatch(/\bwrap-anywhere\b/);
    expect(value.className).toMatch(/\bmin-w-0\b/);
  });
});
