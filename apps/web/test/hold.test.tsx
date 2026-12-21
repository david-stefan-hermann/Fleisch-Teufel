import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HOLD_SLOP_PX, LONG_PRESS_MS } from '@/components/hold';
import { InlineTarget } from '@/components/tappable';

/**
 * The app's long press (`components/hold.ts`, plan 2026-12-tagebuch-koepfe, point 5) through
 * `InlineTarget onHold`: 399 ms is a click, 400 ms a hold whose click is swallowed; 9 px of movement and
 * `pointercancel` end it; a `contextmenu` (right click, Shift+F10) calls `onHold`.
 */

/** A pointer event jsdom can dispatch (it has no `PointerEvent` with these fields). */
function pointer(type: string, init: { x?: number; y?: number; button?: number; id?: number } = {}) {
  const e = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    clientX: init.x ?? 10,
    clientY: init.y ?? 10,
    button: init.button ?? 0,
  });
  Object.defineProperty(e, 'pointerId', { value: init.id ?? 1 });
  Object.defineProperty(e, 'isPrimary', { value: true });
  return e;
}

function setup() {
  const onHold = vi.fn();
  const onClick = vi.fn();
  render(
    <InlineTarget onHold={onHold} onClick={onClick}>
      Frühstück
    </InlineTarget>,
  );
  const target = screen.getByRole('button', { name: 'Frühstück' });
  /** Press, wait `ms`, release with a click like a browser. */
  const press = (ms: number, moveTo?: { x: number; y: number }) => {
    act(() => {
      target.dispatchEvent(pointer('pointerdown'));
    });
    if (moveTo) act(() => void target.dispatchEvent(pointer('pointermove', moveTo)));
    act(() => void vi.advanceTimersByTime(ms));
    act(() => {
      target.dispatchEvent(pointer('pointerup', moveTo));
      target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    });
  };
  return { onHold, onClick, target, press };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('InlineTarget onHold', () => {
  it('a press under LONG_PRESS_MS is a click', () => {
    const { onHold, onClick, press } = setup();
    press(LONG_PRESS_MS - 1);
    expect(onHold).not.toHaveBeenCalled();
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('a press of LONG_PRESS_MS holds and swallows its click', () => {
    const { onHold, onClick, press } = setup();
    press(LONG_PRESS_MS);
    expect(onHold).toHaveBeenCalledTimes(1);
    expect(onClick).not.toHaveBeenCalled();
    // The next tap is a click again.
    act(() => void vi.advanceTimersByTime(200));
    press(10);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('a late click after a hold is swallowed too; a new press is a click again', () => {
    const { onHold, onClick, target } = setup();
    act(() => void target.dispatchEvent(pointer('pointerdown')));
    act(() => void vi.advanceTimersByTime(LONG_PRESS_MS));
    act(() => void target.dispatchEvent(pointer('pointerup')));
    // WebKit sends the click of the release late (here 300 ms): it still belongs to the hold.
    act(() => void vi.advanceTimersByTime(300));
    act(() => void target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })));
    expect(onHold).toHaveBeenCalledTimes(1);
    expect(onClick).not.toHaveBeenCalled();
    // A hold whose release gave no click: the next tap (a new press) is a click.
    act(() => void target.dispatchEvent(pointer('pointerdown')));
    act(() => void vi.advanceTimersByTime(LONG_PRESS_MS));
    act(() => void target.dispatchEvent(pointer('pointerup')));
    act(() => void vi.advanceTimersByTime(50));
    act(() => {
      target.dispatchEvent(pointer('pointerdown'));
      target.dispatchEvent(pointer('pointerup'));
      target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    });
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('moving more than the slop ends the press', () => {
    const { onHold, press } = setup();
    press(LONG_PRESS_MS, { x: 10 + HOLD_SLOP_PX + 1, y: 10 });
    expect(onHold).not.toHaveBeenCalled();
  });

  it('pointercancel (iOS scrolls) ends the press', () => {
    const { onHold, target } = setup();
    act(() => void target.dispatchEvent(pointer('pointerdown')));
    act(() => void target.dispatchEvent(pointer('pointercancel')));
    act(() => void vi.advanceTimersByTime(LONG_PRESS_MS * 2));
    expect(onHold).not.toHaveBeenCalled();
  });

  it('a contextmenu calls onHold and opens no browser menu', () => {
    const { onHold, target } = setup();
    const menu = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    act(() => void target.dispatchEvent(menu));
    expect(onHold).toHaveBeenCalledTimes(1);
    expect(menu.defaultPrevented).toBe(true);
  });

  it('the contextmenu of a touch hold gives no second onHold', () => {
    const { onHold, target } = setup();
    act(() => void target.dispatchEvent(pointer('pointerdown')));
    act(() => void vi.advanceTimersByTime(LONG_PRESS_MS + 50));
    act(() => void target.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })));
    act(() => void target.dispatchEvent(pointer('pointerup')));
    expect(onHold).toHaveBeenCalledTimes(1);
  });

  it('selects no text and shows no iOS callout; without onHold nothing changes', () => {
    const { target } = setup();
    expect(target.className).toContain('select-none');
    expect(target.className).toContain('[-webkit-touch-callout:none]');
    render(<InlineTarget>Mittagessen</InlineTarget>);
    expect(screen.getByRole('button', { name: 'Mittagessen' }).className).not.toContain('select-none');
  });
});
