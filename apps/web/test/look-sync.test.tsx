import 'fake-indexeddb/auto';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { SETTINGS_ID, uuidv7, type Look } from '@ft/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserDb } from '@/db/dexie';
import { DEFAULT_SETTINGS, saveSettings } from '@/db/settings';

/** The app started anew on a device with what its `localStorage` holds. */
async function start(db: UserDb, id = 'a', online = true) {
  vi.resetModules();
  const look = await import('@/lib/lookSync');
  const appearance = await import('@/lib/appearance');
  const desk = await import('@/lib/deskStore');
  appearance.startAppearance();
  desk.setDeskAccount(id);
  look.claimLook(id, appearance.resetAppearance);
  const stop = look.startLook(db, id);
  stops.push(stop);
  // Online: a sync of this session is through.
  if (online && (await db.kv.get('sync.lastSyncAt'))) await sync(db);
  return { ...look, ...appearance, ...desk, stop };
}
const sync = (db: UserDb) => db.kv.put({ key: 'sync.lastSyncAt', value: Date.now() });
const stops: (() => void)[] = [];
const dbs: UserDb[] = [];

/** A device whose first sync is through; `look` of its settings, `null` settings: none came. */
async function device(look: Look | null | 'no settings' = null) {
  const db = new UserDb(`look-${uuidv7()}`);
  dbs.push(db);
  await db.kv.put({ key: 'sync.lastSyncAt', value: 1 });
  if (look !== 'no settings') await db.settings.put({ ...DEFAULT_SETTINGS, updatedAt: 100, look });
  return db;
}
/** Another device's version arrives with a pull. */
const arrive = async (db: UserDb, look: Look) => {
  const now = (await db.settings.get(SETTINGS_ID)) ?? DEFAULT_SETTINGS;
  await db.settings.put({ ...now, updatedAt: now.updatedAt + 1, look });
};
const lookOf = async (db: UserDb) => (await db.settings.get(SETTINGS_ID))?.look ?? null;
const valuesOf = async (db: UserDb) =>
  Object.fromEntries(Object.entries((await lookOf(db)) ?? {}).map(([k, e]) => [k, e.v]));
const quiet = () => new Promise((r) => setTimeout(r, 700));
const setComputer = (yes: boolean) =>
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: yes && query.includes('hover'),
    addEventListener: () => {},
    removeEventListener: () => {},
  }));

beforeEach(() => {
  localStorage.clear();
  setComputer(false);
});
afterEach(() => {
  cleanup();
  stops.splice(0).forEach((s) => s());
  dbs.splice(0).forEach((d) => d.close());
  vi.unstubAllGlobals();
});

describe('choices of the look', () => {
  it('apply at once, several quick ones are one write', async () => {
    const db = await device();
    const app = await start(db);
    const writes = vi.fn();
    db.settings.hook('updating', writes);
    app.setThemePref('light');
    app.setThemePref('dark');
    app.setIconPref('light');
    expect(app.currentAppearance()).toMatchObject({ theme: 'dark', icon: 'light' });
    expect(await lookOf(db)).toBeNull();
    await waitFor(
      async () => expect(await valuesOf(db)).toMatchObject({ 'app.theme': 'dark', 'app.icon': 'light' }),
      {
        timeout: 3000,
      },
    );
    await quiet();
    expect(writes).toHaveBeenCalledTimes(1);
    // The same once more, and looking, write nothing.
    app.setThemePref('dark');
    await quiet();
    expect(writes).toHaveBeenCalledTimes(1);
    expect(await db.outbox.count()).toBe(1);
  });

  it('wait until there are settings, also over a reload, and make none', async () => {
    const db = await device('no settings');
    const app = await start(db);
    app.setThemePref('dark');
    await quiet();
    expect(await db.settings.count()).toBe(0);
    app.stop();
    await start(db);
    await quiet();
    expect(await db.settings.count()).toBe(0);
    expect(await db.outbox.count()).toBe(0);
    // Onboarding.
    await saveSettings(db, { heightCm: 180, onboardedAt: 5 });
    await waitFor(async () => expect(await valuesOf(db)).toMatchObject({ 'app.theme': 'dark' }));
    expect(await db.settings.get(SETTINGS_ID)).toMatchObject({ heightCm: 180, onboardedAt: 5 });
  });

  it('wait until the first sync is through', async () => {
    const db = await device();
    await db.kv.delete('sync.lastSyncAt');
    const app = await start(db);
    app.setThemePref('dark');
    await quiet();
    expect(await lookOf(db)).toBeNull();
    await sync(db);
    await waitFor(async () => expect(await valuesOf(db)).toMatchObject({ 'app.theme': 'dark' }));
  });

  it('are written when the page is hidden', async () => {
    const db = await device();
    const app = await start(db);
    await quiet();
    app.setThemePref('dark');
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    await waitFor(async () => expect(await valuesOf(db)).toMatchObject({ 'app.theme': 'dark' }), {
      timeout: 300,
    });
    vi.restoreAllMocks();
  });

  it('from another device apply here, win over the local ones and are never written back', async () => {
    localStorage.setItem('ft.theme', 'light');
    localStorage.setItem('ft.weekMarks', 'dots');
    const theirs: Look = { 'app.theme': { v: 'dark', at: 50 }, 'app.weekMarks': { v: 'ring', at: 50 } };
    const db = await device(theirs);
    const app = await start(db);
    await waitFor(() => expect(app.currentAppearance()).toMatchObject({ theme: 'dark', weekMarks: 'ring' }));
    expect(localStorage.getItem('ft.theme')).toBe('dark');
    await arrive(db, { ...theirs, 'app.theme': { v: 'system', at: 60 } });
    await waitFor(() => expect(app.currentAppearance().theme).toBe('system'));
    expect(localStorage.getItem('ft.theme')).toBeNull();
    await quiet();
    expect(await db.outbox.count()).toBe(0);
  });

  it('this version cannot show fall back to the default and stay in the record', async () => {
    const odd: Look = { 'app.theme': { v: 'neon', at: 50 }, 'app.future': { v: 1, at: 50 } };
    const db = await device(odd);
    localStorage.setItem('ft.theme', 'dark');
    const app = await start(db);
    await waitFor(() => expect(app.currentAppearance().theme).toBe('system'));
    app.setIconPref('dark');
    await waitFor(async () => expect(await lookOf(db)).toMatchObject({ ...odd, 'app.icon': { v: 'dark' } }), {
      timeout: 3000,
    });
  });

  it('a figure this device does not have stays the choice', async () => {
    const db = await device({ 'app.assistantSkin': { v: 'pack-of-another', at: 50 } });
    const app = await start(db);
    await waitFor(() => expect(app.currentAppearance().assistantSkin).toBe('pack-of-another'));
    await quiet();
    expect(await db.outbox.count()).toBe(0);
  });
});

describe('an uploaded figure chosen elsewhere', () => {
  it('is fetched once; one the account has no more changes nothing', async () => {
    const db = await device({ 'app.assistantSkin': { v: 'pack-1', at: 50 } });
    const loadSkin = vi.fn(async () => {});
    vi.doMock('@/features/assistant/skins/uploads', () => ({
      listServerSkins: async () => [{ id: 'pack-1' }],
      loadSkin,
    }));
    const app = await start(db);
    const { watchFigure } = await import('@/app/figure');
    stops.push(watchFigure(db));
    await waitFor(() => expect(loadSkin).toHaveBeenCalledWith(db, { id: 'pack-1' }), { timeout: 3000 });
    await arrive(db, { 'app.assistantSkin': { v: 'gone', at: 60 } });
    await waitFor(() => expect(app.currentAppearance().assistantSkin).toBe('gone'));
    await quiet();
    expect(loadSkin).toHaveBeenCalledTimes(1);
    expect(await db.outbox.count()).toBe(0);
    vi.doUnmock('@/features/assistant/skins/uploads');
  });
});

describe('what a device had before', () => {
  it('is handed in once, the whole look of the app', async () => {
    localStorage.setItem('ft.theme', 'dark');
    const db = await device();
    await start(db);
    await waitFor(async () =>
      expect(await valuesOf(db)).toMatchObject({
        'app.theme': 'dark',
        'app.icon': 'auto',
        'app.weekMarks': 'ringArc',
      }),
    );
    expect(Object.keys((await lookOf(db))!)).toHaveLength(9);
    const { updatedAt } = (await db.settings.get(SETTINGS_ID))!;
    await start(db);
    await quiet();
    expect((await db.settings.get(SETTINGS_ID))!.updatedAt).toBe(updatedAt);
  });

  it('waits for a sync of this session: what the account has by then is taken over as a whole', async () => {
    localStorage.setItem('ft.assistantSize', 'large');
    localStorage.setItem('ft.theme', 'light');
    const db = await device();
    const app = await start(db, 'a', false);
    app.setIconPref('dark');
    await quiet();
    expect(await db.outbox.count()).toBe(0);
    // Another phone was first.
    const { HANDED_IN } = await import('@ft/shared');
    await arrive(db, {
      'app.theme': { v: 'dark', at: HANDED_IN.phone },
      'app.assistantSize': { v: 'small', at: HANDED_IN.phone },
      'app.weekMarks': { v: 'dots', at: HANDED_IN.phone },
    });
    await sync(db);
    await waitFor(async () =>
      expect(await valuesOf(db)).toEqual({
        'app.theme': 'dark',
        'app.assistantSize': 'small',
        'app.weekMarks': 'dots',
        'app.icon': 'dark',
      }),
    );
    expect(app.currentAppearance()).toMatchObject({
      theme: 'dark',
      assistantSize: 'small',
      weekMarks: 'dots',
      icon: 'dark',
    });
  });

  it("of a phone survives a computer's record that comes before the first sync is through", async () => {
    localStorage.setItem('ft.theme', 'dark');
    const db = await device('no settings');
    await db.kv.delete('sync.lastSyncAt');
    const app = await start(db);
    await arrive(db, { 'app.theme': { v: 'light', at: 1 } });
    await quiet();
    expect(app.currentAppearance().theme).toBe('dark');
    await sync(db);
    await waitFor(async () => expect(await valuesOf(db)).toMatchObject({ 'app.theme': 'dark' }));
  });

  it('gives way to the default where the record has only some of the choices', async () => {
    localStorage.setItem('ft.weekMarks', 'dots');
    const db = await device({ 'app.theme': { v: 'system', at: 500 } });
    const app = await start(db);
    await waitFor(() => expect(app.currentAppearance().weekMarks).toBe('ringArc'));
    await quiet();
    expect(await db.outbox.count()).toBe(0);
  });

  it('is never the theme the gallery shows', async () => {
    const db = await device();
    const app = await start(db);
    app.showTheme('dark');
    await sync(db);
    await quiet();
    expect(app.currentAppearance().theme).toBe('dark');
    expect(await lookOf(db)).toBeNull();
    await arrive(db, { 'app.theme': { v: 'light', at: 500 } });
    await quiet();
    expect(app.currentAppearance().theme).toBe('dark');
    app.setThemePref('light');
    expect(app.currentAppearance().theme).toBe('light');
  });

  it('is nothing when only the defaults apply', async () => {
    const db = await device();
    await start(db);
    await quiet();
    expect(await lookOf(db)).toBeNull();
    expect(await db.outbox.count()).toBe(0);
  });

  it('of a phone counts more than of a computer, a choice more than both', async () => {
    localStorage.setItem('ft.theme', 'light');
    setComputer(true);
    const computer = await device();
    (await start(computer)).stop();
    await start(computer);
    await waitFor(async () => expect(await valuesOf(computer)).toMatchObject({ 'app.theme': 'light' }));
    const handed = (await lookOf(computer))!;

    localStorage.clear();
    localStorage.setItem('ft.theme', 'dark');
    setComputer(false);
    const phone = await device({ ...handed, 'app.icon': { v: 'light', at: 500 } });
    const app = await start(phone);
    await waitFor(async () =>
      expect(await valuesOf(phone)).toMatchObject({ 'app.theme': 'dark', 'app.icon': 'light' }),
    );
    expect(app.currentAppearance()).toMatchObject({ theme: 'dark', icon: 'light' });
  });

  it("the desktop's choices one by one, never the period", async () => {
    setComputer(true);
    localStorage.setItem('ft.desktop.nav.closed', 'true');
    localStorage.setItem('ft.desktop.a.overview.hidden', '["stats"]');
    localStorage.setItem('ft.desktop.a.weight.days-ahead', '"60"');
    localStorage.setItem('ft.desktop.a.overview.map', '"rubbish"');
    localStorage.setItem('ft.desktop.a.period', '{"key":"30","end":null,"own":null}');
    const db = await device({ 'desk.overview.hidden': { v: ['today'], at: 50 } });
    const app = await start(db);
    await waitFor(async () =>
      expect(await valuesOf(db)).toEqual({
        'desk.overview.hidden': ['today'],
        'desk.nav.closed': true,
        'desk.weight.days-ahead': '60',
      }),
    );
    const { result } = renderHook(() => app.useStored<string[]>('overview.hidden', []));
    expect(result.current[0]).toEqual(['today']);
  });
});

describe('useStored', () => {
  it('follows the other computer, keeps its identity and writes a choice into the settings', async () => {
    const db = await device();
    const app = await start(db);
    const { result } = renderHook(() => app.useStored<string[]>('overview.hidden', []));
    act(() => result.current[1]([]));
    expect(localStorage.getItem('ft.desktop.a.overview.hidden')).toBeNull();
    act(() => result.current[1](['stats']));
    await waitFor(async () => expect(await valuesOf(db)).toEqual({ 'desk.overview.hidden': ['stats'] }), {
      timeout: 3000,
    });
    const before = result.current[0];
    await arrive(db, { ...(await lookOf(db)), 'desk.nav.closed': { v: true, at: 5 } });
    await quiet();
    expect(result.current[0]).toBe(before);
    await arrive(db, { 'desk.overview.hidden': { v: ['today'], at: Date.now() + 1000 } });
    await waitFor(() => expect(result.current[0]).toEqual(['today']));
  });
});

describe('accounts in one browser', () => {
  it("a tab of the account before leaves the next account's copy alone", async () => {
    const a = await device();
    await start(a);
    localStorage.setItem('ft.lookOwner', 'b');
    await arrive(a, { 'app.theme': { v: 'dark', at: 500 } });
    await quiet();
    expect(localStorage.getItem('ft.theme')).toBeNull();
  });

  it('the next account begins with the defaults, the login page keeps the last look', async () => {
    const a = await device();
    const app = await start(a);
    app.setThemePref('dark');
    await waitFor(async () => expect(await valuesOf(a)).toMatchObject({ 'app.theme': 'dark' }), {
      timeout: 3000,
    });
    app.stop();
    expect(localStorage.getItem('ft.theme')).toBe('dark');
    const b = await device();
    const other = await start(b, 'b');
    expect(other.currentAppearance().theme).toBe('system');
    await quiet();
    expect(await lookOf(b)).toBeNull();
    other.stop();
    const again = await start(a);
    await waitFor(() => expect(again.currentAppearance().theme).toBe('dark'));
  });
});
