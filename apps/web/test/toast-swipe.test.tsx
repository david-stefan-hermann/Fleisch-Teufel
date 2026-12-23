import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Toaster } from 'sonner';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ACTION_MS, notify, TOASTER_PROPS } from '@/lib/notify';

/**
 * Swiping a toast away (sonner's pointer handlers on the toast). jsdom has no pointer capture, so it is
 * stubbed; what the finger sees (the toast following it, `touch-action`) is checked in a browser.
 */
describe('toast swipe', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    Element.prototype.setPointerCapture ??= () => {};
  });
  afterEach(() => {
    act(() => {
      notify.dismiss();
      vi.advanceTimersByTime(1_000);
    });
    cleanup();
    vi.useRealTimers();
  });

  function showUndo(message: string) {
    render(<Toaster {...TOASTER_PROPS} />);
    act(() => {
      notify.undo(message, () => {});
      vi.advanceTimersByTime(0);
    });
    const title = screen.getByText(message);
    return { title, toast: title.closest<HTMLElement>('[data-sonner-toast]')! };
  }

  /** Puts a finger on `el` and moves it by (dx, dy) in ten steps of 50 ms, one render each (slow: no flick). */
  function drag(el: Element, dx: number, dy: number) {
    const p = { pointerId: 1, pointerType: 'touch', button: 0 };
    act(() => {
      fireEvent.pointerDown(el, { ...p, clientX: 100, clientY: 100 });
    });
    for (let i = 1; i <= 10; i++) {
      act(() => {
        vi.advanceTimersByTime(50);
        fireEvent.pointerMove(el, { ...p, clientX: 100 + (dx * i) / 10, clientY: 100 + (dy * i) / 10 });
      });
    }
  }

  it('a tap does not take the focus from the field one types into', () => {
    const { title, toast } = showUndo('„Apfel“ gelöscht');
    expect(fireEvent.mouseDown(title)).toBe(false);
    expect(fireEvent.mouseDown(toast)).toBe(false);
    expect(fireEvent.mouseDown(document.body)).toBe(true);
  });

  it.each([
    ['down', 0, 100],
    ['left', -120, 0],
    ['right', 120, 0],
  ])('goes away when swiped %s', (_, dx, dy) => {
    const { title } = showUndo('„Apfel“ gelöscht');
    drag(title, dx, dy);
    act(() => {
      fireEvent.pointerUp(title, { pointerId: 1, pointerType: 'touch' });
    });
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(screen.queryByText('„Apfel“ gelöscht')).toBeNull();
  });

  it('comes back and runs out when the browser cancels the swipe (Safari)', () => {
    const { title, toast } = showUndo('„Brot“ gelöscht');
    drag(title, 0, 20);
    expect(toast.dataset.swiping).toBe('true');
    act(() => {
      fireEvent.pointerCancel(title, { pointerId: 1, pointerType: 'touch' });
    });
    expect(toast.dataset.swiping).toBe('false');
    expect(toast.style.getPropertyValue('--swipe-amount-y')).toBe('0px');
    // The toaster no longer counts as touched: the toast's time runs again.
    act(() => {
      vi.advanceTimersByTime(ACTION_MS + 1_000);
    });
    expect(screen.queryByText('„Brot“ gelöscht')).toBeNull();
  });
});
