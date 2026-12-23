/**
 * The floating assistant button with what hangs on it: the small buttons (keyboard, discard), the
 * bubble (question or reply) and the text layer. It is carried by dragging and snaps to the left or
 * right edge; the wanted position is kept per device (`ft.assistant.pos`). Whatever sits at the
 * bottom (tab bar, page footer, toasts) pushes it up; areas marked `[data-ai-avoid]` (the camera
 * picture, the buttons under it) are left free: the button takes the free spot nearest to the wanted
 * one (`placeButton`), at the other edge when the wanted one has none (a list whose circles fill its right side), and
 * stays away only while neither edge has one and nothing runs. Its size is a setting
 * (`scale`); the gap to the screen edge counts from what is visible (ring, figure).
 */
import { RECORD_WARN_MS } from '@ft/shared';
import { IconClose, IconKeyboard } from '@/components/icons';
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { isWritingEntry, subscribeTyping } from '@/lib/keyboard';
import { isComposingKey } from '@/lib/keys';
import { BOTTOM_BARS } from '@/lib/notify';
import { PAGE_SHELL } from '@/lib/pageShell';
import type { AssistantController } from './controller';
import { DRAG_PX, initialState, LONG_PRESS_MS, LISTEN_MS, type MachineState } from './machine';
import { placeButton } from './place';
import { SkinFace, skinOverhang, type SkinView } from './skins/SkinFace';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { ActionChips } from '@/components/ChoiceChips';

/** The button at the smallest size. */
const BASE = 56;
/** Gap between the screen edge and the visible button. */
const GAP = 16;
/** Gap between the visible button and an area it leaves free. */
const AVOID_GAP = 8;
const POS_KEY = 'ft.assistant.pos';

interface Pos {
  edge: 'left' | 'right';
  /** Distance from the top of the visual viewport; Infinity: as low as allowed. */
  y: number;
}

function readPos(): Pos {
  try {
    const v = JSON.parse(localStorage.getItem(POS_KEY) ?? 'null') as Pos | null;
    if (v && (v.edge === 'left' || v.edge === 'right') && typeof v.y === 'number') return v;
  } catch {
    /* private mode or garbage: the default */
  }
  return { edge: 'right', y: Number.POSITIVE_INFINITY };
}

function writePos(p: Pos) {
  try {
    localStorage.setItem(POS_KEY, JSON.stringify(p));
  } catch {
    /* the position holds until the app is closed */
  }
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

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
  const obstacles = document.querySelectorAll(`${BOTTOM_BARS}, [data-sonner-toast]`);
  for (const el of obstacles) {
    const r = el.getBoundingClientRect();
    if (r.height > 0 && r.top > top + height / 2) floor = Math.min(floor, r.top);
  }
  const avoid: DOMRect[] = [];
  for (const el of document.querySelectorAll('[data-ai-avoid]')) {
    const r = el.getBoundingClientRect();
    if (r.height > 0 && r.width > 0) avoid.push(r);
  }
  const safeTop = parseFloat(root.getPropertyValue('--safe-top')) || 0;
  return { top, width, height, minY: top + safeTop + 60, maxY: floor - 12 - size, avoid };
}

/** Re-measures when the viewport, the page or the toasts change. */
function useLayoutTick(): number {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let frame = 0;
    let settle: ReturnType<typeof setTimeout> | undefined;
    const bump = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setTick((t) => t + 1));
      // Toasts and sheets slide in: measure again once they are in place.
      clearTimeout(settle);
      settle = setTimeout(() => setTick((t) => t + 1), 450);
    };
    window.addEventListener('resize', bump);
    // Avoided areas move with the page (open analyses below the camera make it scroll): the document, or the
    // box of a `Page followKeyboard`. Wheels and strips scroll inside and must not measure on every frame.
    const scrolled = (e: Event) => {
      if (e.target === document || (e.target instanceof Element && e.target.matches(PAGE_SHELL))) bump();
    };
    window.addEventListener('scroll', scrolled, { passive: true, capture: true });
    window.visualViewport?.addEventListener('resize', bump);
    window.visualViewport?.addEventListener('scroll', bump);
    const mo = new MutationObserver(bump);
    mo.observe(document.body, { childList: true, subtree: true });
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(settle);
      window.removeEventListener('resize', bump);
      window.removeEventListener('scroll', scrolled, { capture: true });
      window.visualViewport?.removeEventListener('resize', bump);
      window.visualViewport?.removeEventListener('scroll', bump);
      mo.disconnect();
    };
  }, []);
  return tick;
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
}: {
  controller: AssistantController;
  waiting: number;
  skin: SkinView;
  scale: number;
}) {
  const state = useSyncExternalStore(controller.subscribe, controller.getState);
  const [pos, setPos] = useState(readPos);
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null);
  const press = useRef<{
    sx: number;
    sy: number;
    ox: number;
    oy: number;
    moved: boolean;
    long: boolean;
  } | null>(null);
  const longTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useLayoutTick();
  const recording = state.phase === 'recording';
  useTicker(recording || state.phase === 'listening', 250);

  const S = BASE * scale;
  const overhang = skinOverhang(skin);
  const over = overhang.x * scale;
  const m = measure(S);
  const typing = state.phase === 'typing';
  // The free spot nearest to the wanted one; the figure reaches `overTop` above its box.
  const overTop = overhang.top * scale;
  const spotAt = (edge: Pos['edge']) => {
    const x = edge === 'left' ? GAP + over : m.width - GAP - over - S;
    const y = placeButton({
      want: pos.y,
      size: S,
      min: m.minY,
      max: Math.max(m.minY, m.maxY),
      zones: m.avoid
        .filter((r) => r.right > x - over && r.left < x + S + over)
        .map((r) => ({ top: r.top, bottom: r.bottom + overTop })),
      gap: AVOID_GAP,
    });
    return { edge, x, y };
  };
  const wanted = spotAt(pos.edge);
  const other = wanted.y === null ? spotAt(pos.edge === 'left' ? 'right' : 'left') : wanted;
  // The wanted edge stays the saved one: the button returns to it where there is room.
  const { edge: side, x: sideX, y: placed } = other.y === null ? wanted : other;
  // No free spot: at rest the button stays away, a running utterance keeps it where it can be reached.
  // Nor beside the entry field of a list and its keyboard, also where it would find a free spot.
  const writing = useSyncExternalStore(subscribeTyping, isWritingEntry);
  const hidden = (placed === null || writing) && state.phase === 'idle' && !drag;
  let x = sideX;
  let y = placed ?? clamp(pos.y, m.minY, Math.max(m.minY, m.maxY));
  // Text mode: the button is "Senden" right above the keyboard.
  if (typing) y = m.top + m.height - S - 12;
  let edge = side;
  if (drag) {
    ({ x, y } = drag);
    edge = x + S / 2 < m.width / 2 ? 'left' : 'right';
  }

  const elapsed = controller.recordedMs;
  const remaining = controller.recorderMaxMs - elapsed;
  const warn = recording && remaining <= RECORD_WARN_MS;

  const onPointerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    press.current = { sx: e.clientX, sy: e.clientY, ox: x, oy: y, moved: false, long: false };
    // "Senden" has no long press: every tap on it sends.
    if (typing) return;
    longTimer.current = setTimeout(() => {
      const p = press.current;
      if (!p || p.moved) return;
      p.long = true;
      controller.longPress();
    }, LONG_PRESS_MS);
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const p = press.current;
    if (!p || typing) return;
    const dx = e.clientX - p.sx;
    const dy = e.clientY - p.sy;
    if (!p.moved && Math.hypot(dx, dy) > DRAG_PX) {
      p.moved = true;
      if (longTimer.current) clearTimeout(longTimer.current);
      if (state.phase === 'idle') controller.mood('carried');
    }
    if (p.moved)
      setDrag({ x: clamp(p.ox + dx, 0, m.width - S), y: clamp(p.oy + dy, m.top, m.top + m.height - S) });
  };
  const end = (tap: boolean) => () => {
    const p = press.current;
    press.current = null;
    if (longTimer.current) clearTimeout(longTimer.current);
    if (!p) return;
    if (p.moved && drag) {
      const next: Pos = { edge: drag.x + S / 2 < m.width / 2 ? 'left' : 'right', y: drag.y - m.top };
      setPos(next);
      writePos(next);
      setDrag(null);
      controller.mood('carried', 500);
      return;
    }
    if (p.moved) return;
    if (tap && !p.long) controller.tap();
  };

  const label =
    state.phase === 'recording'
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
        type="button"
        className="ai-btn"
        aria-label={label}
        data-state={state.phase}
        data-skin={skin.id}
        data-style={skin.style}
        data-edge={edge}
        data-warn={warn ? '' : undefined}
        data-dragging={drag ? '' : undefined}
        style={{ translate: `${x}px ${y}px`, scale: scale === 1 ? undefined : String(scale) }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={end(true)}
        onPointerCancel={end(false)}
        onContextMenu={(e) => e.preventDefault()}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            controller.tap();
          }
        }}
      >
        <span className="ai-ring" />
        <SkinFace skin={skin} state={state} warn={warn} />
        {waiting > 0 && <span className="ai-badge">{waiting}</span>}
        {recording && (
          <span className="ai-time" aria-live="off">
            {warn ? `noch ${Math.max(0, Math.ceil(remaining / 1000))} s` : clock(elapsed)}
          </span>
        )}
      </button>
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
  const w = Math.min(260, m.width - 2 * GAP - S - 2 * over - 8);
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
        <Textarea
          ref={ref}
          autoGrow
          rows={1}
          // The look comes from `.ai-typing textarea` (index.css): no box, ring or minimum height here.
          className="min-h-0 rounded-none shadow-none focus-visible:ring-0"
          hidden={text === null}
          value={text ?? ''}
          enterKeyHint="send"
          maxLength={2000}
          aria-label="Was möchtest du eintragen?"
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
