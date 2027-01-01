/**
 * Windows open where the person is: their upper left corner lies right beside the click and moves only as far as the window
 * would not fit otherwise. For the keyboard it is the element with the focus, without one (and for the command palette by
 * its key) the middle. After that every window is moved by its head and stays on the screen. Holds for every
 * `DialogContent` while the desktop variant shows; no page calls anything here. The one exception is
 * `<DialogContent place="center">`, which opens in the middle. Focus and closing stay as they are.
 */
const EDGE = 12;
/** From the click to the corner of the window. */
const NEAR = 12;
const TAPPABLE = 'button,a[href],input,select,textarea,summary,label,[role="button"],[tabindex]';

let running = false;
let origin: { x: number; y: number } | null = null;

/** An item of a menu belongs to the button of that menu, which is gone in a moment. */
function anchorOf(el: Element): Element {
  const menu = el.closest('[role="menu"],[role="listbox"]')?.getAttribute('aria-labelledby');
  return (menu && document.getElementById(menu)) || el;
}

function place(el: HTMLElement, from: typeof origin) {
  const [w, h] = [el.offsetWidth, el.offsetHeight];
  const [vw, vh] = [document.documentElement.clientWidth, window.innerHeight];
  const clampX = (v: number) => Math.max(EDGE, Math.min(vw - EDGE - w, v));
  const clampY = (v: number) => Math.max(EDGE, Math.min(vh - EDGE - h, v));
  if (!from || el.dataset.window === 'center')
    return { left: clampX((vw - w) / 2), top: clampY((vh - h) / 2) };
  return { left: clampX(from.x + NEAR), top: clampY(from.y) };
}

function settle(el: HTMLElement) {
  const { style } = el;
  // A click into the window while it is still being placed must not move it.
  const from = origin;
  const put = (p: { left: number; top: number }) => {
    style.setProperty('left', `${Math.round(p.left)}px`, 'important');
    style.setProperty('top', `${Math.round(p.top)}px`, 'important');
  };
  el.dataset.near = 'wait';
  // Shown once its size stands: pages of the phone's app build themselves in a few steps.
  let last = -1;
  let calm = 0;
  const start = performance.now();
  const wait = () => {
    if (!el.isConnected || !running) return;
    const phone = el.querySelector('[data-phone-scroll]');
    const ready = !phone || phone.querySelector('main') !== null;
    calm = ready && el.offsetHeight === last ? calm + 1 : 0;
    last = el.offsetHeight;
    if (calm < (phone ? 4 : 1) && performance.now() - start < 600) {
      put(place(el, from));
      requestAnimationFrame(wait);
      return;
    }
    put(place(el, from));
    el.dataset.near = 'open';
    // When the content grows the upper edge stays; only what would stick out below pushes the window up.
    const watch = new ResizeObserver(() => {
      if (!el.isConnected || !el.dataset.near) return watch.disconnect();
      // Where it stands now, also after it was moved.
      const now = { left: parseFloat(style.left) || 0, top: parseFloat(style.top) || 0 };
      const over = now.top + el.offsetHeight - (window.innerHeight - EDGE);
      if (over > 0) put({ left: now.left, top: Math.max(EDGE, now.top - over) });
    });
    watch.observe(el);
  };
  put(place(el, from));
  wait();
}

const HEAD = '[data-slot="dialog-header"],[data-page-head]';
/** Without a head of its own the strip at the top counts. */
const STRIP = 56;
const OWN_USE = `${TAPPABLE},[role="slider"],[role="tab"],[contenteditable]`;

/** A window is dragged by its head. */
function startMove(e: PointerEvent) {
  if (e.button !== 0 || !e.isPrimary || !(e.target instanceof Element)) return;
  const el = e.target.closest<HTMLElement>('[data-slot="dialog-content"]');
  if (!el) return;
  const box = el.getBoundingClientRect();
  const hit = e.target.closest(OWN_USE);
  if (hit && hit !== el && el.contains(hit)) return;
  if (!e.target.closest(HEAD) && e.clientY - box.top > STRIP) return;
  const start = { x: e.clientX, y: e.clientY };
  let moving = false;
  const move = (ev: PointerEvent) => {
    if (ev.pointerId !== e.pointerId) return;
    if (!moving && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 4) return;
    if (!moving) {
      moving = true;
      // From here on it stands where it is put.
      el.dataset.near = 'open';
      document.documentElement.dataset.movingWindow = '';
    }
    const keep = (v: number, size: number, room: number) =>
      Math.round(Math.max(EDGE, Math.min(Math.max(EDGE, room - EDGE - size), v)));
    const left = keep(box.left + ev.clientX - start.x, el.offsetWidth, document.documentElement.clientWidth);
    const top = keep(box.top + ev.clientY - start.y, el.offsetHeight, window.innerHeight);
    el.style.setProperty('left', `${left}px`, 'important');
    el.style.setProperty('top', `${top}px`, 'important');
  };
  const end = () => {
    delete document.documentElement.dataset.movingWindow;
    document.removeEventListener('pointermove', move, true);
    document.removeEventListener('pointerup', end, true);
    document.removeEventListener('pointercancel', end, true);
  };
  document.addEventListener('pointermove', move, true);
  document.addEventListener('pointerup', end, true);
  document.addEventListener('pointercancel', end, true);
}

function onPointerDown(e: PointerEvent) {
  if (e.target instanceof Element) origin = { x: e.clientX, y: e.clientY };
}
function onKeyDown(e: KeyboardEvent) {
  const el = document.activeElement;
  const search = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k';
  if (!el || el === document.body || search) return void (origin = null);
  const r = anchorOf(el).getBoundingClientRect();
  if (r.height > window.innerHeight / 2) return void (origin = null);
  origin = { x: r.left + Math.min(r.width, 200), y: r.top };
}
const placed = () => document.querySelectorAll<HTMLElement>('[data-near]');
function onResize() {
  origin = null;
  for (const el of placed()) {
    const p = place(el, null);
    el.style.setProperty('left', `${p.left}px`, 'important');
    el.style.setProperty('top', `${p.top}px`, 'important');
  }
}

/** Starts it for the desktop variant (once, by the frame). The end gives open windows back their usual place. */
export function startNearClick(): () => void {
  running = true;
  document.addEventListener('pointerdown', startMove, true);
  document.addEventListener('pointerdown', onPointerDown, true);
  document.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('resize', onResize);
  const added = new MutationObserver((list) => {
    for (const m of list)
      for (const n of m.addedNodes) {
        if (!(n instanceof HTMLElement)) continue;
        const el = n.matches('[data-slot="dialog-content"]')
          ? n
          : n.querySelector<HTMLElement>('[data-slot="dialog-content"]');
        if (el && !el.dataset.near) settle(el);
      }
  });
  added.observe(document.body, { childList: true });
  for (const el of document.querySelectorAll<HTMLElement>('[data-slot="dialog-content"]')) settle(el);
  return () => {
    running = false;
    origin = null;
    added.disconnect();
    document.removeEventListener('pointerdown', startMove, true);
    document.removeEventListener('pointerdown', onPointerDown, true);
    document.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('resize', onResize);
    for (const el of placed()) {
      delete el.dataset.near;
      el.style.removeProperty('left');
      el.style.removeProperty('top');
    }
  };
}
