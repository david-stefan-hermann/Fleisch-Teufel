/** What was on a list before: opened again, back into its group, suggested while typing, never there twice by accident. */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { uuidv7 } from '@ft/shared';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserDb } from '@/db/dexie';
import { addDraftPhotos, readDraftPhotos } from '@/db/draftPhotos';
import {
  addShoppingEntries,
  createShoppingGroup,
  deleteDoneShoppingEntries,
  deleteShoppingEntries,
  dissolveShoppingGroup,
  hideDoneShoppingEntries,
  moveShoppingRows,
  readShoppingDraft,
  readShoppingList,
  renameShoppingList,
  sendShoppingDraft,
  setShoppingDone,
  shoppingDraftPhotosKey,
  startNewShoppingList,
} from '@/db/shopping';
import { runUndo } from '@/db/undo';
import { ShoppingListPage } from '@/features/shopping/ShoppingListPage';
import { SHOPPING_CLOSED, setGroupExpanded } from '@/lib/expandedGroups';
import { lastUndo, takeBack } from './shoppingUndo';

let db: UserDb;
let listId: string;
vi.mock('@/app/session', () => ({
  useDb: () => db,
  useSession: () => ({ db, sync: { refresh: vi.fn() } }),
}));
/** How many parts of the page listen for the focus of its field right now. */
const typing = vi.hoisted(() => ({ listeners: 0 }));
vi.mock('@/lib/keyboard', async (orig) => {
  const real = await orig<typeof import('@/lib/keyboard')>();
  return {
    ...real,
    subscribeTyping: (listener: () => void) => {
      const stop = real.subscribeTyping(listener);
      typing.listeners++;
      return () => {
        typing.listeners--;
        stop();
      };
    },
  };
});
vi.mock('@/components/SyncIndicator', () => ({ useSyncState: () => ({ status: 'idle' }) }));
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children?: ReactNode }) => <a href="#">{children}</a>,
  useNavigate: () => vi.fn(),
  useParams: () => ({ listId }),
  useRouter: () => ({ navigate: vi.fn(), history: { location: { state: {} }, go: vi.fn() } }),
  useBlocker: () => {},
}));

const jpeg = () => new Blob([new Uint8Array([0xff, 0xd8, 0xff, 1])], { type: 'image/jpeg' });
const add = async (text: string) => (await addShoppingEntries(db, listId, text)).ids;
const tick = (...ids: string[]) => setShoppingDone(db, ids, true);
/** `['Milch', 'Kühlregal: ✓ Quark', 'Erledigt: Brot']` */
async function shown(): Promise<string[]> {
  const { view } = (await readShoppingList(db, listId))!;
  const mark = (e: { doneAt: number | null; item: { text: string } }) =>
    `${e.doneAt === null ? '' : '✓ '}${e.item.text}`;
  return [
    ...view.ungrouped.map(mark),
    ...view.groups.map((g) => `${g.group.name}: ${g.entries.map(mark).join(', ')}`),
    ...(view.hidden.length ? [`Erledigt: ${view.hidden.map((e) => e.item.text).join(', ')}`] : []),
  ];
}

beforeEach(async () => {
  localStorage.clear();
  db = new UserDb(`again-${uuidv7()}`);
  listId = await startNewShoppingList(db);
  await renameShoppingList(db, listId, 'Markt');
});
afterEach(cleanup);

describe('sending what is ticked on the list', () => {
  it('opens it again in its place, group and photos with it, as typed now; one undo for all', async () => {
    const [milk, bread] = (await add('Milch\nBrot')) as [string, string];
    await createShoppingGroup(db, listId, 'Kühlregal', [milk]);
    await addDraftPhotos(db, shoppingDraftPhotosKey(listId), [jpeg()]);
    await sendShoppingDraft(db, listId, 'Eier');
    await tick(milk, bread);
    await hideDoneShoppingEntries(db, listId);
    expect(await shown()).toEqual(['Eier', 'Erledigt: Brot, Milch']);

    await addDraftPhotos(db, shoppingDraftPhotosKey(listId), [jpeg(), jpeg()]);
    const before = (await db.shoppingItems.get(milk))!.updatedAt;
    const sent = await sendShoppingDraft(db, listId, 'MILCH\nKäse\nmilch');
    expect(await shown()).toEqual(['Eier', 'Käse', 'Kühlregal: MILCH, milch', 'Erledigt: Brot']);
    expect(sent.ids[0]).toBe(milk);
    expect(sent.ids).toHaveLength(3);
    // The entry itself is written, or a deletion on another device would swallow what was typed.
    expect((await db.shoppingItems.get(milk))!.updatedAt).toBeGreaterThan(before);
    expect(await db.shoppingPhotos.where('itemId').equals(milk).count()).toBe(2);
    await runUndo(db, sent.undo);
    expect(await shown()).toEqual(['Eier', 'Erledigt: Brot, Milch']);
  });

  it('writes the entry also when it is spelled the same', async () => {
    const [milk] = (await add('Milch')) as [string];
    await tick(milk);
    await db.outbox.clear();
    await sendShoppingDraft(db, listId, 'Milch');
    expect(await db.outbox.where('table').equals('shoppingItems').count()).toBe(1);
    expect(await shown()).toEqual(['Milch']);
  });
});

describe('a known entry', () => {
  it('goes into the group it had last, several lines into several; dragging elsewhere is learned', async () => {
    const [milk, soap, bread] = (await add('Milch\nSeife\nBrot')) as [string, string, string];
    await createShoppingGroup(db, listId, 'Kühlregal', [milk]);
    const { id: drugs } = await createShoppingGroup(db, listId, 'Drogerie', [soap]);
    await tick(milk, soap, bread);
    await deleteDoneShoppingEntries(db, listId);
    const again = await add('Milch\nseife\nBrot\nneu');
    expect(await shown()).toEqual(['Brot', 'neu', 'Kühlregal: Milch', 'Drogerie: seife']);

    // Out of the group: also "none" is learned, although all are deleted in one go later.
    await moveShoppingRows(db, listId, [again[0]!, again[2]!, again[3]!], [again[0]!]);
    expect((await shown())[0]).toBe('Milch');
    await deleteShoppingEntries(db, again);
    await add('Milch');
    expect(await shown()).toEqual(['Milch']);

    await dissolveShoppingGroup(db, drugs!);
    await add('Seife');
    expect(await shown()).toEqual(['Milch', 'Seife']);
  });
});

const field = () => screen.getByRole<HTMLTextAreaElement>('textbox');
const type = (text: string) => fireEvent.change(field(), { target: { value: text } });
const send = () => fireEvent.click(screen.getByRole('button', { name: 'Eintrag anlegen' }));
const chips = () => {
  const row = screen.queryByRole('group', { name: 'Vorschläge' });
  return row
    ? within(row)
        .getAllByRole('button')
        .map((b) => b.textContent)
    : [];
};
const hasRow = () => document.querySelector('[data-suggestions]') !== null;
const open = async () => {
  render(<ShoppingListPage />);
  await screen.findByRole('textbox');
  // The page hears of the focus from an effect on, which may not have run when the field first shows. What was ever
  // ticked is read before the page draws anything: from here on `hasRow` right after a focus is a real answer.
  await waitFor(() => expect(typing.listeners).toBeGreaterThan(0));
};

describe('the field', () => {
  it('shows the open entry of the same text; the line stays, only sending again adds it', async () => {
    const { id } = await createShoppingGroup(db, listId, 'Backwaren', await add('Brot'));
    setGroupExpanded(id!, true, SHOPPING_CLOSED);
    await add('Milch');
    await addDraftPhotos(db, shoppingDraftPhotosKey(listId), [jpeg()]);
    await open();
    type('brot\nKäse');
    await waitFor(() =>
      expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Eintrag anlegen' }).disabled).toBe(false),
    );
    act(() => field().focus());
    send();
    await waitFor(async () => expect(await shown()).toEqual(['Milch', 'Käse', 'Backwaren: Brot']));
    expect(field().value).toBe('brot');
    expect(document.activeElement).toBe(field());
    expect((await readShoppingDraft(db, listId))?.text).toBe('brot');
    expect(await readDraftPhotos(db, shoppingDraftPhotosKey(listId))).toHaveLength(1);
    // Its group was closed: it opens, and the row is marked.
    await waitFor(() =>
      expect(document.querySelector(`[data-entry] button[aria-label="„Brot“ ändern"]`)).not.toBeNull(),
    );
    expect(lastUndo(db, listId)).toBe('„Käse“ hinzugefügt');
    await new Promise((r) => setTimeout(r, 550));
    send();
    await waitFor(async () => expect(await shown()).toEqual(['Milch', 'Käse', 'Backwaren: Brot, brot']));
    expect(field().value).toBe('');
    await waitFor(() => expect(document.activeElement).not.toBe(field()));
    await takeBack(db, listId, '„brot“ hinzugefügt');
    await waitFor(async () => expect(await shown()).toEqual(['Milch', 'Käse', 'Backwaren: Brot']));
  });

  it('takes a double tap for one: it only shows the entry', async () => {
    await add('Milch');
    await open();
    type('milch');
    send();
    send();
    await new Promise((r) => setTimeout(r, 200));
    expect(field().value).toBe('milch');
    expect(await shown()).toEqual(['Milch']);
  });

  it('suggests for the line of the cursor and goes on to the next', async () => {
    const ids = await add('Milch\nMandeln\nButter\nMüsli\nMlich');
    await tick(...ids.slice(0, 4));
    await deleteShoppingEntries(db, ids);
    await add('Mandeln');
    await open();
    expect(hasRow()).toBe(false);
    act(() => field().focus());
    // The row is there at once, before anything is read.
    expect(hasRow()).toBe(true);
    await waitFor(() => expect(chips()).toHaveLength(3));
    type('m');
    expect(chips()).toEqual(['Müsli', 'Milch']);
    type('mxy');
    expect(chips()).toEqual([]);
    expect(hasRow()).toBe(true);
    type('Bu\nKäse\nmi');
    fireEvent.click(screen.getByRole('button', { name: 'Milch' }));
    expect(field().value).toBe('Bu\nKäse\nMilch\n');
    expect(field().selectionStart).toBe(field().value.length);
    expect(chips()).toEqual(['Müsli', 'Butter']);
    expect(document.activeElement).toBe(field());
    // Back in the first line.
    act(() => {
      field().setSelectionRange(1, 1);
      fireEvent.select(field());
    });
    expect(chips()).toEqual(['Butter']);
    fireEvent.click(screen.getByRole('button', { name: 'Butter' }));
    expect(field().value).toBe('Butter\nKäse\nMilch\n');
    expect(field().selectionStart).toBe('Butter\nKäse'.length);
    send();
    await waitFor(async () => expect(await shown()).toEqual(['Mandeln', 'Butter', 'Käse', 'Milch']));
    expect(hasRow()).toBe(false);
  });

  it('has no row before anything was ever ticked, and none while something is changed', async () => {
    const [milk] = await add('Milch\nBrot');
    await open();
    act(() => field().focus());
    expect(document.activeElement).toBe(field());
    expect(hasRow()).toBe(false);
    cleanup();
    await tick(milk!);
    await open();
    act(() => field().focus());
    expect(hasRow()).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: '„Brot“ ändern' }));
    expect(hasRow()).toBe(false);
  });
});
