/**
 * Where the photos of a `PhotoStack` lie, as pure functions. All places are in pixels from the middle of the view to the
 * middle of the photo.
 */

export interface Size {
  w: number;
  h: number;
}
export interface Point {
  x: number;
  y: number;
}
export interface Zoom extends Point {
  scale: number;
}
export interface Pose extends Zoom {
  /** How dark it lies behind the front one, 0 to 1. */
  shade: number;
}

export const REST: Zoom = { x: 0, y: 0, scale: 1 };
export const FRONT: Pose = { ...REST, shade: 0 };

/** Room beside the front photo, where the ones behind it show. */
const SIDE = 36;
/** Room above and below: less on a low screen (a phone on its side). */
const ABOVE = 88;
/** What at least shows of a photo behind, and what stays free at the edge of the screen. */
const PEEK = 24;
const EDGE = 12;
const BEHIND = 0.9;
const DOUBLE_TAP = 2.5;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** The largest size of a photo (`ratio` width to height) in the view. */
export function fitPhoto(ratio: number, view: Size): Size {
  const w = Math.max(view.w - 2 * SIDE, 0);
  const h = Math.max(view.h - 2 * Math.min(ABOVE, view.h * 0.12), 0);
  return w / h > ratio ? { w: h * ratio, h } : { w, h: w / ratio };
}

/**
 * A photo behind the `front` one, on its left (-1) or right (1). Smaller than the front one in both directions, whatever
 * their formats: a tall photo never shows above a wide one, a wide one never on both sides of a tall one.
 */
export function behindPose(side: number, own: Size, front: Size, view: Size): Pose {
  const scale = BEHIND * Math.min(front.w / own.w, front.h / own.h, 1);
  const peek = Math.min(Math.max(PEEK, front.w * 0.12), (view.w - front.w) / 2 - EDGE);
  return { x: side * (front.w / 2 + peek - (own.w * scale) / 2), y: 0, scale, shade: 1 };
}

export const mixPose = (a: Pose, b: Pose, t: number): Pose => ({
  x: mix(a.x, b.x, t),
  y: mix(a.y, b.y, t),
  scale: mix(a.scale, b.scale, t),
  shade: mix(a.shade, b.shade, t),
});

/**
 * How far a double tap zooms: enough that a very wide or tall photo covers a good part of the screen across as well.
 * Two fingers go twice as far.
 */
export function tapScale(photo: Size, view: Size): number {
  return Math.max(DOUBLE_TAP, 0.6 * Math.max(view.w / photo.w, view.h / photo.h));
}
export const maxScale = (photo: Size, view: Size) => 2 * tapScale(photo, view);

/** Zoomed to `scale`, what lies at `from` comes to lie at `to`. */
export function zoomTo(zoom: Zoom, scale: number, from: Point, to: Point = from): Zoom {
  const by = scale / zoom.scale;
  return { scale, x: to.x - (from.x - zoom.x) * by, y: to.y - (from.y - zoom.y) * by };
}

/** No gap opens between the photo and the edge of the screen; a side that fits stays in the middle. */
export function holdInView(zoom: Zoom, photo: Size, view: Size): Zoom {
  const x = Math.max(0, (photo.w * zoom.scale - view.w) / 2);
  const y = Math.max(0, (photo.h * zoom.scale - view.h) / 2);
  return { scale: zoom.scale, x: clamp(zoom.x, -x, x), y: clamp(zoom.y, -y, y) };
}
