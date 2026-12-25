import {
  behindPose,
  fitPhoto,
  FRONT,
  holdInView,
  maxScale,
  mix,
  mixPose,
  REST,
  tapScale,
  zoomTo,
  type Point,
  type Pose,
  type Size,
  type Zoom,
} from '@/components/photoStackPose';
import { AXIS_BIAS, BAND, COPY_AT, easeOut, SLOP_PX, SPRING_MS } from '@/components/swipe';

/** A photo goes out to the side, then behind the next one. */
const TURN_MS = 380;
const ZOOM_MS = 260;
/** How long a moved photo runs on after the finger. */
const GLIDE_MS = 120;
/** A click this soon after a finger or the mouse let go belongs to it. */
const CLICK_MS = 1000;

export interface PhotoStackEvents {
  onShow: (index: number) => void;
  /** A tap: the view begins to close. */
  onTap: () => void;
  /** A second tap on the photo came in time: the view stays. */
  onStay: () => void;
}

const calm = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const between = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/**
 * The movement of a `PhotoStack`: fingers, mouse, wheel and keys in, `transform` and `opacity` of the photos out, without
 * a render of React per frame. The photos are the children with `data-photo-card` (their key), each with a
 * `data-photo-shade`.
 */
export class PhotoStackMotion {
  private root: HTMLElement | null = null;
  private events: PhotoStackEvents | null = null;
  private keys: readonly string[] = [];
  private cards = new Map<string, HTMLElement>();
  private ratios = new Map<string, number>();
  private view: Size = { w: 0, h: 0 };

  /** The photo in front, and the way to the next one: `turn` 0 to 1 beside it, 1 to 2 behind it. */
  private at = 0;
  private dir = 0;
  private turn = 0;
  /** The pull past the first or last photo. */
  private band = 0;
  private zoom: Zoom = REST;

  private fingers = new Map<number, Point>();
  private doing: 'press' | 'swipe' | 'pan' | 'pinch' | 'nothing' = 'nothing';
  /** Where the fingers and the photo were when it began. */
  private from: { points: Point[]; zoom: Zoom } = { points: [], zoom: REST };
  private last: { t: number; at: Point; v: Point } = { t: 0, at: REST, v: REST };
  private closing = false;
  private second = false;
  private released = -Infinity;

  private frame = 0;
  private end: (() => void) | null = null;

  attach(root: HTMLElement): () => void {
    this.root = root;
    const measure = () => {
      this.view = { w: root.clientWidth, h: root.clientHeight };
      this.zoom = holdInView(this.zoom, this.size(this.at), this.view);
      this.draw();
    };
    const stop = new AbortController();
    const on = <K extends keyof HTMLElementEventMap>(type: K, run: (e: HTMLElementEventMap[K]) => void) =>
      root.addEventListener(type, run, { signal: stop.signal, passive: false });
    on('pointerdown', (e) => this.down(e));
    on('pointermove', (e) => this.move(e));
    on('pointerup', (e) => this.up(e, false));
    on('pointercancel', (e) => this.up(e, true));
    on('click', (e) => this.click(e));
    on('wheel', (e) => this.wheel(e));
    const seen = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    seen?.observe(root);
    measure();
    return () => {
      this.halt();
      stop.abort();
      seen?.disconnect();
      this.root = null;
    };
  }

  /** After every render: the photos, and the one the page shows. */
  update(keys: readonly string[], index: number, events: PhotoStackEvents) {
    const front = this.keys[this.told()];
    this.events = events;
    this.keys = keys;
    this.cards = new Map(
      [...(this.root?.querySelectorAll<HTMLElement>('[data-photo-card]') ?? [])].map((el) => [
        el.dataset.photoCard!,
        el,
      ]),
    );
    if (index !== this.told() || front !== keys[index]) {
      // Not by this view: a photo was deleted on another device.
      this.halt();
      Object.assign(this, { at: index, dir: 0, turn: 0, band: 0 });
      if (front !== keys[index]) this.zoom = REST;
    }
    this.draw();
  }

  loaded(key: string, img: HTMLImageElement) {
    if (!img.naturalWidth || !img.naturalHeight) return;
    this.ratios.set(key, img.naturalWidth / img.naturalHeight);
    this.draw();
  }

  /** To the photo before (-1) or after (1). */
  go(dir: -1 | 1) {
    this.finish();
    if (this.closing || this.fingers.size > 0 || !this.has(this.at + dir)) return;
    this.zoom = REST;
    this.dir = dir;
    this.turnOver();
  }

  /** The photo the page knows of. */
  private told() {
    return this.turn >= 1 ? this.at + this.dir : this.at;
  }
  private has(i: number) {
    return i >= 0 && i < this.keys.length;
  }
  private size(i: number): Size {
    return fitPhoto(this.ratios.get(this.keys[i] ?? '') ?? 1, this.view);
  }
  /** From the middle of the view. */
  private point(e: MouseEvent): Point {
    const r = this.root!.getBoundingClientRect();
    return { x: e.clientX - r.left - r.width / 2, y: e.clientY - r.top - r.height / 2 };
  }

  // Drawing

  private draw() {
    if (this.view.w === 0 || this.view.h === 0) return;
    this.root?.toggleAttribute('data-zoomed', this.zoom.scale > 1);
    this.keys.forEach((key, i) => {
      const el = this.cards.get(key);
      if (!el) return;
      const { w, h } = this.size(i);
      const { pose, seen, layer } = this.place(i);
      el.style.width = `${w}px`;
      el.style.height = `${h}px`;
      el.style.transform = `translate(-50%, -50%) translate(${pose.x}px, ${pose.y}px) scale(${pose.scale})`;
      el.style.opacity = String(seen);
      el.style.zIndex = String(layer);
      el.toggleAttribute('data-loaded', this.ratios.has(key));
      const shade = el.querySelector<HTMLElement>('[data-photo-shade]');
      if (shade) shade.style.opacity = String(pose.shade / 2);
    });
  }

  private place(i: number): { pose: Pose; seen: number; layer: number } {
    const { at, dir, turn, view } = this;
    const behind = (side: number, front: number) => behindPose(side, this.size(i), this.size(front), view);
    if (dir === 0) {
      if (i === at)
        return { pose: { ...this.zoom, x: this.zoom.x + this.band, shade: 0 }, seen: 1, layer: 3 };
      const seen = Math.abs(i - at) === 1 ? Math.max(0, 1 - 4 * (this.zoom.scale - 1)) : 0;
      return { pose: behind(Math.sign(i - at), at), seen, layer: 1 };
    }
    const next = at + dir;
    if (i === at) {
      if (turn < 1) return { pose: { ...FRONT, x: -dir * turn * this.way() }, seen: 1, layer: 3 };
      const out = { ...FRONT, x: -dir * this.way() };
      return { pose: mixPose(out, behind(-dir, next), turn - 1), seen: 1, layer: 2 };
    }
    if (i === next)
      return {
        pose: mixPose(behind(dir, at), FRONT, Math.min(turn, 1)),
        seen: 1,
        layer: turn < 1 ? 2 : 3,
      };
    if (i === next + dir) return { pose: behind(dir, next), seen: Math.max(0, turn - 1), layer: 1 };
    return { pose: behind(-dir, at), seen: i === at - dir ? Math.max(0, 1 - 4 * turn) : 0, layer: 1 };
  }

  /** How far the front photo goes until it covers nothing of the next one: there it can slip behind it unseen. */
  private way() {
    return Math.max((this.size(this.at).w + this.size(this.at + this.dir).w) / 2, 1);
  }

  // Movement by itself

  private run(ms: number, step: (t: number) => void, done?: () => void) {
    this.halt();
    this.end = () => {
      step(1);
      done?.();
      this.draw();
    };
    if (calm()) return this.finish();
    const start = performance.now();
    const tick = () => {
      const t = (performance.now() - start) / ms;
      if (t >= 1) return this.finish();
      step(easeOut(t));
      this.draw();
      this.frame = requestAnimationFrame(tick);
    };
    this.frame = requestAnimationFrame(tick);
  }
  /** Stops where it is. */
  private halt() {
    cancelAnimationFrame(this.frame);
    this.end = null;
  }
  /** Jumps to the end. */
  private finish() {
    const end = this.end;
    this.halt();
    end?.();
  }

  private turnOver() {
    const start = this.turn;
    this.run(
      TURN_MS,
      (t) => {
        const before = this.turn;
        this.turn = mix(start, 2, t);
        // Behind it now: the page follows, and the photo after the next one is read.
        if (before < 1 && this.turn >= 1) this.events?.onShow(this.at + this.dir);
      },
      () => Object.assign(this, { at: this.at + this.dir, dir: 0, turn: 0 }),
    );
  }
  private zoomInto(to: Zoom) {
    const start = this.zoom;
    this.run(ZOOM_MS, (t) => {
      this.zoom = {
        x: mix(start.x, to.x, t),
        y: mix(start.y, to.y, t),
        scale: mix(start.scale, to.scale, t),
      };
    });
  }
  /** After the last finger: back within the limits. */
  private settle(v: Point = REST) {
    const size = this.size(this.at);
    const { zoom } = this;
    if (zoom.scale <= 1.02) return this.zoomInto(REST);
    const max = maxScale(size, this.view);
    const kept = zoom.scale > max ? zoomTo(zoom, max, REST) : zoom;
    this.zoomInto(
      holdInView({ ...kept, x: kept.x + v.x * GLIDE_MS, y: kept.y + v.y * GLIDE_MS }, size, this.view),
    );
  }

  // Fingers, mouse, wheel

  private down(e: PointerEvent) {
    const target = e.target as Element;
    if (e.button !== 0 || target.closest('button') || this.fingers.size === 2) return;
    if (this.closing) {
      const card = target.closest<HTMLElement>('[data-photo-card]');
      if (!card || card !== this.cards.get(this.keys[this.at]!)) return;
      this.closing = false;
      this.second = true;
      this.events?.onStay();
    } else if (this.fingers.size === 0) this.second = false;
    this.fingers.set(e.pointerId, this.point(e));
    this.root?.setPointerCapture?.(e.pointerId);
    // A photo on its way arrives at once, a zoomed one stops under the finger.
    if (this.dir !== 0 || this.band !== 0) this.finish();
    else this.halt();
    if (this.fingers.size === 2) {
      Object.assign(this, { dir: 0, turn: 0, band: 0 });
      this.begin('pinch');
    } else this.begin('press');
    this.draw();
  }

  private begin(doing: typeof this.doing) {
    this.doing = doing;
    this.from = { points: [...this.fingers.values()], zoom: this.zoom };
    this.last = { t: performance.now(), at: this.from.points[0] ?? REST, v: REST };
  }

  private move(e: PointerEvent) {
    if (!this.fingers.has(e.pointerId)) return;
    const at = this.point(e);
    this.fingers.set(e.pointerId, at);
    const start = this.from.points[0]!;
    const [dx, dy] = [at.x - start.x, at.y - start.y];
    if (this.doing === 'press') {
      if (Math.hypot(dx, dy) < SLOP_PX) return;
      if (this.zoom.scale > 1) this.doing = 'pan';
      else this.doing = Math.abs(dx) > Math.abs(dy) * AXIS_BIAS ? 'swipe' : 'nothing';
    }
    if (this.doing === 'swipe') this.pull(dx);
    else if (this.doing === 'pan') this.pan(at, dx, dy);
    else if (this.doing === 'pinch') this.pinch();
    else return;
    this.draw();
  }

  private pull(dx: number) {
    this.dir = -Math.sign(dx);
    if (this.dir !== 0 && this.has(this.at + this.dir)) {
      this.band = 0;
      // Short of 1: only the release turns.
      this.turn = Math.min(Math.abs(dx) / this.way(), 0.999);
    } else Object.assign(this, { dir: 0, turn: 0, band: dx * BAND });
  }

  private pan(at: Point, dx: number, dy: number) {
    const { zoom } = this.from;
    const free = { scale: zoom.scale, x: zoom.x + dx, y: zoom.y + dy };
    const held = holdInView(free, this.size(this.at), this.view);
    this.zoom = { ...held, x: mix(held.x, free.x, BAND), y: mix(held.y, free.y, BAND) };
    const now = performance.now();
    const dt = Math.max(now - this.last.t, 1);
    const v = { x: (at.x - this.last.at.x) / dt, y: (at.y - this.last.at.y) / dt };
    this.last = { t: now, at, v: between(this.last.v, v) };
  }

  private pinch() {
    const [a, b] = [...this.fingers.values()] as [Point, Point];
    const [a0, b0] = this.from.points as [Point, Point];
    const max = maxScale(this.size(this.at), this.view);
    const wanted = (this.from.zoom.scale * distance(a, b)) / Math.max(distance(a0, b0), 1);
    const scale =
      wanted > max ? mix(max, wanted, BAND / 2) : wanted < 1 ? Math.max(mix(1, wanted, BAND), 0.7) : wanted;
    this.zoom = zoomTo(this.from.zoom, scale, between(a0, b0), between(a, b));
  }

  private up(e: PointerEvent, cancelled: boolean) {
    if (!this.fingers.delete(e.pointerId)) return;
    this.released = performance.now();
    const { doing } = this;
    if (this.fingers.size > 0) {
      // One of two fingers stays: it moves the zoomed photo, but never swipes.
      this.begin(this.zoom.scale > 1 ? 'pan' : 'nothing');
      return;
    }
    this.doing = 'nothing';
    if (doing === 'swipe') this.letGo(cancelled);
    else if (doing === 'press' && !cancelled) this.tap(this.point(e));
    else {
      const resting = performance.now() - this.last.t > 80;
      this.settle(doing === 'pan' && !cancelled && !resting ? this.last.v : REST);
    }
  }

  private letGo(cancelled: boolean) {
    if (this.dir === 0) {
      const start = this.band;
      return this.run(SPRING_MS, (t) => (this.band = mix(start, 0, t)));
    }
    if (!cancelled && this.turn * this.way() >= COPY_AT) return this.turnOver();
    const start = this.turn;
    this.run(
      SPRING_MS,
      (t) => (this.turn = mix(start, 0, t)),
      () => (this.dir = 0),
    );
  }

  private tap(at: Point) {
    if (!this.second) return this.close();
    this.second = false;
    if (this.zoom.scale > 1) return this.zoomInto(REST);
    const size = this.size(this.at);
    this.zoomInto(holdInView(zoomTo(this.zoom, tapScale(size, this.view), at), size, this.view));
  }

  /** Closing begins with the first tap; a second one on the photo while it fades takes it back and zooms. */
  private close() {
    this.closing = true;
    this.events?.onTap();
  }

  /** A click without a finger: a screen reader or a switch control. */
  private click(e: MouseEvent) {
    if ((e.target as Element).closest('button') || this.closing) return;
    if (performance.now() - this.released > CLICK_MS) this.close();
  }

  private wheel(e: WheelEvent) {
    e.preventDefault();
    if (this.closing || this.dir !== 0 || this.fingers.size > 0) return;
    const size = this.size(this.at);
    // Two fingers on a trackpad arrive as a wheel with Ctrl.
    const zoom = e.ctrlKey
      ? zoomTo(
          this.zoom,
          Math.min(Math.max(this.zoom.scale * Math.exp(-e.deltaY / 100), 1), maxScale(size, this.view)),
          this.point(e),
        )
      : { ...this.zoom, x: this.zoom.x - e.deltaX, y: this.zoom.y - e.deltaY };
    if (zoom.scale === 1 && this.zoom.scale === 1) return;
    this.halt();
    this.zoom = holdInView(zoom, size, this.view);
    this.draw();
  }
}
