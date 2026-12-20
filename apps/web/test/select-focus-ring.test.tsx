import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { focusBack } from '@/components/ui/focusReturn';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

/**
 * After a value was chosen, the select gives the focus back to its field. Radix does it with a plain
 * `focus()`, and Chromium and WebKit then carry `:focus-visible` over from the focused option: a field
 * chosen with the mouse showed the red keyboard ring ("Tagesbeginn", 2026-12-20). The library hands the
 * focus back through `focusBack`, which asks for no ring when a finger or the mouse led there. Checked in
 * both engines with a script; jsdom computes no `:focus-visible`, so this pins the call.
 */

// jsdom has no scrolling; Radix scrolls the chosen option into view when the list opens.
Element.prototype.scrollIntoView ??= () => {};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

describe('focusBack', () => {
  it('asks for no ring after a pointer press, a plain focus after a key', () => {
    document.body.innerHTML = '<button id="b">Feld</button>';
    const el = document.getElementById('b')!;
    const focus = vi.spyOn(el, 'focus');
    fireEvent.pointerDown(document.body);
    focusBack(el);
    expect(focus).toHaveBeenLastCalledWith({ preventScroll: true, focusVisible: false });
    fireEvent.keyDown(document.body, { key: 'Tab' });
    focusBack(el);
    expect(focus).toHaveBeenLastCalledWith({ preventScroll: true });
    expect(document.activeElement).toBe(el);
  });

  it('does nothing for an element that left the page', () => {
    const el = document.createElement('button');
    const focus = vi.spyOn(el, 'focus');
    focusBack(el);
    expect(focus).not.toHaveBeenCalled();
  });
});

function DayStart() {
  const [open, setOpen] = useState(true);
  const [value, setValue] = useState('5');
  return (
    <>
      <Select open={open} onOpenChange={setOpen} value={value} onValueChange={setValue}>
        <SelectTrigger aria-label="Tagesbeginn">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {['4', '5', '6'].map((h) => (
            <SelectItem key={h} value={h}>{`${h}:00 Uhr`}</SelectItem>
          ))}
        </SelectContent>
      </Select>
      <button type="button" onClick={() => setOpen(false)}>
        schließen
      </button>
    </>
  );
}

describe('Select hands the focus back to its field', () => {
  it.each([
    [
      'a finger or the mouse',
      () => fireEvent.pointerDown(document.body),
      { preventScroll: true, focusVisible: false },
    ],
    ['a key', () => fireEvent.keyDown(document.body, { key: 'Escape' }), { preventScroll: true }],
  ])('led by %s', async (_name, input, expected) => {
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    render(<DayStart />);
    // The page under the open list is hidden from assistive technology meanwhile.
    const trigger = screen.getByRole('combobox', { name: 'Tagesbeginn', hidden: true });
    input();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'schließen', hidden: true }));
      // Radix hands the focus back in a timeout after the list unmounted.
      await new Promise((r) => setTimeout(r, 20));
    });
    const onTrigger = focus.mock.contexts
      .map((ctx, i) => [ctx, focus.mock.calls[i]![0]] as const)
      .filter(([ctx]) => ctx === trigger);
    expect(onTrigger.at(-1)?.[1]).toEqual(expected);
  });
});
