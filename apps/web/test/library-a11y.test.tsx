import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TorchButton } from '@/components/BarcodeScanner';
import { ChoiceTiles } from '@/components/ChoiceTiles';
import { DateField, TimeField } from '@/components/DateField';
import { ItemRow } from '@/components/ItemRow';
import { KeyValueList, KeyValueRow } from '@/components/KeyValueList';
import { PhotoCount } from '@/components/MealPhoto';
import { Button } from '@/components/ui/button';

/** Library fixes of the design system review (bibliothek.md L1 to L5, M6; fotos.md 1.14, 1.15). */

afterEach(cleanup);

function renderInRouter(ui: ReactNode) {
  const root = createRootRoute();
  const page = createRoute({ getParentRoute: () => root, path: '/', component: () => ui });
  const other = createRoute({ getParentRoute: () => root, path: '/meals', component: () => null });
  const router = createRouter({
    routeTree: root.addChildren([page, other]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  return render(<RouterProvider router={router} />);
}

describe('ChoiceTiles', () => {
  const options = [
    { value: 'a', label: 'Teufelchen', picture: <span>A</span> },
    { value: 'b', label: 'Eigene', picture: <span>B</span>, onRemove: vi.fn() },
  ] as const;

  it('keeps the X and the add tile out of the radio group (L3)', () => {
    render(
      <ChoiceTiles
        label="Figur"
        options={options}
        value="a"
        onChange={() => {}}
        add={{ label: 'Hinzufügen', picture: <span>+</span>, accept: '.zip', onFile: () => {} }}
      />,
    );
    const group = screen.getByRole('radiogroup', { name: 'Figur' });
    expect(within(group).queryAllByRole('button')).toEqual([]);
    expect(within(group).getAllByRole('radio')).toHaveLength(2);
    const remove = screen.getByRole('button', { name: '„Eigene“ löschen' });
    expect(group.contains(remove)).toBe(false);
    expect(group.contains(screen.getByRole('button', { name: 'Hinzufügen' }))).toBe(false);
    fireEvent.click(remove);
    expect(options[1].onRemove).toHaveBeenCalledOnce();
  });

  it('puts the X inside the corner of its tile, not over the gap (M6)', () => {
    render(<ChoiceTiles label="Figur" options={options} value="a" onChange={() => {}} />);
    const remove = screen.getByRole('button', { name: '„Eigene“ löschen' });
    expect(remove.className).toMatch(/(^| )top-1( |$)/);
    expect(remove.className).toMatch(/(^| )right-1( |$)/);
    expect(remove.className).not.toMatch(/-top-|-right-/);
  });
});

describe('DateField and TimeField (L1, 1.15)', () => {
  it('links an error to the date field and announces it', () => {
    render(<DateField label="Geburtstag" value="" onChange={() => {}} error="Bitte ein Datum" />);
    const input = screen.getByLabelText('Geburtstag');
    const note = document.getElementById(input.getAttribute('aria-describedby')!)!;
    expect(note.textContent).toBe('Bitte ein Datum');
    expect(note.getAttribute('role')).toBe('alert');
    expect(input.getAttribute('aria-invalid')).toBe('true');
  });

  it('links the hint of a date field', () => {
    render(<DateField label="Geburtstag" value="1990-01-01" onChange={() => {}} hint="36 Jahre" />);
    const input = screen.getByLabelText('Geburtstag');
    expect(document.getElementById(input.getAttribute('aria-describedby')!)!.textContent).toBe('36 Jahre');
  });

  it('links an error to the time field; no note, no description', () => {
    const { rerender } = render(<TimeField label="Uhrzeit" value="08:00" onChange={() => {}} />);
    expect(screen.getByLabelText('Uhrzeit').hasAttribute('aria-describedby')).toBe(false);
    rerender(<TimeField label="Uhrzeit" value="08:00" onChange={() => {}} error="Zu früh" />);
    const input = screen.getByLabelText('Uhrzeit');
    expect(document.getElementById(input.getAttribute('aria-describedby')!)!.getAttribute('role')).toBe(
      'alert',
    );
  });

  it('passes onFocus, onBlur and step to the time input', () => {
    const onFocus = vi.fn();
    const onBlur = vi.fn();
    render(
      <TimeField
        label="Uhrzeit"
        value="08:00"
        onChange={() => {}}
        onFocus={onFocus}
        onBlur={onBlur}
        step={300}
      />,
    );
    const input = screen.getByLabelText('Uhrzeit');
    expect(input.getAttribute('step')).toBe('300');
    fireEvent.focus(input);
    expect(onFocus).toHaveBeenCalledOnce();
    fireEvent.blur(input);
    expect(onBlur).toHaveBeenCalledOnce();
  });

  it('shows rich content under a date as its note and points the field at it', () => {
    render(
      <DateField label="Tag" value="2026-01-01" onChange={() => {}} hint="ignoriert">
        <span>unverändert</span>
      </DateField>,
    );
    const input = screen.getByLabelText('Tag');
    const note = document.getElementById(input.getAttribute('aria-describedby')!)!;
    expect(note.tagName).toBe('DIV');
    expect(note.textContent).toBe('unverändert');
    expect(note.hasAttribute('role')).toBe(false);
  });

  it('has no size: a time looks like a date', () => {
    render(
      <TimeField
        label="Uhrzeit"
        // @ts-expect-error The deprecated size prop is gone.
        size="lg"
        value="08:00"
        onChange={() => {}}
      />,
    );
    expect(screen.getByLabelText('Uhrzeit').className).not.toMatch(/text-lg|font-semibold|h-12/);
  });
});

describe('KeyValueRow trailing (L2)', () => {
  it('keeps the button inside the dd: a pair holds only dt and dd', () => {
    render(
      <KeyValueList>
        <KeyValueRow label="Schritte" value="8.000" trailing={<button type="button">Abrufen</button>} />
      </KeyValueList>,
    );
    const dl = document.querySelector('dl')!;
    const pair = dl.firstElementChild!;
    expect([...pair.children].map((c) => c.tagName)).toEqual(['DT', 'DD']);
    expect(pair.querySelector('dd')!.textContent).toContain('Abrufen');
  });
});

describe('ItemRow with a link (L4)', () => {
  it('names the link by openLabel', async () => {
    renderInRouter(
      <ul>
        <ItemRow title="Frühstück" to={{ to: '/meals' }} openLabel="Frühstück öffnen" />
      </ul>,
    );
    expect(await screen.findByRole('link', { name: 'Frühstück öffnen' })).toBeTruthy();
  });

  it('keeps the links under an interactive row 12 px off the row (no overlap of the areas)', () => {
    render(
      <ul>
        <ItemRow title="Turn" onOpen={() => {}} below={<button type="button">Erneut</button>} />
      </ul>,
    );
    const below = screen.getByRole('button', { name: 'Erneut' }).parentElement!;
    expect(below.className).toMatch(/(^| )py-3( |$)/);
  });
});

describe('ARIA of small pieces (L5)', () => {
  it('gives the torch one name and its state in aria-pressed', () => {
    const { rerender } = render(<TorchButton torch={{ on: false, toggle: () => {} }} />);
    expect(screen.getByRole('button', { name: 'Licht' }).getAttribute('aria-pressed')).toBe('false');
    rerender(<TorchButton torch={{ on: true, toggle: () => {} }} />);
    expect(screen.getByRole('button', { name: 'Licht' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('makes the photo count an image with a name', () => {
    render(<PhotoCount count={3} />);
    expect(screen.getByRole('img', { name: '3 Fotos' })).toBeTruthy();
  });
});

describe('disabled filled buttons (1.14)', () => {
  it('turn grey instead of half transparent', () => {
    render(
      <>
        <Button disabled>Speichern</Button>
        <Button variant="destructive" disabled>
          Löschen
        </Button>
      </>,
    );
    for (const name of ['Speichern', 'Löschen']) {
      const cls = screen.getByRole('button', { name }).className;
      expect(cls).toContain('disabled:bg-muted');
      expect(cls).toContain('disabled:text-muted-foreground');
      expect(cls).toContain('disabled:opacity-100');
    }
  });
});
