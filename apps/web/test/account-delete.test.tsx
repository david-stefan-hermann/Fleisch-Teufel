import { uuidv7 } from '@ft/shared';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { UserDb } from '@/db/dexie';
import { AccountPage } from '@/features/more/AccountPage';
import { ApiError, endpoints } from '@/lib/api';

/** "Konto löschen?": the dialog stays while the deletion runs and is usable again after a failure. */

let db: UserDb;
const signOut = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('@/app/session', () => ({
  useSessionContext: () => ({
    session: { db, sync: {}, user: { email: 'test@example.com', createdAt: '2026-01-02T10:00:00.000Z' } },
    signOut,
  }),
}));
vi.mock('@/components/SyncIndicator', () => ({ useSyncState: () => ({ pending: 0 }) }));
vi.mock('@tanstack/react-router', () => ({ useNavigate: () => vi.fn() }));
vi.mock('@/components/Page', async (actual) => ({
  ...(await actual<typeof import('@/components/Page')>()),
  Page: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));
const notify = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), undo: vi.fn() }));
vi.mock('@/lib/notify', () => ({ notify }));

let settle: { resolve: (v: { ok: true }) => void; reject: (e: unknown) => void };
beforeEach(() => {
  db = new UserDb(`account-${uuidv7()}`);
  vi.clearAllMocks();
  vi.spyOn(endpoints, 'sessions').mockResolvedValue({ sessions: [] });
  vi.spyOn(endpoints, 'deleteAccount').mockImplementation(
    () => new Promise((resolve, reject) => (settle = { resolve, reject })),
  );
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const dialog = () => screen.getByRole('dialog', { name: 'Konto löschen?' });
const cancel = () => within(dialog()).getByRole<HTMLButtonElement>('button', { name: 'Abbrechen' });
const password = () => within(dialog()).getByLabelText<HTMLInputElement>('Passwort zur Bestätigung');

async function startDeleting() {
  render(<AccountPage />);
  fireEvent.click(screen.getByRole('button', { name: 'Konto und alle Daten endgültig löschen' }));
  fireEvent.change(password(), { target: { value: 'geheim-123' } });
  fireEvent.click(within(dialog()).getByRole('button', { name: 'Konto endgültig löschen' }));
  await waitFor(() => expect(endpoints.deleteAccount).toHaveBeenCalledWith('geheim-123'));
}

/** Every way to close it: the button, Escape, a tap beside it. */
async function tryToClose() {
  fireEvent.click(cancel());
  fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
  // Radix listens for a tap outside from the next task on.
  await act(async () => void (await new Promise((done) => setTimeout(done, 10))));
  const overlay = document.querySelector('[data-slot=dialog-overlay]')!;
  fireEvent.pointerDown(overlay, { button: 0, pointerType: 'mouse' });
  fireEvent.click(overlay);
}

it('cannot be closed while the account is being deleted', async () => {
  await startDeleting();
  expect(cancel().disabled).toBe(true);
  await tryToClose();
  expect(dialog()).toBeTruthy();
  expect(password().value).toBe('geheim-123');
  await act(async () => settle.resolve({ ok: true }));
  await waitFor(() => expect(notify.success).toHaveBeenCalledWith('Konto gelöscht'));
  expect(signOut).toHaveBeenCalledWith({ wipeLocal: true });
});

it('is usable again after a failure', async () => {
  await startDeleting();
  await act(async () => settle.reject(new ApiError(401, 'invalid_credentials')));
  await waitFor(() => expect(cancel().disabled).toBe(false));
  expect(notify.error).toHaveBeenCalledWith('E-Mail oder Passwort stimmt nicht');
  expect(password().value).toBe('geheim-123');
  fireEvent.click(cancel());
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
});
