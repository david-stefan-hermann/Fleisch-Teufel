import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { SheetCell, SheetGrid, SheetTick, type SheetBlock } from '@/components/desktop/SheetGrid';

/** The cells of the training sheet behave like those of a spreadsheet. */

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const digits = (typed: string) => (/^\d*$/.test(typed.trim()) ? typed.trim() : null);

function setup(extra: { onEnter?: (v: string | null) => void; bands?: string[] } = {}) {
  const commit = vi.fn();
  const cell = (label: string, value: string) => (
    <SheetCell
      label={label}
      value={value}
      clean={extra.bands ? (v) => v : digits}
      bands={extra.bands}
      onCommit={(v) => commit(label, v)}
      onEnter={extra.onEnter}
    />
  );
  const blocks: SheetBlock[] = [
    {
      id: 'a',
      name: 'Rudern',
      lead: ['1', 'Rudern', '8-10'],
      lines: [1, 2].map((n) => ({
        id: String(n),
        mark: n,
        today: [cell(`load ${n}`, '40'), cell(`reps ${n}`, '10'), null],
        past: { d: [cell(`past load ${n}`, '35'), cell(`past reps ${n}`, '9')] },
      })),
    },
  ];
  const view = render(
    <SheetGrid
      label="Testblatt"
      lead={[
        { title: 'Nr.', width: 40 },
        { title: 'Übung', width: 200 },
        { title: 'Ziel', width: 80 },
        { title: 'Satz', width: 40 },
      ]}
      today={{ head: 'Heute' }}
      days={[{ id: 'd', head: '01.01.' }]}
      units={['kg', 'Wdh.']}
      blocks={blocks}
    />,
  );
  const input = (label: string) => screen.getByLabelText<HTMLInputElement>(label);
  return { commit, input, view };
}

const focus = (el: HTMLInputElement) => act(() => el.focus());
const selection = (el: HTMLInputElement) => [el.selectionStart, el.selectionEnd];

it('stands behind the value when reached, and the first digit replaces it', () => {
  const { input } = setup();
  const el = input('load 1');
  focus(el);
  expect(selection(el)).toEqual([2, 2]);
  fireEvent.keyDown(el, { key: '5' });
  expect(selection(el)).toEqual([0, 2]);
});

it('changes the old value with backspace', () => {
  const { input } = setup();
  const el = input('load 1');
  focus(el);
  fireEvent.keyDown(el, { key: 'Backspace' });
  expect(selection(el)).toEqual([2, 2]);
  fireEvent.keyDown(el, { key: '5' });
  expect(selection(el)).toEqual([2, 2]);
});

it('leaves the cursor to the second click', () => {
  const { input } = setup();
  const el = input('load 1');
  expect(fireEvent.mouseDown(el)).toBe(false);
  expect(document.activeElement).toBe(el);
  expect(fireEvent.mouseDown(el)).toBe(true);
  el.setSelectionRange(1, 1);
  fireEvent.keyDown(el, { key: '5' });
  expect(selection(el)).toEqual([1, 1]);
});

it('walks with the arrows while nothing is typed', () => {
  const { input } = setup();
  const el = input('load 1');
  focus(el);
  fireEvent.keyDown(el, { key: 'ArrowRight' });
  expect(document.activeElement).toBe(input('reps 1'));
  fireEvent.keyDown(input('reps 1'), { key: 'ArrowDown' });
  expect(document.activeElement).toBe(input('reps 2'));
  fireEvent.keyDown(input('reps 2'), { key: 'ArrowLeft' });
  fireEvent.keyDown(input('load 2'), { key: 'ArrowUp' });
  expect(document.activeElement).toBe(el);
  fireEvent.keyDown(el, { key: '5' });
  fireEvent.change(el, { target: { value: '5' } });
  expect(fireEvent.keyDown(el, { key: 'ArrowRight' })).toBe(true);
  expect(document.activeElement).toBe(el);
});

it('saves on Enter and goes down', () => {
  const { input, commit } = setup();
  const el = input('load 1');
  focus(el);
  fireEvent.change(el, { target: { value: '45' } });
  fireEvent.keyDown(el, { key: 'Enter' });
  expect(commit).toHaveBeenCalledExactlyOnceWith('load 1', '45');
  expect(document.activeElement).toBe(input('load 2'));
});

it('hands Enter to onEnter, with null when nothing was typed', () => {
  const onEnter = vi.fn();
  const { input, commit } = setup({ onEnter });
  focus(input('load 1'));
  fireEvent.keyDown(input('load 1'), { key: 'Enter' });
  expect(onEnter).toHaveBeenCalledExactlyOnceWith(null);
  expect(commit).not.toHaveBeenCalled();
});

it('takes the typing back on Esc', () => {
  const { input, commit } = setup();
  const el = input('load 1');
  focus(el);
  fireEvent.change(el, { target: { value: '45' } });
  expect(fireEvent.keyDown(el, { key: 'Escape' })).toBe(false);
  expect(el.value).toBe('40');
  act(() => el.blur());
  expect(commit).not.toHaveBeenCalled();
});

it('saves when left, and drops what is no value', () => {
  const { input, commit } = setup();
  const el = input('load 1');
  focus(el);
  fireEvent.change(el, { target: { value: '45' } });
  act(() => el.blur());
  expect(commit).toHaveBeenCalledExactlyOnceWith('load 1', '45');
  focus(el);
  fireEvent.change(el, { target: { value: 'abc' } });
  act(() => el.blur());
  expect(commit).toHaveBeenCalledTimes(1);
  expect(el.value).toBe('40');
});

it('saves what is typed when the cell goes away', () => {
  const { input, commit, view } = setup();
  focus(input('load 1'));
  fireEvent.change(input('load 1'), { target: { value: '47' } });
  view.unmount();
  expect(commit).toHaveBeenCalledExactlyOnceWith('load 1', '47');
});

it('completes the name of a band and shows its dot', () => {
  const { input } = setup({ bands: ['lila'] });
  const el = input('load 1');
  focus(el);
  fireEvent.input(el, { target: { value: 'li' }, inputType: 'insertText' });
  expect(el.value).toBe('lila');
  expect(el.parentElement!.querySelector('[data-band="lila"]')).not.toBeNull();
});

it('keeps the past out of the tab order and walks it with Tab', () => {
  const { input } = setup();
  const el = input('past load 1');
  expect(el.tabIndex).toBe(-1);
  focus(el);
  fireEvent.keyDown(el, { key: 'Tab' });
  expect(document.activeElement).toBe(input('past reps 1'));
});

it('ticks with a round checkbox outside the tab order', () => {
  const change = vi.fn();
  render(<SheetTick label="Satz 1 gemacht" checked={false} onChange={change} />);
  const box = screen.getByRole('checkbox', { name: 'Satz 1 gemacht' });
  expect(box.tabIndex).toBe(-1);
  fireEvent.click(box);
  expect(change).toHaveBeenCalledWith(true);
});

it('a read only cell takes no typing and still counts for the width', () => {
  const commit = vi.fn();
  render(<SheetCell label="alt" value="40" clean={digits} onCommit={commit} readOnly />);
  const field = screen.getByLabelText<HTMLInputElement>('alt');
  expect(field.readOnly).toBe(true);
  expect(field.dataset.beside).toBe('8');
  fireEvent.focus(field);
  fireEvent.keyDown(field, { key: '5' });
  fireEvent.blur(field);
  expect(commit).not.toHaveBeenCalled();
});

it('keeps the blocks of the fold away until its line is tapped', () => {
  const block = (id: string, name: string): SheetBlock => ({
    id,
    name,
    lead: ['', name, ''],
    lines: [{ id: '1', mark: 1 }],
  });
  render(
    <SheetGrid
      label="Testblatt"
      lead={[
        { title: 'Nr.', width: 40 },
        { title: 'Übung', width: 200 },
        { title: 'Ziel', width: 80 },
        { title: 'Satz', width: 40 },
      ]}
      today={{ head: 'Heute' }}
      days={[]}
      units={['kg', 'Wdh.']}
      blocks={[block('a', 'Rudern')]}
      fold={{ title: 'Frühere Übungen', blocks: [block('b', 'Beinpresse'), block('c', 'Dips')] }}
    />,
  );
  const line = screen.getByRole('button', { name: /Frühere Übungen\s*2/ });
  expect(line.getAttribute('aria-expanded')).toBe('false');
  expect(screen.queryByText('Beinpresse')).toBeNull();
  fireEvent.click(line);
  expect(screen.getByText('Beinpresse')).toBeTruthy();
  expect(screen.getByText('Dips')).toBeTruthy();
});
