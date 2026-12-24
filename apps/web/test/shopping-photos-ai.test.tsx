import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { uuidv7, type ShoppingSortRequest, type ShoppingSortResult } from '@ft/shared';
import { UserDb } from '@/db/dexie';
import { readDraftPhotos } from '@/db/draftPhotos';
import {
  addShoppingDraftPhoto,
  createShoppingGroup,
  editShoppingEntry,
  hideDoneShoppingEntries,
  leaveShoppingList,
  readShoppingDraft,
  sendShoppingDraft,
  setShoppingDone,
  shoppingDraftPhotosKey,
  startNewShoppingList,
} from '@/db/shopping';
import { ShoppingListPage } from '@/features/shopping/ShoppingListPage';
import { ApiError, endpoints, OfflineError, TimeoutError } from '@/lib/api';
import { closeMenu, itemDisabled, openMenu, pickItem } from './headMenu';
import { lastUndo, takeBack } from './shoppingUndo';

/** A shopping list with photos (waiting, sent, chosen, moved) and sorted by the AI, which is faked. */

let db: UserDb;
let listId: string;
const route = vi.hoisted(() => ({ params: {} as Record<string, string>, navigate: vi.fn() }));
const sync = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock('@/app/session', () => ({ useDb: () => db, useSession: () => ({ db, sync }) }));
vi.mock('@/components/SyncIndicator', () => ({ useSyncState: () => ({ status: 'idle' }) }));
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children?: ReactNode }) => <a href="#">{children}</a>,
  useNavigate: () => route.navigate,
  useParams: () => route.params,
  useRouter: () => ({ navigate: vi.fn(), history: { location: { state: {} }, go: vi.fn() } }),
  useBlocker: () => {},
}));
// No toast on this page: neither for what was done nor for what went wrong.
const toast = vi.hoisted(() => vi.fn());
vi.mock('sonner', () => ({ toast: Object.assign(toast, { success: toast, error: toast }) }));
/** jsdom decodes no image: a file named "kaputt" cannot be read, any other is its own compressed form. */
const decoding = vi.hoisted(() => ({ now: 0, most: 0 }));
vi.mock('@/features/ai/image', async (orig) => ({
  ...(await orig<typeof import('@/features/ai/image')>()),
  compressImage: async (file: File) => {
    decoding.most = Math.max(decoding.most, ++decoding.now);
    await new Promise((r) => setTimeout(r, 5));
    decoding.now--;
    if (file.name.startsWith('kaputt')) throw new Error('decode');
    return new Blob([file.name], { type: 'image/jpeg' });
  },
}));
const status = vi.spyOn(endpoints, 'aiStatus');
const sortCall = vi.spyOn(endpoints, 'sortShopping');

beforeEach(async () => {
  localStorage.clear();
  toast.mockClear();
  decoding.most = 0;
  route.navigate.mockClear();
  status.mockReset().mockResolvedValue({ enabled: true, model: 'test' });
  sortCall.mockReset();
  db = new UserDb(`shop-photos-${uuidv7()}`);
  listId = await startNewShoppingList(db);
  await sendShoppingDraft(db, listId, 'Brot\nMilch\nEier');
  route.params = { listId };
});
afterEach(() => {
  cleanup();
  expect(toast).not.toHaveBeenCalled();
});

const field = () => screen.getByRole<HTMLTextAreaElement>('textbox');
const send = () => fireEvent.click(screen.getByRole('button', { name: /^(Eintrag anlegen|Speichern)$/ }));
const open = async () => {
  render(<ShoppingListPage />);
  await screen.findByRole('textbox');
};
const pickFiles = (...names: string[]) => {
  const input = document.querySelector<HTMLInputElement>('input[type=file][multiple]')!;
  const files = names.map((n) => new File([n], n, { type: 'image/jpeg' }));
  fireEvent.change(input, { target: { files } });
};
const waitingXs = () => screen.queryAllByRole('button', { name: /^Foto \d+ entfernen$/ });
const texts = () =>
  screen
    .queryAllByRole('button', { name: /“ ändern$/ })
    .filter((b) => b.closest('li'))
    .map((b) => /„(.*)“/.exec(b.getAttribute('aria-label')!)![1]);
const photosOf = (text: string) => screen.queryByRole('button', { name: new RegExp(`Fotos? von „${text}“`) });
const undo = (label: string) => takeBack(db, listId, label);
/** The note over the field that says what went wrong. */
const problem = () => screen.queryByRole('alert')?.textContent;
const idOf = async (text: string) => (await db.shoppingItems.toArray()).find((i) => i.text === text)!.id;
const photo = (name = 'x') => new Blob([name], { type: 'image/jpeg' });
/** Entries that have photos already. */
async function sent(text: string, count: number) {
  for (let i = 0; i < count; i++) await addShoppingDraftPhoto(db, listId, photo(`${text}${i}`));
  await sendShoppingDraft(db, listId, text);
}

describe('waiting photos', () => {
  it('are read one after the other and go to the first of several entries; what cannot be read is said', async () => {
    await open();
    pickFiles('a.jpg', 'kaputt.jpg', 'b.jpg');
    pickFiles('c.jpg');
    expect(screen.getAllByText('Foto wird gelesen')).toHaveLength(4);
    fireEvent.change(field(), { target: { value: 'Käse\nWurst' } });
    // Sending waits for the photos: nothing goes without them.
    send();
    expect(field().value).toBe('Käse\nWurst');
    await waitFor(() => expect(waitingXs()).toHaveLength(3));
    await waitFor(() => expect(screen.queryByText('Foto wird gelesen')).toBeNull());
    expect(decoding.most).toBe(1);
    expect(problem()).toBe('Ein Bild konnte nicht gelesen werden');
    fireEvent.click(screen.getByRole('button', { name: 'Hinweis schließen' }));
    expect(problem()).toBeUndefined();
    send();
    await waitFor(() => expect(texts()).toEqual(['Brot', 'Milch', 'Eier', 'Käse', 'Wurst']));
    expect(photosOf('Käse')!.getAttribute('aria-label')).toBe('3 Fotos von „Käse“');
    expect(photosOf('Wurst')).toBeNull();
    await waitFor(() => expect(waitingXs()).toHaveLength(0));
  });

  it('wait aside while an entry is changed, survive the page, and go with their X', async () => {
    await open();
    pickFiles('a.jpg', 'b.jpg');
    await waitFor(() => expect(waitingXs()).toHaveLength(2));
    fireEvent.click(screen.getByRole('button', { name: '„Milch“ ändern' }));
    expect(waitingXs()).toHaveLength(0);
    send();
    await waitFor(() => expect(waitingXs()).toHaveLength(2));
    cleanup();
    await open();
    await waitFor(() => expect(waitingXs()).toHaveLength(2));
    fireEvent.click(waitingXs()[0]!);
    await waitFor(() => expect(waitingXs()).toHaveLength(1));
  });

  it('a new list left meanwhile takes no photo any more', async () => {
    const id = await startNewShoppingList(db);
    await addShoppingDraftPhoto(db, id, photo());
    expect(await readDraftPhotos(db, shoppingDraftPhotosKey(id))).toHaveLength(1);
    await leaveShoppingList(db, id);
    await addShoppingDraftPhoto(db, id, photo());
    expect(await readDraftPhotos(db, shoppingDraftPhotosKey(id))).toEqual([]);
    expect(await readShoppingDraft(db, id)).toBeNull();
  });

  it('"Suchen" opens the food search for this list', async () => {
    await open();
    await openMenu(document.body, 'Hinzufügen');
    expect(screen.getAllByRole('menuitem').map((i) => i.textContent.trim())).toEqual([
      'Fotos',
      'Kamera',
      'Dateien',
      'Suchen',
    ]);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Suchen' }));
    expect(route.navigate).toHaveBeenCalledWith(
      expect.objectContaining({
        to: '/add',
        search: expect.objectContaining({ into: `shopping:${listId}` }),
      }),
    );
  });
});

describe('the photos of an entry', () => {
  it('without a text they are an entry "Fotos", which goes with its last photo and comes back', async () => {
    await open();
    pickFiles('a.jpg');
    await waitFor(() => expect(waitingXs()).toHaveLength(1));
    send();
    await waitFor(() => expect(photosOf('Fotos')).toBeTruthy());
    fireEvent.click(photosOf('Fotos')!);
    // The big view only shows it; it is deleted by choosing it.
    fireEvent.click(screen.getByRole('button', { name: 'Foto 1 groß anzeigen' }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Fotos' })).getByRole('img'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await pickItem('Aktionen für die Liste', 'Fotos auswählen');
    fireEvent.click(screen.getByRole('button', { name: 'Foto 1 auswählen' }));
    fireEvent.click(screen.getByRole('button', { name: 'Löschen' }));
    await waitFor(() => expect(texts()).toEqual(['Brot', 'Milch', 'Eier']));
    await undo('Foto gelöscht');
    await waitFor(() => expect(photosOf('Fotos')).toBeTruthy());
    // Renamed it is an ordinary entry and stays without a photo.
    fireEvent.click(screen.getByRole('button', { name: '„Fotos“ ändern' }));
    fireEvent.change(field(), { target: { value: 'Tapete' } });
    send();
    await waitFor(() => expect(photosOf('Tapete')).toBeTruthy());
    await pickItem('Aktionen für die Liste', 'Fotos auswählen');
    fireEvent.click(screen.getByRole('button', { name: 'Foto 1 auswählen' }));
    fireEvent.click(screen.getByRole('button', { name: 'Löschen' }));
    await waitFor(() => expect(photosOf('Tapete')).toBeNull());
    expect(texts()).toContain('Tapete');
  });

  it('several are chosen, moved and deleted; the rows rest meanwhile', async () => {
    await sent('Käse', 3);
    await open();
    expect(photosOf('Käse')!.textContent).toBe('3');
    await pickItem('Aktionen für die Liste', 'Fotos auswählen');
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('checkbox', { name: /erledigt/ })).toBeNull();
    expect(screen.queryByRole('button', { name: '„Milch“ ändern' })).toBeNull();
    const menu = await openMenu(screen.getByRole('banner'), 'Aktionen für die Fotos');
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((i) => [i.textContent.trim(), itemDisabled(i)]),
    ).toEqual([['Alle auswählen', false]]);
    await closeMenu();
    for (const name of ['Löschen', 'Verschieben'])
      expect(screen.getByRole<HTMLButtonElement>('button', { name }).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Foto 1 auswählen' }));
    fireEvent.click(screen.getByRole('button', { name: 'Foto 3 auswählen' }));
    fireEvent.click(screen.getByRole('button', { name: 'Verschieben' }));
    const dialog = await screen.findByRole('dialog');
    // Not the entry they are in.
    expect(within(dialog).queryByRole('button', { name: 'Käse' })).toBeNull();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Milch' }));
    await waitFor(() => expect(photosOf('Milch')?.textContent).toBe('2'));
    expect(field()).toBeTruthy();
    await undo('2 Fotos zu Milch verschoben');
    await waitFor(() => expect(photosOf('Käse')?.textContent).toBe('3'));
    expect(photosOf('Milch')).toBeNull();
    await pickItem('Aktionen für die Liste', 'Fotos auswählen');
    await pickItem('Aktionen für die Fotos', 'Alle auswählen');
    fireEvent.click(screen.getByRole('button', { name: 'Löschen' }));
    await waitFor(() => expect(photosOf('Käse')).toBeNull());
    await undo('3 Fotos gelöscht');
    await waitFor(() => expect(photosOf('Käse')?.textContent).toBe('3'));
  });
});

it('the photos of one entry at a time are open; choosing photos opens all and then goes back', async () => {
  await sent('Käse', 1);
  await sent('Wurst', 2);
  await open();
  const openOnes = () =>
    screen
      .queryAllByRole('list', { name: /^Fotos von/ })
      .map((l) => l.ariaLabel ?? l.getAttribute('aria-label'));
  fireEvent.click(photosOf('Käse')!);
  expect(openOnes()).toEqual(['Fotos von „Käse“']);
  fireEvent.click(photosOf('Wurst')!);
  expect(openOnes()).toEqual(['Fotos von „Wurst“']);
  await pickItem('Aktionen für die Liste', 'Fotos auswählen');
  expect(openOnes()).toHaveLength(2);
  fireEvent.click(screen.getByRole('button', { name: 'Auswahl beenden' }));
  expect(openOnes()).toEqual(['Fotos von „Wurst“']);
  fireEvent.click(photosOf('Wurst')!);
  expect(openOnes()).toEqual([]);
});

describe('sorting with the AI', () => {
  const AI = 'Mit KI gruppieren und sortieren';
  /** The faked AI: one group with everything it was sent, once `answer()` is called. */
  function working() {
    let answer!: () => void;
    let request!: ShoppingSortRequest;
    sortCall.mockImplementation((r) => {
      request = r;
      return new Promise<ShoppingSortResult>((ok) => {
        answer = () =>
          ok({
            groups: [{ existing: null, newName: 'Kühlregal', items: r.items.map((i) => i.id).reverse() }],
            model: 'test',
            usage: { inputTokens: 1, outputTokens: 1, costUsd: 0 },
          });
      });
    });
    return { answer: () => act(async () => answer()), request: () => request };
  }
  const start = async () => {
    await waitFor(() => expect(status).toHaveBeenCalled());
    await act(async () => {});
    await pickItem('Aktionen für die Liste', AI);
    await waitFor(() => expect(sortCall).toHaveBeenCalled());
  };
  const groupsNow = async () =>
    Object.fromEntries(
      await Promise.all(
        (await db.shoppingItems.toArray()).map(async (i) => [
          i.text,
          i.groupId ? (await db.shoppingGroups.get(i.groupId))!.name : null,
        ]),
      ),
    );

  it('what was changed, put away, deleted or added while it worked stays, a ticked one is sorted; undo brings the order back', async () => {
    await sendShoppingDraft(db, listId, 'Quark\nReis');
    await sent('', 1);
    await open();
    const ai = working();
    await start();
    // "Fotos" says nothing about its photos and is not sent.
    expect(ai.request().items.map((i) => i.text)).toEqual(['Brot', 'Milch', 'Eier', 'Quark', 'Reis']);
    const trigger = screen.getByRole('button', { name: 'Aktionen für die Liste' });
    expect(trigger.getAttribute('aria-busy')).toBe('true');
    const menu = await openMenu(screen.getByRole('banner'), 'Aktionen für die Liste');
    expect(itemDisabled(within(menu).getByRole('menuitem', { name: /KI/ }))).toBe(true);
    await closeMenu();
    await editShoppingEntry(db, await idOf('Milch'), 'Hafermilch');
    await setShoppingDone(db, [await idOf('Eier')], true);
    await hideDoneShoppingEntries(db, listId);
    await setShoppingDone(db, [await idOf('Reis')], true);
    fireEvent.change(field(), { target: { value: 'Neu' } });
    send();
    await waitFor(() => expect(texts()).toContain('Neu'));
    await ai.answer();
    await waitFor(() => expect(lastUndo(db, listId)).toBe('3 Einträge sortiert'));
    expect(await groupsNow()).toEqual({
      Brot: 'Kühlregal',
      Quark: 'Kühlregal',
      Reis: 'Kühlregal',
      Hafermilch: null,
      Eier: null,
      Neu: null,
      Fotos: null,
    });
    await waitFor(() => expect(trigger.getAttribute('aria-busy')).toBeNull());
    await undo('3 Einträge sortiert');
    expect(Object.values(await groupsNow())).toEqual(Array(7).fill(null));
    expect(sortCall).toHaveBeenCalledOnce();
  });

  it('only the chosen entries, with every group; without a choice it waits', async () => {
    await createShoppingGroup(db, listId, 'Obst', [await idOf('Eier')]);
    await open();
    const ai = working();
    await waitFor(() => expect(status).toHaveBeenCalled());
    await pickItem('Aktionen für die Liste', 'Auswählen');
    const menu = await openMenu(screen.getByRole('banner'), 'Aktionen für die Auswahl');
    expect(itemDisabled(within(menu).getByRole('menuitem', { name: AI }))).toBe(true);
    await closeMenu();
    fireEvent.click(screen.getByRole('checkbox', { name: '„Milch“ auswählen' }));
    await pickItem('Aktionen für die Auswahl', AI);
    await waitFor(() => expect(sortCall).toHaveBeenCalled());
    expect(ai.request().items.map((i) => i.text)).toEqual(['Milch']);
    expect(ai.request().groups.map((g) => g.name)).toEqual(['Obst']);
    expect(field()).toBeTruthy();
    await ai.answer();
    await undo('1 Eintrag sortiert');
  });

  it('a failure changes nothing, says what happened in words for a list and is not repeated', async () => {
    await open();
    const before = await groupsNow();
    for (const [error, message] of [
      [new ApiError(422, 'refused'), 'Die KI hat das Sortieren abgelehnt'],
      [new ApiError(504, 'ai_timeout'), 'Das Sortieren hat zu lange gedauert und wurde abgebrochen'],
      [new ApiError(413, 'too_large'), 'Die Liste ist zu lang zum Sortieren'],
      [
        new ApiError(429, 'ai_budget', { scope: 'day' }),
        'Das Tagesbudget für die KI ist aufgebraucht. Morgen geht es weiter',
      ],
      [new TimeoutError(), 'Der Server hat zu lange nicht geantwortet. Versuche es erneut'],
      [new OfflineError(), 'Keine Verbindung zum Server. Prüfe WLAN bzw. WireGuard und versuche es erneut'],
    ] as const) {
      sortCall.mockReset().mockRejectedValue(error);
      await start();
      await waitFor(() => expect(problem()).toBe(message));
      expect(sortCall).toHaveBeenCalledOnce();
      expect(problem()).not.toMatch(/Foto/);
      await waitFor(() =>
        expect(
          screen.getByRole('button', { name: 'Aktionen für die Liste' }).getAttribute('aria-busy'),
        ).toBeNull(),
      );
    }
    expect(await groupsNow()).toEqual(before);
    expect(lastUndo(db, listId)).toBeUndefined();
  });

  it('offline the item waits and says why; without an AI on the server it is not there', async () => {
    status.mockRejectedValue(new OfflineError());
    await open();
    await waitFor(async () => {
      const menu = await openMenu(screen.getByRole('banner'), 'Aktionen für die Liste');
      const item = within(menu).getByRole('menuitem', { name: /KI/ });
      const seen = [itemDisabled(item), item.textContent];
      await closeMenu();
      expect(seen).toEqual([true, expect.stringContaining('Offline')]);
    });
    cleanup();
    status.mockResolvedValue({ enabled: false, model: null });
    await open();
    await waitFor(async () => {
      const menu = await openMenu(screen.getByRole('banner'), 'Aktionen für die Liste');
      const item = within(menu).queryByRole('menuitem', { name: /KI/ });
      await closeMenu();
      expect(item).toBeNull();
    });
  });
});
