import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AccessPage } from '@/features/shopping/AccessPage';
import { ApiError, endpoints, OfflineError, TimeoutError, type ShoppingAccess } from '@/lib/api';

/** "Zugänge": one access per program, the token to be seen once, each ended alone. The server is faked. */

vi.mock('@tanstack/react-router', () => ({
  useRouter: () => ({ navigate: vi.fn(), history: { location: { state: {} }, go: vi.fn() } }),
}));
const errors = vi.hoisted(() => [] as string[]);
vi.mock('@/lib/notify', async (orig) => {
  const real = await orig<typeof import('@/lib/notify')>();
  return { ...real, notify: Object.assign(vi.fn(), real.notify, { error: (m: string) => errors.push(m) }) };
});

let server: ShoppingAccess[];
beforeEach(() => {
  errors.length = 0;
  server = [];
  vi.spyOn(endpoints, 'shoppingAccesses').mockImplementation(async () => ({ tokens: [...server] }));
  vi.spyOn(endpoints, 'createShoppingAccess').mockImplementation(async (name) => {
    const id = `id-${server.length}`;
    server.push({ id, name, createdAt: Date.now(), lastUsedAt: null });
    return { id, name, token: `ftsl_${name}` };
  });
  vi.spyOn(endpoints, 'deleteShoppingAccess').mockImplementation(async (id) => {
    server = server.filter((a) => a.id !== id);
    return { ok: true };
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const create = async (name: string) => {
  fireEvent.click(await screen.findByRole('button', { name: 'Neuer Zugang' }));
  const dialog = await screen.findByRole('dialog');
  fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: name } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Zugang erstellen' }));
};
const rows = () => screen.queryAllByRole('listitem').map((li) => li.textContent);

it('shows the token only now, ends one access and leaves the other', async () => {
  render(<AccessPage />);
  expect(await screen.findByText('Noch keine Zugänge')).toBeTruthy();
  await create('Home Assistant');
  expect(await screen.findByText('ftsl_Home Assistant')).toBeTruthy();
  expect(screen.getByText('Nur jetzt sichtbar')).toBeTruthy();
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  await create('Claude');
  expect(await screen.findByText('ftsl_Claude')).toBeTruthy();
  expect(screen.queryByText('ftsl_Home Assistant')).toBeNull();
  await waitFor(() => expect(rows()).toHaveLength(2));
  cleanup();
  render(<AccessPage />);
  await waitFor(() => expect(rows()).toHaveLength(2));
  expect(document.body.textContent).not.toMatch(/ftsl_/);
  fireEvent.click(screen.getByRole('button', { name: '„Claude“ widerrufen' }));
  const dialog = await screen.findByRole('dialog');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Widerrufen' }));
  await waitFor(() => expect(rows()).toHaveLength(1));
  expect(server.map((a) => a.name)).toEqual(['Home Assistant']);
});

it('a full list says so; an access whose answer was lost is in the list', async () => {
  render(<AccessPage />);
  vi.mocked(endpoints.createShoppingAccess).mockRejectedValueOnce(new ApiError(409, 'token_limit'));
  await create('Zu viel');
  await waitFor(() => expect(errors).toEqual(['Mehr als 20 Zugänge gehen nicht. Widerrufe zuerst einen']));
  vi.mocked(endpoints.createShoppingAccess).mockImplementationOnce(async (name) => {
    server.push({ id: 'lost', name, createdAt: Date.now(), lastUsedAt: null });
    throw new TimeoutError();
  });
  fireEvent.click(screen.getByRole('button', { name: 'Zugang erstellen' }));
  await waitFor(() => expect(screen.getByText('Zu viel')).toBeTruthy());
});

it('offline there is nothing to do here, back online the list comes', async () => {
  vi.mocked(endpoints.shoppingAccesses).mockRejectedValueOnce(new OfflineError());
  render(<AccessPage />);
  expect(await screen.findByText('Nur online verfügbar')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Neuer Zugang' })).toBeNull();
  fireEvent(window, new Event('online'));
  expect(await screen.findByText('Noch keine Zugänge')).toBeTruthy();
});
