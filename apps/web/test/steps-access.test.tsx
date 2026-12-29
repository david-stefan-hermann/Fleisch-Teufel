import { uuidv7, type StepsStatus } from '@ft/shared';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, expect, it, vi, type MockInstance } from 'vitest';
import { UserDb } from '@/db/dexie';
import { MorePage } from '@/features/more/MorePage';
import { StepsSettingsPage } from '@/features/steps/StepsSettingsPage';
import { OfflineError } from '@/lib/api';
import { stepsApi } from '@/lib/steps';

/** The steps access (`AccessSetup`, like `glucose-access.test.tsx`): "unknown" is never "not configured", and no access is ended without a question. */

let db: UserDb;
vi.mock('@/app/session', () => ({
  useDb: () => db,
  useFeatures: () => ({ bolus: false }),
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

const none: StepsStatus = { configured: false, createdAt: null, lastUsedAt: null };
const made: StepsStatus = { configured: true, createdAt: Date.now(), lastUsedAt: null };
let server: StepsStatus | 'offline' | 'silent';
let status: MockInstance<typeof stepsApi.status>;
let create: MockInstance<typeof stepsApi.createToken>;

beforeEach(() => {
  errors.length = 0;
  db = new UserDb(`steps-access-${uuidv7()}`);
  server = none;
  status = vi.spyOn(stepsApi, 'status').mockImplementation(async () => {
    if (server === 'silent') return new Promise<StepsStatus>(() => {});
    if (server === 'offline') throw new OfflineError();
    return server;
  });
  create = vi.spyOn(stepsApi, 'createToken').mockImplementation(async () => {
    server = made;
    return { token: 'ftst_new' };
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const remember = (value: StepsStatus) => db.kv.put({ key: 'steps.status', value });
const createButton = () => screen.queryByRole('button', { name: 'Zugang erstellen' });

it('unknown and no answer: "Nur online verfügbar", nothing to create; back online the status comes', async () => {
  server = 'offline';
  render(<StepsSettingsPage />);
  expect(await screen.findByText('Nur online verfügbar')).toBeTruthy();
  expect(createButton()).toBeNull();
  expect(screen.queryByText('nicht eingerichtet')).toBeNull();
  server = made;
  fireEvent(window, new Event('online'));
  expect(await screen.findByRole('button', { name: 'Zugang ersetzen' })).toBeTruthy();
  expect(screen.queryByText('Nur online verfügbar')).toBeNull();
});

it('unknown while the server is asked: a skeleton after 300 ms, nothing to create', async () => {
  server = 'silent';
  const { container } = render(<StepsSettingsPage />);
  await waitFor(() => expect(status).toHaveBeenCalled());
  expect(container.querySelector('[data-slot=skeleton]')).toBeNull();
  await waitFor(() => expect(container.querySelector('[data-slot=skeleton]')).not.toBeNull());
  expect(createButton()).toBeNull();
  expect(screen.queryByText('nicht eingerichtet')).toBeNull();
});

it('without an access it makes one', async () => {
  render(<StepsSettingsPage />);
  fireEvent.click(await screen.findByRole('button', { name: 'Zugang erstellen' }));
  expect(await screen.findByText('ftst_new')).toBeTruthy();
  expect(create).toHaveBeenCalledTimes(1);
});

it('an access made on another device meanwhile: asks before it replaces it', async () => {
  await remember(none);
  server = 'offline';
  render(<StepsSettingsPage />);
  const button = await screen.findByRole('button', { name: 'Zugang erstellen' });
  server = made;
  fireEvent.click(button);
  const dialog = await screen.findByRole('dialog', { name: 'Zugang ersetzen?' });
  expect(create).not.toHaveBeenCalled();
  await waitFor(() =>
    expect(within(dialog).getByRole<HTMLButtonElement>('button', { name: 'Ersetzen' }).disabled).toBe(false),
  );
  fireEvent.click(within(dialog).getByRole('button', { name: 'Ersetzen' }));
  expect(await screen.findByText('ftst_new')).toBeTruthy();
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(create).toHaveBeenCalledTimes(1);
});

it('no answer to the question before creating: nothing is created, the error shows', async () => {
  await remember(none);
  server = 'offline';
  render(<StepsSettingsPage />);
  fireEvent.click(await screen.findByRole('button', { name: 'Zugang erstellen' }));
  await waitFor(() => expect(errors).toHaveLength(1));
  expect(errors[0]).toMatch(/^Keine Verbindung zum Server/);
  expect(create).not.toHaveBeenCalled();
});

it('asks again when the app comes back, for example from the shortcut', async () => {
  server = made;
  render(<StepsSettingsPage />);
  expect(await screen.findByText('noch nie')).toBeTruthy();
  server = { ...made, lastUsedAt: Date.now() };
  fireEvent(document, new Event('visibilitychange'));
  expect(await screen.findByText(/^heute, \d\d:\d\d$/)).toBeTruthy();
});

it('a new token stays on the screen while the app was away, and is kept nowhere', async () => {
  render(<StepsSettingsPage />);
  fireEvent.click(await screen.findByRole('button', { name: 'Zugang erstellen' }));
  expect(await screen.findByText('ftst_new')).toBeTruthy();
  fireEvent(document, new Event('visibilitychange'));
  await waitFor(async () => expect(JSON.stringify(await db.kv.toArray())).toContain('"configured":true'));
  expect(screen.getByText('ftst_new')).toBeTruthy();
  expect(JSON.stringify([await db.kv.toArray(), { ...localStorage }, { ...sessionStorage }])).not.toContain(
    'ftst_new',
  );
});

it('the last calls stand there with an access, not beside a new token', async () => {
  server = {
    ...made,
    recent: [{ at: Date.now(), days: 7, written: 2, withDistance: 7, error: null, warnings: [] }],
  };
  render(<StepsSettingsPage />);
  expect(await screen.findByText('7 Tage · 2 geändert · 7 mit Strecke')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Zugang ersetzen' }));
  const dialog = await screen.findByRole('dialog', { name: 'Zugang ersetzen?' });
  expect(within(dialog).getByText(/der Kurzbefehl braucht den neuen/)).toBeTruthy();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Ersetzen' }));
  expect(await screen.findByText('ftst_new')).toBeTruthy();
  expect(screen.queryByText('Letzte Abrufe')).toBeNull();
});

it('/more: an unknown status has no hint, a known one has', async () => {
  render(<MorePage />);
  await screen.findByText('Schritte');
  // Read from the device by now: the hint of a stored status would stand here.
  await new Promise((done) => setTimeout(done, 100));
  expect(screen.queryByText('Nicht eingerichtet')).toBeNull();
  await remember(none);
  expect(await screen.findByText('Nicht eingerichtet')).toBeTruthy();
  await remember(made);
  expect(await screen.findByText('Eingerichtet')).toBeTruthy();
});
