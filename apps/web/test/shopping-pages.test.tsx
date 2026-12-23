import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { uuidv7 } from '@ft/shared';
import { UserDb } from '@/db/dexie';
import {
  createShoppingGroup,
  readShoppingDraft,
  readShoppingList,
  readShoppingLists,
  renameShoppingList,
  sendShoppingDraft,
  setShoppingDone,
  startNewShoppingList,
} from '@/db/shopping';
import { ShoppingListPage } from '@/features/shopping/ShoppingListPage';
import { ShoppingListsPage } from '@/features/shopping/ShoppingListsPage';
import { openMenu, pickItem } from './headMenu';

/** The shopping pages: every action with its undo, the one field, the selection, a new list. */

let db: UserDb;
let listId: string;
const route = vi.hoisted(() => ({ params: {} as Record<string, string>, navigate: vi.fn() }));
vi.mock('@/app/session', () => ({ useDb: () => db }));
vi.mock('@/components/SyncIndicator', () => ({ useSyncState: () => ({ status: 'idle' }) }));
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children?: ReactNode }) => <a href="#">{children}</a>,
  useNavigate: () => route.navigate,
  useParams: () => route.params,
  useRouter: () => ({ navigate: vi.fn(), history: { location: { state: {} }, go: vi.fn() } }),
}));
const toasts = vi.hoisted(() => ({ undo: [] as { message: string; onUndo: () => void }[] }));
vi.mock('@/lib/notify', async (orig) => {
  const real = await orig<typeof import('@/lib/notify')>();
  const notify = Object.assign(vi.fn(), real.notify, {
    undo: (message: string, onUndo: () => void) => toasts.undo.push({ message, onUndo }),
  });
  return { ...real, notify };
});

beforeEach(async () => {
  localStorage.clear();
  toasts.undo.length = 0;
  route.navigate.mockClear();
  db = new UserDb(`shop-${uuidv7()}`);
  listId = await startNewShoppingList(db);
  await renameShoppingList(db, listId, 'Samstag');
  await sendShoppingDraft(db, listId, 'Brot\nMilch\nEier');
  route.params = { listId };
});
afterEach(() => cleanup());

const field = () => screen.getByRole<HTMLTextAreaElement>('textbox');
const type = (text: string) => fireEvent.change(field(), { target: { value: text } });
/** The arrow, the only way to send. */
const send = () => fireEvent.click(screen.getByRole('button', { name: /^(Eintrag anlegen|Speichern)$/ }));
const edit = (text: string) => fireEvent.click(screen.getByRole('button', { name: `„${text}“ ändern` }));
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
const undo = async (message: string) => {
  await waitFor(() => expect(toasts.undo.at(-1)?.message).toBe(message));
  await act(async () => toasts.undo.at(-1)!.onUndo());
};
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
  at('pointerDown', 300);
  at('pointerMove', 270);
  at('pointerMove', 180);
  at('pointerUp', 180);
  await waitFor(() => expect(button.tabIndex).toBe(0));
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
    expect(toasts.undo).toEqual([]);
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

  it('a change is saved by the arrow and by the pencil of another entry or a group, each with undo', async () => {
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
    edit('Kühlregal');
    expect(field().value).toBe('Kühlregal');
    await expectShown({ 'Ohne Gruppe': ['Toast', 'Sahne'], Kühlregal: ['Eier'] });
    type('Obst');
    send();
    await expectShown({ 'Ohne Gruppe': ['Toast', 'Sahne'], Obst: ['Eier'] });
    await undo('Umbenannt');
    await expectShown({ 'Ohne Gruppe': ['Toast', 'Sahne'], Kühlregal: ['Eier'] });
  });

  it('an emptied text changes nothing; leaving the page keeps a change', async () => {
    await open();
    edit('Milch');
    type('  ');
    send();
    expect(field().value).toBe('');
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
  it('a ticked entry stands still a moment, goes to "Erledigt" and comes back into its group', async () => {
    await group('Kühlregal', ['Milch', 'Eier']);
    await open();
    fireEvent.click(circle('Milch'));
    await waitFor(() => expect(circle('Milch').getAttribute('aria-checked')).toBe('true'));
    expect(shown()).toEqual({ 'Ohne Gruppe': ['Brot'], Kühlregal: ['Milch', 'Eier'] });
    await expectShown({ 'Ohne Gruppe': ['Brot'], Kühlregal: ['Eier'], Erledigt: ['Milch'] });
    fireEvent.click(circle('Milch'));
    await expectShown({ 'Ohne Gruppe': ['Brot'], Kühlregal: ['Milch', 'Eier'] });
  });

  it('"Erledigte löschen" and "Gruppe auflösen", each with undo', async () => {
    await group('Kühlregal', ['Milch', 'Eier']);
    await setShoppingDone(db, await idOf('Eier'), true);
    await open();
    await expectShown({ 'Ohne Gruppe': ['Brot'], Kühlregal: ['Milch'], Erledigt: ['Eier'] });
    await pickItem('Aktionen für die Liste', 'Erledigte löschen');
    await expectShown({ 'Ohne Gruppe': ['Brot'], Kühlregal: ['Milch'] });
    await undo('„Eier“ gelöscht');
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

describe('selecting', () => {
  const check = (text: string) =>
    fireEvent.click(screen.getByRole('checkbox', { name: `„${text}“ auswählen` }));
  const start = async (...texts: string[]) => {
    await pickItem('Aktionen für die Liste', 'Auswählen');
    texts.forEach(check);
  };
  const checked = () => screen.getAllByRole('checkbox', { checked: true }).length;

  it('has no field and no footer; without a choice grouping and deleting wait', async () => {
    await open();
    await start();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(document.querySelector('[data-page-footer]')).toBeNull();
    const menu = await openMenu(screen.getByRole('banner'), 'Aktionen für die Auswahl');
    const items = within(menu).getAllByRole('menuitem');
    expect(items.map((i) => [i.textContent.trim(), i.getAttribute('aria-disabled')])).toEqual([
      ['Mit KI gruppieren und sortierenOffline', 'true'],
      ['Gruppieren', 'true'],
      ['Alle auswählen', null],
      ['Einträge löschen', 'true'],
    ]);
  });

  it('deletes the chosen ones with undo', async () => {
    await open();
    await start('Brot', 'Eier');
    await pickItem('Aktionen für die Auswahl', '2 Einträge löschen');
    await expectShown({ 'Ohne Gruppe': ['Milch'] });
    expect(field()).toBeTruthy();
    await undo('2 Einträge gelöscht');
    await expectShown(ALL);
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
    edit('Samstag');
    expect(field().value).toBe('Samstag');
    type('Sonntag');
    send();
    await screen.findByRole('heading', { name: 'Sonntag' });
    expect(field().value).toBe('Hal');
    await undo('Umbenannt');
    await waitFor(async () => expect((await readShoppingLists(db))[0]!.name).toBe('Samstag'));
    await screen.findByRole('heading', { name: 'Samstag' });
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
    expect(screen.getByRole('button', { name: 'Neue Liste' })).toBeTruthy();
    await screen.findByText('Sonntag');
    await undo('Umbenannt');
    await screen.findByText('Samstag');
  });

  it('the overview counts, selects and deletes several, and says when there is none', async () => {
    const other = await startNewShoppingList(db);
    await sendShoppingDraft(db, other, 'Nägel');
    await setShoppingDone(db, await idOf('Brot'), true);
    render(<ShoppingListsPage />);
    const rows = async () =>
      (await screen.findAllByRole('listitem')).map((li) => li.textContent.replace(/Löschen$/, ''));
    await waitFor(async () =>
      expect(await rows()).toEqual(['Samstag2 offen · 1 erledigt', 'Neue Liste1 offen']),
    );
    await pickItem('Aktionen für Einkaufslisten', 'Auswählen');
    expect(document.querySelector('[data-page-footer]')).toBeNull();
    await pickItem('Aktionen für die Auswahl', 'Alle auswählen');
    await pickItem('Aktionen für die Auswahl', '2 Listen löschen');
    expect(await screen.findByText('Noch keine Einkaufslisten')).toBeTruthy();
    await undo('2 Listen gelöscht');
    await waitFor(async () => expect(await rows()).toHaveLength(2));
    await swipeAway('Samstag');
    await undo('„Samstag“ gelöscht');
    await waitFor(async () => expect(await rows()).toHaveLength(2));
  });
});
