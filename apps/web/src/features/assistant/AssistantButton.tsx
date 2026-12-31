/**
 * The floating assistant button with what hangs on it: the small buttons (keyboard, discard), the
 * bubble (question or reply) and the text layer. It is carried by dragging and snaps to the left or
 * right edge of the page (beside the navigation of the desktop variant, `--nav-w`); the wanted spot is kept by
 * `useSpot`. Whatever sits at the
 * bottom (tab bar, page footer, toasts) pushes it up; areas marked `[data-ai-avoid]` (the camera
 * picture, the buttons under it) are left free: the button takes the free spot of its edge nearest to the wanted
 * one (`placeButton`). It never changes the edge by itself.
 *
 * At rest it can be put aside (`aside.ts`): a swipe towards its edge leaves only a narrow tab there (`AssistantTab`), at the
 * same height and in the same shape for every figure; a tap or a pull brings it out. The tab stands still: nothing that
 * scrolls, comes or goes in the page moves it, and a finger that moves up or down on it scrolls the page (`pageScroll.ts`). Some pages put it aside by themselves, also one without a free spot: it is never lost. A running
 * utterance always shows the button. Its size is a setting (`scale`); the gap to the screen edge counts from what is
 * visible (ring, figure).
 *
 * A finger that begins on it belongs to it alone (`ownTouch`): the page below gets no touch and no click of it.
 */
import { RECORD_WARN_MS } from '@ft/shared';
import { IconClose, IconKeyboard } from '@/components/icons';
import { AssistantTab, TAB_WIDTH } from '@/components/AssistantTab';
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { isWritingEntry, subscribeTyping } from '@/lib/keyboard';
import { isComposingKey } from '@/lib/keys';
import { BOTTOM_BARS } from '@/lib/notify';
import { PAGE_SHELL, pageShell } from '@/lib/pageShell';
import { swallowClick } from '@/components/hold';
import type { Aside } from './aside';
import type { AssistantController } from './controller';
import { DRAG_PX, initialState, LONG_PRESS_MS, LISTEN_MS, type MachineState } from './machine';
import { scrollPage, type PageScroll } from './pageScroll';
import { edgeOf, isDroppedAside, placeButton, PULL_PX } from './place';
import { SkinFace, skinOverhang, type SkinView } from './skins/SkinFace';
import { useSpot } from './spot';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { ActionChips } from '@/components/ChoiceChips';

/** The button at the smallest size. */
const BASE = 56;
/** Gap between the screen edge and the visible button. */
const GAP = 16;
/** Gap between the visible button and an area it leaves free. */
const AVOID_GAP = 8;
/**
 * Where the tab of a button put aside takes a finger: a little more than is seen of it, always the same. An area that
 * depended on what lies below would change while the page scrolls.
 */
const TAB_HIT = { width: 18, height: 104 };
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** The width of the navigation of the desktop variant (`--nav-w`, set by its frame) in px; 0 without one. */
function navWidth(): number {
  const root = document.documentElement;
  const value = root.style.getPropertyValue('--nav-w');
  const rem = value.endsWith('rem') ? parseFloat(getComputedStyle(root).fontSize) || 16 : 1;
  return (parseFloat(value) || 0) * rem;
}

/**
 * The visible area, what a button of `size` must not cover at the bottom (tab bar, page footer,
 * toasts) and the areas it leaves free (`[data-ai-avoid]`).
 */
function measure(size: number) {
  const vv = window.visualViewport;
  const top = vv?.offsetTop ?? 0;
  const height = vv?.height ?? window.innerHeight;
  const width = vv?.width ?? window.innerWidth;
  const root = getComputedStyle(document.documentElement);
  // Without anything at the bottom the home indicator is the floor.
  let floor = top + height - (parseFloat(root.getPropertyValue('--safe-bottom')) || 0);
  // The bars a toast keeps free (`BOTTOM_BARS`) and the toasts themselves.
  const lower = (selector: string) => {
    for (const el of document.querySelectorAll(selector)) {
      const r = el.getBoundingClientRect();
      if (r.height > 0 && r.top > top + height / 2) floor = Math.min(floor, r.top);
    }
  };
  lower(BOTTOM_BARS);
  const tabMaxY = floor - 12 - size;
  lower('[data-sonner-toast]');
  const avoid: DOMRect[] = [];
  for (const el of document.querySelectorAll('[data-ai-avoid]')) {
    const r = el.getBoundingClientRect();
    if (r.height > 0 && r.width > 0) avoid.push(r);
  }
  const scrolled = window.scrollY + (pageShell()?.scrollTop ?? 0);
  const safeTop = parseFloat(root.getPropertyValue('--safe-top')) || 0;
  return {
    // The left side of the page, beside the navigation.
    left: navWidth(),
    top,
    width,
    height,
    minY: top + safeTop + 60,
    maxY: floor - 12 - size,
    tabMaxY,
    avoid,
    scrolled,
  };
}

/**
 * Re-measures when the viewport, the page or the toasts change. `scrolling`: also while the page scrolls; the tab stands
 * still then.
 */
function useLayoutTick(scrolling: boolean): void {
  const [, setTick] = useState(0);
  useEffect(() => {
    let frame = 0;
    let settle: ReturnType<typeof setTimeout> | undefined;
    const settled = () => {
      clearTimeout(settle);
      settle = setTimeout(() => setTick((t) => t + 1), 450);
    };
    const bump = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setTick((t) => t + 1));
      // Toasts and sheets slide in: measure again once they are in place.
      settled();
    };
    // The visible area over a keyboard was pushed: the tab follows once it rests.
    const pushed = scrolling ? bump : settled;
    window.addEventListener('resize', bump);
    // Avoided areas move with the page (open analyses below the camera make it scroll): the document, or the
    // box of a `Page followKeyboard`. Wheels and strips scroll inside and must not measure on every frame.
    const scrolled = (e: Event) => {
      if (e.target === document || (e.target instanceof Element && e.target.matches(PAGE_SHELL))) bump();
    };
    if (scrolling) window.addEventListener('scroll', scrolled, { passive: true, capture: true });
    window.visualViewport?.addEventListener('resize', bump);
    window.visualViewport?.addEventListener('scroll', pushed);
    const mo = new MutationObserver(bump);
    mo.observe(document.body, { childList: true, subtree: true });
    // The navigation folds, or its frame only just said how wide it is.
    let nav = navWidth();
    const frameMo = new MutationObserver(() => {
      if (navWidth() === nav) return;
      nav = navWidth();
      bump();
    });
    frameMo.observe(document.documentElement, { attributes: true, attributeFilter: ['style'] });
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(settle);
      window.removeEventListener('resize', bump);
      window.removeEventListener('scroll', scrolled, { capture: true });
      window.visualViewport?.removeEventListener('resize', bump);
      window.visualViewport?.removeEventListener('scroll', pushed);
      mo.disconnect();
      frameMo.disconnect();
    };
  }, [scrolling]);
}

/**
 * Ref for what floats over the page: a finger that begins there never scrolls, clicks or goes back in what lies below, also
 * when the button leaves from under it. Pointer events come all the same. A touch that cannot be prevented any more (the page
 * still glides) loses its click instead.
 */
function ownTouch(el: HTMLElement | null) {
  if (!el) return;
  const start = (e: TouchEvent) => {
    if (e.cancelable) e.preventDefault();
    else el.addEventListener('touchend', swallowClick, { once: true });
  };
  el.addEventListener('touchstart', start, { passive: false });
  return () => el.removeEventListener('touchstart', start);
}

/** Re-renders every `ms` while `on` (the recording time). */
function useTicker(on: boolean, ms: number): number {
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [on, ms]);
  return now;
}

export function AssistantButton({
  controller,
  waiting,
  skin,
  scale,
  aside,
}: {
  controller: AssistantController;
  waiting: number;
  skin: SkinView;
  scale: number;
  aside: Aside;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const buttonRef = useCallback((el: HTMLButtonElement | null) => {
    button.current = el;
    return ownTouch(el);
  }, []);
  const state = useSyncExternalStore(controller.subscribe, controller.getState);
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null);
  const press = useRef<{
    id: number;
    sx: number;
    sy: number;
    ox: number;
    oy: number;
    moved: boolean;
    long: boolean;
    /** Begun on the tab and moved up or down: the page follows the finger. */
    scroll: PageScroll | null;
  } | null>(null);
  const longTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recording = state.phase === 'recording';
  useTicker(recording || state.phase === 'listening', 250);

  const S = BASE * scale;
  const overhang = skinOverhang(skin);
  const over = overhang.x * scale;
  const m = measure(S);
  const spot = useSpot({ top: m.top, min: m.minY, max: Math.max(m.minY, m.top + m.height - 12 - S) });
  const typing = state.phase === 'typing';
  // The free spot nearest to the wanted one; the figure reaches `overTop` above its box.
  const overTop = overhang.top * scale;
  const side = spot.edge;
  const sideX = side === 'left' ? m.left + GAP + over : m.width - GAP - over - S;
  const place = (scrolled: number) =>
    placeButton({
      want: spot.want,
      size: S,
      min: m.minY,
      max: Math.max(m.minY, m.maxY),
      zones: m.avoid
        .filter((r) => r.right > sideX - over && r.left < sideX + S + over)
        .map((r) => ({ top: r.top + scrolled, bottom: r.bottom + overTop + scrolled })),
      gap: AVOID_GAP,
    });
  const placed = place(0);
  // Also a page without room at its top: scrolling the areas away does not bring the button out.
  const noRoom = placed === null || (m.scrolled > 0 && place(m.scrolled) === null);
  const resting = state.phase === 'idle' && !state.keys && !state.bubble;
  const isAside = resting && aside.is(noRoom);
  // Beside the entry field of a list and its keyboard there is no place for it.
  const writing = useSyncExternalStore(subscribeTyping, isWritingEntry);
  const hidden = writing && state.phase === 'idle' && !drag;
  let x = sideX;
  let y = placed ?? clamp(spot.want, m.minY, Math.max(m.minY, m.maxY));
  // The tab keeps its height whatever scrolls or comes beside it: areas left free and toasts end before it.
  if (isAside) y = clamp(spot.want, m.minY, Math.max(m.minY, m.tabMaxY));
  // Text mode: the button is "Senden" right above the keyboard.
  if (typing) y = m.top + m.height - S - 12;
  let edge = side;
  /** Where the button lies while it is put aside: only as much as the tab looks into the screen. */
  const asideX = edge === 'left' ? m.left + TAB_WIDTH - S : m.width - TAB_WIDTH;
  const pull = drag ? (drag.x - asideX) * (edge === 'left' ? 1 : -1) : 0;
  const isTab = isAside && pull < PULL_PX;
  useLayoutTick(!isAside);
  if (drag) {
    y = drag.y;
    if (!isTab) {
      x = drag.x;
      edge = edgeOf(x, S, m.left, m.width);
    }
  }

  const elapsed = controller.recordedMs;
  const remaining = controller.recorderMaxMs - elapsed;
  const warn = recording && remaining <= RECORD_WARN_MS;

  const onPointerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    // A second finger changes nothing.
    if (e.button !== 0 || (press.current && !e.isPrimary)) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    press.current = {
      id: e.pointerId,
      sx: e.clientX,
      sy: e.clientY,
      ox: isTab ? asideX : x,
      oy: y,
      moved: false,
      long: false,
      scroll: null,
    };
    // "Senden" has no long press: every tap on it sends. The tab only opens.
    if (typing || isTab) return;
    longTimer.current = setTimeout(() => {
      const p = press.current;
      if (!p || p.moved) return;
      p.long = true;
      controller.longPress();
    }, LONG_PRESS_MS);
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const p = press.current;
    if (!p || p.id !== e.pointerId || typing) return;
    const dx = e.clientX - p.sx;
    const dy = e.clientY - p.sy;
    if (p.scroll) return p.scroll.move(e.clientY, e.timeStamp);
    if (!p.moved && Math.hypot(dx, dy) > DRAG_PX) {
      p.moved = true;
      if (isTab && Math.abs(dy) > Math.abs(dx)) {
        p.scroll = scrollPage(e.clientY, e.timeStamp);
        return;
      }
      if (longTimer.current) clearTimeout(longTimer.current);
      if (state.phase === 'idle') controller.mood('carried');
    }
    // Sideways it follows the finger beyond the edge: that is how it is put aside.
    if (p.moved) setDrag({ x: p.ox + dx, y: clamp(p.oy + dy, m.top, m.top + m.height - S) });
  };
  /** `lifted`: the finger was lifted; else the browser took the gesture. */
  const end = (e: ReactPointerEvent<HTMLButtonElement>, lifted: boolean) => {
    const p = press.current;
    if (!p || p.id !== e.pointerId) return;
    press.current = null;
    if (longTimer.current) clearTimeout(longTimer.current);
    if (p.scroll) {
      if (lifted) p.scroll.release(e.timeStamp);
      return;
    }
    if (p.moved && drag) {
      const gone = isAside
        ? isTab
        : lifted &&
          resting &&
          isDroppedAside({
            edge: side,
            x: drag.x,
            size: S,
            left: m.left,
            width: m.width,
            dx: e.clientX - p.sx,
            dy: e.clientY - p.sy,
          });
      spot.keep(edge, drag.y);
      setDrag(null);
      if (gone !== isAside) aside.choose(gone, noRoom);
      controller.mood('carried', 500);
      return;
    }
    if (p.moved) return;
    if (lifted && !p.long) activate();
  };
  const activate = () => {
    if (isTab) aside.choose(false, noRoom);
    else controller.tap();
  };

  const label = isTab
    ? `Assistent ausklappen${waiting > 0 ? `, ${waiting} warten` : ''}`
    : state.phase === 'recording'
      ? 'Aufnahme beenden und senden'
      : typing
        ? 'Senden'
        : state.phase === 'thinking'
          ? 'Assistent denkt'
          : 'Assistent: sprechen';

  const sideButtons: { key: string; label: string; icon: ReactNode; run: () => void }[] = [];
  if (recording || (state.keys && ['idle', 'asking', 'listening'].includes(state.phase)))
    sideButtons.push({
      key: 'keyboard',
      label: 'Tastatur',
      icon: <IconKeyboard className="size-5" aria-hidden />,
      run: () => controller.keyboard(),
    });
  if (recording || typing)
    sideButtons.push({
      key: 'discard',
      label: 'Verwerfen',
      icon: <IconClose className="size-5" aria-hidden />,
      run: () => controller.discard(),
    });
  // 44 px buttons, 8 px apart (`.ai-side` in index.css).
  const sideH = sideButtons.length * 52;
  const above = y - m.minY > sideH + 8;

  if (hidden) return null;
  // The tab stands at the middle of the button it stands for; a small button's reaches neither into the head nor the bars.
  const tabY = clamp(
    y + (S - TAB_HIT.height) / 2,
    m.minY,
    Math.max(m.minY, m.tabMaxY + S + 12 - TAB_HIT.height),
  );
  return (
    <>
      {typing && <TextLayer controller={controller} state={state} />}
      {state.bubble && !typing && (
        <QuestionBubble
          controller={controller}
          state={state}
          x={x}
          y={y}
          size={S}
          over={over}
          edge={edge}
          m={m}
        />
      )}
      {sideButtons.length > 0 && (
        <div
          className="ai-side"
          data-dragging={drag ? '' : undefined}
          style={{
            flexDirection: above ? 'column' : 'column-reverse',
            transform: `translate(${x + S / 2 - 22}px, ${above ? y - sideH - 4 : y + S + 12}px)`,
          }}
        >
          {sideButtons.map((b) => (
            <button key={b.key} type="button" aria-label={b.label} onClick={b.run}>
              {b.icon}
            </button>
          ))}
        </div>
      )}
      <button
        ref={buttonRef}
        type="button"
        className="ai-btn"
        aria-label={label}
        data-aside={isTab ? '' : undefined}
        data-state={state.phase}
        data-skin={skin.id}
        data-style={skin.style}
        data-edge={edge}
        data-warn={warn ? '' : undefined}
        data-dragging={drag ? '' : undefined}
        style={
          isTab
            ? {
                ...TAB_HIT,
                translate: `${edge === 'left' ? m.left : m.width - TAB_HIT.width}px ${tabY}px`,
              }
            : { translate: `${x}px ${y}px`, scale: scale === 1 ? undefined : String(scale) }
        }
        onPointerDown={onPointerDown}
        // Carried with the mouse: else Safari would drag the link that lies under the place it left.
        onMouseDown={(e) => e.preventDefault()}
        onPointerMove={onPointerMove}
        onPointerUp={(e) => end(e, true)}
        onPointerCancel={(e) => end(e, false)}
        onContextMenu={(e) => e.preventDefault()}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            activate();
          }
        }}
      >
        {isTab ? (
          <AssistantTab
            edge={edge}
            tone={skin.kind === 'standard' ? 'red' : 'card'}
            waiting={waiting}
            pull={Math.max(0, pull)}
          />
        ) : (
          <>
            <span className="ai-ring" />
            <SkinFace skin={skin} state={state} warn={warn} />
          </>
        )}
        {!isTab && waiting > 0 && <span className="ai-badge">{waiting}</span>}
        {recording && (
          <span className="ai-time" aria-live="off">
            {warn ? `noch ${Math.max(0, Math.ceil(remaining / 1000))} s` : clock(elapsed)}
          </span>
        )}
      </button>
      {resting && !isTab && (
        // The swipe for those who cannot swipe.
        <button
          type="button"
          className="sr-only"
          onClick={() => {
            aside.choose(true, noRoom);
            button.current?.focus();
          }}
        >
          Assistent einklappen
        </button>
      )}
    </>
  );
}

const clock = (ms: number) => {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

function QuestionBubble({
  controller,
  state,
  x,
  y,
  size: S,
  over,
  edge,
  m,
}: {
  controller: AssistantController;
  state: MachineState;
  x: number;
  y: number;
  size: number;
  over: number;
  edge: 'left' | 'right';
  m: ReturnType<typeof measure>;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [h, setH] = useState(120);
  const bubble = state.bubble!;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setH(el.offsetHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const w = Math.min(260, m.width - m.left - 2 * GAP - S - 2 * over - 8);
  const bx = edge === 'left' ? x + S + over + 8 : x - over - 8 - w;
  const by = clamp(y + S / 2 - h / 2, m.minY, Math.max(m.minY, m.maxY + S - h));
  return (
    <div
      ref={ref}
      className="ai-bubble"
      role="status"
      aria-live="polite"
      style={{ width: w, transform: `translate(${bx}px, ${by}px)` }}
    >
      <div className="flex items-start gap-1.5 font-semibold">
        <span className="flex-1">{bubble.text}</span>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Schließen"
          className="-mt-1 -mr-1 rounded-full text-muted-foreground"
          onClick={() => controller.closeBubble()}
        >
          <IconClose aria-hidden />
        </Button>
      </div>
      {bubble.options.length > 0 && (
        <ActionChips
          label="Antworten"
          className="mt-2.5"
          items={bubble.options.map((o) => ({ label: o, onClick: () => controller.answer(o) }))}
        />
      )}
      {state.phase === 'listening' && (
        <div className="ai-hear" data-on={state.hearing ? '' : undefined}>
          <i style={{ animationDuration: `${LISTEN_MS}ms` }} />
        </div>
      )}
    </div>
  );
}

function TextLayer({ controller, state }: { controller: AssistantController; state: MachineState }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const fieldId = useId();
  const text = state.text;
  useEffect(() => {
    const ta = ref.current;
    if (!ta || text === null) return;
    ta.style.height = 'auto';
    ta.style.height = `${ta.scrollHeight}px`;
  }, [text]);
  const ready = text !== null;
  useEffect(() => {
    const ta = ref.current;
    if (!ready || !ta) return;
    ta.focus({ preventScroll: true });
    ta.setSelectionRange(ta.value.length, ta.value.length);
  }, [ready]);
  return (
    <>
      <div className="ai-dim" onClick={() => ref.current?.focus()} />
      <div className="ai-typing">
        {text === null && <div className="ai-shimmer" />}
        {/* A real label, hidden: Safari's autofill reads a label, not an `aria-label` (as `SearchField`). */}
        <Label htmlFor={fieldId} className="sr-only">
          Was möchtest du eintragen?
        </Label>
        <Textarea
          ref={ref}
          autoGrow
          rows={1}
          // The look comes from `.ai-typing textarea` (index.css): no box, ring or minimum height here.
          className="min-h-0 rounded-none shadow-none focus-visible:ring-0"
          id={fieldId}
          autoComplete="off"
          hidden={text === null}
          value={text ?? ''}
          enterKeyHint="send"
          maxLength={2000}
          placeholder="Schreib, was du sagen würdest"
          onChange={(e) => controller.textChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              if (isComposingKey(e)) return;
              controller.tap();
            }
            if (e.key === 'Escape') controller.discard();
          }}
        />
      </div>
    </>
  );
}

/**
 * The assistant in the add sheet: the figure at rest, at the chosen size. A tap records (types when
 * the server has no voice), a long press types; both close the sheet first (`onUse`), the floating
 * button then carries the utterance, also when it is switched off.
 */
export function SheetAssistantButton({
  controller,
  skin,
  scale,
  onUse,
}: {
  controller: AssistantController;
  skin: SkinView;
  scale: number;
  onUse: () => void;
}) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const long = useRef(false);
  const S = BASE * scale;
  const over = skinOverhang(skin);
  const stop = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  return (
    <div style={{ width: S, height: S, marginTop: over.top * scale }}>
      <button
        type="button"
        className="ai-btn ai-still cursor-pointer"
        aria-label="Assistent: sprechen"
        data-state="idle"
        data-skin={skin.id}
        data-style={skin.style}
        data-edge="right"
        style={scale === 1 ? undefined : { scale: String(scale) }}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          long.current = false;
          stop();
          timer.current = setTimeout(() => {
            long.current = true;
            onUse();
            controller.keyboard();
          }, LONG_PRESS_MS);
        }}
        onPointerUp={stop}
        onPointerLeave={stop}
        onPointerCancel={stop}
        onContextMenu={(e) => e.preventDefault()}
        onClick={() => {
          stop();
          if (long.current) return;
          onUse();
          controller.tap();
        }}
      >
        <span className="ai-ring" />
        <SkinFace skin={skin} state={initialState} warn={false} />
      </button>
    </div>
  );
}
