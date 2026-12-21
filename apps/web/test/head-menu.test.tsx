import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { HeadMenu } from '@/components/HeadMenu';
import { closeMenu, openMenu } from './headMenu';

afterEach(cleanup);

/** A save item whose words change with the state outside (attached, then the saved thing went away). */
function Changing() {
  const [attached, setAttached] = useState(true);
  return (
    <>
      <button type="button" onClick={() => setAttached(false)}>
        weg
      </button>
      <HeadMenu
        label="Aktionen für Bowl"
        items={[
          {
            kind: 'save',
            label: attached ? '„Bowl“ aktualisieren' : 'Als Meal speichern',
            dialog: ({ open }) => (open ? <p role="dialog">Speichern-Dialog</p> : null),
          },
        ]}
      />
    </>
  );
}

/** A save item that goes away while its dialog is open (the thing now equals its saved one) and comes back. */
function Vanishing() {
  const [shown, setShown] = useState(true);
  return (
    <>
      <button type="button" onClick={() => setShown((v) => !v)}>
        wechseln
      </button>
      <HeadMenu
        label="Aktionen für Bowl"
        items={[
          { kind: 'copy', label: 'Kopieren', onSelect: () => {} },
          shown && {
            kind: 'save',
            label: 'Als Meal speichern',
            dialog: ({ open }) => (open ? <p role="dialog">Speichern-Dialog</p> : null),
          },
        ]}
      />
    </>
  );
}

describe('HeadMenu', () => {
  it('a dialog whose item went away does not open by itself when the item comes back', async () => {
    render(<Vanishing />);
    const menu = await openMenu(document.body, 'Aktionen für Bowl');
    fireEvent.click(within(menu).getByText('Als Meal speichern'));
    expect(await screen.findByRole('dialog')).toBeTruthy();
    const toggle = screen.getByRole('button', { name: 'wechseln', hidden: true });
    fireEvent.click(toggle);
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(toggle);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  it('an open dialog of an item stays open when the item changes its words', async () => {
    render(<Changing />);
    const menu = await openMenu(document.body, 'Aktionen für Bowl');
    fireEvent.click(within(menu).getByText('„Bowl“ aktualisieren'));
    expect(await screen.findByRole('dialog')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'weg', hidden: true }));
    expect(screen.getByRole('dialog').textContent).toBe('Speichern-Dialog');
  });

  it('two items of one kind keep their order and their own keys', async () => {
    render(
      <HeadMenu
        label="Aktionen für Fotos"
        items={[
          { kind: 'view', label: 'Auswählen', onSelect: () => {} },
          { kind: 'add', label: 'Fotos hochladen', onSelect: () => {} },
          { kind: 'view', label: 'Fotos zeigen', onSelect: () => {} },
        ]}
      />,
    );
    const menu = await openMenu(document.body, 'Aktionen für Fotos');
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((i) => i.textContent?.trim()),
    ).toEqual(['Fotos hochladen', 'Auswählen', 'Fotos zeigen']);
    await closeMenu();
  });
});
