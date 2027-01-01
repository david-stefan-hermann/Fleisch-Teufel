import { SETTINGS_ID, uuidv7 } from '@ft/shared';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterContextProvider,
  RouterProvider,
} from '@tanstack/react-router';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SWAPPED_PATHS } from '@/app/desktopPlace';
import { SETTINGS_TILES, settingsPlace } from '@/app/settingsPlace';
import { Page, Section, SectionBody } from '@/components/Page';
import { PageCard } from '@/components/desktop/PageCard';
import { undoChange } from '@/db/change';
import { UserDb, type Change } from '@/db/dexie';
import { DEFAULT_SETTINGS, saveSettings } from '@/db/settings';
import { PhoneCard } from '@/features/desktop/frame/PhoneCard';
import { AccessCard } from '@/features/desktop/settings/AccessCard';
import { areaAt, AREAS } from '@/features/desktop/settings/areas';
import { findSettings } from '@/features/desktop/settings/findSettings';
import { CreditCard, ProfileCard } from '@/features/desktop/settings/PersonCards';
import { ApiError, endpoints, type ShoppingAccess } from '@/lib/api';
import { useTellDirty } from '@/lib/phoneWindow';

/* The page "Einstellungen" of a computer: many cards beside each other write the same record. */

let db: UserDb;
let bolus = true;
vi.mock('@/app/session', () => ({ useDb: () => db, useFeatures: () => ({ bolus }) }));
const ask = vi.hoisted(() => vi.fn<() => Promise<boolean>>());
const notified = vi.hoisted(() => [] as string[]);
const changed = vi.hoisted(() => [] as { what: string; change: unknown }[]);
vi.mock('@/lib/notifyChanged', async (orig) => ({
  ...(await orig<object>()),
  notifyChanged: (_db: unknown, what: string, change: unknown) => void changed.push({ what, change }),
}));
vi.mock('@/lib/notify', async (orig) => {
  const real = await orig<typeof import('@/lib/notify')>();
  const notify = (text: string) => void notified.push(text);
  return { ...real, notify: Object.assign(notify, real.notify) };
});
vi.mock('@/features/desktop/frame/shellContext', () => ({ useShell: () => ({ openPhone: () => {} }) }));
vi.mock('@/features/desktop/frame/phone', () => ({
  usePhonePath: () => '/settings/meals',
  createPhone: () => {
    let dirty = false;
    function Typed() {
      useTellDirty(true);
      return <p>Seite</p>;
    }
    return {
      router: createRouter({
        routeTree: createRootRoute({ component: Typed }),
        history: createMemoryHistory(),
      }),
      path: () => '/settings/meals',
      subscribe: () => () => {},
      closed: () => false,
      dirty: () => dirty,
      tellDirty: (now: boolean) => {
        dirty = now;
      },
      ask,
    };
  },
}));

beforeEach(async () => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  bolus = true;
  changed.length = 0;
  db = new UserDb(`t-${uuidv7()}`);
  const { id: _i, updatedAt: _u, deleted: _d, ...profile } = DEFAULT_SETTINGS;
  await saveSettings(db, { ...profile, sex: 'male', birthDate: '1990-05-01', heightCm: 180 });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
const stored = () => db.settings.get(SETTINGS_ID);
const birth = () => screen.findByLabelText<HTMLInputElement>('Geburtsdatum');

describe('cards beside each other', () => {
  it('writes the birth date alone, over what came in while it was typed', async () => {
    render(<ProfileCard />);
    const field = await birth();
    fireEvent.change(field, { target: { value: '1991-05-01' } });
    // Beside it, from another device or in a second tab (its own connection to the same database).
    const tab = new UserDb(db.name);
    await act(() => saveSettings(tab, { heightCm: 175, sex: 'female', dayStartHour: 3 }));
    await waitFor(() =>
      expect(screen.getByRole('radio', { name: 'Weiblich' }).getAttribute('aria-checked')).toBe('true'),
    );
    expect(field.value).toBe('1991-05-01');
    expect((await stored())!.birthDate).toBe('1990-05-01');
    fireEvent.blur(field);
    await waitFor(async () => expect((await stored())!.birthDate).toBe('1991-05-01'));
    expect(await stored()).toMatchObject({ heightCm: 175, sex: 'female', dayStartHour: 3 });
    tab.close();
  });
  it('follows a new value while nothing is typed', async () => {
    render(<ProfileCard />);
    const field = await birth();
    await act(() => saveSettings(db, { birthDate: '1980-01-02' }));
    await waitFor(() => expect(field.value).toBe('1980-01-02'));
    fireEvent.focus(field);
    fireEvent.blur(field);
    expect((await stored())!.birthDate).toBe('1980-01-02');
  });
  it.each(['pagehide', 'visibilitychange'])(
    'saves a whole date on %s while the field has the focus, never an impossible one',
    async (event) => {
      render(<ProfileCard />);
      const field = await birth();
      const hidden = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
      const leave = () =>
        act(() => void (event === 'visibilitychange' ? document : window).dispatchEvent(new Event(event)));
      fireEvent.change(field, { target: { value: '0019-05-01' } });
      leave();
      expect(field.value).toBe('0019-05-01');
      expect((await stored())!.birthDate).toBe('1990-05-01');
      fireEvent.change(field, { target: { value: '1992-05-01' } });
      leave();
      await waitFor(async () => expect((await stored())!.birthDate).toBe('1992-05-01'));
      hidden.mockRestore();
    },
  );
  it('writes after a reload what the page could not write any more, unless something newer came', async () => {
    const key = `ft.draft.${db.name}.birthDate`;
    sessionStorage.setItem(key, JSON.stringify({ v: '1993-05-01', was: '1990-05-01' }));
    const page = render(<ProfileCard />);
    await waitFor(async () => expect((await stored())!.birthDate).toBe('1993-05-01'));
    expect(sessionStorage.getItem(key)).toBeNull();
    page.unmount();
    sessionStorage.setItem(key, JSON.stringify({ v: '1994-05-01', was: '1990-05-01' }));
    render(<ProfileCard />);
    await birth();
    await waitFor(() => expect(sessionStorage.getItem(key)).toBeNull());
    expect((await stored())!.birthDate).toBe('1993-05-01');
  });
  it('saves a typed date when the page goes away, never an impossible one', async () => {
    const page = render(<ProfileCard />);
    fireEvent.change(await birth(), { target: { value: '1992-05-01' } });
    page.unmount();
    await waitFor(async () => expect((await stored())!.birthDate).toBe('1992-05-01'));
    render(<ProfileCard />);
    const field = await birth();
    fireEvent.change(field, { target: { value: '0019-05-01' } });
    fireEvent.blur(field);
    expect(await screen.findByText('Bitte das ganze Datum eingeben')).toBeTruthy();
    cleanup();
    await act(() => new Promise((r) => setTimeout(r, 30)));
    expect((await stored())!.birthDate).toBe('1992-05-01');
  });
  it('writes each switch alone', async () => {
    await saveSettings(db, { addExerciseCalories: true, addStepsCalories: true });
    render(<CreditCard />);
    const training = await screen.findByRole('switch', { name: 'Training aufs Ziel anrechnen' });
    const steps = screen.getByRole('switch', { name: 'Schritte aufs Ziel anrechnen' });
    // Two quick ones: the second does not write the first one's old value.
    fireEvent.click(training);
    fireEvent.click(steps);
    await waitFor(async () =>
      expect(await stored()).toMatchObject({ addExerciseCalories: false, addStepsCalories: false }),
    );
    expect(await stored()).toMatchObject({ birthDate: '1990-05-01', heightCm: 180 });
  });
});

describe('the range of the glucose page', () => {
  const field = (name: 'Von' | 'Bis') => screen.findByLabelText<HTMLInputElement>(name);
  async function show() {
    render(<CreditCard />);
    return { low: await field('Von'), high: await field('Bis') };
  }
  const type = (input: HTMLInputElement, value: string) => fireEvent.change(input, { target: { value } });
  const range = async () => {
    const s = (await stored())!;
    return [s.glucoseLowMmol, s.glucoseHighMmol];
  };
  const settle = () => act(() => new Promise((r) => setTimeout(r, 30)));

  it('shows the usual limits, and is not there without the feature', async () => {
    const { low, high } = await show();
    expect(screen.getByRole('heading', { name: 'Zielbereich Blutzucker' })).toBeTruthy();
    expect([low.value, high.value]).toEqual(['3,9', '10,0']);
    cleanup();
    bolus = false;
    render(<CreditCard />);
    await screen.findByText('Gewichtseingabe (Maßband)');
    expect(screen.queryByText('Zielbereich Blutzucker')).toBeNull();
  });
  it('is saved by leaving the field or Enter, alone, and can be taken back', async () => {
    const { low, high } = await show();
    type(low, '4,5');
    await settle();
    expect(await range()).toEqual([null, null]);
    fireEvent.blur(low);
    await waitFor(async () => expect(await range()).toEqual([4.5, null]));
    type(high, '8,04');
    fireEvent.keyDown(high, { key: 'Enter' });
    await waitFor(async () => expect(await range()).toEqual([4.5, 8]));
    await waitFor(() => expect(high.value).toBe('8,0'));
    expect(await stored()).toMatchObject({ birthDate: '1990-05-01', heightCm: 180 });
    expect(changed.map((c) => c.what)).toEqual(['Zielbereich', 'Zielbereich']);
    await act(() => undoChange(db, changed[0]!.change as Change));
    await waitFor(() => expect(low.value).toBe('3,9'));
    expect(await range()).toEqual([null, 8]);
  });
  it('refuses what is out of the limits or not below the other one, Esc takes it back', async () => {
    const { low, high } = await show();
    const refused = async (input: HTMLInputElement, value: string, text: string) => {
      type(input, value);
      fireEvent.blur(input);
      expect(await screen.findByText(text)).toBeTruthy();
      await settle();
      fireEvent.keyDown(input, { key: 'Escape' });
      expect(screen.queryByText(text)).toBeNull();
    };
    await refused(low, '2,9', 'Zwischen 3 und 7 mmol/l');
    await refused(low, '7,1', 'Zwischen 3 und 7 mmol/l');
    await refused(high, '4,9', 'Zwischen 5 und 15 mmol/l');
    await refused(high, '15,1', 'Zwischen 5 und 15 mmol/l');
    expect([low.value, high.value]).toEqual(['3,9', '10,0']);
    expect(await range()).toEqual([null, null]);
    await act(() => saveSettings(db, { glucoseHighMmol: 5.5 }));
    await waitFor(() => expect(high.value).toBe('5,5'));
    await refused(low, '5,5', 'Zwischen 3 und 5,4 mmol/l');
    await act(() => saveSettings(db, { glucoseLowMmol: 6, glucoseHighMmol: 9 }));
    await waitFor(() => expect(low.value).toBe('6,0'));
    await refused(high, '6', 'Zwischen 6,1 und 15 mmol/l');
    expect(await range()).toEqual([6, 9]);
  });
  it('goes back to the usual limit when emptied; the same value again saves nothing', async () => {
    await saveSettings(db, { glucoseLowMmol: 5 });
    const { low, high } = await show();
    expect(low.value).toBe('5,0');
    type(low, '');
    fireEvent.blur(low);
    await waitFor(async () => expect(await range()).toEqual([null, null]));
    await waitFor(() => expect(low.value).toBe('3,9'));
    changed.length = 0;
    for (const value of ['', '10', '10,04']) {
      type(high, value);
      fireEvent.blur(high);
      await settle();
      expect(high.value).toBe('10,0');
    }
    expect(changed).toEqual([]);
    expect(await range()).toEqual([null, null]);
  });
});

describe('leaving a card with something typed', () => {
  async function start() {
    const root = createRootRoute({ component: Outlet });
    const more = createRoute({
      getParentRoute: () => root,
      path: '/more',
      validateSearch: (s: Record<string, unknown>): { at?: string } =>
        typeof s.at === 'string' ? { at: s.at } : {},
      component: () => (
        <PhoneCard
          title="Mahlzeiten-Namen"
          target={{ to: '/settings/meals' }}
          keeps={({ pathname, search }) =>
            pathname === '/more' && areaAt(settingsPlace((search as { at?: string }).at)).key === 'person'
          }
        />
      ),
    });
    const other = createRoute({ getParentRoute: () => root, path: '/goals', component: () => null });
    const app = createRouter({
      routeTree: root.addChildren([more, other]),
      history: createMemoryHistory({ initialEntries: ['/more'] }),
    });
    render(<RouterProvider router={app as never} />);
    expect(await screen.findByText('Nicht gespeichert')).toBeTruthy();
    // A navigation that is stopped never ends.
    const go = (to: string, search = {}) =>
      act(async () => {
        void app.navigate({ to, search } as never);
        await new Promise((r) => setTimeout(r, 40));
      });
    return { app, go };
  }
  it('asks before another area and another page, not before a card beside it', async () => {
    ask.mockReset().mockResolvedValue(false);
    const { app, go } = await start();
    await go('/more', { at: 'poses' });
    expect(ask).not.toHaveBeenCalled();
    expect(app.state.location.search).toEqual({ at: 'poses' });
    await go('/more', { at: 'account' });
    expect(ask).toHaveBeenCalledTimes(1);
    await go('/goals');
    expect(ask).toHaveBeenCalledTimes(2);
    expect(app.state.location.href).toBe('/more?at=poses');
    ask.mockResolvedValue(true);
    await go('/more', { at: 'account' });
    expect(app.state.location.search).toEqual({ at: 'account' });
  });
});

describe('places', () => {
  it('has a card for every settings page of the phone, and its address leads there', () => {
    const cards = AREAS.flatMap((a) => a.cards.map((c) => c.key));
    for (const [tile, path] of Object.entries(SETTINGS_TILES)) {
      expect(cards).toContain(tile);
      expect(SWAPPED_PATHS.has(path)).toBe(true);
      expect(settingsPlace(tile)).toBe(tile);
    }
    expect(settingsPlace('nonsense')).toBeUndefined();
    expect(areaAt(undefined).key).toBe('person');
    expect(areaAt('credit').key).toBe('person');
    expect(areaAt('reminder').key).toBe('connections');
  });
  it('finds cards by their words, only those the account has', () => {
    const all = { assistant: true, bolus: true };
    const hits = (q: string, offers = all) => findSettings(AREAS, offers, q).map((h) => h.label);
    expect(hits('')).toHaveLength(7);
    expect(hits('maßband')).toEqual(['Anrechnung']);
    expect(hits('zielbereich')).toEqual(['Anrechnung']);
    expect(hits('zielbereich', { ...all, bolus: false })).toEqual([]);
    expect(hits('blutz')).toEqual(['Anrechnung', 'Blutzucker']);
    expect(hits('blutz', { ...all, bolus: false })).toEqual([]);
    expect(hits('verbind')).toEqual(['Verbindungen']);
    expect(hits('konto')).toEqual(['Konto']);
    expect(hits('app-icon')).toEqual(['Aussehen am Desktop']);
  });
});

it('says a title once', () => {
  const card = (title: string, bare?: boolean) => (
    <PageCard title="Posen" path="/x" dirty={false} onDiscard={() => {}} bare={bare}>
      <Page title="Posen">
        <Section title={title}>
          <SectionBody>Vorne</SectionBody>
        </Section>
      </Page>
    </PageCard>
  );
  const router = createRouter({ routeTree: createRootRoute(), history: createMemoryHistory() });
  const { rerender } = render(card('Posen'), {
    wrapper: ({ children }) => (
      <RouterContextProvider router={router as never}>{children}</RouterContextProvider>
    ),
  });
  expect(screen.getAllByRole('heading').map((h) => h.textContent)).toEqual(['Posen']);
  rerender(card('Liste'));
  expect(screen.getAllByRole('heading')).toHaveLength(2);
  rerender(card('Liste', true));
  expect(screen.getAllByRole('heading')).toHaveLength(1);
});

describe('accesses to the shopping lists', () => {
  let server: ShoppingAccess[];
  beforeEach(() => {
    server = [{ id: 'a', name: 'Home Assistant', createdAt: Date.now(), lastUsedAt: null }];
    vi.spyOn(endpoints, 'shoppingAccesses').mockImplementation(async () => ({ tokens: [...server] }));
    vi.spyOn(endpoints, 'createShoppingAccess').mockImplementation(async (name, replaces) => {
      server = server.filter((a) => a.id !== replaces);
      server.push({ id: 'b', name, createdAt: Date.now(), lastUsedAt: null });
      return { id: 'b', name, token: `ftsl_${name}` };
    });
    vi.spyOn(endpoints, 'deleteShoppingAccess').mockImplementation(async (id) => {
      server = server.filter((a) => a.id !== id);
      return { ok: true };
    });
  });
  const confirm = async (label: string) => {
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: label }));
  };

  it('replaces one after a question and shows the new token once', async () => {
    render(<AccessCard />);
    fireEvent.click(await screen.findByRole('button', { name: 'Zugang ersetzen' }));
    expect(endpoints.createShoppingAccess).not.toHaveBeenCalled();
    await confirm('Ersetzen');
    expect(await screen.findByText('ftsl_Home Assistant')).toBeTruthy();
    expect(endpoints.createShoppingAccess).toHaveBeenCalledWith('Home Assistant', 'a');
    expect(screen.getAllByRole('heading', { name: 'Home Assistant' })).toHaveLength(1);
    cleanup();
    render(<AccessCard />);
    expect(await screen.findByText('noch nie')).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/ftsl_/);
  });
  const held = () => document.querySelector('[data-holds-page]');
  it('holds the page while a new token is on the screen', async () => {
    render(<AccessCard />);
    fireEvent.click(await screen.findByRole('button', { name: 'Zugang ersetzen' }));
    expect(held()).toBeNull();
    await confirm('Ersetzen');
    await screen.findByText('ftsl_Home Assistant');
    expect(held()).not.toBeNull();
  });
  it('says that the access to replace is gone, and shows what there is', async () => {
    vi.mocked(endpoints.createShoppingAccess).mockImplementation(async () => {
      server = [{ id: 'c', name: 'Skript', createdAt: Date.now(), lastUsedAt: null }];
      throw new ApiError(404, 'not_found');
    });
    render(<AccessCard />);
    fireEvent.click(await screen.findByRole('button', { name: 'Zugang ersetzen' }));
    await confirm('Ersetzen');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByRole('heading', { name: 'Skript' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Home Assistant' })).toBeNull();
    expect(notified).toContain('Diesen Zugang gibt es nicht mehr');
  });
  it('deletes one after a question', async () => {
    render(<AccessCard />);
    fireEvent.click(await screen.findByRole('button', { name: 'Zugang löschen' }));
    await confirm('Löschen');
    expect(await screen.findByText('nicht eingerichtet')).toBeTruthy();
    expect(server).toEqual([]);
  });
});
