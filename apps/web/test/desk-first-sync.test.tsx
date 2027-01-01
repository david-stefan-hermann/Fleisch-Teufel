import 'fake-indexeddb/auto';
import { uuidv7 } from '@ft/shared';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserDb } from '@/db/dexie';
import { FirstSync } from '@/features/desktop/frame/FirstSync';

let db: UserDb;
let state: { status: string };
const listeners = new Set<() => void>();
const sync = {
  subscribe: (f: () => void) => {
    listeners.add(f);
    return () => listeners.delete(f);
  },
  getState: () => state,
};
vi.mock('@/app/session', () => ({ useDb: () => db, useSession: () => ({ db, sync }) }));

const WAITS = 'Deine Daten werden geladen';
const open = () => render(<FirstSync>Seite</FirstSync>);

describe('the first sync of a device', () => {
  beforeEach(() => {
    db = new UserDb(uuidv7());
    state = { status: 'syncing' };
  });
  afterEach(async () => {
    cleanup();
    await db.delete();
  });

  it('holds a page back while it runs', async () => {
    open();
    expect(await screen.findByText(WAITS)).toBeTruthy();
    expect(screen.queryByText('Seite')).toBeNull();
    await db.kv.put({ key: 'sync.lastSyncAt', value: 1 });
    expect(await screen.findByText('Seite')).toBeTruthy();
  });

  it('never holds one back later, offline or after an error', async () => {
    for (const status of ['offline', 'error', 'idle']) {
      state = { status };
      open();
      await new Promise((done) => setTimeout(done, 30));
      expect(screen.queryByText(WAITS)).toBeNull();
      cleanup();
    }
    await db.kv.put({ key: 'sync.lastSyncAt', value: 1 });
    state = { status: 'syncing' };
    open();
    await new Promise((done) => setTimeout(done, 30));
    expect(screen.queryByText(WAITS)).toBeNull();
  });

  it('does not take the page away again when a first sync that failed is tried once more', async () => {
    open();
    expect(await screen.findByText(WAITS)).toBeTruthy();
    for (const status of ['offline', 'syncing', 'error', 'syncing']) {
      act(() => {
        state = { status };
        listeners.forEach((f) => f());
      });
      expect(screen.queryByText(WAITS)).toBeNull();
      expect(screen.getByText('Seite')).toBeTruthy();
    }
  });
});
