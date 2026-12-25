import { uuidv7 } from '@ft/shared';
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
