import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { expect } from 'vitest';

/**
 * The one way the vitest files rename the thing of a page (plan 2026-12-koepfe-ein-menue, H4): a tap on
 * the title in the page head (`NameTitle`, „<Name>, Name ändern“) opens "Umbenennen", the name is typed and
 * "Übernehmen" confirms. The twin of the E2E helper `e2e/rename.ts`.
 */

type Wait = { timeout?: number };

/** The title target of the page head („<Name>, Name ändern“). */
export async function findNameTitle(wait?: Wait): Promise<HTMLElement> {
  const banner = await screen.findByRole('banner', {}, wait);
  return within(banner).findByRole('button', { name: /, Name ändern$/ }, wait);
}

/** The name the page head shows. */
export async function shownName(wait?: Wait): Promise<string> {
  return (await findNameTitle(wait)).getAttribute('aria-label')!.replace(/, Name ändern$/, '');
}

/** Opens the name dialog by a tap on the title and gives the dialog. */
export async function openRename(wait?: Wait): Promise<HTMLElement> {
  fireEvent.click(await findNameTitle(wait));
  return screen.findByRole('dialog', { name: 'Umbenennen' });
}

/** Types `name` into the open name dialog (`title`: "Umbenennen" or the save words) and confirms. */
export async function confirmName(name: string, title = 'Umbenennen', confirm = 'Übernehmen'): Promise<void> {
  const dialog = await screen.findByRole('dialog', { name: title });
  fireEvent.change(within(dialog).getByRole('textbox', { name: 'Name' }), { target: { value: name } });
  fireEvent.click(within(dialog).getByRole('button', { name: confirm }));
  await waitFor(() => expect(screen.queryByRole('dialog', { name: title })).toBeNull());
}

/** Renames by the title: tap, type, "Übernehmen". */
export async function renameTo(name: string, wait?: Wait): Promise<void> {
  await openRename(wait);
  await confirmName(name);
}
