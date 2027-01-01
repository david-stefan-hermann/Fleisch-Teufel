import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { cn } from '@/lib/utils';

/** Space between the end of the text and its copy, as in `.marquee-track`. */
const GAP_PX = 32;
/** One speed for every running name (rows and the diary meal's head; owner, 2026-12-20). */
const SPEED_PX_PER_S = 45;
/** The CSS animation whose end closes the rounds: the second one, or the only one of a tap's round. */
const LAST_ROUND = 'marquee-2';
const ONE_ROUND = 'marquee';

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)');

function subscribeReducedMotion(onChange: () => void) {
  const media = reducedMotion();
  media?.addEventListener('change', onChange);
  return () => media?.removeEventListener('change', onChange);
}

/**
 * True inside a row that is being dragged (`SortableRow`, also as the pale place under the diary's overlay): its names stop at once and rest
 * cut off for good, as after their rounds (a running name under the finger shows its copy beside it).
 */
export const namesHeld = createContext(false);

/**
 * What a shown marquee hands the shared observers: `measure` on a size change of its box or text,
 * `view` when it enters or leaves the screen.
 */
interface Watcher {
  measure: () => void;
  view: (inView: boolean) => void;
}

/**
 * One `ResizeObserver` and one `IntersectionObserver` for every marquee on the page (a list of 50 rows
 * costs two observers, not 100). They are made with the first marquee and dropped with the last.
 */
const watchers = new Map<Element, Watcher>();
let sizes: ResizeObserver | null = null;
let views: IntersectionObserver | null = null;

function watch(box: Element, line: Element, watcher: Watcher) {
  if (watchers.size === 0) {
    sizes =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver((entries) => {
            const seen = new Set<Watcher>();
            for (const e of entries) {
              const w = watchers.get(e.target);
              if (w && !seen.has(w)) {
                seen.add(w);
                w.measure();
              }
            }
          });
    views =
      typeof IntersectionObserver === 'undefined'
        ? null
        : new IntersectionObserver((entries) => {
            for (const e of entries) watchers.get(e.target)?.view(e.isIntersecting);
          });
  }
  watchers.set(box, watcher);
  watchers.set(line, watcher);
  sizes?.observe(box);
  sizes?.observe(line);
  // Without an `IntersectionObserver` (tests, old engines) everything counts as on the screen.
  if (views) views.observe(box);
  else watcher.view(true);
  watcher.measure();
  return () => {
    watchers.delete(box);
    watchers.delete(line);
    sizes?.unobserve(box);
    sizes?.unobserve(line);
    views?.unobserve(box);
    if (watchers.size === 0) {
      sizes?.disconnect();
      views?.disconnect();
      sizes = null;
      views = null;
    }
  };
}

/**
 * One line of text. When it does not fit, it runs through its place twice, each round after a pause of
 * about a second, without a seam (a copy follows it), then stands cut off with an ellipsis. It starts
 * only once it is on the screen, and only on its first appearance: scrolled away while running it
 * stops, and back on the screen it stays still. A tap on it runs it once more (`replay`; the tap still
 * reaches a control around it, such as the meal name's menu). `still` and reduced motion only cut it
 * off.
 *
 * The copy that follows is drawn by CSS (`::after` with `content: attr(data-text) / ""`), never as DOM
 * text: the name is in the DOM once, so text lookups find it once and the accessible name is the name.
 * A name that fits is the same element without motion. `RowTitle` is the row's way to it.
 */
export function MarqueeText({
  text,
  still: stillProp = false,
  replay = true,
  className,
}: {
  text: string;
  /** Never runs (the shared day image, a dragged row): cut off. */
  still?: boolean;
  /** A tap after the rounds runs one more (the diary meal's name); rows open on a tap instead. */
  replay?: boolean;
  className?: string;
}) {
  const boxRef = useRef<HTMLSpanElement>(null);
  const trackRef = useRef<HTMLSpanElement>(null);
  const textRef = useRef<HTMLSpanElement>(null);
  const [overflows, setOverflows] = useState(false);
  const [inView, setInView] = useState(false);
  /** The text whose rounds have ended (or that left the screen): it stands still until a tap. */
  const [finished, setFinished] = useState<string | null>(null);
  /** The text a tap started again: one round instead of two. */
  const [again, setAgain] = useState<string | null>(null);
  const reduced = useSyncExternalStore(
    subscribeReducedMotion,
    () => reducedMotion()?.matches ?? false,
    () => false,
  );

  useEffect(() => {
    const box = boxRef.current;
    const line = textRef.current;
    // A name that never runs is not measured: measuring hundreds of them in a long table takes noticeably long.
    if (!box || !line || stillProp) return;
    let shown = false;
    return watch(box, line, {
      measure() {
        const outer = box.getBoundingClientRect().width;
        const width = line.getBoundingClientRect().width;
        // Not laid out (hidden, or no layout at all): nothing to run, and no style to read.
        if (outer === 0 || width === 0) return setOverflows(false);
        const room = outer - (parseFloat(getComputedStyle(box).paddingLeft) || 0);
        const distance = width + GAP_PX;
        box.style.setProperty('--marquee-distance', `${distance}px`);
        box.style.setProperty('--marquee-move', `${(distance / SPEED_PX_PER_S).toFixed(1)}s`);
        setOverflows(room > 0 && width > room + 1);
      },
      view(on) {
        // Leaving the screen ends the rounds of what is shown: back on it, the name stays still.
        if (!on && shown) setFinished(textRef.current?.textContent ?? null);
        shown = on;
        setInView(on);
      },
    });
  }, [stillProp]);

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    // The rounds of the track ended (not an animation inside it): the shown text stands still.
    const end = (e: Event) => {
      const name = (e as AnimationEvent).animationName;
      const last = track.closest('[data-again]') ? ONE_ROUND : LAST_ROUND;
      if (e.target === track && name === last) setFinished(textRef.current?.textContent ?? null);
    };
    track.addEventListener('animationend', end);
    return () => track.removeEventListener('animationend', end);
  }, []);

  // A drag ends the rounds of what is shown: after the drop the name rests (as after leaving the screen).
  const held = useContext(namesHeld);
  if (held && overflows && finished !== text) setFinished(text);
  const still = stillProp || reduced || held;
  const running = overflows && inView && !still && finished !== text;
  return (
    <span
      ref={boxRef}
      className={cn('marquee', className)}
      data-running={running ? '' : undefined}
      // Never runs (tests read it: the day image, a dragged row).
      data-still={stillProp ? '' : undefined}
      data-again={running && again === text ? '' : undefined}
      // Only restarts the motion: the click goes on to a control around it (never stopped).
      onClick={
        replay
          ? () => {
              if (finished !== text || still || !overflows) return;
              setAgain(text);
              setFinished(null);
            }
          : undefined
      }
    >
      <span ref={trackRef} className="marquee-track" data-text={running ? text : undefined}>
        <span ref={textRef}>{text}</span>
      </span>
    </span>
  );
}
