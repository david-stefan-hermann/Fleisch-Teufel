import { uuidv7, type GlucoseStatus } from '@ft/shared';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, expect, it, vi, type MockInstance } from 'vitest';
import { UserDb } from '@/db/dexie';
import { GlucoseSettingsPage } from '@/features/glucose/GlucoseSettingsPage';
import { MorePage } from '@/features/more/MorePage';
import { OfflineError } from '@/lib/api';
import { glucoseApi } from '@/lib/glucose';

/** Mehr → Blutzucker: the glucose access (`AccessSetup`, like `steps-access.test.tsx`). */

let db: UserDb;
const features = { bolus: true };
vi.mock('@/app/session', () => ({
  useDb: () => db,
  useFeatures: () => features,
  useSession: () => ({ db, sync: { sync: vi.fn() }, user: { email: 'test@example.com' } }),
  useSessionContext: () => ({ serverInfo: null }),
}));
vi.mock('@/components/SyncIndicator', () => ({
  useSyncState: () => ({ status: 'idle' }),
  syncLabel: () => 'Synchronisiert',
}));
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children?: ReactNode }) => <a href="#">{children}</a>,
  useRouter: () => ({ navigate: vi.fn(), history: { location: { state: {} }, go: vi.fn() } }),
}));
const errors = vi.hoisted(() => [] as string[]);
vi.mock('@/lib/notify', () => ({
  notify: Object.assign(vi.fn(), { success: vi.fn(), undo: vi.fn(), error: (m: string) => errors.push(m) }),
}));

const none: GlucoseStatus = { configured: false, createdAt: null, lastUsedAt: null };
const made: GlucoseStatus = { configured: true, createdAt: Date.now(), lastUsedAt: null };
let server: GlucoseStatus | 'offline' | 'silent';
let status: MockInstance<typeof glucoseApi.status>;
let create: MockInstance<typeof glucoseApi.createToken>;
let remove: MockInstance<typeof glucoseApi.deleteToken>;

beforeEach(() => {
  errors.length = 0;
  features.bolus = true;
  db = new UserDb(`glucose-access-${uuidv7()}`);
  server = none;
  status = vi.spyOn(glucoseApi, 'status').mockImplementation(async () => {
    if (server === 'silent') return new Promise<GlucoseStatus>(() => {});
    if (server === 'offline') throw new OfflineError();
    return server;
  });
  create = vi.spyOn(glucoseApi, 'createToken').mockImplementation(async () => {
    server = made;
    return { token: 'invented-password' };
  });
  remove = vi.spyOn(glucoseApi, 'deleteToken').mockImplementation(async () => {
    server = none;
    return { ok: true };
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const button = (name: string) => screen.findByRole('button', { name });
const confirm = async (title: string, name: string) => {
  const dialog = await screen.findByRole('dialog', { name: title });
  const yes = within(dialog).getByRole<HTMLButtonElement>('button', { name });
  await waitFor(() => expect(yes.disabled).toBe(false));
  fireEvent.click(yes);
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
};

it('without an access: creates one, shows password and address once, with the steps for Zukka open', async () => {
  const { unmount } = render(<GlucoseSettingsPage />);
  expect(await screen.findByText('nicht eingerichtet')).toBeTruthy();
  expect(screen.getByText('API_SECRET')).toBeTruthy();
  fireEvent.click(await button('Zugang erstellen'));
  expect(await screen.findByText('invented-password')).toBeTruthy();
  // A narrow window must not take the page away while the password is on it (`app/desktopPlace.ts`).
  expect(document.querySelector('[data-holds-page]')).not.toBeNull();
  expect(screen.getByText('Nur jetzt sichtbar')).toBeTruthy();
  expect(screen.getByText(window.location.origin)).toBeTruthy();
  expect(screen.getByText('API_SECRET')).toBeTruthy();
  expect(create).toHaveBeenCalledTimes(1);
  // Not kept anywhere on the device.
  expect(JSON.stringify(await db.kv.toArray())).not.toContain('invented-password');
  unmount();
  render(<GlucoseSettingsPage />);
  expect(await button('Zugang ersetzen')).toBeTruthy();
  expect(screen.queryByText('invented-password')).toBeNull();
  expect(screen.queryByText('API_SECRET')).toBeNull();
});

it('names the last reception, and asks again when the app comes back from Zukka', async () => {
  server = made;
  render(<GlucoseSettingsPage />);
  expect(await screen.findByText('noch nie')).toBeTruthy();
  server = { ...made, lastUsedAt: Date.now() };
  fireEvent(document, new Event('visibilitychange'));
  expect(await screen.findByText(/^heute, \d\d:\d\d$/)).toBeTruthy();
});

it('replacing and deleting ask first', async () => {
  server = made;
  render(<GlucoseSettingsPage />);
  fireEvent.click(await button('Zugang ersetzen'));
  expect(create).not.toHaveBeenCalled();
  await confirm('Zugang ersetzen?', 'Ersetzen');
  expect(await screen.findByText('invented-password')).toBeTruthy();
  cleanup();

  render(<GlucoseSettingsPage />);
  fireEvent.click(await button('Zugang löschen'));
  expect(remove).not.toHaveBeenCalled();
  await confirm('Zugang löschen?', 'Löschen');
  expect(await button('Zugang erstellen')).toBeTruthy();
  expect(remove).toHaveBeenCalledTimes(1);
});

it('an access made on another device meanwhile: asks before it replaces it', async () => {
  await db.kv.put({ key: 'glucose.status', value: none });
  server = 'offline';
  render(<GlucoseSettingsPage />);
  const first = await button('Zugang erstellen');
  server = made;
  fireEvent.click(first);
  expect(await screen.findByRole('dialog', { name: 'Zugang ersetzen?' })).toBeTruthy();
  expect(create).not.toHaveBeenCalled();
});

it('offline: "Nur online verfügbar" while nothing is known, and nothing is created without an answer', async () => {
  server = 'offline';
  render(<GlucoseSettingsPage />);
  expect(await screen.findByText('Nur online verfügbar')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Zugang erstellen' })).toBeNull();
  await db.kv.put({ key: 'glucose.status', value: none });
  fireEvent.click(await button('Zugang erstellen'));
  await waitFor(() => expect(errors).toHaveLength(1));
  expect(errors[0]).toMatch(/^Keine Verbindung zum Server/);
  expect(create).not.toHaveBeenCalled();
});

it('while the server is asked: a skeleton after 300 ms', async () => {
  server = 'silent';
  const { container } = render(<GlucoseSettingsPage />);
  await waitFor(() => expect(status).toHaveBeenCalled());
  expect(container.querySelector('[data-slot=skeleton]')).toBeNull();
  await waitFor(() => expect(container.querySelector('[data-slot=skeleton]')).not.toBeNull());
});

it('another account: no page, no row on /more, and the server is not asked', async () => {
  features.bolus = false;
  render(<GlucoseSettingsPage />);
  expect(await screen.findByText('Für dieses Konto nicht verfügbar')).toBeTruthy();
  cleanup();
  render(<MorePage />);
  expect(await screen.findByText('Schritte')).toBeTruthy();
  expect(screen.queryByText('Blutzucker')).toBeNull();
  expect(status).not.toHaveBeenCalled();
});

it('/more: the row names the last reception, asked anew', async () => {
  await db.kv.put({ key: 'glucose.status', value: made });
  server = { ...made, lastUsedAt: Date.now() };
  render(<MorePage />);
  expect(await screen.findByText('Blutzucker')).toBeTruthy();
  expect(await screen.findByText(/^Zuletzt empfangen heute, \d\d:\d\d$/)).toBeTruthy();
});
