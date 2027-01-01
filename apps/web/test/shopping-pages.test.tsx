import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { uuidv7 } from '@ft/shared';
import { UserDb } from '@/db/dexie';
import {
  createShoppingGroup,
  deleteShoppingEntries,
  hideDoneShoppingEntries,
  readShoppingDraft,
  readShoppingList,
  readShoppingLists,
  renameShoppingList,
  sendShoppingDraft,
  setShoppingDone,
  startNewShoppingList,
  writeShoppingDraftChange,
} from '@/db/shopping';
import { ShoppingListPage } from '@/features/shopping/ShoppingListPage';
import { ShoppingListsPage } from '@/features/shopping/ShoppingListsPage';
import { setGroupExpanded, SHOPPING_CLOSED } from '@/lib/expandedGroups';
import { Awake } from '@/lib/wakeLock';
import { showProblem } from '@/features/shopping/problem';
import { ALL_LISTS } from '@/features/shopping/actions';
import { closeMenu, headControls, openMenu, pickItem, settledMenu } from './headMenu';
import { lastUndo, takeBack } from './shoppingUndo';

/** The shopping pages: every action with its undo, the one field, the selection, a new list. */

let db: UserDb;
let listId: string;
const route = vi.hoisted(() => ({
  params: {} as Record<string, string>,
  navigate: vi.fn(),
  blocker: {} as { disabled?: boolean; shouldBlockFn?: (o: { action: string }) => boolean },
}));
const sync = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock('@/app/session', () => ({ useDb: () => db, useSession: () => ({ db, sync }) }));
vi.mock('@/components/SyncIndicator', () => ({ useSyncState: () => ({ status: 'idle' }) }));
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children?: ReactNode }) => <a href="#">{children}</a>,
  useNavigate: () => route.navigate,
  useParams: () => route.params,
  useRouter: () => ({ navigate: vi.fn(), history: { location: { state: {} }, go: vi.fn() } }),
  useBlocker: (options: typeof route.blocker) => void (route.blocker = options),
}));
// No toast on these pages: neither for what was done nor for what went wrong.
const toast = vi.hoisted(() => vi.fn());
vi.mock('sonner', () => ({ toast: Object.assign(toast, { success: toast, error: toast }) }));

beforeEach(async () => {
  localStorage.clear();
  toast.mockClear();
  route.navigate.mockClear();
  db = new UserDb(`shop-${uuidv7()}`);
  listId = await startNewShoppingList(db);
  await renameShoppingList(db, listId, 'Samstag');
  await sendShoppingDraft(db, listId, 'Brot\nMilch\nEier');
  route.params = { listId };
});
afterEach(() => {
  cleanup();
  expect(toast).not.toHaveBeenCalled();
});

const field = () => screen.getByRole<HTMLTextAreaElement>('textbox');
const type = (text: string) => fireEvent.change(field(), { target: { value: text } });
/** The arrow, the only way to send. */
const send = () => fireEvent.click(screen.getByRole('button', { name: /^(Eintrag anlegen|Speichern)$/ }));
const edit = (text: string) => fireEvent.click(screen.getByRole('button', { name: `„${text}“ ändern` }));
/** The ⋯ of a group. */
const rename = async (group: string) =>
  fireEvent.click(within(await openMenu(document.body, `Aktionen für ${group}`)).getByText('Umbenennen'));
const circle = (text: string) => screen.getByRole('checkbox', { name: `„${text}“ erledigt` });
const LISTS = ['Ohne Gruppe', 'Kühlregal', 'Obst', 'Erledigt'];
/** The entries on the screen by section. */
const shown = () =>
  Object.fromEntries(
    LISTS.flatMap((name) => {
      const list = screen.queryByRole('list', { name });
      return list
        ? [
            [
              name,
              within(list)
                .getAllByRole('listitem')
                .map((li) => li.textContent.replace(/Löschen$/, '')),
            ],
          ]
        : [];
    }),
  );
const expectShown = (sections: Record<string, string[]>) => waitFor(() => expect(shown()).toEqual(sections));
const undo = (label: string) => takeBack(db, listId, label);
const idOf = async (text: string) =>
  (await db.shoppingItems.where('listId').equals(listId).toArray()).find((i) => i.text === text)!.id;
const group = async (name: string, texts: string[]) =>
  createShoppingGroup(db, listId, name, await Promise.all(texts.map(idOf)));
const open = async () => {
  render(<ShoppingListPage />);
  await screen.findByRole('textbox');
};
/** Swipes the row to the left and taps the red button. */
const swipeAway = async (text: string) => {
  const button = document.querySelector<HTMLElement>(`button[aria-label="„${text}“ löschen"]`)!;
  const content = button.closest('li')!.querySelector('[data-slot=swipe-content]')!;
  const at = (type: 'pointerDown' | 'pointerMove' | 'pointerUp', x: number) =>
    fireEvent[type](content, { pointerId: 1, pointerType: 'mouse', button: 0, clientX: x, clientY: 300 });
  // The page comes with a read of the device database, so outside `act`: its rows are drawn a moment before their effects
  // listen for the finger. Until then a gesture does nothing.
  await waitFor(() => {
    at('pointerDown', 300);
    at('pointerMove', 270);
    at('pointerMove', 180);
    at('pointerUp', 180);
    expect(button.tabIndex).toBe(0);
  });
  fireEvent.click(button);
};
const ALL: Record<string, string[]> = { 'Ohne Gruppe': ['Brot', 'Milch', 'Eier'] };

describe('the field of a shopping list', () => {
  it('the arrow adds exactly what is typed and empties the field; every line is an entry', async () => {
    await open();
    type('2x  Hafer (fein)');
    send();
    expect(field().value).toBe('');
    await expectShown({ 'Ohne Gruppe': ['Brot', 'Milch', 'Eier', '2x  Hafer (fein)'] });
    expect(lastUndo(db, listId)).toBe('„2x  Hafer (fein)“ hinzugefügt');
    type('Äpfel\n\n  Birnen \r\nKiwi');
    send();
    await expectShown({
      'Ohne Gruppe': ['Brot', 'Milch', 'Eier', '2x  Hafer (fein)', 'Äpfel', 'Birnen', 'Kiwi'],
    });
    await undo('3 Einträge hinzugefügt');
    await expectShown({ 'Ohne Gruppe': ['Brot', 'Milch', 'Eier', '2x  Hafer (fein)'] });
  });

  it('the pencil brings the text into the field, a tap on the text does nothing; X drops the change and the draft comes back', async () => {
    await open();
    type('Hal');
    fireEvent.click(screen.getByText('Milch'));
    expect(field().value).toBe('Hal');
    edit('Milch');
    expect(field().value).toBe('Milch');
    expect(document.activeElement).toBe(field());
    type('Sahne');
    fireEvent.click(screen.getByRole('button', { name: 'Bearbeiten abbrechen' }));
    expect(field().value).toBe('Hal');
    await expectShown(ALL);
    await waitFor(async () => expect((await readShoppingDraft(db, listId))?.text).toBe('Hal'));
  });

  it('a change is saved by the arrow and by the pencil of another entry or the menu of a group, each with undo', async () => {
    await group('Kühlregal', ['Eier']);
    await open();
    edit('Brot');
    type('Brot\nmit Körnern\n');
    send();
    await expectShown({ 'Ohne Gruppe': ['Brot', 'mit Körnern', 'Milch'], Kühlregal: ['Eier'] });
    expect(field().value).toBe('');
    await undo('Eintrag geändert, 1 hinzugefügt');
    await expectShown({ 'Ohne Gruppe': ['Brot', 'Milch'], Kühlregal: ['Eier'] });

    edit('Brot');
    type('Toast');
    edit('Milch');
    expect(field().value).toBe('Milch');
    await expectShown({ 'Ohne Gruppe': ['Toast', 'Milch'], Kühlregal: ['Eier'] });
    type('Sahne');
    await rename('Kühlregal');
    expect(field().value).toBe('Kühlregal');
    await expectShown({ 'Ohne Gruppe': ['Toast', 'Sahne'], Kühlregal: ['Eier'] });
    type('Obst');
    send();
    await expectShown({ 'Ohne Gruppe': ['Toast', 'Sahne'], Obst: ['Eier'] });
    await undo('Gruppe umbenannt');
    await expectShown({ 'Ohne Gruppe': ['Toast', 'Sahne'], Kühlregal: ['Eier'] });
  });

  it('an emptied text changes nothing; leaving the page keeps a change', async () => {
    await open();
    edit('Milch');
    type('  ');
    send();
    // The change is written (nothing), then the field is for new entries again.
    await waitFor(() => expect(field().value).toBe(''));
    await expectShown(ALL);
    edit('Milch');
    type('Sahne');
    cleanup();
    await waitFor(async () => expect(await idOf('Sahne').catch(() => null)).toBeTruthy());
  });

  it('the entry in the field is deleted: the field is for new entries again, also after undo', async () => {
    await open();
    edit('Milch');
    await swipeAway('Milch');
    await expectShown({ 'Ohne Gruppe': ['Brot', 'Eier'] });
    expect(field().value).toBe('');
    await undo('„Milch“ gelöscht');
    await expectShown(ALL);
    expect(field().value).toBe('');
  });
});

describe('ticking and groups', () => {
  it('a ticked entry keeps its place until the menu puts it into "Erledigt", and comes back into its group', async () => {
    await group('Kühlregal', ['Milch', 'Eier']);
    await open();
    const all = { 'Ohne Gruppe': ['Brot'], Kühlregal: ['Milch', 'Eier'] };
    await expectShown(all);
    const HIDE = 'Abgehakte ausblenden';
    const menu = await openMenu(screen.getByRole('banner'), 'Aktionen für die Liste');
    const item = within(menu).getByRole('menuitem', { name: HIDE });
    expect(item.getAttribute('aria-disabled')).toBe('true');
    expect(item.getAttribute('data-variant')).not.toBe('destructive');
    await closeMenu();
    fireEvent.click(circle('Milch'));
    await waitFor(() => expect(circle('Milch').getAttribute('aria-checked')).toBe('true'));
    expect(shown()).toEqual(all);
    expect(lastUndo(db, listId)).toBe('„Milch“ abgehakt');
    await pickItem('Aktionen für die Liste', HIDE);
    await expectShown({ 'Ohne Gruppe': ['Brot'], Kühlregal: ['Eier'], Erledigt: ['Milch'] });
    await undo('„Milch“ zu Erledigt verschoben');
    await expectShown(all);
    await pickItem('Aktionen für die Liste', HIDE);
    await expectShown({ 'Ohne Gruppe': ['Brot'], Kühlregal: ['Eier'], Erledigt: ['Milch'] });
    // The next tick stays again, one taken back returns.
    fireEvent.click(circle('Eier'));
    await waitFor(() => expect(circle('Eier').getAttribute('aria-checked')).toBe('true'));
    fireEvent.click(circle('Milch'));
    await expectShown(all);
  });

  it('deleting the ticked ones takes those in their place and those put away; "Gruppe auflösen", each with undo', async () => {
    await group('Kühlregal', ['Milch', 'Eier']);
    await setShoppingDone(db, [await idOf('Eier')], true);
    await hideDoneShoppingEntries(db, listId);
    await setShoppingDone(db, [await idOf('Brot')], true);
    await open();
    await expectShown({ 'Ohne Gruppe': ['Brot'], Kühlregal: ['Milch'], Erledigt: ['Eier'] });
    await pickItem('Aktionen für die Liste', 'Alle abgehakten Einträge löschen');
    await expectShown({ Kühlregal: ['Milch'] });
    await undo('2 Einträge gelöscht');
    await expectShown({ 'Ohne Gruppe': ['Brot'], Kühlregal: ['Milch'], Erledigt: ['Eier'] });
    const menu = await openMenu(document.body, 'Aktionen für Kühlregal');
    fireEvent.click(within(menu).getByText('Gruppe auflösen'));
    await expectShown({ 'Ohne Gruppe': ['Brot', 'Milch'], Erledigt: ['Eier'] });
    await undo('„Kühlregal“ aufgelöst');
    await expectShown({ 'Ohne Gruppe': ['Brot'], Kühlregal: ['Milch'], Erledigt: ['Eier'] });
  });

  it('a closed group stays closed on this device and shows its number', async () => {
    await group('Kühlregal', ['Milch', 'Eier']);
    await open();
    fireEvent.click(await screen.findByRole('button', { name: 'Kühlregal' }));
    await expectShown({ 'Ohne Gruppe': ['Brot'] });
    cleanup();
    await open();
    expect(screen.getByRole('button', { name: 'Kühlregal, 2' })).toBeTruthy();
    await expectShown({ 'Ohne Gruppe': ['Brot'] });
  });
});

describe('after the app was ended', () => {
  it('an unfinished change stands in the field again: X drops it, the arrow writes it once', async () => {
    const change = { kind: 'entry', id: await idOf('Milch'), text: 'Sahne\nQuark', base: 'Milch' } as const;
    await writeShoppingDraftChange(db, listId, change);
    await open();
    expect(field().value).toBe('Sahne\nQuark');
    expect(document.activeElement).not.toBe(field());
    // Left without a touch it waits on, and nothing is written.
    cleanup();
    await open();
    expect(field().value).toBe('Sahne\nQuark');
    expect(shown()).toEqual(ALL);
    fireEvent.click(screen.getByRole('button', { name: 'Bearbeiten abbrechen' }));
    expect(field().value).toBe('');
    await waitFor(async () => expect(await db.kv.where('key').notEqual('sync.device').count()).toBe(0));
    cleanup();

    await writeShoppingDraftChange(db, listId, change);
    await open();
    send();
    await expectShown({ 'Ohne Gruppe': ['Brot', 'Sahne', 'Quark', 'Eier'] });
    expect(await db.kv.where('key').notEqual('sync.device').count()).toBe(0);
  });

  it('typing into a change keeps it on the device, never in the entry', async () => {
    await open();
    edit('Milch');
    expect(await db.kv.where('key').notEqual('sync.device').count()).toBe(0);
    type('Mil\nch');
    await waitFor(async () =>
      expect((await db.kv.get(`shoppingDraftChange:${listId}`))?.value).toMatchObject({ text: 'Mil\nch' }),
    );
    expect(shown()).toEqual(ALL);
  });

  it('the text of a change whose entry is gone waits as a new entry', async () => {
    const id = await idOf('Milch');
    await writeShoppingDraftChange(db, listId, { kind: 'entry', id, text: 'Sahne', base: 'Milch' });
    await deleteShoppingEntries(db, [id]);
    await open();
    expect(field().value).toBe('Sahne');
    await waitFor(async () => expect((await readShoppingDraft(db, listId))?.text).toBe('Sahne'));
    send();
    await expectShown({ 'Ohne Gruppe': ['Brot', 'Eier', 'Sahne'] });
  });
});

it('a note about a failure stands on its own list only', async () => {
  showProblem('another list', 'Nichts sortiert');
  await open();
  expect(screen.queryByRole('alert')).toBeNull();
  act(() => showProblem(listId, 'Kein Platz'));
  expect(screen.getByRole('alert').textContent).toContain('Kein Platz');
  cleanup();
  render(<ShoppingListsPage />);
  await screen.findByText('Samstag');
  expect(screen.queryByRole('alert')).toBeNull();
  showProblem(listId, null);
});

it('a closed group counts what is left to get, and nothing when all is ticked', async () => {
  await group('Kühlregal', ['Milch', 'Eier']);
  await open();
  fireEvent.click(await screen.findByRole('button', { name: 'Kühlregal' }));
  expect(screen.getByRole('button', { name: 'Kühlregal, 2' })).toBeTruthy();
  await setShoppingDone(db, [await idOf('Milch')], true);
  await screen.findByRole('button', { name: 'Kühlregal, 1' });
  await setShoppingDone(db, [await idOf('Eier')], true);
  await screen.findByRole('button', { name: 'Kühlregal' });
});

it('an open list is fetched as it opens, then once a minute while it is in front, and is marked for the next start', async () => {
  sync.refresh.mockClear();
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  try {
    await open();
    // Drawn a moment before its effects run (see `swipeAway`). `vi.waitFor`: the interval of the library's is faked here.
    await vi.waitFor(() => expect(sync.refresh.mock.calls).toEqual([[0]]));
    vi.advanceTimersByTime(20_000);
    // The engine leaves out what is less than a minute old.
    expect(sync.refresh.mock.calls.slice(1)).toEqual([[60_000], [60_000]]);
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    vi.advanceTimersByTime(60_000);
    expect(sync.refresh).toHaveBeenCalledTimes(3);
    expect(localStorage.getItem('ft.shopping.open')).toContain(listId);
    cleanup();
    expect(localStorage.getItem('ft.shopping.open')).toBeNull();
    vi.advanceTimersByTime(60_000);
    expect(sync.refresh).toHaveBeenCalledTimes(3);
  } finally {
    vi.useRealTimers();
    vi.restoreAllMocks();
  }
});

it('a tick and a scroll keep the screen on, a mere touch does not', async () => {
  const renew = vi
    .spyOn(Awake.prototype as unknown as { ask: () => Promise<void> }, 'ask')
    .mockResolvedValue();
  await open();
  const before = renew.mock.calls.length;
  fireEvent.touchStart(circle('Brot'));
  fireEvent.touchEnd(circle('Brot'));
  expect(renew).toHaveBeenCalledTimes(before);
  fireEvent.click(circle('Brot'));
  expect(renew).toHaveBeenCalledTimes(before + 1);
  fireEvent.scroll(document.querySelector('[data-page-shell]')!);
  expect(renew).toHaveBeenCalledTimes(before + 2);
  renew.mockRestore();
});

describe('selecting', () => {
  const check = (text: string) =>
    fireEvent.click(screen.getByRole('checkbox', { name: `„${text}“ auswählen` }));
  const start = async (...texts: string[]) => {
    await pickItem('Aktionen für die Liste', 'Auswählen');
    texts.forEach(check);
  };
  const checked = () => screen.getAllByRole('checkbox', { checked: true }).length;

  const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });

  it('is not offered for a list without entries, as on the other pages', async () => {
    await deleteShoppingEntries(db, await Promise.all(['Brot', 'Milch', 'Eier'].map(idOf)));
    await open();
    await screen.findByText('Noch keine Einträge');
    const menu = await openMenu(document.body, 'Aktionen für die Liste');
    expect(within(menu).getByText('Liste löschen')).toBeTruthy();
    expect(within(menu).queryByText('Auswählen')).toBeNull();
    await closeMenu();
  });

  it('a group that was closed when it was emptied stands open when it is made again', async () => {
    const { id } = await group('Kühlregal', ['Milch']);
    await open();
    fireEvent.click(screen.getByRole('button', { name: /^Kühlregal/ }));
    await expectShown({ 'Ohne Gruppe': ['Brot', 'Eier'] });
    await deleteShoppingEntries(db, [await idOf('Milch')]);
    await waitFor(() => expect(screen.queryByText('Kühlregal')).toBeNull());
    fireEvent.click(within(await openMenu(document.body, 'Aktionen für die Liste')).getByText('Auswählen'));
    fireEvent.click(await screen.findByRole('checkbox', { name: '„Eier“ auswählen' }));
    fireEvent.click(
      within(await openMenu(document.body, 'Aktionen für die Auswahl')).getByText('Gruppieren'),
    );
    type('Kühlregal');
    send();
    await expectShown({ 'Ohne Gruppe': ['Brot'], Kühlregal: ['Eier'] });
    expect((await readShoppingList(db, listId))!.view.groups.map((g) => g.group.id)).toEqual([id]);
    await undo('„Kühlregal“ angelegt');
    await expectShown({ 'Ohne Gruppe': ['Brot', 'Eier'] });
  });

  it('has two buttons in place of the field; without a choice they and grouping wait', async () => {
    await open();
    await start();
    expect(screen.queryByRole('textbox')).toBeNull();
    const foot = document.querySelector<HTMLElement>('[data-page-footer]')!;
    expect(
      within(foot)
        .getAllByRole<HTMLButtonElement>('button')
        .map((b) => [b.textContent, b.disabled]),
    ).toEqual([
      ['Löschen', true],
      ['Abhaken', true],
    ]);
    const menu = await openMenu(screen.getByRole('banner'), 'Aktionen für die Auswahl');
    const items = within(menu).getAllByRole('menuitem');
    expect(items.map((i) => [i.textContent.trim(), i.getAttribute('aria-disabled')])).toEqual([
      ['Mit KI gruppieren und sortierenOffline', 'true'],
      ['Gruppieren', 'true'],
      ['Alle auswählen', null],
    ]);
  });

  it('deletes the chosen ones with undo', async () => {
    await open();
    await start('Brot', 'Eier');
    fireEvent.click(button('Löschen'));
    await expectShown({ 'Ohne Gruppe': ['Milch'] });
    expect(field()).toBeTruthy();
    await undo('2 Einträge gelöscht');
    await expectShown(ALL);
  });

  it('ticks the chosen ones, and takes the ticks back when all of them have one, with undo', async () => {
    await open();
    fireEvent.click(circle('Milch'));
    await waitFor(() => expect(circle('Milch').getAttribute('aria-checked')).toBe('true'));
    await start('Milch');
    expect(button('Haken entfernen')).toBeTruthy();
    check('Brot');
    fireEvent.click(button('Abhaken'));
    const ticked = (...texts: string[]) =>
      waitFor(() =>
        expect(
          ['Brot', 'Milch', 'Eier'].filter((t) => circle(t).getAttribute('aria-checked') === 'true'),
        ).toEqual(texts),
      );
    await ticked('Brot', 'Milch');
    await undo('„Brot“ abgehakt');
    await ticked('Milch');
    await start('Milch');
    fireEvent.click(button('Haken entfernen'));
    await ticked();
    await undo('„Milch“ wieder offen');
    await ticked('Milch');
  });

  it('back ends a selection first, by the arrow and by the browser, and leaves at once without a choice', async () => {
    await open();
    expect(route.blocker.disabled).toBe(true);
    await start();
    expect(route.blocker.disabled).toBe(true);
    check('Brot');
    expect(route.blocker.disabled).toBe(false);
    fireEvent.click(button('Zurück'));
    expect(field()).toBeTruthy();
    await start('Brot');
    expect(route.blocker.shouldBlockFn!({ action: 'PUSH' })).toBe(false);
    act(() => expect(route.blocker.shouldBlockFn!({ action: 'BACK' })).toBe(true));
    expect(field()).toBeTruthy();
    expect(route.blocker.disabled).toBe(true);
  });

  it('a new group: the menu leads into the field, X back and makes nothing, the arrow makes it, undo takes it back', async () => {
    await open();
    type('Hal');
    await start('Brot', 'Eier');
    const newGroup = async () => {
      await pickItem('Aktionen für die Auswahl', 'Gruppieren');
      expect(document.activeElement).toBe(field());
    };
    await newGroup();
    expect(field().placeholder).toBe('Neue Gruppe');
    expect(field().value).toBe('');
    expect(checked()).toBe(2);
    send();
    expect(field().placeholder).toBe('Neue Gruppe');
    type('Obst');
    fireEvent.click(screen.getByRole('button', { name: 'Bearbeiten abbrechen' }));
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(checked()).toBe(2);
    expect(await db.shoppingGroups.count()).toBe(0);
    await newGroup();
    expect(field().value).toBe('');
    type('Obst');
    send();
    await expectShown({ 'Ohne Gruppe': ['Milch'], Obst: ['Brot', 'Eier'] });
    expect(field().value).toBe('Hal');
    await undo('„Obst“ angelegt');
    await expectShown(ALL);
  });

  it('starting a selection saves a running change', async () => {
    await open();
    edit('Milch');
    type('Sahne');
    await start();
    await expectShown({ 'Ohne Gruppe': ['Brot', 'Sahne', 'Eier'] });
  });
});

describe('lists', () => {
  it('a new list stays a draft: gone when left empty, kept with an entry', async () => {
    for (const keep of [false, true]) {
      const id = await startNewShoppingList(db);
      route.params = { listId: id };
      await open();
      expect(screen.getByText('Noch keine Einträge')).toBeTruthy();
      if (keep) {
        type('Kaffee');
        send();
        await expectShown({ 'Ohne Gruppe': ['Kaffee'] });
      }
      cleanup();
      await waitFor(async () => expect(await readShoppingDraft(db, id)).toBeNull());
      expect(!!(await readShoppingList(db, id))).toBe(keep);
    }
  });

  it('an unknown and a deleted list show the missing page', async () => {
    route.params = { listId: 'nope' };
    render(<ShoppingListPage />);
    expect(await screen.findByText('Einkaufsliste nicht gefunden')).toBeTruthy();
  });

  it('renames and deletes from the list, with undo', async () => {
    await open();
    type('Hal');
    const title = (name: string) => screen.findByRole('button', { name: `${name}, Name ändern` });
    fireEvent.click(await title('Samstag'));
    expect(document.activeElement).toBe(field());
    expect(field().value).toBe('Samstag');
    type('Sonntag');
    send();
    await title('Sonntag');
    expect(field().value).toBe('Hal');
    await undo('Liste umbenannt');
    await waitFor(async () => expect((await readShoppingLists(db))[0]!.name).toBe('Samstag'));
    await title('Samstag');
    await pickItem('Aktionen für die Liste', 'Liste löschen');
    await waitFor(() => expect(route.navigate).toHaveBeenCalled());
    expect(await readShoppingLists(db)).toEqual([]);
    await undo('„Samstag“ gelöscht');
    await waitFor(async () => expect(await readShoppingLists(db)).toHaveLength(1));
  });

  it('the overview renames in a field that stands there only meanwhile', async () => {
    render(<ShoppingListsPage />);
    await screen.findByRole('button', { name: 'Neue Liste' });
    edit('Samstag');
    expect(document.activeElement).toBe(field());
    expect(screen.queryByRole('button', { name: 'Neue Liste' })).toBeNull();
    type('Sonntag');
    fireEvent.click(screen.getByRole('button', { name: 'Bearbeiten abbrechen' }));
    expect(screen.queryByRole('textbox')).toBeNull();
    edit('Samstag');
    type('Sonntag');
    send();
    expect(await screen.findByRole('button', { name: 'Neue Liste' })).toBeTruthy();
    await screen.findByText('Sonntag');
    await undo('Liste umbenannt');
    await screen.findByText('Samstag');
  });

  it('the overview counts, selects and deletes several, and says when there is none', async () => {
    const other = await startNewShoppingList(db);
    await sendShoppingDraft(db, other, 'Nägel');
    await setShoppingDone(db, [await idOf('Brot')], true);
    render(<ShoppingListsPage />);
    const rows = async () =>
      (await screen.findAllByRole('listitem')).map((li) => li.textContent.replace(/Löschen$/, ''));
    await waitFor(async () =>
      expect(await rows()).toEqual(['Samstag2 offen · 1 erledigt', 'Neue Liste1 offen']),
    );
    await pickItem('Aktionen für Einkaufslisten', 'Auswählen');
    expect(screen.queryByRole('button', { name: 'Neue Liste' })).toBeNull();
    await pickItem('Aktionen für die Auswahl', 'Alle auswählen');
    expect(route.blocker.disabled).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Löschen' }));
    expect(await screen.findByText('Noch keine Einkaufslisten')).toBeTruthy();
    await undo('2 Listen gelöscht');
    await waitFor(async () => expect(await rows()).toHaveLength(2));
    await swipeAway('Samstag');
    await undo('„Samstag“ gelöscht');
    await waitFor(async () => expect(await rows()).toHaveLength(2));
  });
});

describe('taking back and doing once more', () => {
  const LIST = 'Aktionen für die Liste';
  const OVERVIEW = 'Aktionen für Einkaufslisten';
  const steps = async (menu: string) => (await settledMenu(screen.getByRole('banner'), menu)).slice(0, 2);
  /** The two first items of the ⋯, once they name this (null: grey, nothing to do). */
  const offered = async (menu: string, undo: string | null, redo: string | null) => {
    await waitFor(() => expect(lastUndo(db, menu === LIST ? listId : ALL_LISTS)).toBe(undo ?? undefined));
    expect(await steps(menu)).toEqual([
      item('Rückgängig', 'lucide-undo-2', undo),
      item('Wiederholen', 'lucide-redo-2', redo),
    ]);
  };
  const item = (label: string, icon: string, note: string | null) => ({
    kind: 'menuitem',
    text: `${label}${note ?? ''}`,
    icon,
    red: false,
    disabled: note === null,
  });

  it('one after the other goes back and comes again; something new ends "Wiederholen"', async () => {
    await open();
    await offered(LIST, null, null);
    await swipeAway('Milch');
    await expectShown({ 'Ohne Gruppe': ['Brot', 'Eier'] });
    fireEvent.click(circle('Brot'));
    await offered(LIST, '„Brot“ abgehakt', null);
    await pickItem(LIST, 'Rückgängig');
    await waitFor(() => expect(circle('Brot').getAttribute('aria-checked')).toBe('false'));
    await offered(LIST, '„Milch“ gelöscht', '„Brot“ abgehakt');
    await pickItem(LIST, 'Rückgängig');
    await expectShown(ALL);
    await offered(LIST, null, '„Milch“ gelöscht');
    await pickItem(LIST, 'Wiederholen');
    await expectShown({ 'Ohne Gruppe': ['Brot', 'Eier'] });
    await offered(LIST, '„Milch“ gelöscht', '„Brot“ abgehakt');
    await pickItem(LIST, 'Wiederholen');
    await waitFor(() => expect(circle('Brot').getAttribute('aria-checked')).toBe('true'));
    await offered(LIST, '„Brot“ abgehakt', null);
    await pickItem(LIST, 'Rückgängig');
    await waitFor(() => expect(circle('Brot').getAttribute('aria-checked')).toBe('false'));
    await swipeAway('Eier');
    await offered(LIST, '„Eier“ gelöscht', null);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('the head holds only the ⋯, a selection has neither of the two', async () => {
    await open();
    await swipeAway('Milch');
    await waitFor(() => expect(lastUndo(db, listId)).toBe('„Milch“ gelöscht'));
    expect(headControls()).toEqual(['menu']);
    await pickItem(LIST, 'Auswählen');
    const menu = await openMenu(screen.getByRole('banner'), 'Aktionen für die Auswahl');
    expect(within(menu).queryByText(/^(Rückgängig|Wiederholen)$/)).toBeNull();
    await closeMenu();
  });

  it('what is typed stays, and what comes back opens its closed group and a closed "Erledigt"', async () => {
    await group('Obst', ['Milch', 'Eier']);
    await setShoppingDone(db, [await idOf('Eier')], true);
    await hideDoneShoppingEntries(db, listId);
    await open();
    type('Sal');
    await swipeAway('Eier');
    await waitFor(() => expect(lastUndo(db, listId)).toBe('„Eier“ gelöscht'));
    await swipeAway('Milch');
    await waitFor(() => expect(lastUndo(db, listId)).toBe('„Milch“ gelöscht'));
    setGroupExpanded((await db.shoppingItems.get(await idOf('Milch')))!.groupId!, true, SHOPPING_CLOSED);
    setGroupExpanded(`done:${listId}`, true, SHOPPING_CLOSED);
    await pickItem(LIST, 'Rückgängig');
    await expectShown({ 'Ohne Gruppe': ['Brot'], Obst: ['Milch'] });
    await waitFor(() => expect(lastUndo(db, listId)).toBe('„Eier“ gelöscht'));
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    await pickItem(LIST, 'Rückgängig');
    await expectShown({ 'Ohne Gruppe': ['Brot'], Obst: ['Milch'], Erledigt: ['Eier'] });
    expect(field().value).toBe('Sal');
  });

  it('a deleted list comes back and goes again in the ⋯ of the overview', async () => {
    render(<ShoppingListsPage />);
    await screen.findByText('Samstag');
    await offered(OVERVIEW, null, null);
    await swipeAway('Samstag');
    expect(await screen.findByText('Noch keine Einkaufslisten')).toBeTruthy();
    await offered(OVERVIEW, '„Samstag“ gelöscht', null);
    await pickItem(OVERVIEW, 'Rückgängig');
    expect(await screen.findByText('Samstag')).toBeTruthy();
    await offered(OVERVIEW, null, '„Samstag“ gelöscht');
    await pickItem(OVERVIEW, 'Wiederholen');
    expect(await screen.findByText('Noch keine Einkaufslisten')).toBeTruthy();
    await offered(OVERVIEW, '„Samstag“ gelöscht', null);
  });
});
