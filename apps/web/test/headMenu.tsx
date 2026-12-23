import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { ReactElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { expect } from 'vitest';

/**
 * The one way the twin tests open and read a head's ⋯ (`HeadMenu`; plan 2026-12-koepfe-ein-menue, H1), so
 * every pair of heads is compared by the same measure: item by item its role, words, icon, red or not,
 * disabled or not.
 */

/** Opens the ⋯ named `label` inside `scope` (Radix opens on pointer down) and gives the menu. */
export async function openMenu(scope: HTMLElement, label: RegExp | string): Promise<HTMLElement> {
  const trigger = await within(scope).findByRole('button', { name: label });
  fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false });
  return screen.findByRole('menu');
}

/** Closes the open menu with Escape. */
export async function closeMenu(): Promise<void> {
  fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
  await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
}

/** Opens the ⋯ of the page head and taps the item with these words. */
export async function pickItem(label: RegExp | string, text: RegExp | string): Promise<void> {
  const menu = await openMenu(screen.getByRole('banner'), label);
  fireEvent.click(within(menu).getByText(text));
}

export interface MenuRow {
  kind: string | null;
  text?: string;
  icon?: string;
  red?: boolean;
  disabled?: boolean;
}

/** Item by item: what it is, its words, its icon (the lucide class), red or not, disabled or not. */
export function anatomy(menu: HTMLElement): MenuRow[] {
  return [...menu.children].map((el) => {
    if (el.getAttribute('role') === 'separator') return { kind: 'separator' };
    const icon = [...(el.querySelector('svg')?.classList ?? [])].find((c) => c.startsWith('lucide-'));
    return {
      kind: el.getAttribute('role'),
      text: el.textContent?.trim(),
      icon,
      red: el.getAttribute('data-variant') === 'destructive',
      disabled: el.hasAttribute('data-disabled'),
    };
  });
}

/** The lucide class of an icon of `components/icons.ts`. */
export function lucideOf(icon: ReactElement): string | undefined {
  const box = document.createElement('div');
  const root = createRoot(box);
  flushSync(() => root.render(icon));
  const name = [...(box.querySelector('svg')?.classList ?? [])].find((c) => c.startsWith('lucide-'));
  root.unmount();
  return name;
}

/** The controls of the page head after the back arrow, as their names (the picker as "picker", ⋯ as "menu"). */
export function headControls(): string[] {
  return (
    within(screen.getByRole('banner'))
      .queryAllByRole('button')
      // The back button and a title that is a target (the diary's date inside the h1) are no head controls.
      .filter((b) => b.getAttribute('aria-label') !== 'Zurück' && !b.closest('h1'))
      .map((b) => {
        const label = b.getAttribute('aria-label') ?? b.textContent ?? '';
        if (label.startsWith('Mahlzeit: ')) return 'picker';
        if (label.startsWith('Aktionen für ')) return 'menu';
        return label;
      })
  );
}

const PAGE_MENU = /^Aktionen für /;

/**
 * Opens the page head's ⋯ and gives the item with this name (tap it with `fireEvent.click`). A page reads its
 * pins and its saved thing after its first paint, so an item can come a moment later (longer under load): the
 * menu stays open meanwhile, its items follow the page.
 */
export async function headItem(name: RegExp | string): Promise<HTMLElement> {
  const menu = await openMenu(await screen.findByRole('banner'), PAGE_MENU);
  return within(menu).findByRole('menuitem', { name });
}

/**
 * Waits until the page head's ⋯ holds this item (`headItem`) and closes the menu again: for a test that then
 * reads the whole menu once, or goes on with the page.
 */
export async function untilHeadItem(name: RegExp | string): Promise<void> {
  await headItem(name);
  await closeMenu();
}

/**
 * The page head's ⋯ item by item once it stopped changing (`settledMenu`: the pin or save item comes a moment
 * after the first paint); empty when the head has no ⋯.
 */
export async function headItems(): Promise<MenuRow[]> {
  const banner = await screen.findByRole('banner');
  if (!within(banner).queryByRole('button', { name: PAGE_MENU })) return [];
  return settledMenu(banner, PAGE_MENU);
}

/** Whether a menu item is disabled (Radix marks it, it is no button). */
export const itemDisabled = (item: HTMLElement): boolean => item.getAttribute('aria-disabled') === 'true';

/**
 * The ⋯ named `label` inside `scope` item by item once it stopped changing: a page reads its pins and its
 * saved thing after its first paint, so the pin or save item comes a moment later, longer under load. Opened
 * once and read while it is open: opening it again for every read made most of the work of the twin tests, which
 * ran out of their time under load.
 */
export async function settledMenu(scope: HTMLElement, label: RegExp | string): Promise<MenuRow[]> {
  const menu = await openMenu(scope, label);
  const read = () => JSON.stringify(anatomy(menu));
  let last = read();
  for (let same = 0, tries = 0; same < 3 && tries < 40; tries++) {
    await act(async () => new Promise((r) => setTimeout(r, 60)));
    const now = read();
    same = now === last ? same + 1 : 0;
    last = now;
  }
  await closeMenu();
  return JSON.parse(last) as MenuRow[];
}
