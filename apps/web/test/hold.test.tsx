import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HOLD_SLOP_PX, LONG_PRESS_MS, pressHold } from '@/components/hold';

/**
 * The app's long press (`pressHold`, `components/hold.ts`; the photo selection runs on it): 399 ms is a
 * click, 400 ms a hold whose click is swallowed; 9 px of movement and `pointercancel` end it; no context
 * menu opens while it runs.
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
    <button type="button" onPointerDown={(e) => void pressHold(e, { onHold })} onClick={onClick}>
      Frühstück
    </button>,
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

describe('pressHold', () => {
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

  it('no context menu opens while a press runs', () => {
    const { target } = setup();
    act(() => void target.dispatchEvent(pointer('pointerdown')));
    const menu = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    act(() => void target.dispatchEvent(menu));
    expect(menu.defaultPrevented).toBe(true);
    act(() => void target.dispatchEvent(pointer('pointerup')));
  });
});
