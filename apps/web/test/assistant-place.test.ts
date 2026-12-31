import { describe, expect, it } from 'vitest';
import { atShare, edgeOf, isDroppedAside, placeButton, shareOf } from '@/features/assistant/place';

const base = { size: 56, min: 100, max: 700, gap: 8 };

describe('placeButton', () => {
  it('without zones takes the wanted spot, clamped', () => {
    expect(placeButton({ ...base, want: 300, zones: [] })).toBe(300);
    expect(placeButton({ ...base, want: Infinity, zones: [] })).toBe(700);
    expect(placeButton({ ...base, want: 0, zones: [] })).toBe(100);
  });

  it('keeps a wanted spot outside the zones', () => {
    expect(placeButton({ ...base, want: 600, zones: [{ top: 150, bottom: 500 }] })).toBe(600);
  });

  it('moves out of a zone to its nearer edge', () => {
    const zones = [{ top: 150, bottom: 500 }];
    // Blocked: (86, 508). Below is nearer for 450, above for 120... min is 100.
    expect(placeButton({ ...base, want: 450, zones })).toBe(508);
    expect(placeButton({ ...base, want: 200, zones: [{ top: 300, bottom: 500 }] })).toBe(200);
    expect(placeButton({ ...base, want: 260, zones: [{ top: 300, bottom: 500 }] })).toBe(236);
  });

  it('as low as allowed below a camera picture', () => {
    expect(placeButton({ ...base, want: Infinity, zones: [{ top: 150, bottom: 695 }] })).toBeNull();
    expect(placeButton({ ...base, want: Infinity, zones: [{ top: 150, bottom: 600 }] })).toBe(700);
  });

  it('uses a gap between two zones only when the button fits', () => {
    const fits = [
      { top: 120, bottom: 300 },
      { top: 380, bottom: 700 },
    ];
    // Gap 300..380 is 80 px: 56 + 2 × 8 = 72 fits (top edges 308 to 316, the lower is nearer).
    expect(placeButton({ ...base, want: 500, zones: fits })).toBe(316);
    const tight = [
      { top: 120, bottom: 300 },
      { top: 360, bottom: 700 },
    ];
    expect(placeButton({ ...base, want: 500, zones: tight })).toBeNull();
  });

  it('a tie goes to the lower spot', () => {
    // Blocked (186, 400); want 293 is 107 from both edges.
    expect(placeButton({ ...base, want: 293, zones: [{ top: 250, bottom: 392 }] })).toBe(400);
  });

  it('"Groß" needs more room', () => {
    const zones = [{ top: 150, bottom: 640 }];
    expect(placeButton({ ...base, want: Infinity, zones })).toBe(700);
    expect(placeButton({ ...base, size: 112, max: 644, want: Infinity, zones })).toBeNull();
    expect(
      placeButton({ ...base, size: 112, max: 700, want: Infinity, zones: [{ top: 150, bottom: 500 }] }),
    ).toBe(700);
  });

  it('nothing free when max is below min', () => {
    expect(placeButton({ ...base, min: 300, max: 200, want: 250, zones: [] })).toBeNull();
  });
});

describe('the page beside the navigation', () => {
  // A window of 1440 px with a navigation of 224 px.
  const page = { left: 224, width: 1440 };

  it('takes the edge from the middle of the page, not of the window', () => {
    // The middle of the page is at 832.
    expect(edgeOf(800, 56, page.left, page.width)).toBe('left');
    expect(edgeOf(805, 56, page.left, page.width)).toBe('right');
    expect(edgeOf(600, 56, 0, page.width)).toBe('left');
    expect(edgeOf(0, 56, 0, 390)).toBe('left');
    expect(edgeOf(200, 56, 0, 390)).toBe('right');
  });

  const drop = (edge: 'left' | 'right', x: number, dx: number, dy = 0) =>
    isDroppedAside({ edge, x, size: 56, dx, dy, ...page });

  it('puts it aside at the left edge of the page: by a swipe, or carried over that edge', () => {
    expect(drop('left', 200, -40)).toBe(true);
    expect(drop('left', 260, 20)).toBe(false);
    // Carried there from the right: 40 % over the edge of the page (224 − 22.4).
    expect(drop('right', 201, -1100)).toBe(true);
    expect(drop('right', 203, -1100)).toBe(false);
  });

  it('puts it aside at the right edge as before', () => {
    expect(drop('right', 1400, 30)).toBe(true);
    expect(drop('left', 1407, 1100)).toBe(true);
    expect(drop('left', 1300, 1000)).toBe(false);
  });

  it('counts from 0 without a navigation', () => {
    expect(isDroppedAside({ edge: 'right', x: -23, size: 56, width: 390, dx: -300, dy: 0 })).toBe(true);
    expect(isDroppedAside({ edge: 'right', x: -20, size: 56, width: 390, dx: -300, dy: 0 })).toBe(false);
  });
});

describe('the height as a share of the usable range', () => {
  it('goes there and back', () => {
    expect(atShare(0, 60, 832)).toBe(60);
    expect(atShare(1, 60, 832)).toBe(832);
    expect(shareOf(atShare(0.25, 60, 832), 60, 832)).toBeCloseTo(0.25);
  });

  it('keeps its share in another window', () => {
    const at = shareOf(446, 60, 832);
    expect(atShare(at, 60, 632)).toBe(346);
  });

  it('stays within the range', () => {
    expect(atShare(7, 60, 832)).toBe(832);
    expect(atShare(-1, 60, 832)).toBe(60);
    expect(shareOf(2000, 60, 832)).toBe(1);
    expect(shareOf(0, 60, 832)).toBe(0);
    // A window with no room at all.
    expect(atShare(0.5, 60, 40)).toBe(60);
    expect(shareOf(50, 60, 40)).toBe(0);
  });
});
