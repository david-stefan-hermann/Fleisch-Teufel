import { describe, expect, it } from 'vitest';
import {
  behindPose,
  fitPhoto,
  holdInView,
  REST,
  tapScale,
  zoomTo,
  type Size,
} from '@/components/photoStackPose';

/** Where the photos of the big view lie, for every pair of formats. */

const views: Record<string, Size> = {
  phone: { w: 390, h: 844 },
  small: { w: 320, h: 568 },
  flat: { w: 844, h: 390 },
  computer: { w: 1440, h: 900 },
};
const ratios = [0.1, 0.46, 0.75, 1, 1.33, 2.2, 10];

describe.each(Object.entries(views))('%s', (_, view) => {
  it.each(ratios.flatMap((front) => ratios.map((own) => [front, own] as const)))(
    'front %f, behind %f: it shows on its own side only, inside the screen',
    (a, b) => {
      const front = fitPhoto(a, view);
      const own = fitPhoto(b, view);
      expect(front.w).toBeLessThan(view.w - 70);
      expect(front.h).toBeLessThan(view.h);
      expect(front.w / front.h).toBeCloseTo(a);
      for (const side of [-1, 1]) {
        const pose = behindPose(side, own, front, view);
        const [w, h] = [own.w * pose.scale, own.h * pose.scale];
        const outer = side * pose.x + w / 2;
        expect(outer - front.w / 2).toBeGreaterThanOrEqual(23.9);
        expect(outer).toBeLessThanOrEqual(view.w / 2 - 11.9);
        expect(side * pose.x - w / 2).toBeGreaterThan(-front.w / 2);
        expect(h).toBeLessThan(front.h);
      }
    },
  );

  it.each(ratios)('ratio %f: a double tap makes it readable across', (ratio) => {
    const size = fitPhoto(ratio, view);
    const scale = tapScale(size, view);
    expect(scale).toBeGreaterThanOrEqual(2.5);
    expect(size.w * scale).toBeGreaterThanOrEqual(view.w * 0.59);
    expect(size.h * scale).toBeGreaterThanOrEqual(view.h * 0.59);
  });
});

it('zooming keeps the point under the finger, and no gap opens at the edge', () => {
  const at = { x: 60, y: -40 };
  const zoom = zoomTo({ x: 10, y: 5, scale: 1.5 }, 3, at);
  // The same spot of the photo before and after.
  expect((at.x - zoom.x) / 3).toBeCloseTo((60 - 10) / 1.5);
  expect((at.y - zoom.y) / 3).toBeCloseTo((-40 - 5) / 1.5);
  const size = { w: 300, h: 100 };
  expect(holdInView({ x: 999, y: 999, scale: 2 }, size, { w: 390, h: 844 })).toEqual({
    x: 105,
    y: 0,
    scale: 2,
  });
  expect(holdInView(REST, size, { w: 390, h: 844 })).toEqual(REST);
});
