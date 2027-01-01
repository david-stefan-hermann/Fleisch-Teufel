import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cardPlace, DragLayer } from '@/components/desktop/DragLayer';
import { dragRows, edgeStep, rowBelow, type DragRowsOptions } from '@/components/desktop/drag';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

describe('geometry', () => {
  const rows = [
    { top: 0, height: 40 },
    { top: 40, height: 40 },
  ];
  it('takes the first row whose middle is below the pointer', () => {
    expect(rowBelow(rows, 19)).toBe(rows[0]);
    expect(rowBelow(rows, 21)).toBe(rows[1]);
    expect(rowBelow(rows, 61)).toBeNull();
  });
  it('scrolls at the edges only', () => {
    const box = { top: 100, bottom: 500 };
    expect([edgeStep(110, box), edgeStep(300, box), edgeStep(480, box)].map(Math.sign)).toEqual([-1, 0, 1]);
  });
  it('keeps the card on the screen and off the pointer', () => {
    const card = { width: 200, height: 80 };
    const view = { width: 1000, height: 600 };
    expect(cardPlace({ x: 100, y: 100 }, card, view)).toEqual({ x: 114, y: 118 });
    const { x, y } = cardPlace({ x: 990, y: 590 }, card, view);
    expect(x + card.width).toBeLessThan(990);
    expect(y + card.height).toBeLessThan(590);
    expect(cardPlace({ x: 10, y: 10 }, { width: 2000, height: 80 }, view).x).toBe(8);
  });
});

describe('dragRows', () => {
  const send = (type: string, x: number, y: number) => {
    const e = new MouseEvent(type, { clientX: x, clientY: y, bubbles: true });
    act(() => void window.dispatchEvent(e));
  };
  function setup({ free = false, ...more }: Partial<DragRowsOptions<string>> = {}) {
    render(<DragLayer />);
    const box = document.createElement('div');
    box.innerHTML = '<p id="a">a</p><p id="b">b</p>';
    document.body.append(box);
    const [a, b] = [...box.children] as HTMLElement[];
    document.elementFromPoint = (_x, y) => (y < 50 ? a! : y < 100 ? b! : document.body);
    const onDrop = vi.fn();
    dragRows<string>(
      {
        button: 0,
        pointerType: 'mouse',
        shiftKey: false,
        ctrlKey: false,
        metaKey: false,
        target: a!,
        clientX: 0,
        clientY: 0,
        timeStamp: new Event('now').timeStamp,
      },
      {
        item: { name: 'Brei', detail: '100 g', count: 3 },
        scroller: box,
        sources: [a!],
        free,
        aim: (under) =>
          under === b
            ? { target: 'b', name: 'Mittagessen', zone: b!, insert: { row: b!, at: 'before' } }
            : null,
        onDrop,
        ...more,
      },
    );
    return { a: a!, b: b!, onDrop };
  }
  it('shows what is dragged and where to, and drops there', () => {
    const { a, b, onDrop } = setup();
    send('pointermove', 0, 3);
    expect(document.querySelector('[data-drag-card]')).toBeNull();
    send('pointermove', 1, 20);
    expect(document.querySelector('[data-drag-card]')?.textContent).toContain('Brei');
    expect(screen.getByRole('status').textContent).toBe('Kein Ziel');
    expect(a.hasAttribute('data-drag-source')).toBe(true);
    send('pointermove', 1, 70);
    expect(screen.getByRole('status').textContent).toBe('Mittagessen');
    expect(b.getAttribute('data-insert')).toBe('before');
    send('pointerup', 1, 70);
    expect(onDrop).toHaveBeenCalledExactlyOnceWith('b', false);
    expect(
      document.querySelector('[data-drag-card],[data-drop],[data-insert],[data-drag-source]'),
    ).toBeNull();
    expect('dragging' in document.documentElement.dataset).toBe(false);
  });

  it('ends without a drop on Esc and beside every target', () => {
    const { onDrop } = setup();
    send('pointermove', 1, 70);
    act(() => void window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
    expect(document.querySelector('[data-drag-card],[data-drop]')).toBeNull();
    send('pointerup', 1, 70);
    expect(onDrop).not.toHaveBeenCalled();
  });

  it('leaves sideways to the swipe unless a selection runs', () => {
    const first = setup();
    send('pointermove', 30, 5);
    send('pointermove', 30, 70);
    send('pointerup', 30, 70);
    expect(first.onDrop).not.toHaveBeenCalled();
    cleanup();
    const second = setup({ free: true });
    send('pointermove', 30, 5);
    send('pointermove', 30, 70);
    send('pointerup', 30, 70);
    expect(second.onDrop).toHaveBeenCalledOnce();
  });

  it('copies while Alt or Ctrl is held, and says so', () => {
    const onAim = vi.fn();
    const { onDrop } = setup({ free: true, copy: 'key', onAim });
    const key = (type: string, altKey: boolean) =>
      act(() => void window.dispatchEvent(new KeyboardEvent(type, { key: 'Alt', altKey, cancelable: true })));
    send('pointermove', 1, 70);
    expect(onAim).toHaveBeenLastCalledWith('b', false);
    key('keydown', true);
    expect(onAim).toHaveBeenLastCalledWith('b', true);
    key('keyup', false);
    key('keydown', true);
    send('pointerup', 1, 70);
    expect(onDrop).toHaveBeenCalledExactlyOnceWith('b', true);
    expect(onAim).toHaveBeenLastCalledWith(null, false);
  });
  it('makes a copy of what always is one', () => {
    const { onDrop } = setup({ free: true, copy: 'always' });
    send('pointermove', 1, 70);
    send('pointerup', 1, 70);
    expect(onDrop).toHaveBeenCalledExactlyOnceWith('b', true);
  });
});
