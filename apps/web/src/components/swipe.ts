/**
 * The swipe gesture of `SwipeRow`, as pure functions (plan `docs/plans/2026-12-anpinnen-wischen-suche.md`,
 * "The gesture"; reference: the script of its mockup v3, which the owner tried on the iPhone).
 *
 * A right swipe copies; a right swipe that rests (`HOLD_MS` with the finger still down) makes the pin
 * available, and the finger's further pull reveals and arms it. Where the finger is when it lifts decides
 * (`swipeRelease`). The left side (delete or leave out) is unchanged: released beyond `COPY_AT` it opens at
 * `ACTION_WIDTH` and waits for a tap.
 */

/** A finger that begins this close to the left screen edge is not the row's: iOS takes it as "back". */
export const BACK_EDGE_PX = 24;
/** Finger distance (`Math.hypot`) after which the direction is decided, once per gesture. */
export const SLOP_PX = 8;
/** Horizontal when `|dx| > |dy| * AXIS_BIAS` (0.8: up to 51.3° from the horizontal). */
export const AXIS_BIAS = 0.8;
/** One revealed button; the rubber band starts beyond it while not held. */
export const ACTION_WIDTH = 88;
/** The same short swipe copies everywhere (and opens the left side). */
export const COPY_AT = ACTION_WIDTH / 2;
/** Rubber band factor. */
export const BAND = 0.3;
/** The rest that makes the pin available (owner, D14). */
export const HOLD_MS = 200;
/** After a hold, copy stays the outcome up to here (owner, D14). */
export const COPY_ZONE_END = 80;
/** Further pull beyond `pinStart` that arms the pin (owner, D14). */
export const PIN_ARM_AT = 40;
/** Sideways movement that still counts as resting. */
export const HOLD_TOLERANCE = 6;
/** The pin starts at least this far beyond the hold position. */
export const HOLD_SLACK = 8;
/** The calm edge of the pin layer that appears when the hold completes (no icon yet). */
export const PIN_PEEK = 16;
/** That appearance, eased. */
export const PEEK_MS = 180;
/** The pin fills the revealed width on arming. */
export const ARM_MS = 120;
/** Disarm only below `PIN_ARM_AT - ARM_HYSTERESIS`. */
export const ARM_HYSTERESIS = 8;
/** Free 1:1 travel beyond the arm point before the band. */
export const PULL_ROOM = 64;
/** The one transition after a release. */
export const SPRING_MS = 200;

/** What a row can do: copy (right), pin (right, after a hold; only with copy), its left side. */
export interface SwipeActions {
  copy: boolean;
  pin: boolean;
  del: boolean;
}

/** Where the row rested: the finger's dx then, the offset then, and where the pin begins. */
export interface SwipeHold {
  dx: number;
  offset: number;
  pinStart: number;
}

export type SwipeOutcome = 'none' | 'copy' | 'pin' | 'openDelete';

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Ease-out of a blend from 0 to 1. */
export const easeOut = (t: number) => 1 - (1 - t) * (1 - t);

/**
 * Decided once per gesture: null while the finger is less than `SLOP_PX` from where it went down; 'x'
 * when the start is horizontal enough and the row can move that way (right needs copy or an open left
 * side, left needs a left side or a row shifted right); else 'y' (the page scrolls). `base` is the row's
 * offset when the finger went down.
 */
export function swipeAxis(dx: number, dy: number, base: number, a: SwipeActions): 'x' | 'y' | null {
  if (Math.hypot(dx, dy) < SLOP_PX) return null;
  if (Math.abs(dx) <= Math.abs(dy) * AXIS_BIAS) return 'y';
  const canMove = dx > 0 ? a.copy || base < 0 : a.del || base > 0;
  return canMove ? 'x' : 'y';
}

/** Before a hold (and on a row without pin) the curve of the old `SwipeToDelete`. */
export function bandPre(raw: number, a: SwipeActions): number {
  if (raw >= 0) {
    if (!a.copy) return 0;
    return raw > ACTION_WIDTH ? ACTION_WIDTH + (raw - ACTION_WIDTH) * BAND : raw;
  }
  if (!a.del) return 0;
  return raw < -ACTION_WIDTH ? -ACTION_WIDTH + (raw + ACTION_WIDTH) * BAND : raw;
}

/** The row's offset for a finger at `dx`: beyond the hold point it follows 1:1 up to the pull room. */
export function swipeOffset(dx: number, base: number, hold: SwipeHold | null, a: SwipeActions): number {
  if (!hold || dx <= hold.dx) return bandPre(base + dx, a);
  const v = hold.offset + (dx - hold.dx);
  const max = hold.pinStart + PIN_ARM_AT + PULL_ROOM;
  return v > max ? max + (v - max) * BAND : v;
}

/** The hold at a finger position and offset. */
export function holdAt(dx: number, offset: number): SwipeHold {
  return { dx, offset, pinStart: Math.max(COPY_ZONE_END, offset + HOLD_SLACK) };
}

/** How far the pin is pulled out beyond its start. */
export const pinTravel = (offset: number, hold: SwipeHold | null) =>
  hold ? Math.max(0, offset - hold.pinStart) : 0;

/** Armed from `PIN_ARM_AT` on, disarmed only below `PIN_ARM_AT - ARM_HYSTERESIS`. */
export const nextArmed = (armed: boolean, travel: number) =>
  armed ? travel >= PIN_ARM_AT - ARM_HYSTERESIS : travel >= PIN_ARM_AT;

/** The release decides everything (table "Release outcomes"). */
export function swipeRelease(
  offset: number,
  hold: SwipeHold | null,
  armed: boolean,
  a: SwipeActions,
): SwipeOutcome {
  if (offset < 0) return a.del && offset <= -COPY_AT ? 'openDelete' : 'none';
  if (!a.copy || offset < COPY_AT) return 'none';
  if (!hold) return 'copy';
  if (armed) return 'pin';
  return pinTravel(offset, hold) <= 0 ? 'copy' : 'none';
}

/** What the layers behind the row show. */
export interface SwipePose {
  /** The row's offset. */
  o: number;
  /** The right edge of the pin layer (0: hidden). */
  pinEdge: number;
  /** The centre of the copy icon. */
  copyX: number;
  /** The pin icon's opacity. */
  pinIcon: number;
}

/** The layers from the finger position and the two blends (`peekT` after the hold, `armT` on arming). */
export function swipePose(offset: number, hold: SwipeHold | null, peekT: number, armT: number): SwipePose {
  let pinEdge = 0;
  if (hold && offset > 0) {
    const base = Math.min(offset, PIN_PEEK * peekT + pinTravel(offset, hold));
    pinEdge = base + (offset - base) * armT;
  }
  const copyX = Math.max(Math.max(ACTION_WIDTH, offset) / 2, pinEdge + (offset - pinEdge) / 2);
  const pinIcon = armT > 0 ? 1 : clamp((pinEdge - PIN_PEEK - 12) / 24, 0, 1);
  return { o: offset, pinEdge, copyX, pinIcon };
}

/** A blend step towards `target` over `ms`, `dt` ms after the last one. */
export function blend(current: number, target: number, dt: number, ms: number): number {
  if (current === target) return current;
  return clamp(current + (target > current ? 1 : -1) * (dt / ms), 0, 1);
}
