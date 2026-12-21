import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ItemList, ItemRow, RowAction } from '@/components/ItemRow';
import { ListHeading, Section } from '@/components/Page';
import { RowArrow } from '@/components/tappable';

/** Library hand-overs of the design system review: ItemRow padding and selection, RowAction, Section, ListHeading. */

afterEach(cleanup);

async function renderInRouter(ui: ReactNode) {
  const root = createRootRoute();
  const page = createRoute({ getParentRoute: () => root, path: '/', component: () => ui });
  const other = createRoute({ getParentRoute: () => root, path: '/meals', component: () => null });
  const router = createRouter({
    routeTree: root.addChildren([page, other]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  const result = render(<RouterProvider router={router} />);
  await router.load();
  return { ...result, router };
}

describe('ItemRow before a trailing action', () => {
  it('a button row keeps 8 px before the action instead of 16 px', () => {
    render(
      <ItemList>
        <ItemRow title="Magerquark Hausmarke" onOpen={() => {}} trailing={<button>X</button>} />
      </ItemList>,
    );
    const open = screen.getByRole('button', { name: 'Magerquark Hausmarke' });
    expect(open.className).toMatch(/(^| )pr-2( |$)/);
  });

  it('a button row without an action keeps its 16 px', () => {
    render(
      <ItemList>
        <ItemRow title="Apfel" onOpen={() => {}} />
      </ItemList>,
    );
    expect(screen.getByRole('button', { name: 'Apfel' }).className).not.toMatch(/(^| )pr-2( |$)/);
  });
});

describe('RowAction', () => {
  it('is 40 px tall by default, as in production', () => {
    render(<RowAction>Abmelden</RowAction>);
    const button = screen.getByRole('button', { name: 'Abmelden' });
    expect(button.className).toContain('h-10');
    expect(button.className).not.toContain('h-8');
  });
});

describe('Section', () => {
  it('ends a header action 12 px from the edge: a 36 px head icon centres its glyph on the end line', () => {
    render(
      <Section title="Gewicht" action={<button>Alle löschen</button>}>
        <p>x</p>
      </Section>,
    );
    const mark = screen.getByRole('button', { name: 'Alle löschen' }).parentElement!;
    expect(mark.hasAttribute('data-section-action')).toBe(true);
    // The one head cluster (plan 2026-12-koepfe-ein-menue, H6): keeps its width, icons one pitch apart.
    expect(mark.className).toMatch(/(^| )head-icons( |$)/);
    expect(mark.hasAttribute('data-head-cluster')).toBe(true);
    const head = mark.parentElement!;
    expect(head.className).toMatch(/(^| )pr-3( |$)/);
    expect(head.className).toMatch(/(^| )pl-4( |$)/);
  });

  it('keeps 16 px on the right without an action', () => {
    render(
      <Section title="Gewicht">
        <p>x</p>
      </Section>,
    );
    const head = screen.getByRole('heading', { name: 'Gewicht' }).parentElement!.parentElement!;
    expect(head.className).toMatch(/(^| )pr-4( |$)/);
  });
});

describe('ListHeading', () => {
  it('starts on the page edge, where the text of the rows starts (no px-1)', () => {
    render(<ListHeading>Alle Sportarten</ListHeading>);
    const h = screen.getByRole('heading', { name: 'Alle Sportarten' });
    expect(h.className).not.toMatch(/px-1/);
    expect(h.className).toContain('pt-2');
  });

  it('inset drops only the top space', () => {
    render(<ListHeading inset>Zuletzt hier</ListHeading>);
    const h = screen.getByRole('heading', { name: 'Zuletzt hier' });
    expect(h.className).toContain('pt-0');
    expect(h.className).not.toMatch(/px-/);
  });
});

describe('ItemRow select', () => {
  function Photos({ onDelete = () => {} }: { onDelete?: () => void }) {
    const [active, setActive] = useState(false);
    const [checked, setChecked] = useState(false);
    return (
      <>
        <button onClick={() => setActive((a) => !a)}>Auswählen</button>
        <ItemList label="Fotos">
          <ItemRow
            data-photo="p1"
            className="select-none"
            title="07:42"
            to={{ to: '/meals' }}
            openLabel="Sa. 28.11. · 07:42"
            openIcon={<RowArrow />}
            select={{ active, checked, onCheck: setChecked, label: 'Sa. 28.11. · 07:42 auswählen' }}
            onDelete={onDelete}
          />
        </ItemList>
      </>
    );
  }

  it('keeps the link element, shows a named checkbox, toggles on a row click', async () => {
    const { container, router } = await renderInRouter(<Photos />);
    const link = await screen.findByRole('link', { name: 'Sa. 28.11. · 07:42' });
    const li = container.querySelector('li[data-photo="p1"]')!;
    expect(li).not.toBeNull();
    expect(li.querySelector('.select-none')).not.toBeNull();
    expect(li.querySelector('svg')).not.toBeNull(); // the arrow
    expect(screen.queryByRole('checkbox')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Auswählen' }));
    const box = screen.getByRole('checkbox', { name: 'Sa. 28.11. · 07:42 auswählen' });
    // The same element, resting and out of the tab order.
    expect(screen.getByRole('link', { name: 'Sa. 28.11. · 07:42' })).toBe(link);
    expect(link.getAttribute('tabindex')).toBe('-1');
    expect(link.className).toContain('pointer-events-none');
    // No arrow while selecting.
    expect(link.querySelector('svg')).toBeNull();
    expect(box.getAttribute('aria-checked')).toBe('false');

    const row = link.parentElement!;
    expect(row.className).not.toContain('bg-accent');
    fireEvent.click(row);
    expect(box.getAttribute('aria-checked')).toBe('true');
    expect(row.className).toContain('bg-accent');
    expect(router.state.location.pathname).toBe('/');

    // The checkbox toggles itself once (the row does not toggle it back).
    fireEvent.click(box);
    expect(box.getAttribute('aria-checked')).toBe('false');
    expect(row.className).not.toContain('bg-accent');
  });

  it('does not open the button row while selecting', () => {
    const onOpen = vi.fn();
    const onCheck = vi.fn();
    render(
      <ItemList>
        <ItemRow
          title="Apfel"
          onOpen={onOpen}
          select={{ active: true, checked: false, onCheck, label: 'Apfel auswählen' }}
        />
      </ItemList>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Apfel' }).parentElement!);
    expect(onOpen).not.toHaveBeenCalled();
    expect(onCheck).toHaveBeenCalledWith(true);
  });
});
