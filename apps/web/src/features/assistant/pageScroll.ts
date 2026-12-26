/**
 * Scrolls the page for a finger on the assistant's tab. The tab keeps its touches from the system (`ownTouch`: no click and no
 * way back below), so the page cannot scroll by itself there: it follows the finger here and glides on after a flick.
 */
import { pageShell } from '@/lib/pageShell';

/** What is left of the speed after a millisecond, as in a scroll view of iOS. */
const KEEP_PER_MS = 0.998;
/** Slower than this (px per ms) it rests. */
const REST_SPEED = 0.03;
/** A finger that rested this long before it was lifted does not flick. */
const FLICK_MS = 80;

let stopGlide: (() => void) | null = null;

export interface PageScroll {
  /** The finger is at `y` now. */
  move: (y: number, time: number) => void;
  /** Lifted: the page glides on. */
  release: (time: number) => void;
}

/** `y`, `time`: where and when (ms) the finger began to scroll. */
export function scrollPage(y: number, time: number): PageScroll {
  stopGlide?.();
  const box = pageShell() ?? document.scrollingElement ?? document.documentElement;
  const from = box.scrollTop + y;
  let samples = [{ y, time }];
  return {
    move(y, time) {
      box.scrollTop = from - y;
      samples = [...samples.filter((s) => time - s.time <= FLICK_MS), { y, time }];
    },
    release(time) {
      const first = samples.find((s) => time - s.time <= FLICK_MS);
      const last = samples.at(-1)!;
      if (!first || last.time <= first.time) return;
      glide(box, (first.y - last.y) / (last.time - first.time));
    },
  };
}

function glide(box: Element, speed: number) {
  let v = speed;
  let top = box.scrollTop;
  let before = performance.now();
  let frame = requestAnimationFrame(step);
  function step(now: number) {
    const ms = Math.max(0, now - before);
    before = now;
    top += v * ms;
    v *= KEEP_PER_MS ** ms;
    box.scrollTop = top;
    const end = top < 0 || top > box.scrollHeight - box.clientHeight;
    if (end || Math.abs(v) < REST_SPEED) stop();
    else frame = requestAnimationFrame(step);
  }
  // The next finger, wheel or key takes over, as with every glide.
  const takeovers = ['pointerdown', 'wheel', 'keydown'] as const;
  function stop() {
    cancelAnimationFrame(frame);
    for (const type of takeovers) window.removeEventListener(type, stop, true);
    stopGlide = null;
  }
  for (const type of takeovers) window.addEventListener(type, stop, { capture: true, passive: true });
  stopGlide = stop;
}
