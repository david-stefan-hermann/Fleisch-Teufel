import 'fake-indexeddb/auto';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createBrowserHistory, createRootRoute, createRoute, createRouter } from '@tanstack/react-router';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { PickList } from '@/components/desktop/PickList';
import { startNearClick } from '@/components/desktop/nearClick';
import { dayFrom } from '@/features/desktop/frame/finder';
import { LogMenu, openLogMenu } from '@/features/desktop/frame/LogMenu';
import { createPhone, type Phone } from '@/features/desktop/frame/phone';
import type { ShellApi } from '@/features/desktop/frame/shellContext';
import { holdWindowEntry } from '@/features/desktop/frame/windowEntry';

beforeAll(() => {
  window.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});
afterEach(cleanup);
const wait = (ms = 20) => act(() => new Promise((r) => setTimeout(r, ms)));

describe('the day typed into the command palette', () => {
  it.each([
    ['heute', '2026-12-31'],
    ['Gestern', '2026-12-30'],
    ['10.12.', '2026-12-10'],
    ['1.2', '2026-02-01'],
    ['10.12.2025', '2025-12-10'],
    ['31.2.', null],
    ['1.1.2027', null],
    ['hafer', null],
  ])('%s', (typed, day) => expect(dayFrom(typed, '2026-12-31')).toBe(day));
  it('is the last one that has been when the year is missing', () => {
    expect(dayFrom('10.12.', '2027-01-03')).toBe('2026-12-10');
  });
});

/** A window at `/add` with a form behind it whose blocker answers `asks()`. */
function openForm(asks: () => boolean | Promise<boolean>) {
  const phone = createPhone({ to: '/add', search: { date: '2026-12-31', meal: 0 } });
  phone.router.history.push('/custom-foods');
  phone.router.history.block({ blockerFn: async () => asks() });
  return phone;
}

describe('the history of a phone window', () => {
  it('closes from its first page and names the page it opened with', async () => {
    const phone = createPhone({ to: '/food/$foodId', params: { foodId: 'a' }, search: { q: 'x' } });
    expect(phone.path()).toBe('/food/a');
    expect(phone.router.history.location.search).toBe('?q=x');
    await phone.back();
    expect(phone.closed()).toBe(true);
  });
  it('goes one page back, and closes all of it at once', async () => {
    const phone = openForm(() => false);
    await phone.back();
    expect(phone.path()).toBe('/add');
    phone.router.history.push('/meals');
    await phone.close();
    expect(phone.closed()).toBe(true);
  });
  it.each(['back', 'close'] as const)('stays while the page has something to ask (%s)', async (way) => {
    const phone = openForm(() => true);
    await phone[way]();
    expect(phone.path()).toBe('/custom-foods');
  });
  it('asks once, however often back is pressed meanwhile', async () => {
    let answer: (stay: boolean) => void = () => {};
    const asks = vi.fn(() => new Promise<boolean>((r) => (answer = r)));
    const phone = openForm(asks);
    const first = phone.back();
    await phone.back();
    await phone.close();
    expect(asks).toHaveBeenCalledTimes(1);
    answer(false);
    await first;
    expect(phone.path()).toBe('/add');
  });
  it('takes the focus from a field first, so what was typed counts', async () => {
    const phone = openForm(() => false);
    const box = document.createElement('div');
    box.dataset.phoneScroll = '';
    const field = box.appendChild(document.createElement('input'));
    document.body.append(box);
    const left = vi.fn(() => expect(phone.path()).toBe('/custom-foods'));
    field.addEventListener('blur', left);
    field.focus();
    await phone.back();
    expect(left).toHaveBeenCalledOnce();
    expect(phone.path()).toBe('/add');
    box.remove();
  });
});

describe('an open window in the history of the browser', () => {
  const setup = async () => {
    window.history.replaceState(null, '', '/below');
    const history = createBrowserHistory();
    const root = createRootRoute();
    const below = createRoute({ getParentRoute: () => root, path: '/below' });
    const app = createRouter({ routeTree: root.addChildren([below]), history });
    await app.load();
    return { app, history };
  };
  const closing = (phone: Phone, end: () => void) => phone.subscribe(() => phone.closed() && end());

  it('closes the window with the back button and stays on the page', async () => {
    const { app, history } = await setup();
    const at = history.location.state.__TSR_index;
    const phone = createPhone({ to: '/add' });
    const end = holdWindowEntry(app, phone);
    closing(phone, end);
    await wait();
    expect(history.location.state.__TSR_index).toBe(at + 1);
    window.history.back();
    await vi.waitFor(() => expect(phone.closed()).toBe(true));
    await vi.waitFor(() => expect(history.location.state.__TSR_index).toBe(at));
    expect(history.location.pathname).toBe('/below');
    history.destroy();
  });
  it('keeps the window and its entry while something is unsaved', async () => {
    const { app, history } = await setup();
    const at = history.location.state.__TSR_index;
    const phone = openForm(() => true);
    const end = holdWindowEntry(app, phone);
    await wait();
    window.history.back();
    await wait(60);
    window.history.back();
    await wait(60);
    expect(phone.path()).toBe('/custom-foods');
    expect(history.location.state.__TSR_index).toBe(at + 1);
    end();
    await wait(60);
    history.destroy();
  });
  it('leaves out a page below with unsaved changes of its own', async () => {
    const { app, history } = await setup();
    const below = vi.fn(async () => true);
    history.block({ blockerFn: below });
    const phone = createPhone({ to: '/add' });
    closing(phone, holdWindowEntry(app, phone));
    await wait();
    window.history.back();
    await vi.waitFor(() => expect(phone.closed()).toBe(true));
    await wait(60);
    expect(below).not.toHaveBeenCalled();
    history.destroy();
  });
  it('asks before the app goes to another page, not when a page gives way to its twin', async () => {
    const { app, history } = await setup();
    let stay = true;
    const phone = openForm(() => stay);
    const end = holdWindowEntry(app, phone);
    await wait();
    history.push('/other');
    await wait();
    expect(history.location.pathname).toBe('/below');
    history.replace('/twin');
    await wait();
    expect(history.location.pathname).toBe('/twin');
    expect(phone.closed()).toBe(false);
    stay = false;
    history.push('/other');
    await wait();
    expect(history.location.pathname).toBe('/other');
    expect(phone.closed()).toBe(true);
    end();
    await wait(60);
    expect(history.location.pathname).toBe('/other');
    history.destroy();
  });
});

const shell = () => ({
  openPalette: vi.fn(),
  openLog: vi.fn(),
  openWeight: vi.fn(),
  openTraining: vi.fn(),
  openPhone: vi.fn(),
  openShortcuts: vi.fn(),
});

describe('"Eintragen"', () => {
  it('has the three tiles of the add sheet in its order, with the food in the focus', async () => {
    const api = shell();
    expect(openLogMenu()).toBe(false);
    render(<LogMenu shell={api satisfies ShellApi} />);
    act(() => void openLogMenu());
    await wait();
    expect(screen.getAllByRole('button', { name: /.+ eintragen/ }).map((b) => b.textContent)).toEqual([
      'Gewicht eintragen',
      'Essen eintragen',
      'Training eintragen',
    ]);
    expect(document.activeElement?.textContent).toBe('Essen eintragen');
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowRight' });
    expect(document.activeElement?.textContent).toBe('Training eintragen');
  });
  it.each([
    ['e', 'openLog'],
    ['g', 'openWeight'],
    ['t', 'openTraining'],
  ] as const)('opens its window with %s', async (key, call) => {
    const api = shell();
    render(<LogMenu shell={api} />);
    act(() => void openLogMenu());
    await wait();
    fireEvent.keyDown(document.activeElement!, { key });
    expect(api[call]).toHaveBeenCalledOnce();
    expect(screen.queryByText('Essen eintragen')).toBeNull();
  });
});

describe('PickList', () => {
  it('takes the chosen match with Enter and goes round with the arrows', () => {
    const picked: string[] = [];
    const items = ['a', 'b', 'c'].map((key) => ({ key, label: key, onPick: () => picked.push(key) }));
    render(<PickList label="L" placeholder="" query="" onQuery={() => {}} items={items} empty="nichts" />);
    Element.prototype.scrollIntoView = () => {};
    const field = screen.getByRole('combobox');
    fireEvent.keyDown(field, { key: 'Enter' });
    fireEvent.keyDown(field, { key: 'ArrowUp' });
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(picked).toEqual(['a', 'c']);
  });
});

describe('windows beside the click', () => {
  const dialog = () => {
    const el = document.createElement('div');
    el.dataset.slot = 'dialog-content';
    document.body.append(el);
    return el;
  };
  it('places only while it runs and gives the place back at its end', async () => {
    const phone = dialog();
    await wait();
    expect(phone.dataset.near).toBeUndefined();
    phone.remove();
    const stop = startNearClick();
    fireEvent.pointerDown(document.body, { clientX: 100, clientY: 50 });
    const el = dialog();
    await wait(0);
    // Pressed inside while it is still being placed: it stays beside the click that opened it.
    fireEvent.pointerDown(el, { clientX: 300, clientY: 321 });
    await wait(80);
    expect(el.style.top).toBe('50px');
    expect(el.dataset.near).toBe('open');
    stop();
    expect(el.dataset.near).toBeUndefined();
    expect(el.style.left).toBe('');
    el.remove();
  });
});
