import { uuidv7, type SessionInfo } from '@ft/shared';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserDb } from '@/db/dexie';
import { ApiError } from '@/lib/api';
import { clearErrorLog, recordError, restoreErrorLog, useErrorLog } from '@/lib/errorLog';
import { SyncEngine, type RejectedRecord } from '@/sync/syncEngine';

// ---------------------------------------------------------------- mocks for the pages

let db: UserDb;
const sync = {
  sync: vi.fn(async () => ({ pushed: 0, pulled: 0, rejected: 0 })),
  clearRejected: vi.fn(async () => {}),
  restoreRejected: vi.fn(async () => {}),
  resetAndPull: vi.fn(async () => 0),
};
const syncState = {
  status: 'idle',
  lastSyncAt: null,
  pending: 0,
  error: null,
  rejected: 0,
  needsUpdate: false,
  clockOffset: 0,
};

vi.mock('@/app/session', () => ({
  useSession: () => ({ db, sync }),
  useSessionContext: () => ({
    session: {
      db,
      sync,
      user: { email: 'test@example.com', createdAt: '2026-01-02T10:00:00.000Z' },
    },
    signOut: vi.fn(),
  }),
}));
vi.mock('@/components/SyncIndicator', () => ({
  useSyncState: () => syncState,
  syncLabel: () => 'Synchronisiert',
}));
vi.mock('@/app/pwa', () => ({ requestPersistentStorage: vi.fn() }));
vi.mock('@tanstack/react-router', () => ({ useNavigate: () => vi.fn() }));
// The page frame needs a router; the cards inside it are the real ones.
vi.mock('@/components/Page', async (importActual) => ({
  ...(await importActual<typeof import('@/components/Page')>()),
  Page: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));
const notify = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), undo: vi.fn() }));
vi.mock('@/lib/notify', () => ({ notify }));

const endpoints = vi.hoisted(() => ({
  sessions: vi.fn(),
  deleteSession: vi.fn(),
  changePassword: vi.fn(),
  deleteAccount: vi.fn(),
}));
vi.mock('@/lib/api', async (importActual) => ({
  ...(await importActual<typeof import('@/lib/api')>()),
  endpoints,
}));

// The real dialog closes without an animation in jsdom, so what its title shows while it fades out
// cannot be seen there. This stand-in stays mounted and shows its props.
vi.mock('@/components/ConfirmDialog', () => ({
  ConfirmDialog: (p: {
    open: boolean;
    onOpenChange: (o: boolean) => void;
    title: string;
    confirmLabel: string;
    onConfirm: () => unknown;
  }) => (
    <section aria-label="confirm" data-open={String(p.open)}>
      <h2>{p.title}</h2>
      <button
        type="button"
        onClick={async () => {
          if ((await p.onConfirm()) !== false) p.onOpenChange(false);
        }}
      >
        {p.confirmLabel} bestätigen
      </button>
    </section>
  ),
}));

const { AccountPage } = await import('@/features/more/AccountPage');
const { DataPage } = await import('@/features/more/DataPage');

const thisDevice: SessionInfo = {
  id: 'a',
  current: true,
  userAgent: 'Mozilla/5.0 (Macintosh) Chrome/120.0',
  createdAt: Date.parse('2026-12-01'),
  lastSeenAt: Date.now(),
} as SessionInfo;
const phone: SessionInfo = {
  id: 'b',
  current: false,
  userAgent: 'Mozilla/5.0 (iPhone) Version/17.0 Safari/605.1',
  createdAt: Date.parse('2026-12-02'),
  lastSeenAt: Date.now(),
} as SessionInfo;

beforeEach(() => {
  db = new UserDb(`m-${uuidv7()}`);
  vi.clearAllMocks();
  endpoints.sessions.mockResolvedValue({ sessions: [thisDevice, phone] });
  endpoints.deleteSession.mockResolvedValue({ ok: true });
});
afterEach(() => {
  cleanup();
  void db.delete();
});

// ---------------------------------------------------------------- error log

describe('error log', () => {
  beforeEach(() => void clearErrorLog());

  it('clearing returns what it held, restoring puts it back behind newer entries', () => {
    const now = vi.spyOn(Date, 'now');
    now.mockReturnValue(1000);
    recordError(new Error('first'), 'window');
    now.mockReturnValue(2000);
    recordError(new Error('second'), 'promise');
    const removed = clearErrorLog();
    expect(removed.map((e) => e.message)).toEqual(['Error: second', 'Error: first']);
    now.mockReturnValue(3000);
    recordError(new Error('third'), 'route');
    restoreErrorLog(removed);
    now.mockRestore();
    let list: ReturnType<typeof useErrorLog> = [];
    function Probe() {
      list = useErrorLog();
      return null;
    }
    render(<Probe />);
    expect(list.map((e) => e.message)).toEqual(['Error: third', 'Error: second', 'Error: first']);
  });

  it('shows two errors of the same millisecond as two rows without a key clash', async () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(5000);
    recordError(new Error('one'), 'window');
    recordError(new Error('two'), 'window');
    now.mockRestore();
    const warn = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<DataPage />);
    const list = await screen.findByRole('list', { name: 'Fehlerprotokoll' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    expect(warn.mock.calls.some((c) => String(c[0]).includes('same key'))).toBe(false);
    warn.mockRestore();
    // The subtitle names the data, not what the app does with it.
    expect(screen.getByRole('heading', { name: /^Fehlerprotokoll/ }).textContent).toBe(
      'Fehlerprotokoll 2\u00a0Einträge',
    );
    expect(screen.queryByText('Nichts wird gesendet')).toBeNull();
  });
});

describe('DataPage backup card', () => {
  it('states at the download action that photos are not part of the backup', async () => {
    render(<DataPage />);
    const download = await screen.findByRole('button', { name: /^JSON-Sicherung (teilen|herunterladen)$/ });
    const note = download.nextElementSibling;
    expect(note?.textContent).toBe('Ohne Fotos');
    expect(download.closest('section')?.querySelector('h2, h3')?.textContent).toMatch(/^Sicherung/);
  });
});

describe('DataPage sync buttons (busy buttons)', () => {
  it('a double tap syncs once; the pressed button shows the spinner, the others wait', async () => {
    let finish!: () => void;
    sync.sync.mockImplementationOnce(
      () => new Promise((resolve) => (finish = () => resolve({ pushed: 1, pulled: 2, rejected: 0 }))),
    );
    render(<DataPage />);
    const now = screen.getByRole<HTMLButtonElement>('button', { name: 'Jetzt synchronisieren' });
    fireEvent.click(now);
    fireEvent.click(now);
    expect(sync.sync).toHaveBeenCalledOnce();
    const pressed = screen.getByRole<HTMLButtonElement>('button', { name: 'Jetzt synchronisieren' });
    const reset = screen.getByRole<HTMLButtonElement>('button', { name: 'Alles neu vom Server laden' });
    expect(pressed.disabled).toBe(true);
    expect(pressed.getAttribute('aria-busy')).toBe('true');
    expect(pressed.querySelector('[data-slot="spinner"]')).not.toBeNull();
    expect(reset.disabled).toBe(true);
    expect(reset.querySelector('[data-slot="spinner"]')).toBeNull();
    fireEvent.click(reset);
    expect(sync.resetAndPull).not.toHaveBeenCalled();
    await act(async () => finish());
    await waitFor(() => expect(notify.success).toHaveBeenCalledWith('Synchronisiert: 1 hoch, 2 runter'));
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Jetzt synchronisieren' }).disabled).toBe(
      false,
    );
  });
});

describe('DataPage restore', () => {
  const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>('button', { name });
  const restoreButton = () => button('Aus JSON-Sicherung wiederherstellen');
  const pickBackup = () =>
    fireEvent.change(document.querySelector('input[type="file"]')!, {
      target: { files: [{ text: async () => 'no backup' } as unknown as File] },
    });
  const writing = () => [
    button('Jetzt synchronisieren'),
    button('Alles neu vom Server laden'),
    button('Liste leeren'),
    button('Protokoll leeren'),
    button(/^JSON-Sicherung/),
  ];

  beforeEach(async () => {
    clearErrorLog();
    recordError(new Error('boom'), 'window');
    await db.kv.put({
      key: 'sync.rejected',
      value: [{ table: 'foodEntries', id: 'x', error: 'kcal', at: 1, record: null }],
    });
  });

  async function renderPage() {
    render(<DataPage />);
    fireEvent.click(await screen.findByRole('button', { name: /abgelehnt/ }));
  }

  it('locks every action that writes, deletes or syncs while it runs', async () => {
    let fail!: () => void;
    sync.sync.mockImplementationOnce(() => new Promise((_, reject) => (fail = () => reject(new Error()))));
    vi.spyOn(await import('@/db/backup'), 'parseBackup').mockReturnValue({} as never);
    await renderPage();
    await act(async () => pickBackup());
    await waitFor(() => expect(sync.sync).toHaveBeenCalledOnce());
    expect(restoreButton().getAttribute('aria-busy')).toBe('true');
    for (const b of writing()) expect(b.disabled, b.textContent).toBe(true);
    await act(async () => fail());
    for (const b of [...writing(), restoreButton()]) expect(b.disabled, b.textContent).toBe(false);
  });

  it('does not start while another of these actions runs', async () => {
    let finish!: () => void;
    sync.resetAndPull.mockImplementationOnce(() => new Promise((resolve) => (finish = () => resolve(0))));
    const parse = vi.spyOn(await import('@/db/backup'), 'parseBackup');
    await renderPage();
    fireEvent.click(button('Alles neu vom Server laden'));
    expect(restoreButton().disabled).toBe(true);
    // The file picker was opened before and answers only now.
    await act(async () => pickBackup());
    expect(parse).not.toHaveBeenCalled();
    expect(sync.sync).not.toHaveBeenCalled();
    await act(async () => finish());
    parse.mockRestore();
  });

  it('stays locked after leaving the page and coming back, and is free once the restore failed', async () => {
    let fail!: () => void;
    sync.sync.mockImplementationOnce(() => new Promise((_, reject) => (fail = () => reject(new Error()))));
    const parse = vi.spyOn(await import('@/db/backup'), 'parseBackup').mockReturnValue({} as never);
    await renderPage();
    await act(async () => pickBackup());
    await waitFor(() => expect(sync.sync).toHaveBeenCalledOnce());
    cleanup();
    await renderPage();
    expect(restoreButton().getAttribute('aria-busy')).toBe('true');
    expect(restoreButton().querySelector('[data-slot="spinner"]')).not.toBeNull();
    for (const b of writing()) expect(b.disabled, b.textContent).toBe(true);
    await act(async () => pickBackup());
    expect(parse).toHaveBeenCalledOnce();
    await act(async () => fail());
    expect(notify.error).toHaveBeenCalledWith('Wiederherstellen braucht eine Verbindung zum Server');
    for (const b of [...writing(), restoreButton()]) expect(b.disabled, b.textContent).toBe(false);
    parse.mockRestore();
  });
});

// ---------------------------------------------------------------- copying the log

describe('DataPage "Kopieren" without the Clipboard API (plain http)', () => {
  beforeEach(() => {
    clearErrorLog();
    recordError(new Error('boom'), 'window');
  });
  afterEach(() => {
    Reflect.deleteProperty(document, 'execCommand');
  });

  it.each([
    [true, 'success', 'Protokoll kopiert'],
    [false, 'error', 'Kopieren nicht möglich'],
  ] as const)('says what happened when the copy command answers %s', async (works, kind, message) => {
    let copied = '';
    Object.defineProperty(document, 'execCommand', {
      configurable: true,
      value: () => {
        copied = (document.activeElement as HTMLTextAreaElement).value;
        return works;
      },
    });
    render(<DataPage />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Kopieren' }));
    });
    expect(copied).toContain('boom');
    expect(notify[kind]).toHaveBeenCalledWith(message);
  });
});

// ---------------------------------------------------------------- refused records

describe('SyncEngine.restoreRejected', () => {
  const entry = (id: string | null, at: number, error = 'kcal: too big'): RejectedRecord => ({
    table: 'foodEntries',
    id,
    error,
    at,
    record: null,
  });

  it('lists a record rejected again since the list was cleared once, with its newer rejection', async () => {
    const engine = new SyncEngine(db);
    const cleared = [entry('x', 1), entry('y', 2), entry(null, 3)];
    // Since "Liste leeren": x was rejected again.
    await db.kv.put({ key: 'sync.rejected', value: [entry('x', 10, 'kcal: still too big')] });
    await engine.restoreRejected(cleared);
    const list = (await db.kv.get('sync.rejected'))?.value as RejectedRecord[];
    expect(list.map((r) => [r.id, r.at])).toEqual([
      ['y', 2],
      [null, 3],
      ['x', 10],
    ]);
    expect(engine.getState().rejected).toBe(3);
    // The same undo twice adds nothing.
    await engine.restoreRejected(cleared);
    expect(((await db.kv.get('sync.rejected'))?.value as RejectedRecord[]).length).toBe(3);
  });
});

// ---------------------------------------------------------------- account page

describe('AccountPage', () => {
  it('asks before signing out another device and keeps its name while the question closes', async () => {
    render(<AccountPage />);
    fireEvent.click(await screen.findByRole('button', { name: '„iPhone · Safari“ abmelden' }));
    const dialog = screen.getByRole('heading', { name: '„iPhone · Safari“ abmelden?' }).closest('section')!;
    expect(dialog.dataset.open).toBe('true');
    expect(endpoints.deleteSession).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: 'Abmelden bestätigen' }));
    });
    expect(endpoints.deleteSession).toHaveBeenCalledWith('b');
    expect(dialog.dataset.open).toBe('false');
    expect(within(dialog).getByRole('heading').textContent).toBe('„iPhone · Safari“ abmelden?');
    expect(screen.queryByRole('button', { name: '„iPhone · Safari“ abmelden' })).toBeNull();
  });

  async function changePassword() {
    fireEvent.click(await screen.findByRole('button', { name: 'Passwort ändern' }));
    const dialog = await screen.findByRole('dialog', { name: 'Passwort ändern' });
    fireEvent.change(within(dialog).getByLabelText('Aktuelles Passwort'), {
      target: { value: 'old-password' },
    });
    fireEvent.change(within(dialog).getByLabelText('Neues Passwort'), {
      target: { value: 'new-password-1' },
    });
    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: 'Speichern' }));
    });
    return dialog;
  }

  it.each([
    ['a wrong password', new ApiError(401, 'invalid_credentials'), 'E-Mail oder Passwort stimmt nicht'],
    [
      'too many tries',
      new ApiError(429, 'too_many_requests'),
      'Zu viele Versuche. Bitte warte ein paar Minuten',
    ],
  ])('keeps the password dialog open on %s', async (_, error, message) => {
    endpoints.changePassword.mockRejectedValue(error);
    render(<AccountPage />);
    await changePassword();
    expect(notify.error).toHaveBeenCalledWith(message);
    expect(screen.getByRole('dialog', { name: 'Passwort ändern' })).toBeTruthy();
    expect(endpoints.sessions).toHaveBeenCalledTimes(1);
  });

  it('loads the devices again after a password change (the others are signed out)', async () => {
    endpoints.changePassword.mockResolvedValue({ ok: true });
    render(<AccountPage />);
    expect(await screen.findByRole('button', { name: '„iPhone · Safari“ abmelden' })).toBeTruthy();
    endpoints.sessions.mockResolvedValue({ sessions: [thisDevice] });
    await changePassword();
    expect(endpoints.changePassword).toHaveBeenCalledWith('old-password', 'new-password-1');
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: '„iPhone · Safari“ abmelden' })).toBeNull(),
    );
    expect(endpoints.sessions).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('dialog', { name: 'Passwort ändern' })).toBeNull();
  });
});
