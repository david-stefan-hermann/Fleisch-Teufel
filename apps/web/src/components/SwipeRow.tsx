import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { IconCopy, IconDelete, IconPinned, IconRemove, IconUnpin } from '@/components/icons';
import {
  ACTION_WIDTH,
  ARM_MS,
  BACK_EDGE_PX,
  blend,
  COPY_AT,
  COPY_ZONE_END,
  easeOut,
  HOLD_MS,
  HOLD_TOLERANCE,
  holdAt,
  nextArmed,
  PEEK_MS,
  PIN_ARM_AT,
  pinTravel,
  SPRING_MS,
  swipeAxis,
  swipeOffset,
  swipePose,
  swipeRelease,
  type SwipeActions,
  type SwipeHold,
  type SwipePose,
} from '@/components/swipe';
import { cn } from '@/lib/utils';

/** The pin of a row: its state, the hidden button's words for that state, and the toggle (with its toast). */
export interface SwipePin {
  pinned: boolean;
  /** „„…“ anpinnen“ or „„…“ nicht mehr anpinnen“ (from `usePinAction`). */
  label: string;
  onToggle: () => void | Promise<unknown>;
}

/** The props of `SwipeRow` (also passed through by `GroupRow` and `GroupPart`). */
export interface SwipeRowProps {
  children: ReactNode;
  /** The left side: delete (red trash) or leave out of this logging (X). */
  onDelete?: () => void;
  /** The name of the left button, e.g. „„Haferflocken“ löschen“. */
  deleteLabel?: string;
  leftKind?: 'delete' | 'leaveOut';
  /** Swipe right copies. */
  onCopy?: () => void;
  /** The hidden copy button's name, e.g. „„Haferflocken“ kopieren“. */
  copyLabel?: string;
  /** Swipe right with a rest pins (only together with `onCopy`). */
  pin?: SwipePin;
  onPage?: boolean;
  disabled?: boolean;
  className?: string;
  /** Classes of the sliding layer (default background `bg-card`). */
  contentClassName?: string;
}

interface Gesture {
  kind: 'touch' | 'mouse';
  id: number;
  x: number;
  y: number;
  dx: number;
  dy: number;
  axis: 'x' | 'y' | null;
  base: number;
  /** Where the finger was when the current rest began (only dx counts). */
  anchorX: number;
  /** The copy threshold was crossed (vibrate once). */
  buzzed: boolean;
}

/** The row whose left side is open; touching another row closes it. */
let openRow: { close: () => void } | null = null;

const reducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;

/**
 * The one swipe of the app (plan "Pin and copy by swiping", D2, D3, D24). Every list row that can be
 * swiped is a `SwipeRow`, directly or through `ItemRow` and `IngredientCard`.
 *
 * - Left (`onDelete`, `leftKind` delete or leave out): released beyond 44 px the red button opens at
 *   88 px and waits for a tap; a tap anywhere else closes it.
 * - Right (`onCopy`): released from 44 px on it copies and springs back; nothing stays open.
 * - Right with a rest (`pin`, only with `onCopy`): after `HOLD_MS` at 44 px or further the pin layer
 *   peeks; pulled `PIN_ARM_AT` further it arms, released there it pins or unpins (`swipeRelease`).
 *
 * Fingers through touch events with a non-passive `touchmove` that claims a horizontal swipe for good
 * (`preventDefault` from the move that locks the axis on), the mouse through pointer events with capture.
 * While the finger is down nothing renders: the gesture lives in refs and one animation frame per move
 * writes transforms (and one opacity) only, so no layout runs during a drag.
 *
 * A finger that begins within `BACK_EDGE_PX` of the left screen edge is not the row's (iOS takes it as
 * "back"): the row neither moves nor calls `preventDefault`; a tap there still opens (or closes) the row.
 *
 * Keyboard and screen readers get visually hidden buttons after the row („„…“ kopieren“ and the pin's
 * label); a focus on one shows the row in that action's pose, Enter or Space runs it, Escape returns it.
 *
 * `onPage` is for rows on the page ground outside a card: see-through at rest, `bg-background` while
 * moved. `disabled` (a diary drag runs, a selection) ignores gestures and closes an open row. Inside an element with
 * `data-swipe-off` no gesture starts either: a long table switches all its rows off at once, without drawing them again.
 */
export function SwipeRow({
  children,
  onDelete,
  deleteLabel,
  leftKind = 'delete',
  onCopy,
  copyLabel = 'Kopieren',
  pin,
  onPage = false,
  disabled = false,
  className,
  contentClassName,
}: SwipeRowProps) {
  const root = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const copyIcon = useRef<HTMLSpanElement>(null);
  const pinLayer = useRef<HTMLDivElement>(null);
  const pinIcon = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  if (disabled && open) setOpen(false);

  const hasCopy = Boolean(onCopy);
  const hasPin = hasCopy && Boolean(pin);
  const hasLeft = Boolean(onDelete);

  // The latest callbacks and flags for the listeners, which are bound once per set of actions.
  const live = useRef({ onCopy, pin, onDelete, disabled, open, setOpen });
  useLayoutEffect(() => {
    live.current = { ...live.current, onCopy, pin, onDelete, disabled, open };
  });

  // The imperative part: one gesture machine per row, bound to the DOM nodes.
  const machine = useRef<ReturnType<typeof createMachine> | null>(null);
  useEffect(() => {
    const el = { root: root.current!, content: content.current!, copyIcon, pinLayer, pinIcon };
    const m = createMachine(el, { copy: hasCopy, pin: hasPin, del: hasLeft }, live);
    machine.current = m;
    return () => {
      m.dispose();
      machine.current = null;
    };
  }, [hasCopy, hasPin, hasLeft]);

  // A disabled row drops a running gesture and closes.
  useEffect(() => {
    if (disabled) machine.current?.abort();
  }, [disabled]);

  // An open left side closes when anything outside the row is touched.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) machine.current?.closeLeft();
    };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, [open]);

  const LeftIcon = leftKind === 'leaveOut' ? IconRemove : IconDelete;
  return (
    <div
      ref={root}
      data-slot="swipe-row"
      data-swipe="idle"
      className={cn(
        'group/swipe relative isolate overflow-hidden select-none [-webkit-touch-callout:none]',
        // Keyboard focus on a hidden button: the row's ring (an overlay draws it above the layers).
        'data-[kbd]:ring-2 data-[kbd]:ring-focus-ring data-[kbd]:ring-inset',
        className,
      )}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) machine.current?.closeLeft();
      }}
    >
      {hasCopy && (
        <div
          aria-hidden
          data-slot="swipe-copy"
          className="pointer-events-none invisible absolute inset-y-0 left-0 z-0 w-full bg-muted-foreground text-background group-data-[swipe=right]/swipe:visible"
        >
          <span ref={copyIcon} className="absolute top-1/2 left-0 -mt-2.5 size-5 will-change-transform">
            <span className="block size-5 scale-100 transition-transform duration-150 will-change-transform group-data-[copy-armed]/swipe:scale-125 motion-reduce:transition-none">
              <IconCopy className="size-5" />
            </span>
          </span>
        </div>
      )}
      {hasPin && (
        <div
          ref={pinLayer}
          aria-hidden
          data-slot="swipe-pin"
          className="pointer-events-none invisible absolute inset-y-0 -left-full z-2 w-full bg-primary text-primary-foreground opacity-0 transition-opacity duration-160 ease-out will-change-transform group-data-[avail]/swipe:opacity-100 group-data-[swipe=right]/swipe:visible motion-reduce:transition-none"
        >
          <span ref={pinIcon} className="absolute top-1/2 right-0 -mt-2.5 size-5 will-change-transform">
            <span className="block size-5 scale-100 will-change-transform group-data-[pin-armed]/swipe:animate-swipe-pin-pop motion-reduce:group-data-[pin-armed]/swipe:animate-none motion-reduce:group-data-[pin-armed]/swipe:scale-130">
              {pin?.pinned ? <IconUnpin className="size-5" /> : <IconPinned className="size-5" />}
            </span>
          </span>
        </div>
      )}
      {hasLeft && (
        <button
          type="button"
          aria-label={deleteLabel ?? (leftKind === 'leaveOut' ? 'Weglassen' : 'Löschen')}
          aria-hidden={!open}
          tabIndex={open ? 0 : -1}
          onClick={() => {
            if (!live.current.open) return;
            machine.current?.closeLeft();
            onDelete?.();
          }}
          className="invisible absolute inset-y-0 right-0 z-1 flex items-center justify-center bg-destructive text-destructive-foreground group-data-[swipe=left]/swipe:visible focus-visible:ring-[3px] focus-visible:ring-destructive-foreground focus-visible:outline-none focus-visible:ring-inset"
          style={{ width: ACTION_WIDTH }}
        >
          <LeftIcon className="size-5" aria-hidden />
        </button>
      )}
      <div
        ref={content}
        data-slot="swipe-content"
        className={cn(
          'relative z-3 touch-pan-y bg-card will-change-transform',
          'data-[spring]:transition-transform data-[spring]:duration-200 data-[spring]:ease-out motion-reduce:data-[spring]:transition-none',
          onPage &&
            'bg-transparent group-data-[swipe=left]/swipe:bg-background group-data-[swipe=right]/swipe:bg-background',
          contentClassName,
        )}
      >
        {children}
      </div>
      {/* The ring of a keyboard focus on a hidden button, above the row and its layers. */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 z-4 hidden ring-2 ring-focus-ring ring-inset group-data-[kbd]/swipe:block"
      />
      {hasCopy && (
        <button
          type="button"
          className="sr-only"
          onFocus={() => machine.current?.showPose('copy')}
          onBlur={() => machine.current?.showPose(null)}
          onKeyDown={(e) => e.key === 'Escape' && machine.current?.showPose(null)}
          onClick={() => live.current.onCopy?.()}
          // The words as its name, not as text: a search for the row's text finds the row, not this.
          aria-label={copyLabel}
        />
      )}
      {hasPin && pin && (
        <button
          type="button"
          className="sr-only"
          onFocus={() => machine.current?.showPose('pin')}
          onBlur={() => machine.current?.showPose(null)}
          onKeyDown={(e) => e.key === 'Escape' && machine.current?.showPose(null)}
          onClick={() => void live.current.pin?.onToggle()}
          aria-label={pin.label}
        />
      )}
    </div>
  );
}

interface Live {
  current: {
    onCopy?: () => void;
    pin?: SwipePin;
    onDelete?: () => void;
    disabled: boolean;
    open: boolean;
    setOpen: (open: boolean) => void;
  };
}

interface Nodes {
  root: HTMLDivElement;
  content: HTMLDivElement;
  copyIcon: { current: HTMLSpanElement | null };
  pinLayer: { current: HTMLDivElement | null };
  pinIcon: { current: HTMLSpanElement | null };
}

/** The row's current horizontal offset, mid-transition included (read once, when a finger catches it). */
function currentX(el: HTMLElement): number {
  const t = getComputedStyle(el).transform;
  if (typeof DOMMatrixReadOnly !== 'undefined')
    return new DOMMatrixReadOnly(t === 'none' ? undefined : t).m41;
  return parseFloat(/translate3d\(([-\d.]+)px/.exec(t)?.[1] ?? '0') || 0; // test environments
}

/** Sets or removes a data attribute only when it changes (a class or attribute change is a style recalc). */
function flag(el: HTMLElement, name: string, on: boolean) {
  if (el.hasAttribute(name) !== on) el.toggleAttribute(name, on);
}

/**
 * The gesture of one row, outside React: refs in, inline transforms and a few data attributes out. The
 * mockup's `makeSwipe`, line by line.
 */
function createMachine(el: Nodes, a: SwipeActions, live: Live) {
  const { root, content } = el;
  let g: Gesture | null = null;
  let hold: SwipeHold | null = null;
  let holdTimer: ReturnType<typeof setTimeout> | 0 = 0;
  let heldAt = 0;
  let armed = false;
  let armT = 0;
  let copyArmed = false;
  let raf = 0;
  let lastT = 0;
  let springTimer: ReturnType<typeof setTimeout> | 0 = 0;
  let o = 0;
  let leftOpen = false;
  let swallow = false;
  /** The finger began at the screen edge while the left side was open: its tap closes the row. */
  let edgeClose = false;
  let instant = false;

  const setSide = (side: 'idle' | 'right' | 'left') => {
    if (root.dataset.swipe !== side) root.dataset.swipe = side;
  };

  function write(p: SwipePose) {
    content.style.transform = `translate3d(${p.o}px,0,0)`;
    if (el.copyIcon.current) el.copyIcon.current.style.transform = `translate3d(${p.copyX - 10}px,0,0)`;
    const pl = el.pinLayer.current;
    const pi = el.pinIcon.current;
    if (pl && pi) {
      pl.style.transform = `translate3d(${p.pinEdge}px,0,0)`;
      pi.style.transform = `translate3d(${10 - p.pinEdge / 2}px,0,0)`;
      pi.style.opacity = String(p.pinIcon);
    }
  }

  /** One frame: position from the finger, arm state, blends. True while a blend runs. */
  function step(now: number): boolean {
    const dt = lastT ? Math.min(50, now - lastT) : 16;
    lastT = now;
    if (g && g.axis === 'x') o = swipeOffset(g.dx, g.base, hold, a);
    const na = hold ? nextArmed(armed, pinTravel(o, hold)) : false;
    if (na !== armed) {
      armed = na;
      flag(root, 'data-pin-armed', armed);
    }
    const target = armed ? 1 : 0;
    armT = instant ? target : blend(armT, target, dt, ARM_MS);
    const peekT = hold ? (instant ? 1 : easeOut(Math.min(1, Math.max(0, (now - heldAt) / PEEK_MS)))) : 0;
    const ca = a.copy && o >= COPY_AT && !armed;
    if (ca !== copyArmed) {
      copyArmed = ca;
      flag(root, 'data-copy-armed', ca);
      if (ca && g && !g.buzzed) {
        g.buzzed = true;
        navigator.vibrate?.(10);
      }
    }
    setSide(o < 0 || leftOpen ? 'left' : 'right');
    write(swipePose(o, hold, peekT, armT));
    return armT !== target || (hold !== null && peekT < 1);
  }
  function frame(now: number) {
    raf = 0;
    if (step(now) && g) raf = requestAnimationFrame(frame);
  }
  const schedule = () => {
    if (!raf) raf = requestAnimationFrame(frame);
  };

  function startHoldTimer() {
    clearTimeout(holdTimer);
    holdTimer = setTimeout(() => {
      if (!g || g.axis !== 'x' || hold) return;
      // The offset of the finger now, not of the last frame: on a slow frame `o` may lag behind, and a
      // hold placed there would arm the pin at once.
      hold = holdAt(g.dx, swipeOffset(g.dx, g.base, null, a));
      heldAt = performance.now();
      flag(root, 'data-avail', true);
      schedule();
    }, HOLD_MS);
  }
  function clearHold() {
    clearTimeout(holdTimer);
    holdTimer = 0;
  }

  function resetLayers() {
    flag(root, 'data-avail', false);
    flag(root, 'data-copy-armed', false);
    flag(root, 'data-pin-armed', false);
    content.removeAttribute('data-spring');
    hold = null;
    armed = false;
    armT = 0;
    copyArmed = false;
    lastT = 0;
    write(swipePose(leftOpen ? -ACTION_WIDTH : 0, null, 0, 0));
    setSide(leftOpen ? 'left' : 'idle');
  }
  function springTo(target: number) {
    cancelAnimationFrame(raf);
    raf = 0;
    o = target;
    content.toggleAttribute('data-spring', true);
    content.style.transform = `translate3d(${target}px,0,0)`;
    clearTimeout(springTimer);
    springTimer = setTimeout(
      () => {
        if (!g) resetLayers();
      },
      reducedMotion() ? 0 : SPRING_MS + 30,
    );
  }
  function setLeftOpen(on: boolean) {
    leftOpen = on;
    if (on) openRow = api;
    else if (openRow === api) openRow = null;
    if (live.current.open !== on) live.current.setOpen(on);
  }
  function closeLeft() {
    setLeftOpen(false);
    springTo(0);
  }

  function begin(kind: Gesture['kind'], id: number, x: number, y: number) {
    if (live.current.disabled || g || root.closest('[data-swipe-off]')) return;
    if (openRow && openRow !== api) openRow.close();
    let base = leftOpen ? -ACTION_WIDTH : 0;
    if (content.hasAttribute('data-spring')) {
      // Caught while springing back: continue from where the row is (read once, at the start).
      base = currentX(content);
      content.removeAttribute('data-spring');
      clearTimeout(springTimer);
      hold = null;
      armed = false;
      armT = 0;
      flag(root, 'data-avail', false);
      flag(root, 'data-pin-armed', false);
    }
    o = base;
    instant = reducedMotion();
    g = { kind, id, x, y, dx: 0, dy: 0, axis: null, base, anchorX: x, buzzed: false };
    swallow = false;
  }

  /** One move. True when it belongs to a horizontal swipe (claimed for good). */
  function move(x: number, y: number): boolean {
    if (!g) return false;
    if (live.current.disabled) {
      abort();
      return false;
    }
    g.dx = x - g.x;
    g.dy = y - g.y;
    if (!g.axis) {
      const axis = swipeAxis(g.dx, g.dy, g.base, a);
      if (!axis) return false;
      g.axis = axis;
      if (axis === 'y') {
        // The page scrolls; this gesture never touches the row again.
        g = null;
        return false;
      }
    }
    swallow = true;
    // The hold: only rows that can pin, only from the copy threshold on, restarted while the finger
    // travels sideways (a vertical wobble does not end a rest: the row moves only sideways).
    if (a.pin && !hold && g.base === 0) {
      const cur = swipeOffset(g.dx, g.base, null, a);
      if (cur >= COPY_AT) {
        if (!holdTimer || Math.abs(x - g.anchorX) >= HOLD_TOLERANCE) {
          g.anchorX = x;
          startHoldTimer();
        }
      } else if (holdTimer) clearHold();
    }
    schedule();
    return true;
  }

  function release(cancelled: boolean) {
    const gg = g;
    if (!gg) return;
    clearHold();
    if (gg.axis !== 'x') {
      g = null;
      if (leftOpen) {
        // A tap on an open row closes it instead of opening the entry.
        swallow = true;
        closeLeft();
      }
      return;
    }
    step(performance.now()); // the state the finger left, in this frame
    // A cancel (the system took the touch) never copies or pins; the left side ends open beyond half.
    const outcome = cancelled && o >= 0 ? 'none' : swipeRelease(o, hold, armed, a);
    g = null;
    if (outcome === 'openDelete') {
      setLeftOpen(true);
      springTo(-ACTION_WIDTH);
      return;
    }
    if (leftOpen) setLeftOpen(false);
    springTo(0);
    if (outcome === 'copy') live.current.onCopy?.();
    if (outcome === 'pin') void live.current.pin?.onToggle();
  }

  /** Drops a running gesture and closes the row (disabled). */
  function abort() {
    clearHold();
    g = null;
    if (leftOpen) setLeftOpen(false);
    if (o !== 0 || root.dataset.swipe !== 'idle') springTo(0);
  }

  /** The still pose of the hidden buttons' focus (copy, or the armed pin), or back to rest. */
  function showPose(which: 'copy' | 'pin' | null) {
    if (g) return;
    if (which === null) {
      flag(root, 'data-kbd', false);
      resetLayers();
      return;
    }
    flag(root, 'data-kbd', true);
    setSide('right');
    const held = which === 'pin';
    const off = held ? COPY_ZONE_END + PIN_ARM_AT : ACTION_WIDTH;
    flag(root, 'data-avail', held);
    flag(root, 'data-copy-armed', !held && off >= COPY_AT);
    flag(root, 'data-pin-armed', held);
    write(swipePose(off, held ? holdAt(70, 70) : null, held ? 1 : 0, held ? 1 : 0));
  }

  const api = { close: closeLeft };

  // Fingers (and pens) through touch events, the mouse through pointer events. Touch events because only
  // a non-passive touchmove can stop the page from scrolling: with pointer events alone the browser
  // keeps its own pan recognizer running and takes a slow swipe over at the first vertical wobble.
  const touchOf = (list: TouchList): Touch | null => {
    if (!g || g.kind !== 'touch') return null;
    for (const t of Array.from(list)) if (t.identifier === g.id) return t;
    return null;
  };
  const onTouchStart = (e: TouchEvent) => {
    if (e.touches.length !== 1) return; // a second finger never starts or joins a swipe
    const t = e.changedTouches[0];
    if (!t) return;
    if (t.clientX < BACK_EDGE_PX) {
      swallow = false; // left over from a swipe that gave no click
      edgeClose = leftOpen;
      return;
    }
    edgeClose = false;
    begin('touch', t.identifier, t.clientX, t.clientY);
  };
  const onTouchMove = (e: TouchEvent) => {
    const t = touchOf(e.changedTouches);
    if (!t) return;
    // From the move that locks the axis on, every move of this finger is ours.
    if (move(t.clientX, t.clientY) && e.cancelable) e.preventDefault();
  };
  const onTouchEnd = (e: TouchEvent) => {
    if (touchOf(e.changedTouches)) release(false);
  };
  const onTouchCancel = (e: TouchEvent) => {
    if (touchOf(e.changedTouches)) release(true);
  };
  const onPointerDown = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    edgeClose = false;
    begin('mouse', e.pointerId, e.clientX, e.clientY);
  };
  const onPointerMove = (e: PointerEvent) => {
    if (!g || g.kind !== 'mouse' || g.id !== e.pointerId) return;
    const locking = !g.axis;
    if (move(e.clientX, e.clientY) && locking) content.setPointerCapture?.(e.pointerId);
  };
  const mouseEnd = (cancelled: boolean) => (e: PointerEvent) => {
    if (g && g.kind === 'mouse' && g.id === e.pointerId) release(cancelled);
  };
  const onPointerUp = mouseEnd(false);
  const onPointerCancel = mouseEnd(true);
  // A mouse swipe over a link would otherwise start the browser's native link drag.
  const onDragStart = (e: DragEvent) => e.preventDefault();
  const onClick = (e: MouseEvent) => {
    if (!swallow && !edgeClose) return;
    if (edgeClose) closeLeft();
    swallow = edgeClose = false;
    e.preventDefault();
    e.stopPropagation();
  };

  content.addEventListener('touchstart', onTouchStart, { passive: true });
  content.addEventListener('touchmove', onTouchMove, { passive: false });
  content.addEventListener('touchend', onTouchEnd);
  content.addEventListener('touchcancel', onTouchCancel);
  content.addEventListener('pointerdown', onPointerDown);
  content.addEventListener('pointermove', onPointerMove);
  content.addEventListener('pointerup', onPointerUp);
  content.addEventListener('pointercancel', onPointerCancel);
  content.addEventListener('dragstart', onDragStart);
  content.addEventListener('click', onClick, true);
  resetLayers();

  return {
    closeLeft,
    abort,
    showPose,
    dispose() {
      cancelAnimationFrame(raf);
      clearHold();
      clearTimeout(springTimer);
      if (openRow === api) openRow = null;
      content.removeEventListener('touchstart', onTouchStart);
      content.removeEventListener('touchmove', onTouchMove);
      content.removeEventListener('touchend', onTouchEnd);
      content.removeEventListener('touchcancel', onTouchCancel);
      content.removeEventListener('pointerdown', onPointerDown);
      content.removeEventListener('pointermove', onPointerMove);
      content.removeEventListener('pointerup', onPointerUp);
      content.removeEventListener('pointercancel', onPointerCancel);
      content.removeEventListener('dragstart', onDragStart);
      content.removeEventListener('click', onClick, true);
    },
  };
}
