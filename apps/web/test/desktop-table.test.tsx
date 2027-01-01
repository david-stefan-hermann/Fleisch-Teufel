import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { DataTable, type TableColumn } from '@/components/desktop/DataTable';
import { ListTile } from '@/components/desktop/ListTile';
import { numberColumn } from '@/components/desktop/listColumns';
import { NewName } from '@/components/desktop/NewName';
import { SelectionMenu } from '@/components/desktop/SelectionMenu';

/** The desktop table (sorting, choosing) and the field that adds by a name. */

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});
afterEach(cleanup);

interface Row {
  id: string;
  kg: number | null;
}
const columns: TableColumn<Row>[] = [
  { key: 'id', label: 'Name', cell: (r) => r.id, sort: (r) => r.id },
  { key: 'kg', label: 'Gewicht', cell: (r) => r.kg ?? '', sort: (r) => r.kg, align: 'right' },
];
const rows: Row[] = [
  { id: 'a', kg: 82 },
  { id: 'b', kg: null },
  { id: 'c', kg: 80 },
  { id: 'd', kg: 84 },
];

function Table({ onOpen }: { onOpen?: (r: Row) => void }) {
  const [keys, setKeys] = useState<Set<string>>(new Set());
  return (
    <>
      <SelectionMenu count={keys.size} items={[]} onClear={() => setKeys(new Set())} />
      <DataTable
        label="Werte"
        columns={columns}
        rows={rows}
        rowKey={(r) => r.id}
        rowLabel={(r) => r.id}
        selection={{ keys, onChange: setKeys }}
        onOpen={onOpen}
      />
    </>
  );
}
const order = () =>
  screen
    .getAllByRole('row')
    .slice(1)
    .map((r) => r.getAttribute('aria-label'));
const marked = () =>
  screen
    .getAllByRole('row')
    .filter((r) => r.hasAttribute('data-marked'))
    .map((r) => r.getAttribute('aria-label'));
const row = (name: string) => screen.getByRole('row', { name });

it('sorts numbers downwards first and keeps a missing value at the end', () => {
  render(<Table />);
  fireEvent.click(screen.getByRole('button', { name: /Gewicht/ }));
  expect(order()).toEqual(['d', 'a', 'c', 'b']);
  fireEvent.click(screen.getByRole('button', { name: /Gewicht/ }));
  expect(order()).toEqual(['c', 'a', 'd', 'b']);
});

it('opens on a click and marks with Ctrl and Shift, then a click is enough', () => {
  const onOpen = vi.fn();
  render(<Table onOpen={onOpen} />);
  fireEvent.click(row('a'));
  expect(onOpen).toHaveBeenCalledTimes(1);
  expect(marked()).toEqual([]);
  fireEvent.click(row('c'), { shiftKey: true });
  expect(marked()).toEqual(['a', 'b', 'c']);
  fireEvent.click(row('b'), { ctrlKey: true });
  expect(marked()).toEqual(['a', 'c']);
  fireEvent.click(row('d'));
  expect(marked()).toEqual(['a', 'c', 'd']);
  expect(onOpen).toHaveBeenCalledTimes(1);
});

it('marks all with Ctrl A and clears with Esc', () => {
  render(<Table />);
  fireEvent.keyDown(row('a'), { key: 'a', ctrlKey: true });
  expect(marked()).toHaveLength(4);
  expect(screen.getByText('4 ausgewählt')).toBeDefined();
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(marked()).toEqual([]);
});

const many: Row[] = Array.from({ length: 150 }, (_, i) => ({ id: `z${String(i).padStart(3, '0')}`, kg: i }));

it('goes to the last row with End, also when it is not drawn yet', () => {
  render(
    <DataTable
      label="Viele"
      columns={columns}
      rows={many}
      rowKey={(r) => r.id}
      rowLabel={(r) => r.id}
      onOpen={() => {}}
      chunk={60}
    />,
  );
  expect(screen.queryByRole('row', { name: 'z149' })).toBeNull();
  fireEvent.keyDown(row('z000'), { key: 'End' });
  expect(document.activeElement).toBe(row('z149'));
  // Not all of them for that: thousands would stop the page.
  expect(screen.queryByRole('row', { name: 'z080' })).toBeNull();
  fireEvent.keyDown(row('z149'), { key: 'ArrowUp' });
  expect(document.activeElement).toBe(row('z148'));
  fireEvent.keyDown(row('z148'), { key: 'Home' });
  expect(document.activeElement).toBe(row('z000'));
});

it('orders equal values by name where the column says so, whatever the direction', () => {
  const even: TableColumn<Row>[] = [columns[0]!, { ...columns[1]!, sort: () => 100, even: (r) => r.id }];
  render(
    <DataTable
      label="Gleich"
      columns={even}
      rows={[...rows].reverse()}
      rowKey={(r) => r.id}
      rowLabel={(r) => r.id}
    />,
  );
  for (let i = 0; i < 2; i++) {
    fireEvent.click(screen.getByRole('button', { name: /Gewicht/ }));
    expect(order()).toEqual(['a', 'b', 'c', 'd']);
  }
});

describe('what “all” means in a collection', () => {
  const removed = vi.fn();
  const copied = vi.fn();
  function Tile({ list = rows, selected = null }: { list?: Row[]; selected?: string | null }) {
    const [keys, setKeys] = useState<Set<string>>(new Set());
    return (
      <ListTile
        label="Werte"
        total={list.length}
        rows={list}
        rowKey={(r) => r.id}
        rowName={(r) => r.id}
        pinned={() => false}
        columns={[numberColumn<Row>('kg', 'Gewicht', 'kg', 6, (r) => r.kg)]}
        usage={() => ({ count: 0, last: null })}
        today="2026-12-31"
        nutrient={(r) => r.kg}
        search={{ label: 'Suchen', placeholder: '', value: '', onChange: () => {} }}
        add={{ label: 'Neu', onAdd: () => {} }}
        selection={{ keys, onChange: setKeys }}
        keys={{
          copy: (r) => (copied(r), true),
          paste: () => false,
          remove: () => (removed([...keys]), true),
        }}
        actions={[{ kind: 'copy', label: 'Auswahl kopieren', onSelect: () => {} }]}
        onOpen={() => {}}
        selected={selected}
        empty="Nichts"
      />
    );
  }
  const limit = (kcal: string) => {
    fireEvent.click(screen.getByRole('button', { name: /^Filter/ }));
    const field = screen.getByRole('textbox', { name: /kcal bis/ });
    fireEvent.focus(field);
    fireEvent.change(field, { target: { value: kcal } });
    fireEvent.blur(field);
  };
  const press = (key: string, ctrlKey = false) => fireEvent.keyDown(document.body, { key, ctrlKey });

  it('marks and deletes only what the limits leave, wherever the focus is', () => {
    render(<Tile />);
    limit('80');
    expect(order()).toEqual(['c']);
    press('a', true);
    expect(screen.getByText('1 ausgewählt')).toBeDefined();
    press('Delete');
    expect(removed).toHaveBeenLastCalledWith(['c']);
  });

  it('marks rows that are not drawn yet as well', () => {
    render(<Tile list={many} />);
    press('a', true);
    expect(screen.getByText('150 ausgewählt')).toBeDefined();
  });

  it('takes a range with Shift over rows that are not drawn', () => {
    render(<Tile list={many} />);
    fireEvent.click(row('z001'), { ctrlKey: true });
    fireEvent.keyDown(row('z001'), { key: 'End' });
    fireEvent.click(row('z149'), { shiftKey: true });
    expect(screen.getByText('149 ausgewählt')).toBeDefined();
  });

  it('counts marks a filter hides and says so', () => {
    render(<Tile />);
    press('a', true);
    limit('80');
    expect(screen.getByText('4 ausgewählt')).toBeDefined();
    expect(screen.getByText('davon 3 ausgeblendet')).toBeDefined();
  });

  it('acts on the chosen row only while the list shows it', () => {
    render(<Tile selected="a" />);
    press('c', true);
    expect(copied).toHaveBeenLastCalledWith('a');
    limit('80');
    press('c', true);
    expect(copied).toHaveBeenLastCalledWith(null);
    // Nor does it join a selection begun now.
    fireEvent.click(row('c'), { ctrlKey: true });
    expect(screen.getByText('1 ausgewählt')).toBeDefined();
  });
});

it('says so without rows', () => {
  render(<DataTable label="Leer" columns={columns} rows={[]} rowKey={(r) => r.id} rowLabel={(r) => r.id} />);
  expect(screen.getByText('Keine Einträge')).toBeDefined();
});

const open = (onAdd: (name: string) => unknown) => {
  render(<NewName label="Neue Liste" field="Name der Liste" onAdd={onAdd} />);
  fireEvent.click(screen.getByRole('button', { name: 'Neue Liste' }));
  return screen.getByRole('textbox', { name: 'Name der Liste' });
};
const type = (el: HTMLElement, value: string) => fireEvent.input(el, { target: { value } });

it.each([
  ['Enter', (el: HTMLElement) => fireEvent.keyDown(el, { key: 'Enter' })],
  ['the check mark', () => fireEvent.click(screen.getByRole('button', { name: 'Übernehmen' }))],
  ['a click beside', (el: HTMLElement) => fireEvent.blur(el)],
])('adds the tidied name with %s, once', (_, finish) => {
  const onAdd = vi.fn();
  const field = open(onAdd);
  type(field, '  Markt   Samstag ');
  finish(field);
  expect(onAdd.mock.calls).toEqual([['Markt Samstag']]);
  expect(screen.queryByRole('textbox')).toBeNull();
});

it('adds nothing with Esc', () => {
  const onAdd = vi.fn();
  const field = open(onAdd);
  type(field, 'Markt');
  fireEvent.keyDown(field, { key: 'Escape' });
  expect(onAdd).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: 'Neue Liste' })).toBeDefined();
});

it('adds nothing from an empty field', () => {
  const onAdd = vi.fn();
  const field = open(onAdd);
  type(field, '   ');
  fireEvent.keyDown(field, { key: 'Enter' });
  expect(onAdd).not.toHaveBeenCalled();
});

it('keeps a refused name with its reason and gives up on a second click beside', async () => {
  const onAdd = vi.fn(() => 'Diesen Namen gibt es schon');
  const field = open(onAdd);
  type(field, 'Markt');
  fireEvent.keyDown(field, { key: 'Enter' });
  expect(await screen.findByText('Diesen Namen gibt es schon')).toBeDefined();
  const again = screen.getByRole<HTMLInputElement>('textbox', { name: 'Name der Liste' });
  expect(again.value).toBe('Markt');
  fireEvent.blur(again);
  expect(onAdd).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole('textbox')).toBeNull();
});
