import { describe, expect, it } from 'vitest';
import {
  ACTION_WIDTH,
  AXIS_BIAS,
  holdAt,
  nextArmed,
  pinTravel,
  swipeAxis,
  swipeOffset,
  swipePose,
  swipeRelease,
  type SwipeActions,
} from '@/components/swipe';

const ALL: SwipeActions = { copy: true, pin: true, del: true };
const COPY: SwipeActions = { copy: true, pin: false, del: true };
const SEARCH: SwipeActions = { copy: true, pin: true, del: false };
const LEFT_ONLY: SwipeActions = { copy: false, pin: false, del: true };

/** A movement of `dist` px at `deg` degrees from the horizontal. */
const at = (deg: number, dist = 20, sx = 1, sy = 1): [number, number] => [
  sx * dist * Math.cos((deg * Math.PI) / 180),
  sy * dist * Math.sin((deg * Math.PI) / 180),
];

describe('swipeAxis (swipe or scroll)', () => {
  it('waits below SLOP_PX of straight distance, also diagonally', () => {
    expect(swipeAxis(7.9, 0, 0, ALL)).toBeNull();
    expect(swipeAxis(8, 0, 0, ALL)).toBe('x');
    expect(swipeAxis(5.6, 5.6, 0, ALL)).toBeNull();
    expect(swipeAxis(5.7, 5.7, 0, ALL)).toBe('x');
  });

  it('is horizontal up to atan(1 / AXIS_BIAS) from the horizontal, in both directions and signs', () => {
    expect((Math.atan2(1, AXIS_BIAS) * 180) / Math.PI).toBeCloseTo(51.34, 2);
    for (const [sx, sy] of [
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1],
    ] as const) {
      expect(swipeAxis(...at(0, 20, sx, sy), 0, ALL)).toBe('x');
      expect(swipeAxis(...at(45, 20, sx, sy), 0, ALL)).toBe('x');
      expect(swipeAxis(...at(51, 20, sx, sy), 0, ALL)).toBe('x');
      expect(swipeAxis(...at(51.5, 20, sx, sy), 0, ALL)).toBe('y');
      expect(swipeAxis(...at(90, 20, sx, sy), 0, ALL)).toBe('y');
    }
  });

  it('leaves a direction the row cannot move to the page', () => {
    expect(swipeAxis(20, 0, 0, LEFT_ONLY)).toBe('y');
    expect(swipeAxis(-20, 0, 0, SEARCH)).toBe('y');
    // An open left side moves right again, even without copy.
    expect(swipeAxis(20, 0, -ACTION_WIDTH, LEFT_ONLY)).toBe('x');
  });
});

describe('release outcomes with the owner numbers', () => {
  it('unheld: below 44 px nothing, from 44 px on copy, far into the band still copy', () => {
    expect(swipeRelease(43, null, false, ALL)).toBe('none');
    expect(swipeRelease(44, null, false, ALL)).toBe('copy');
    const far = swipeOffset(200, 0, null, ALL);
    expect(far).toBeCloseTo(ACTION_WIDTH + (200 - ACTION_WIDTH) * 0.3);
    expect(swipeRelease(far, null, false, ALL)).toBe('copy');
  });

  it('held at 43/44 px', () => {
    const hold = holdAt(44, 44);
    expect(swipeRelease(43, hold, false, ALL)).toBe('none');
    expect(swipeRelease(44, hold, false, ALL)).toBe('copy');
  });

  it('a rest at 60 px: pinStart 80, copy at 80, nothing at 81, pin from travel 40 (120 px)', () => {
    const hold = holdAt(60, 60);
    expect(hold.pinStart).toBe(80);
    expect(swipeRelease(80, hold, false, ALL)).toBe('copy');
    expect(swipeRelease(81, hold, false, ALL)).toBe('none');
    expect(pinTravel(119, hold)).toBe(39);
    expect(nextArmed(false, 39)).toBe(false);
    expect(nextArmed(false, 40)).toBe(true);
    expect(swipeRelease(119, hold, nextArmed(false, pinTravel(119, hold)), ALL)).toBe('none');
    expect(swipeRelease(120, hold, nextArmed(false, pinTravel(120, hold)), ALL)).toBe('pin');
  });

  it('armed, then back: still pin at travel 32 (112 px), nothing at 31, copy at 80', () => {
    const hold = holdAt(60, 60);
    expect(nextArmed(true, pinTravel(112, hold))).toBe(true);
    expect(swipeRelease(112, hold, true, ALL)).toBe('pin');
    expect(nextArmed(true, pinTravel(111, hold))).toBe(false);
    expect(swipeRelease(111, hold, false, ALL)).toBe('none');
    expect(swipeRelease(80, hold, nextArmed(false, pinTravel(80, hold)), ALL)).toBe('copy');
  });

  it('a rest at 100 px moves pinStart to 108', () => {
    expect(holdAt(100, 100).pinStart).toBe(108);
  });

  it('swipeOffset is continuous at the hold point and 1:1 after it', () => {
    const hold = holdAt(60, 60);
    expect(swipeOffset(60, 0, hold, ALL)).toBe(60);
    expect(swipeOffset(61, 0, hold, ALL)).toBe(61);
    expect(swipeOffset(130, 0, hold, ALL)).toBe(130);
  });

  it('the left side: -43 nothing, -44 opens; a row without left side does not move left', () => {
    expect(swipeRelease(-43, null, false, COPY)).toBe('none');
    expect(swipeRelease(-44, null, false, COPY)).toBe('openDelete');
    expect(swipeOffset(-60, 0, null, SEARCH)).toBe(0);
    expect(swipeRelease(-60, null, false, SEARCH)).toBe('none');
  });

  it('a row without copy never moves right', () => {
    expect(swipeOffset(60, 0, null, LEFT_ONLY)).toBe(0);
    expect(swipeRelease(60, null, false, LEFT_ONLY)).toBe('none');
  });
});

describe('swipePose', () => {
  it('keeps the copy icon centred in today’s 88 px until a pin shows', () => {
    expect(swipePose(40, null, 0, 0)).toMatchObject({ pinEdge: 0, copyX: 44, pinIcon: 0 });
    expect(swipePose(120, null, 0, 0).copyX).toBe(60);
  });

  it('peeks 16 px after the hold, fills the revealed width when armed', () => {
    const hold = holdAt(60, 60);
    expect(swipePose(60, hold, 1, 0).pinEdge).toBe(16);
    expect(swipePose(120, hold, 1, 1).pinEdge).toBe(120);
    expect(swipePose(120, hold, 1, 1).pinIcon).toBe(1);
  });
});
