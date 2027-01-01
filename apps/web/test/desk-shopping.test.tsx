/** The desktop's shopping lists: the order a drag leaves behind, and "Auf die Einkaufsliste" of the week plan. */
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import { buildShoppingList, shoppingGroupKey, uuidv7, type ShoppingListView } from '@ft/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserDb } from '@/db/dexie';
import { isCopying, readClipboardSettled, whileCopying } from '@/db/clipboard';
import { addPlanned } from '@/db/plan';
import {
  addShoppingEntries,
  createShoppingGroup,
  deleteShoppingLists,
  readShoppingDraft,
  readShoppingField,
  readShoppingList,
  readShoppingLists,
  renameShoppingList,
  sendShoppingDraft,
  startNewShoppingList,
} from '@/db/shopping';
import { PlanShoppingDialog } from '@/features/desktop/shopping/PlanShoppingDialog';
import { listAsText, orderAfterGroup, orderAfterRows } from '@/features/desktop/shopping/shopOrder';
import { useEntryField } from '@/features/shopping/useEntryField';
import { today } from '@/lib/day';
import { toast } from 'sonner';

let db: UserDb;
vi.mock('@/app/session', () => ({ useDb: () => db }));
vi.mock('sonner', () => ({
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), getToasts: () => [] }),
}));

const TODAY = today();
let listId: string;
beforeEach(async () => {
  db = new UserDb(`desk-shop-${uuidv7()}`);
  listId = await startNewShoppingList(db);
  await renameShoppingList(db, listId, 'Samstag');
});
afterEach(cleanup);

const view = async (id = listId): Promise<ShoppingListView> =>
  (await readShoppingList(db, id))?.view ??
  buildShoppingList(id, { groups: [], items: [], checks: [], photos: [] });
const id = (v: ShoppingListView, text: string) =>
  [...v.ungrouped, ...v.groups.flatMap((g) => g.entries)].find((e) => e.item.text === text)!.item.id;

describe('the field of a list', () => {
  it('sends what is entered while the first is still being written, one entry each', async () => {
    const start = await readShoppingField(db, listId);
    const empty = await view();
    const composer = { current: null };
    const { result } = renderHook(() => useEntryField({ composer, listId, start, view: empty }));
    const sends: Promise<void>[] = [];
    await act(async () => {
      for (const text of ['Milch', 'Brot', 'Eier']) {
        result.current.onDraft(text);
        sends.push(result.current.send());
        // A second tap of the same Enter sends nothing twice.
        sends.push(result.current.send());
      }
      await Promise.all(sends);
    });
    await waitFor(async () =>
      expect((await view()).ungrouped.map((e) => e.item.text).sort()).toEqual(['Brot', 'Eier', 'Milch']),
    );
    expect(result.current.draft).toBe('');
    expect((await readShoppingDraft(db, listId))?.text ?? '').toBe('');
  });
});

describe('a copy and the paste right after it', () => {
  it('waits for the copy that is still reading', async () => {
    const put = (name: string) =>
      db.kv.put({ key: 'clipboard', value: { kind: 'entry', name, copiedAt: Date.now() } });
    await put('alt');
    const copy = whileCopying(new Promise((done) => setTimeout(done, 20)).then(() => put('neu')));
    expect(isCopying()).toBe(true);
    expect((await readClipboardSettled(db))?.name).toBe('neu');
    await copy;
    expect(isCopying()).toBe(false);
  });
});

describe('the order after a drag', () => {
  async function seeded() {
    await sendShoppingDraft(db, listId, 'Brot\nMilch\nEier\nQuark');
    let v = await view();
    await createShoppingGroup(db, listId, 'Kühl', [id(v, 'Milch'), id(v, 'Quark')]);
    v = await view();
    return { v, group: v.groups[0]!.group.id };
  }

  it('puts an entry before another one of a group', async () => {
    const { v, group } = await seeded();
    const next = orderAfterRows(v, [id(v, 'Brot')], { groupId: group, before: id(v, 'Quark') });
    expect(next?.order).toEqual([
      id(v, 'Eier'),
      shoppingGroupKey(group),
      id(v, 'Milch'),
      id(v, 'Brot'),
      id(v, 'Quark'),
    ]);
  });

  it('writes nothing when nothing moves', async () => {
    const { v, group } = await seeded();
    expect(orderAfterRows(v, [id(v, 'Quark')], { groupId: group, before: null })).toBeNull();
    expect(orderAfterRows(v, [id(v, 'Brot')], { groupId: null, before: id(v, 'Brot') })).toBeNull();
  });

  it('takes several entries out of a group to the end of those without one', async () => {
    const { v } = await seeded();
    const next = orderAfterRows(v, [id(v, 'Quark'), id(v, 'Milch')], { groupId: null, before: null });
    expect(next?.moved).toEqual([id(v, 'Milch'), id(v, 'Quark')]);
    expect(next?.order.slice(0, 4)).toEqual([id(v, 'Brot'), id(v, 'Eier'), id(v, 'Milch'), id(v, 'Quark')]);
  });

  it('moves a group before and behind another one', async () => {
    const { v, group } = await seeded();
    await createShoppingGroup(db, listId, 'Back', [id(v, 'Brot')]);
    const now = await view();
    const back = now.groups[1]!.group.id;
    expect(orderAfterGroup(now, back, group, false)?.order.indexOf(shoppingGroupKey(back))).toBe(1);
    expect(orderAfterGroup(now, back, group, true)).toBeNull();
  });

  it('writes the open entries as text, those without a group first', async () => {
    const { v } = await seeded();
    expect(listAsText(v)).toBe('Brot\nEier\n\nKühl\nMilch\nQuark');
  });
});

describe('Auf die Einkaufsliste', () => {
  const item = (name: string, grams: number) => ({
    ...{ foodId: null, source: 'quick' as const, name, brand: null, grams, quantity: grams },
    ...{ portionLabel: null, portionGrams: null, per100: null, nutrients: {} },
  });
  const plan = (name: string, items: ReturnType<typeof item>[]) =>
    addPlanned(db, [{ date: TODAY, slot: 1, mealName: null, mealId: null, name, items, portions: 1 }], {
      today: TODAY,
    });
  const onClose = vi.fn();
  const open = () => render(<PlanShoppingDialog days={[TODAY]} open onOpenChange={onClose} />);
  const box = (name: RegExp) => screen.findByRole('checkbox', { name });
  const press = (name: RegExp) => fireEvent.click(screen.getByRole('button', { name }));
  const texts = async (list: string) => {
    const v = await view(list);
    return [...v.ungrouped, ...v.groups.flatMap((g) => g.entries)].map((e) => e.item.text).sort();
  };

  beforeEach(() => onClose.mockClear());

  it('leaves what the list has unchosen and adds the rest', async () => {
    await plan('Suppe', [item('Linsen', 200), item('Brühe', 500)]);
    await addShoppingEntries(db, listId, 'Linsen');
    open();
    expect((await box(/Linsen/)).getAttribute('aria-checked')).toBe('false');
    expect(screen.getByText('schon auf der Liste')).toBeTruthy();
    expect((await box(/Brühe/)).getAttribute('aria-checked')).toBe('true');
    await act(async () => press(/^1 Zutat hinzufügen/));
    await waitFor(() => expect(onClose).toHaveBeenCalledWith(false));
    expect(await texts(listId)).toEqual(['500 g Brühe', 'Linsen']);
  });

  it('says so when the list is deleted meanwhile, and takes no other one', async () => {
    await plan('Suppe', [item('Brühe', 500)]);
    await addShoppingEntries(db, listId, 'Seife');
    const other = await startNewShoppingList(db);
    await renameShoppingList(db, other, 'Rest');
    open();
    await box(/Brühe/);
    await screen.findByText('Samstag');
    await act(async () => void (await deleteShoppingLists(db, [listId])));
    await waitFor(() => expect(screen.queryByText('Samstag')).toBeNull());
    await act(async () => press(/^1 Zutat hinzufügen/));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(vi.mocked(toast.error).mock.calls[0]![0]).toBe('Die Einkaufsliste gibt es nicht mehr');
    expect(await texts(other)).toEqual([]);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('puts them on a list named on the spot', async () => {
    await plan('Suppe', [item('Brühe', 500)]);
    open();
    await box(/Brühe/);
    press(/Neue Liste/);
    const field = screen.getByRole('textbox', { name: 'Name der Liste' });
    fireEvent.change(field, { target: { value: 'Markt' } });
    await act(async () => void fireEvent.blur(field));
    await act(async () => press(/^1 Zutat hinzufügen/));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    const made = (await readShoppingLists(db)).find((l) => l.name === 'Markt')!;
    expect(await texts(made.id)).toEqual(['500 g Brühe']);
    expect(await texts(listId)).toEqual([]);
  });

  it('adds nothing of a day taken out', async () => {
    await plan('Suppe', [item('Brühe', 500)]);
    open();
    await box(/Brühe/);
    const days = screen.getByText('Tage').parentElement!;
    fireEvent.click(within(days).getByRole('checkbox'));
    await screen.findByText('Kein Tag gewählt');
    expect(screen.getByRole('button', { name: /^0 Zutaten hinzufügen/ }).hasAttribute('disabled')).toBe(true);
  });
});
