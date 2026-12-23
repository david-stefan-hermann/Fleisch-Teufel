import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CheckItemRow } from '@/components/CheckItemRow';
import { HeadMenu, orderHeadItems } from '@/components/HeadMenu';
import { ItemList, ItemRow } from '@/components/ItemRow';
import { SelectionClose } from '@/components/SelectionClose';
import { SectionToggle } from '@/components/tappable';
import { Collapsible, CollapsibleContent } from '@/components/ui/collapsible';
import { useSelection } from '@/hooks/useSelection';
import { openMenu } from './headMenu';

/** The pieces of a list whose entries are ticked off: `CheckItemRow`, the head of a group, the selection. */

afterEach(cleanup);

const none = () => {};

describe('CheckItemRow', () => {
  it('the circle ticks off, only the pencil changes, and no control is inside another', () => {
    const onDone = vi.fn();
    const onEdit = vi.fn();
    const { container } = render(
      <ItemList onPage lines="all">
        <CheckItemRow
          text="Eiklar"
          done={false}
          onDone={onDone}
          onEdit={onEdit}
          leading={<button type="button">Foto</button>}
        />
      </ItemList>,
    );
    fireEvent.click(screen.getByRole('checkbox', { name: '„Eiklar“ erledigt' }));
    expect(onDone).toHaveBeenCalledWith(true);
    fireEvent.click(screen.getByRole('button', { name: 'Foto' }));
    fireEvent.click(screen.getByText('Eiklar'));
    expect(onEdit).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '„Eiklar“ ändern' }));
    expect(onEdit).toHaveBeenCalledOnce();
    expect(container.querySelector('button button')).toBeNull();
  });

  it('while selecting circle and pencil are gone and the row chooses, its photo does not', () => {
    const onCheck = vi.fn();
    render(
      <ItemList>
        <CheckItemRow
          text="Eiklar"
          done
          onDone={none}
          onEdit={none}
          leading={<button type="button">Foto</button>}
          select={{ active: true, checked: false, onCheck, label: '„Eiklar“ auswählen' }}
        />
      </ItemList>,
    );
    expect(screen.queryByRole('checkbox', { name: '„Eiklar“ erledigt' })).toBeNull();
    expect(screen.queryByRole('button', { name: '„Eiklar“ ändern' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Foto' }));
    expect(onCheck).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Eiklar'));
    expect(onCheck).toHaveBeenCalledWith(true);
  });
});

describe('ItemList lines', () => {
  it('"all" draws the line under every row, else only between rows', () => {
    const list = (lines?: 'all') => {
      const { container } = render(
        <ItemList lines={lines}>
          <ItemRow title="a" />
        </ItemList>,
      );
      return container.querySelector('ul')!.className;
    };
    expect(list('all')).toBe('*:border-b *:border-border/70');
    expect(list()).toBe('divide-y divide-border/70');
  });
});

describe('SectionToggle onPage', () => {
  it('pencil, menu and switch are three targets beside each other, the heading names the group', () => {
    const onEdit = vi.fn();
    const { container } = render(
      <Collapsible defaultOpen>
        <SectionToggle onPage count={2} onEdit={onEdit} action={<button type="button">Menü</button>}>
          Kühlregal
        </SectionToggle>
        <CollapsibleContent>Inhalt</CollapsibleContent>
      </Collapsible>,
    );
    expect(container.querySelector('button button, h2 h2')).toBeNull();
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Kühlregal');
    fireEvent.click(screen.getByRole('button', { name: '„Kühlregal“ ändern' }));
    expect(onEdit).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: 'Menü' }));
    const toggle = screen.getByRole('button', { name: 'Kühlregal, 2' });
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText('Inhalt')).toBeNull();
  });
});

describe('HeadMenu for a selection', () => {
  it('"ai" and "arrange" stand before "view", the red item last', () => {
    const kinds = orderHeadItems([
      { kind: 'destructive', label: 'd' },
      { kind: 'view', label: 'v' },
      { kind: 'arrange', label: 'g' },
      { kind: 'ai', label: 'k' },
      { kind: 'edit', label: 'e' },
    ]).map((i) => i.kind);
    expect(kinds).toEqual(['edit', 'ai', 'arrange', 'view', 'destructive']);
  });

  it('a waiting item says why under its word', async () => {
    render(
      <HeadMenu
        label="Aktionen"
        items={[{ kind: 'ai', label: 'Mit KI sortieren', disabled: true, note: 'Offline' }]}
      />,
    );
    const item = within(await openMenu(document.body, 'Aktionen')).getByRole('menuitem');
    expect(item.getAttribute('aria-disabled')).toBe('true');
    expect(within(item).getByText('Offline')).toBeTruthy();
  });

  it('an item that leads to a field closes the menu first and leaves the focus there', async () => {
    render(
      <>
        <HeadMenu
          label="Aktionen"
          items={[
            {
              kind: 'arrange',
              label: 'Gruppieren',
              toField: true,
              onSelect: () => screen.getByRole('textbox', { hidden: true }).focus(),
            },
          ]}
        />
        <textarea aria-label="Feld" />
      </>,
    );
    fireEvent.click(within(await openMenu(document.body, 'Aktionen')).getByRole('menuitem'));
    // In the same event: iOS opens the keyboard only inside the tap.
    expect(document.activeElement?.tagName).toBe('TEXTAREA');
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    await act(async () => new Promise((r) => setTimeout(r, 50)));
    expect(document.activeElement?.tagName).toBe('TEXTAREA');
  });

  it('the X beside it is no action of the head', () => {
    const onClose = vi.fn();
    render(<SelectionClose onClose={onClose} />);
    const x = screen.getByRole('button', { name: 'Auswahl beenden' });
    expect(x.hasAttribute('data-head-indicator')).toBe(true);
    fireEvent.click(x);
    expect(onClose).toHaveBeenCalledOnce();
  });
});

describe('useSelection', () => {
  it('chooses and unchooses several at once and forgets them at the end', () => {
    const { result } = renderHook(() => useSelection());
    act(() => {
      result.current.start();
      result.current.toggle(['a', 'b', 'c'], true);
      result.current.toggle(['b'], false);
    });
    expect(result.current.active).toBe(true);
    expect([...result.current.chosen]).toEqual(['a', 'c']);
    act(() => result.current.end());
    expect(result.current.active).toBe(false);
    expect(result.current.chosen.size).toBe(0);
  });
});
