import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { swallowNextClick } from '@/components/ui/focusReturn';

/**
 * A finger outside an open menu only closes it (check session of plan 2026-12-koepfe-ein-menue): the click
 * the browser sends after the finger lifts no longer opens the row under it. Measured in both iPhone engines
 * before the fix: a tap beside an open ⋯ on `/meals` opened the meal, on the diary the group below.
 */

afterEach(cleanup);

/** A press as a finger gives it (pointer events carry `pointerType`). */
function pointer(type: string, el: Element, pointerType: string) {
  const event = new Event(type, { bubbles: true, cancelable: true }) as PointerEvent;
  Object.assign(event, { pointerType, button: 0 });
  fireEvent(el, event);
}

describe('a tap outside an open menu', () => {
  it('swallowNextClick stops the next click, once, and only for a while', () => {
    vi.useFakeTimers();
    const onClick = vi.fn();
    document.body.innerHTML = '<button id="row">Zeile</button>';
    const row = document.getElementById('row')!;
    row.addEventListener('click', onClick);
    swallowNextClick();
    row.click();
    expect(onClick).not.toHaveBeenCalled();
    row.click();
    expect(onClick).toHaveBeenCalledTimes(1);
    swallowNextClick(window, 800);
    vi.advanceTimersByTime(900);
    row.click();
    expect(onClick).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
    document.body.innerHTML = '';
  });

  it('closes the menu, and the click of that touch does not reach the row below', async () => {
    const onRow = vi.fn();
    render(
      <>
        <button type="button" onClick={onRow}>
          Zeile
        </button>
        <DropdownMenu defaultOpen>
          <DropdownMenuTrigger>Aktionen</DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuItem>Kopieren</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </>,
    );
    await screen.findByRole('menu');
    await new Promise((r) => setTimeout(r, 5));
    const row = screen.getByRole('button', { name: 'Zeile', hidden: true });
    pointer('pointerdown', row, 'touch');
    fireEvent.click(row);
    expect(onRow).not.toHaveBeenCalled();
    expect(screen.queryByRole('menu')).toBeNull();
    fireEvent.click(row);
    expect(onRow).toHaveBeenCalledTimes(1);
  });
});
