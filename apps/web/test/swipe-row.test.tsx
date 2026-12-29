import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { getPinMark } from './fixtures/pin-mark';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BACK_EDGE_PX, HOLD_MS } from '@/components/swipe';
import { SwipeRow, type SwipePin } from '@/components/SwipeRow';
import { ItemList, ItemRow } from '@/components/ItemRow';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

let renders = 0;
function Body({ onOpen }: { onOpen?: () => void }) {
  renders++;
  return (
    <button type="button" onClick={onOpen}>
      Kaffee
    </button>
  );
}

interface Calls {
  copied: number;
  pinned: number;
  deleted: number;
  opened: number;
}

function setup(
  opts: { copy?: boolean; pin?: boolean; del?: boolean; disabled?: boolean; pinned?: boolean } = {},
) {
  const { copy = true, pin = true, del = true, disabled = false, pinned = false } = opts;
  const calls: Calls = { copied: 0, pinned: 0, deleted: 0, opened: 0 };
  const pinProp: SwipePin = {
    pinned,
    label: pinned ? '„Kaffee“ nicht mehr anpinnen' : '„Kaffee“ anpinnen',
    onToggle: () => void calls.pinned++,
  };
  const ui = (d: boolean) => (
    <SwipeRow
      deleteLabel="„Kaffee“ löschen"
      onDelete={del ? () => calls.deleted++ : undefined}
      onCopy={copy ? () => calls.copied++ : undefined}
      copyLabel="„Kaffee“ kopieren"
      pin={pin ? pinProp : undefined}
      disabled={d}
    >
      <Body onOpen={() => calls.opened++} />
    </SwipeRow>
  );
  const view = render(ui(disabled));
  const row = screen.getByText('Kaffee');
  const content = row.closest<HTMLElement>('[data-slot=swipe-content]')!;
  return { calls, row, content, rerender: (d: boolean) => view.rerender(ui(d)) };
}

/** A finger: down at (x, y), moves, up or cancel. Each move returns whether it was not prevented. */
function finger(el: Element, x0 = 100, y0 = 300, id = 1) {
  let x = x0;
  let y = y0;
  const list = (tx: number, ty: number) => [{ identifier: id, clientX: tx, clientY: ty, target: el }];
  fireEvent.touchStart(el, { touches: list(x, y), changedTouches: list(x, y) });
  return {
    to(nx: number, ny = y0) {
      x = nx;
      y = ny;
      return fireEvent.touchMove(el, { touches: list(x, y), changedTouches: list(x, y), cancelable: true });
    },
    /** Moves in 4 px steps of 16 ms (the mockup's step pattern). */
    slide(nx: number, ny = y0) {
      const steps = Math.max(1, Math.ceil(Math.hypot(nx - x, ny - y) / 4));
      const [sx, sy] = [x, y];
      for (let i = 1; i <= steps; i++) {
        this.to(sx + ((nx - sx) * i) / steps, sy + ((ny - sy) * i) / steps);
        act(() => vi.advanceTimersByTime(16));
      }
    },
    rest(ms: number, tremor = 0) {
      const steps = Math.ceil(ms / 16);
      const bx = x;
      for (let i = 0; i < steps; i++) {
        if (tremor) this.to(bx + (i % 2 ? tremor : -tremor), y);
        act(() => vi.advanceTimersByTime(16));
      }
    },
    up() {
      fireEvent.touchEnd(el, { touches: [], changedTouches: list(x, y) });
      act(() => vi.advanceTimersByTime(0));
    },
    cancel() {
      fireEvent.touchCancel(el, { touches: [], changedTouches: list(x, y) });
      act(() => vi.advanceTimersByTime(0));
    },
  };
}

beforeEach(() => {
  vi.useFakeTimers({
    toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance'],
  });
  renders = 0;
});

describe('SwipeRow release outcomes (touch)', () => {
  it('0: below 44 px nothing', () => {
    const { calls, content } = setup();
    const f = finger(content);
    f.slide(140);
    f.up();
    expect(calls).toMatchObject({ copied: 0, pinned: 0 });
  });

  it('1: a quick swipe from 44 px on copies, far into the band too, and swallows the click', () => {
    const { calls, content, row } = setup();
    const f = finger(content);
    f.slide(150);
    f.up();
    fireEvent.click(row);
    expect(calls).toMatchObject({ copied: 1, pinned: 0, opened: 0 });
    const g = finger(content);
    g.slide(300);
    g.up();
    expect(calls.copied).toBe(2);
  });

  it('2: held, released while only copy shows, copies (a hold by accident never costs a copy)', () => {
    const { calls, content } = setup();
    const f = finger(content);
    f.slide(160);
    f.rest(HOLD_MS + 60);
    expect(content.parentElement!.hasAttribute('data-avail')).toBe(true);
    f.up();
    expect(calls).toMatchObject({ copied: 1, pinned: 0 });
  });

  it('3: held at 60 px and pulled to 140 px pins; 4: pulled to 100 px does nothing; 5: back to 76 px copies', () => {
    const { calls, content } = setup();
    let f = finger(content);
    f.slide(160);
    f.rest(HOLD_MS + 60);
    f.slide(240);
    f.up();
    expect(calls).toMatchObject({ copied: 0, pinned: 1 });

    f = finger(content);
    f.slide(160);
    f.rest(HOLD_MS + 60);
    f.slide(200);
    f.up();
    expect(calls).toMatchObject({ copied: 0, pinned: 1 });

    f = finger(content);
    f.slide(160);
    f.rest(HOLD_MS + 60);
    f.slide(240);
    f.slide(176);
    f.up();
    expect(calls).toMatchObject({ copied: 1, pinned: 1 });
  });

  it('a rest with ±2 px tremor holds; a steady 40 px/s creep does not', () => {
    const { calls, content } = setup();
    let f = finger(content);
    f.slide(160);
    f.rest(300, 2);
    f.slide(240);
    f.up();
    expect(calls.pinned).toBe(1);

    f = finger(content);
    f.slide(150);
    // 40 px/s: 0.64 px per 16 ms frame, for 1.5 s.
    for (let i = 0; i < 94; i++) {
      f.to(150 + i * 0.64);
      act(() => vi.advanceTimersByTime(16));
    }
    expect(content.parentElement!.hasAttribute('data-avail')).toBe(false);
    f.up();
    expect(calls).toMatchObject({ copied: 1, pinned: 1 });
  });

  it('a row without pin never holds', () => {
    const { calls, content } = setup({ pin: false });
    const f = finger(content);
    f.slide(160);
    f.rest(HOLD_MS * 2);
    expect(content.parentElement!.hasAttribute('data-avail')).toBe(false);
    f.slide(260);
    f.up();
    expect(calls).toMatchObject({ copied: 1, pinned: 0 });
  });
});

describe('SwipeRow swipe or scroll', () => {
  it('prevents every touchmove from the horizontal lock on, none before', () => {
    const { content } = setup();
    const f = finger(content);
    expect(f.to(104)).toBe(true); // 4 px: undecided
    expect(f.to(110)).toBe(false); // 10 px sideways: locked, prevented
    expect(f.to(130, 380)).toBe(false); // vertical drift after the lock: still ours
    f.up();
  });

  it('a vertical start leaves every later move alone and moves nothing', () => {
    const { calls, content } = setup();
    const f = finger(content);
    expect(f.to(102, 310)).toBe(true);
    expect(f.to(160, 312)).toBe(true); // decided vertical: never claimed later
    f.up();
    expect(content.style.transform).toBe('translate3d(0px, 0px, 0px)');
    expect(calls.copied).toBe(0);
  });

  it('vertical drift after the lock neither moves the row vertically nor aborts the copy', () => {
    const { calls, content } = setup();
    const f = finger(content);
    f.slide(130);
    f.slide(150, 400);
    f.up();
    expect(calls.copied).toBe(1);
  });

  it('touch pointer events are ignored, so the touch path never runs twice', () => {
    const { calls, content } = setup();
    fireEvent.pointerDown(content, {
      pointerId: 3,
      pointerType: 'touch',
      button: 0,
      clientX: 100,
      clientY: 300,
    });
    fireEvent.pointerMove(content, { pointerId: 3, pointerType: 'touch', clientX: 200, clientY: 300 });
    fireEvent.pointerUp(content, { pointerId: 3, pointerType: 'touch', clientX: 200, clientY: 300 });
    expect(calls.copied).toBe(0);
  });

  it('a second finger never starts or joins a swipe', () => {
    const { calls, content } = setup();
    const two = [
      { identifier: 1, clientX: 100, clientY: 300, target: content },
      { identifier: 2, clientX: 150, clientY: 300, target: content },
    ];
    fireEvent.touchStart(content, { touches: two, changedTouches: [two[1]] });
    fireEvent.touchMove(content, { touches: two, changedTouches: [{ ...two[1], clientX: 260 }] });
    fireEvent.touchEnd(content, { touches: [], changedTouches: [{ ...two[1], clientX: 260 }] });
    expect(calls.copied).toBe(0);
  });

  it('touchcancel after the lock copies and pins nothing; the left side stays open beyond 44 px', () => {
    const { calls, content } = setup();
    let f = finger(content);
    f.slide(160);
    f.cancel();
    expect(calls.copied).toBe(0);
    f = finger(content, 200);
    f.slide(120);
    f.cancel();
    expect(screen.getByRole('button', { name: '„Kaffee“ löschen' }).tabIndex).toBe(0);
  });
});

describe('SwipeRow left side, mouse, keyboard', () => {
  it('a left swipe opens the delete button, a tap on it deletes', () => {
    const { calls, content, row } = setup();
    const f = finger(content, 200);
    f.slide(120);
    f.up();
    fireEvent.click(row);
    expect(calls.opened).toBe(0);
    const del = screen.getByRole('button', { name: '„Kaffee“ löschen' });
    fireEvent.click(del);
    expect(calls.deleted).toBe(1);
  });

  it('the mouse swipes with pointer events', () => {
    const { calls, content } = setup();
    const m = (type: 'pointerDown' | 'pointerMove' | 'pointerUp', x: number) =>
      fireEvent[type](content, { pointerId: 1, pointerType: 'mouse', button: 0, clientX: x, clientY: 300 });
    m('pointerDown', 100);
    m('pointerMove', 130);
    m('pointerMove', 200);
    m('pointerUp', 200);
    expect(calls.copied).toBe(1);
    expect(fireEvent.dragStart(content)).toBe(false);
  });

  it('disabled ignores gestures and closes an open row', () => {
    const { calls, content, rerender } = setup();
    let f = finger(content, 200);
    f.slide(120);
    f.up();
    expect(screen.getByRole('button', { name: '„Kaffee“ löschen' }).tabIndex).toBe(0);
    rerender(true);
    expect(document.querySelector<HTMLElement>('button[aria-label="„Kaffee“ löschen"]')!.tabIndex).toBe(-1);
    f = finger(content);
    f.slide(200);
    f.up();
    expect(calls.copied).toBe(0);
  });

  it('nothing on the right is focusable; the hidden buttons copy and pin and show the pose on focus', () => {
    const { calls, content } = setup();
    const root = content.parentElement!;
    for (const layer of root.querySelectorAll('[data-slot=swipe-copy], [data-slot=swipe-pin]')) {
      expect(layer.getAttribute('aria-hidden')).toBe('true');
      expect(layer.querySelector('button, a, [tabindex]')).toBeNull();
    }
    const copy = screen.getByRole('button', { name: '„Kaffee“ kopieren' });
    act(() => copy.focus());
    expect(root.dataset.swipe).toBe('right');
    expect(root.hasAttribute('data-kbd')).toBe(true);
    expect(content.style.transform).toBe('translate3d(88px, 0px, 0px)');
    fireEvent.click(copy);
    act(() => copy.blur());
    expect(root.hasAttribute('data-kbd')).toBe(false);
    const pin = screen.getByRole('button', { name: '„Kaffee“ anpinnen' });
    act(() => pin.focus());
    expect(root.hasAttribute('data-pin-armed')).toBe(true);
    fireEvent.click(pin);
    expect(calls).toMatchObject({ copied: 1, pinned: 1 });
  });

  it('renders nothing while the finger moves', () => {
    const { content } = setup();
    const before = renders;
    const f = finger(content);
    f.slide(160);
    f.rest(HOLD_MS + 60);
    f.slide(240);
    expect(renders).toBe(before);
    f.up();
  });
});

describe('ItemRow with the swipe', () => {
  it('passes copy, pin and the leave-out side, and shows PinMark', () => {
    let copied = 0;
    render(
      <ItemList>
        <ItemRow
          title="Lachs"
          onCopy={() => copied++}
          pin={{ pinned: true, label: '„Lachs“ nicht mehr anpinnen', onToggle: () => {} }}
          pinned
          leftKind="leaveOut"
          onDelete={() => {}}
        />
      </ItemList>,
    );
    expect(getPinMark()).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '„Lachs“ kopieren' }));
    expect(copied).toBe(1);
    expect(screen.getByRole('button', { name: '„Lachs“ nicht mehr anpinnen' })).toBeTruthy();
    expect(document.querySelector('button[aria-label="„Lachs“ weglassen"]')).toBeTruthy();
  });
});

/** iOS takes a swipe from the left screen edge as "back": a finger that begins there is not the row's. */
describe('SwipeRow at the left screen edge', () => {
  it('a swipe that begins in the edge zone is neither claimed nor moves, copies or pins', () => {
    const { calls, content } = setup();
    const f = finger(content, BACK_EDGE_PX - 1);
    expect(f.to(BACK_EDGE_PX + 29)).toBe(true); // not prevented
    f.slide(200);
    f.rest(HOLD_MS + 60);
    f.slide(280);
    expect(content.style.transform).toBe('translate3d(0px, 0px, 0px)');
    expect(content.parentElement!.dataset.swipe).toBe('idle');
    f.up();
    expect(calls).toMatchObject({ copied: 0, pinned: 0 });
  });

  it('from the edge of the zone on the row swipes as everywhere', () => {
    const { calls, content } = setup();
    const f = finger(content, BACK_EDGE_PX);
    f.slide(BACK_EDGE_PX + 60);
    f.up();
    expect(calls.copied).toBe(1);
  });

  it('a tap in the edge zone opens the row, also after a swipe that swallowed no click', () => {
    const { calls, content, row } = setup();
    const f = finger(content);
    f.slide(150);
    f.up();
    finger(content, 10).up();
    fireEvent.click(row);
    expect(calls.opened).toBe(1);
  });

  it('a tap in the edge zone on an open row closes it instead of opening', () => {
    const { calls, content, row } = setup();
    const f = finger(content, 200);
    f.slide(120);
    f.up();
    const del = screen.getByRole('button', { name: '„Kaffee“ löschen' });
    const g = finger(content, 10);
    g.up();
    fireEvent.click(row);
    expect(calls.opened).toBe(0);
    expect(del.tabIndex).toBe(-1);
  });
});
