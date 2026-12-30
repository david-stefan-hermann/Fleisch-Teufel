import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';

/**
 * Checks shared by the gallery spec (`design-system.spec.ts`) and the route run (`routes.spec.ts`):
 * tap targets of at least 44 px (design system E36) and text contrast (E37).
 */

/**
 * What counts as a control: the native ones, every interactive role (also on a `div`, a `span` or an
 * SVG part), a disclosure `summary` and anything that takes the focus by Tab (`tabindex="0"`). A click
 * handler alone leaves no trace in the DOM; lint refuses it on neutral elements (H1).
 */
export const CONTROLS =
  'button, a[href], input:not([type=hidden]), textarea, select, summary, [tabindex="0"], [role=button], [role=link], [role=listbox], [role=radio], [role=tab], [role=switch], [role=checkbox], [role=slider], [role=combobox], [role=menuitem], [role=menuitemcheckbox], [role=menuitemradio], [role=option]';

/**
 * Every visible control that is smaller than 44 × 44 and whose surroundings (center ± 21 px, 1 px
 * inside a 44 px area) do not hit the control itself, a child, its `after:` area or its label.
 * The center is that of the box together with its absolutely placed `::before`/`::after` areas, so a
 * stretched link (a row title whose `after:inset-0` covers the row) is measured by the row it covers;
 * when another control of the row lies over that centre (the parts toggle of `GroupRow`), a 44 × 44
 * square anywhere in the row that takes the link at its centre, edge middles and corners is enough.
 * A control of 44 × 44 and more is probed at its center, the middle of each edge and each corner
 * (inside its rounding): none of these points may land on the invisible area of another control (an
 * `after:` area reaching into a neighbour). A control drawn on top of it (the X on a tile, a floating
 * button) is visible and does not count.
 * Exempt: `data-tap-exempt="inline"` (a link inside a sentence, WCAG 2.5.8 exception) only while its
 * block has text of its own beside the link, and, only for the width, `data-tap-exempt="grid"` (a
 * dense grid like the seven days of the week strip: at least 44 px high and 24 px wide, and every cell
 * touches its neighbours in the row, at most 1 px apart). A control under 44 px in a head cluster
 * (`data-head-cluster`, the action box of `Page`, `Section` and `DialogHeader`, plan 2026-12-koepfe-ein-menue
 * H6) is probed ± 21 px vertically and, from the centre of its box, ± (`--head-icon-pitch` / 2 − 1) px toward a
 * neighbouring control of its cluster and ± 21 px toward a free side; its size and touching are
 * `headClusterViolations`.
 * Disabled controls (`:disabled`, `aria-disabled="true"`) are skipped: they take no tap.
 * A control under `aria-hidden` is not measured, but reported when it shows and takes a tap (a screen
 * reader would not know it); under `hidden` or `inert` it is skipped.
 * `within` limits the search to one element (an open dialog), else the whole page.
 */
export async function smallTargets(page: Page, within?: string): Promise<string[]> {
  return page.evaluate(findSmallTargets, [CONTROLS, within ?? null] as const);
}

/**
 * The check of `smallTargets`, run inside the page (self-contained: Playwright sends only its
 * source). Exported for `test/tap-targets.test.ts`.
 */
export function findSmallTargets([selector, root]: readonly [string, string | null]): string[] {
  const R = 21;
  const out: string[] = [];
  const seen = new Set<Element>();
  const scope: ParentNode = (root && document.querySelector(root)) || document;
  const flowsInline = (e: Element) => {
    const d = getComputedStyle(e).display;
    return d === 'inline' || d === 'contents';
  };
  // A link inside a sentence: its block (the nearest ancestor that is not inline) has a visible text
  // of its own, outside any control, flowing on the same lines as the link.
  const inSentence = (link: Element): boolean => {
    let block = link.parentElement;
    while (block && flowsInline(block)) block = block.parentElement;
    if (!block) return false;
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const parent = n.parentElement;
      if (!parent || !n.textContent?.trim() || link.contains(n)) continue;
      const control = parent.closest(selector);
      if (control && block.contains(control)) continue;
      if (parent.closest('[aria-hidden=true], [hidden], .sr-only')) continue;
      let flows = true;
      for (let e: Element | null = parent; e && e !== block; e = e.parentElement)
        if (!flowsInline(e)) {
          flows = false;
          break;
        }
      if (flows) return true;
    }
    return false;
  };
  // The widest gap to the nearest grid cell on the left and on the right in the same row, or null
  // when the cell has no neighbour at all (one cell alone is no dense grid).
  const gridGap = (el: Element, r: DOMRect): number | null => {
    let [left, right] = [Infinity, Infinity];
    for (const o of document.querySelectorAll(selector)) {
      if (o === el || el.contains(o) || o.contains(el) || !o.closest('[data-tap-exempt=grid]')) continue;
      const b = o.getBoundingClientRect();
      if (b.width === 0 || b.height === 0 || b.bottom <= r.top + 1 || b.top >= r.bottom - 1) continue;
      if (b.right <= r.left + 1) left = Math.min(left, r.left - b.right);
      else if (b.left >= r.right - 1) right = Math.min(right, b.left - r.right);
    }
    const gaps = [left, right].filter(Number.isFinite);
    return gaps.length === 0 ? null : Math.max(...gaps);
  };
  const ownedBy = (el: Element, hit: Element) => {
    if (el.contains(hit)) return true;
    const label = hit.closest('label');
    return !!label && (label.contains(el) || label.control === el);
  };
  // A big control: the control whose invisible area covers one of its probe points, else null.
  const coveredBy = (el: Element, r: DOMRect): Element | null => {
    const style = getComputedStyle(el);
    const half = Math.min(r.width, r.height) / 2;
    // 2 px inside the edge; at a corner also inside the rounding (a 45° point of the arc).
    const inset = (radius: string) => Math.min(parseFloat(radius) || 0, half) * (1 - Math.SQRT1_2) + 2;
    const [tl, tr, br, bl] = [
      inset(style.borderTopLeftRadius),
      inset(style.borderTopRightRadius),
      inset(style.borderBottomRightRadius),
      inset(style.borderBottomLeftRadius),
    ];
    const [cx, cy] = [(r.left + r.right) / 2, (r.top + r.bottom) / 2];
    const points: [number, number][] = [
      [cx, cy],
      [r.left + 2, cy],
      [r.right - 2, cy],
      [cx, r.top + 2],
      [cx, r.bottom - 2],
      [r.left + tl, r.top + tl],
      [r.right - tr, r.top + tr],
      [r.right - br, r.bottom - br],
      [r.left + bl, r.bottom - bl],
    ];
    for (const [x, y] of points) {
      if (x < 0 || y < 0 || x >= window.innerWidth || y >= window.innerHeight) continue;
      const hit = document.elementFromPoint(x, y);
      if (!hit || ownedBy(el, hit)) continue;
      const other = hit.closest(selector);
      if (!other || other.contains(el)) continue;
      const o = other.getBoundingClientRect();
      if (o.left < r.right && o.right > r.left && o.top < r.bottom && o.bottom > r.top) continue;
      return other;
    }
    return null;
  };
  for (const el of scope.querySelectorAll<HTMLElement>(selector)) {
    if (seen.has(el)) continue;
    seen.add(el);
    if (el.closest('[hidden], [inert]')) continue;
    // Visually hidden for the keyboard and screen readers only (the copy and pin buttons of `SwipeRow`):
    // nothing a finger can see or hit.
    if (el.matches('.sr-only')) continue;
    if (el.closest('[aria-hidden=true]')) {
      // Hidden from a screen reader, so it must not be usable either: a control in there that shows
      // and takes a tap (nothing lies over it, it takes pointer events) is a finding of its own.
      if (el.matches(':disabled') || getComputedStyle(el).pointerEvents === 'none') continue;
      el.scrollIntoView({ block: 'center', inline: 'center' });
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || getComputedStyle(el).visibility === 'hidden') continue;
      const hit = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
      if (hit && ownedBy(el, hit)) {
        const name = el.getAttribute('aria-label') ?? el.textContent?.trim().slice(0, 40) ?? '';
        out.push(`${el.tagName.toLowerCase()} "${name}" (in aria-hidden, yet visible and clickable)`);
      }
      continue;
    }
    const exempt = el.closest('[data-tap-exempt=inline]');
    if (exempt && inSentence(exempt)) continue;
    if (el instanceof HTMLInputElement && el.type === 'file') continue;
    // A control that does nothing now (`disabled`, or `aria-disabled` like the end arrow of `PeriodNav`,
    // which keeps its focus) has no target to hit.
    if (el.matches(':disabled, [aria-disabled=true]')) continue;
    el.scrollIntoView({ block: 'center', inline: 'center' });
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    const name = (e: Element) =>
      e.getAttribute('aria-label') ?? e.textContent?.trim().slice(0, 40) ?? e.tagName.toLowerCase();
    const size = `${Math.round(r.width)}×${Math.round(r.height)}`;
    const label = `${el.tagName.toLowerCase()} "${name(el)}" ${size}`;
    if (el.closest('[data-tap-exempt=grid]')) {
      const gap = gridGap(el, r);
      if (r.height < 44 || r.width < 24) out.push(`${label} (grid)`);
      else if (gap === null) out.push(`${label} (grid without a neighbour)`);
      else if (gap > 1) out.push(`${label} (grid, cells ${Math.round(gap)} px apart)`);
      continue;
    }
    if (r.width >= 44 && r.height >= 44) {
      const other = coveredBy(el, r);
      if (other) out.push(`${label} (covered by the area of "${name(other)}")`);
      continue;
    }
    // The box plus its absolutely placed pseudo areas (`after:` tap areas, stretched links).
    let [left, top, right, bottom] = [r.left, r.top, r.right, r.bottom];
    const own = getComputedStyle(el).position !== 'static';
    const cb = own ? el : (el.offsetParent as HTMLElement | null);
    for (const pseudo of ['::before', '::after']) {
      const ps = getComputedStyle(el, pseudo);
      if (!cb || ps.content === 'none' || ps.position !== 'absolute' || ps.pointerEvents === 'none') continue;
      const box = cb.getBoundingClientRect();
      const cbs = getComputedStyle(cb);
      const x0 = box.left + parseFloat(cbs.borderLeftWidth);
      const y0 = box.top + parseFloat(cbs.borderTopWidth);
      const x1 = box.right - parseFloat(cbs.borderRightWidth);
      const y1 = box.bottom - parseFloat(cbs.borderBottomWidth);
      const px = (v: string) => (v === 'auto' ? null : parseFloat(v));
      const [l, t, rr, b] = [px(ps.left), px(ps.top), px(ps.right), px(ps.bottom)];
      const [w, h] = [px(ps.width), px(ps.height)];
      const pl = l !== null ? x0 + l : rr !== null && w !== null ? x1 - rr - w : null;
      const pr = rr !== null ? x1 - rr : pl !== null && w !== null ? pl + w : null;
      const pt = t !== null ? y0 + t : b !== null && h !== null ? y1 - b - h : null;
      const pb = b !== null ? y1 - b : pt !== null && h !== null ? pt + h : null;
      if (pl === null || pr === null || pt === null || pb === null) continue;
      [left, top, right, bottom] = [
        Math.min(left, pl),
        Math.min(top, pt),
        Math.max(right, pr),
        Math.max(bottom, pb),
      ];
    }
    let cx = (left + right) / 2;
    const cy = (top + bottom) / 2;
    const clampX = (x: number) => Math.min(window.innerWidth - 1, Math.max(0, x));
    const clampY = (y: number) => Math.min(window.innerHeight - 1, Math.max(0, y));
    // A head cluster: toward a neighbouring control of the cluster only half the pitch (less 1 px).
    let [toLeft, toRight] = [R, R];
    const cluster = el.closest('[data-head-cluster]');
    if (cluster) {
      const root = getComputedStyle(document.documentElement);
      const raw = root.getPropertyValue('--head-icon-pitch').trim();
      const pitch = raw.endsWith('rem') ? parseFloat(raw) * parseFloat(root.fontSize) : parseFloat(raw) || 44;
      cx = (r.left + r.right) / 2;
      for (const o of cluster.querySelectorAll(selector)) {
        if (o === el || o.contains(el) || el.contains(o)) continue;
        const b = o.getBoundingClientRect();
        if (b.width === 0 || b.bottom <= r.top || b.top >= r.bottom) continue;
        if (b.right <= r.left + 1 && b.right >= r.left - 6) toLeft = pitch / 2 - 1;
        if (b.left >= r.right - 1 && b.left <= r.right + 6) toRight = pitch / 2 - 1;
      }
    }
    const points: [number, number][] = [
      [clampX(cx - toLeft), cy],
      [clampX(cx + toRight), cy],
      [cx, clampY(cy - R)],
      [cx, clampY(cy + R)],
    ];
    const hits = (x: number, y: number) => {
      const hit = document.elementFromPoint(x, y);
      return !!hit && ownedBy(el, hit);
    };
    if (!points.some(([x, y]) => !hits(x, y))) continue;
    // A stretched link (its pseudo area at least 44 × 44) whose row places another control over its
    // middle (the parts toggle of `GroupRow`, as wide as its words): it passes when a 44 × 44 square
    // somewhere in its area takes the link at its centre, edge middles and corners (1 px inside).
    const stretched = right - left >= 44 && bottom - top >= 44 && (r.width < 44 || r.height < 44);
    const square = (x0: number, y0: number) =>
      [0, 21, 42].every((dx) => [0, 21, 42].every((dy) => hits(clampX(x0 + 1 + dx), clampY(y0 + 1 + dy))));
    let found = false;
    if (stretched)
      for (let y0 = top; !found && y0 + 44 <= bottom + 0.5; y0 += 4)
        for (let x0 = left; !found && x0 + 44 <= right + 0.5; x0 += 4) found = square(x0, y0);
    if (!found) out.push(label);
  }
  return out;
}

/**
 * The network has been quiet for 500 ms, at most 10 s: a page that polls (sync, steps status) never
 * gets quiet, and an unbounded `networkidle` would wait for the test timeout.
 */
export async function networkQuiet(page: Page) {
  await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => {});
}

/**
 * Every finite animation and CSS transition of the page (or of `within`) has finished. Two frames
 * first, so what a click or a theme switch just started is counted too (a theme switch runs the
 * `transition-colors` of fields and toggles: axe would read their colours halfway). Endless ones
 * (spinners) are left out; at most `maxMs`.
 */
export async function animationsDone(page: Page, within?: string, maxMs = 5_000) {
  await page
    .evaluate(
      async ([root, max]) => {
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const scope = root ? document.querySelector(root) : null;
        const all = scope ? scope.getAnimations({ subtree: true }) : document.getAnimations();
        const finite = all.filter((a) => a.effect?.getTiming().iterations !== Infinity);
        await Promise.race([
          Promise.all(finite.map((a) => a.finished.catch(() => {}))),
          new Promise((r) => setTimeout(r, max)),
        ]);
      },
      [within ?? null, maxMs] as const,
    )
    .catch(() => {});
}

/**
 * Reasons axe gives for a `color-contrast` it could not decide that say nothing about the colours: the
 * element lies outside the viewport or under another one (sticky header, tab bar, floating button), or
 * it holds no text (an icon glyph, an empty field). Every other undecided element counts as a finding:
 * text over a photo, a scrim, a gradient or a pseudo element, a foreground with alpha, 1:1.
 */
const GEOMETRY_ONLY = new Set([
  'bgOverlap',
  'elmPartiallyObscured',
  'elmPartiallyObscuring',
  'outsideViewport',
  'nonBmp',
  'emptyValue',
]);

/**
 * Reasons axe gives when the ground under a text is a picture it cannot read: an image or SVG node in
 * the stack under the text (`imgNode`: a calorie ring, the SVG a chart text stands in, a photo), a
 * background image or gradient, a pseudo element that might cover the ground (the `after:` hit area of
 * a tile). axe has the colours of the text but not of the ground; these are measured on the rendered
 * pixels instead (`measureRendered`). `shortTextContent` means axe computed a failing ratio for a text
 * of one character and only doubts that it is text (it could be an icon glyph); the pixels decide it
 * the same way, so a faded digit still fails.
 */
const MEASURED = new Set(['imgNode', 'bgImage', 'bgGradient', 'pseudoContent', 'shortTextContent']);

/**
 * Where a text stands for the pixel measurement (`measureRendered`), run inside the page (self-contained:
 * Playwright sends only its source; exported for `test/tap-targets.test.ts`).
 *
 * - `hidden`: the text or an ancestor has `opacity: 0`, `visibility: hidden` or `display: none`: nothing
 *   on the screen to read.
 * - A text wholly in view with nothing over it stays where it is. Otherwise it is brought into view: its
 *   scroll containers and the page scroll it to the middle, except a container marked
 *   `data-keep-scroll` (a picker wheel: scrolling it would turn it), which is itself brought into view
 *   instead. The old scroll positions are kept and put back by `restoreAfterMeasure`.
 * - `clipped`: after that, nothing of its box is left inside the viewport and every clipping ancestor
 *   (a wheel row outside the wheel's window, a text cut off by `overflow: hidden`): the person cannot
 *   see it either.
 * - Otherwise the visible part of the box is probed (3 × 3 points, the text and its descendants take
 *   pointer events while probing). A hit outside the text and its ancestors lies over it: tab bar,
 *   sticky header, page footer, floating button, or the invisible stretched area of a neighbouring
 *   link. Such layers are marked `data-contrast-uncover` (hidden by a style while measuring) and the
 *   probe runs again, up to 6 layers; `covered` when something still lies over the text then.
 *   `ready` gives the visible box to take the screenshots of.
 */
export function placeForMeasure(
  node: Element,
):
  | { state: 'hidden' }
  | { state: 'clipped' }
  | { state: 'covered'; by: string }
  | { state: 'ready'; x: number; y: number; w: number; h: number; large: boolean; uncovered: number } {
  const w = window as unknown as { __contrastRestore?: [Element | null, number, number][] };
  // Finite animations on the text, its ancestors and descendants jump to their end first (a step text
  // that fades in late): the screenshots disable animations, so the state read here must be the one
  // they show.
  for (const a of document.getAnimations?.() ?? []) {
    const target = a.effect instanceof KeyframeEffect ? a.effect.target : null;
    if (!target || !(target.contains(node) || node.contains(target))) continue;
    if (a.effect?.getTiming().iterations !== Infinity) a.finish();
  }
  // `visibility` is inherited (and a child may show again), so only the text's own counts.
  if (getComputedStyle(node).visibility === 'hidden') return { state: 'hidden' };
  for (let e: Element | null = node; e; e = e.parentElement) {
    const cs = getComputedStyle(e);
    if (cs.display === 'none' || parseFloat(cs.opacity) === 0) return { state: 'hidden' };
  }
  const scrolls = (e: Element) => {
    const cs = getComputedStyle(e);
    return /(auto|scroll)/.test(cs.overflowX + cs.overflowY);
  };
  const clips = (e: Element) => {
    const cs = getComputedStyle(e);
    return cs.overflowX !== 'visible' || cs.overflowY !== 'visible';
  };
  // Keep every scroll position the measurement changes (the window as `null`).
  const restore: [Element | null, number, number][] = [[null, window.scrollX, window.scrollY]];
  for (let e = node.parentElement; e; e = e.parentElement)
    if (scrolls(e)) restore.push([e, e.scrollLeft, e.scrollTop]);
  w.__contrastRestore = restore;
  // The part of the box inside the viewport and every clipping ancestor, and the whole box.
  const visible = () => {
    const r = node.getBoundingClientRect();
    let [left, top, right, bottom] = [r.left, r.top, r.right, r.bottom];
    for (let e = node.parentElement; e && e !== document.body; e = e.parentElement) {
      if (!clips(e)) continue;
      const c = e.getBoundingClientRect();
      [left, top, right, bottom] = [
        Math.max(left, c.left),
        Math.max(top, c.top),
        Math.min(right, c.right),
        Math.min(bottom, c.bottom),
      ];
    }
    [left, top, right, bottom] = [
      Math.max(left, 0),
      Math.max(top, 0),
      Math.min(right, window.innerWidth),
      Math.min(bottom, window.innerHeight),
    ];
    const whole =
      left <= r.left + 0.5 && top <= r.top + 0.5 && right >= r.right - 0.5 && bottom >= r.bottom - 0.5;
    return { left, top, right, bottom, whole };
  };
  const probe = document.createElement('style');
  probe.textContent =
    '[data-contrast-probe], [data-contrast-probe] * { pointer-events: auto !important; } [data-contrast-uncover], [data-contrast-uncover] * { visibility: hidden !important; }';
  document.head.appendChild(probe);
  node.setAttribute('data-contrast-probe', '');
  let points: [number, number][] = [];
  const aim = (b: { left: number; top: number; right: number; bottom: number }) => {
    points = [];
    for (const fx of [0.15, 0.5, 0.85])
      for (const fy of [0.2, 0.5, 0.8])
        points.push([b.left + (b.right - b.left) * fx, b.top + (b.bottom - b.top) * fy]);
  };
  const over = () => {
    for (const [x, y] of points) {
      const hit = document.elementFromPoint(x, y);
      if (hit && !node.contains(hit) && !hit.contains(node)) return hit;
    }
    return null;
  };
  let box = visible();
  aim(box);
  // A text wholly in view with nothing over it stays where it is (the page as the person sees it);
  // otherwise it is scrolled to the middle and looked at again.
  if (!box.whole || over()) {
    const keep = node.parentElement?.closest('[data-keep-scroll]') ?? null;
    (keep ?? node).scrollIntoView({ block: 'center', inline: 'center' });
    box = visible();
    aim(box);
  }
  const { left, top, right, bottom } = box;
  const finish = () => {
    node.removeAttribute('data-contrast-probe');
    // The probe rule goes; the uncover rule stays (in a style of its own) until `restoreAfterMeasure`.
    probe.textContent =
      '[data-contrast-uncover], [data-contrast-uncover] * { visibility: hidden !important; }';
    probe.setAttribute('data-contrast-style', '');
  };
  // Less than 2 px left (a visually hidden text clipped to 1 px) shows nothing to read either.
  if (right - left < 2 || bottom - top < 2) {
    finish();
    return { state: 'clipped' };
  }
  let uncovered = 0;
  let covering = over();
  while (covering && uncovered < 6) {
    covering.setAttribute('data-contrast-uncover', '');
    uncovered++;
    covering = over();
  }
  finish();
  if (covering) {
    const name =
      covering.getAttribute('aria-label') ??
      covering.textContent?.trim().slice(0, 40) ??
      covering.tagName.toLowerCase();
    return { state: 'covered', by: `${covering.tagName.toLowerCase()} "${name}"` };
  }
  const cs = getComputedStyle(node);
  const size = parseFloat(cs.fontSize);
  const bold = Number(cs.fontWeight) >= 700;
  return {
    state: 'ready',
    x: left,
    y: top,
    w: right - left,
    h: bottom - top,
    large: size >= 24 || (bold && size >= 18.66),
    uncovered,
  };
}

/** Undoes `placeForMeasure`: the hidden layers show again, every scroll position is put back. */
export function restoreAfterMeasure(): void {
  const w = window as unknown as { __contrastRestore?: [Element | null, number, number][] };
  for (const e of document.querySelectorAll('[data-contrast-uncover]'))
    e.removeAttribute('data-contrast-uncover');
  for (const e of document.querySelectorAll('[data-contrast-probe]'))
    e.removeAttribute('data-contrast-probe');
  for (const e of document.querySelectorAll('style[data-contrast-style]')) e.remove();
  for (const [e, x, y] of [...(w.__contrastRestore ?? [])].reverse()) {
    if (e) {
      e.scrollLeft = x;
      e.scrollTop = y;
    } else window.scrollTo(x, y);
  }
  delete w.__contrastRestore;
}

/**
 * The contrast of a text as the screen shows it: one screenshot of its box with the text, one with the
 * text (and its descendants) transparent. Pixels that differ are the glyphs; the ink is the glyph pixel
 * farthest from its ground (the core of a stroke, with every opacity, mask and filter applied), and the
 * result is the lowest ratio of that ink against the ground under any glyph pixel (the worst spot of a
 * photo, a ring or a grid line under the letters). Before that the text is brought into view and what
 * lies over it is hidden (`placeForMeasure`); a text that is hidden or clipped away for the person too
 * passes. A string says why it could not be measured or why it fails.
 */
async function measureRendered(
  page: Page,
  selector: string,
): Promise<{ ratio: number; needed: number } | string> {
  const el = page.locator(selector).first();
  if ((await el.count()) === 0) return 'selector not found';
  try {
    const place = await el.evaluate(placeForMeasure).catch(() => null);
    if (!place) return 'no box';
    if (place.state === 'hidden' || place.state === 'clipped') return { ratio: Infinity, needed: 4.5 };
    if (place.state === 'covered') return `covered by ${place.by} also after hiding 6 layers`;
    const needed = place.large ? 3 : 4.5;
    // Whole CSS pixels around the text (a few more on each side), cropped to its box afterwards.
    const view = page.viewportSize() ?? { width: 390, height: 844 };
    const [cx, cy] = [Math.max(0, Math.floor(place.x) - 4), Math.max(0, Math.floor(place.y) - 4)];
    const band = {
      x: cx,
      y: cy,
      width: Math.min(view.width, Math.ceil(place.x + place.w) + 4) - cx,
      height: Math.min(view.height, Math.ceil(place.y + place.h) + 4) - cy,
    };
    const box = { x: place.x - cx, y: place.y - cy, w: place.w, h: place.h, cssWidth: band.width };
    const shot = async () =>
      (await page.screenshot({ clip: band, animations: 'disabled', caret: 'hide' })).toString('base64');
    /** A screenshot with the text in `color` (and its descendants), `null` the text as it is. */
    const shotIn = async (color: string | null) => {
      if (color === null) return shot();
      await el.evaluate((node) => node.setAttribute('data-contrast-paint', ''));
      const tag = await page.addStyleTag({
        content: `[data-contrast-paint], [data-contrast-paint] * { color: ${color} !important; -webkit-text-fill-color: ${color} !important; fill: ${color} !important; text-shadow: none !important; transition: none !important; }`,
      });
      try {
        return await shot();
      } finally {
        await tag.evaluate((n) => (n as ChildNode).remove()).catch(() => {});
        await el.evaluate((node) => node.removeAttribute('data-contrast-paint')).catch(() => {});
      }
    };
    const withText = await shotIn(null);
    const without = await shotIn('transparent');
    /** In the page: the pixels of `box` (CSS px of the clip) from each screenshot. */
    const crops = ([shots, b]: readonly [readonly string[], typeof box]) =>
      Promise.all(
        shots.map(async (b64) => {
          const img = new Image();
          img.src = `data:image/png;base64,${b64}`;
          await img.decode();
          const scale = img.naturalWidth / b.cssWidth;
          const [x, y] = [Math.floor(b.x * scale), Math.floor(b.y * scale)];
          const w = Math.max(1, Math.ceil((b.x + b.w) * scale) - x);
          const h = Math.max(1, Math.ceil((b.y + b.h) * scale) - y);
          const c = document.createElement('canvas');
          c.width = w;
          c.height = h;
          const ctx = c.getContext('2d')!;
          ctx.drawImage(img, x, y, w, h, 0, 0, w, h);
          return Array.from(ctx.getImageData(0, 0, w, h).data);
        }),
      );
    const [pa, pb] = await page.evaluate(crops, [[withText, without], box] as const);
    const lum = (d: number[], i: number) => {
      const ch = (v: number) => {
        const s = v / 255;
        return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * ch(d[i]!) + 0.7152 * ch(d[i + 1]!) + 0.0722 * ch(d[i + 2]!);
    };
    const contrast = (l1: number, l2: number) => (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    const differs = (a: number[], b: number[], i: number) =>
      Math.abs(a[i]! - b[i]!) + Math.abs(a[i + 1]! - b[i + 1]!) + Math.abs(a[i + 2]! - b[i + 2]!) >= 24;
    const glyphs: number[] = [];
    let ink = -1;
    let inkDiff = 0;
    for (let i = 0; i < pa!.length; i += 4) {
      if (!differs(pa!, pb!, i)) continue;
      glyphs.push(i);
      const d = contrast(lum(pa!, i), lum(pb!, i));
      if (d > inkDiff) {
        inkDiff = d;
        ink = i;
      }
    }
    if (ink >= 0) {
      const inkLum = lum(pa!, ink);
      let worst = Infinity;
      for (const i of glyphs) worst = Math.min(worst, contrast(inkLum, lum(pb!, i)));
      return { ratio: worst, needed };
    }
    // Nothing of the text differs from its ground, though it is visible, in view and uncovered: painted
    // magenta it shows (a text as light or as dark as its ground: 1:1) or still not (its glyphs are
    // drawn some way the paint does not reach). Both are findings, never a pass.
    const [pv] = await page.evaluate(crops, [[await shotIn('#ff00ff')], box] as const);
    let shows = false;
    for (let i = 0; i < pv!.length && !shows; i += 4) shows = differs(pv!, pb!, i);
    return shows
      ? 'drawn in the colour of its ground (1:1)'
      : 'not drawn although visible, in view and uncovered';
  } finally {
    await page.evaluate(restoreAfterMeasure).catch(() => {});
  }
}

/**
 * axe `color-contrast` violations of the page (or of `within`), one line per element, plus what axe
 * left undecided for a reason about the colours (`GEOMETRY_ONLY`); of these, a ground axe cannot read
 * (`MEASURED`) is measured on the screen and counts only when the rendered text misses its ratio. The
 * page pattern (`.page-pattern`, a masked layer under the page) is hidden while axe measures (axe cannot
 * read a ground through it) and shows again for the pixel measurement, which sees the page as drawn.
 * The days of a calendar (`MonthGrid`) and the weekday names over them are measured once per look: hundreds of
 * cells of the same classes would give the same pixels again and take minutes.
 * The label of a disabled control (`SwitchRow disabled`, `CheckboxRow disabled`: the whole row pales)
 * is an inactive component, which WCAG 1.4.3 leaves out; axe knows that only for native inputs.
 */
export async function contrastViolations(page: Page, within?: string): Promise<string[]> {
  let builder = new AxeBuilder({ page }).withRules(['color-contrast']);
  if (within) builder = builder.include(within);
  // The pattern is hidden for axe only: the pixel measurement below sees it like the person does.
  // A running name (`MarqueeText`) rests at its start meanwhile: moved under its mask and clip, axe
  // sometimes cannot decide (WebKit); its colours are the same in every position.
  const hide = await page.addStyleTag({
    content: '.page-pattern { display: none !important; } .marquee-track { animation: none !important; }',
  });
  let result: Awaited<ReturnType<typeof builder.analyze>>;
  try {
    result = await builder.analyze();
  } finally {
    await hide.evaluate((el) => (el as ChildNode).remove()).catch(() => {});
  }
  const inactive = (target: readonly unknown[]) =>
    target.length === 1 && typeof target[0] === 'string'
      ? page.evaluate(
          (sel) => !!document.querySelector(sel)?.closest('label:has(:disabled, [aria-disabled="true"])'),
          target[0],
        )
      : Promise.resolve(false);
  const violations: string[] = [];
  for (const v of result.violations)
    for (const n of v.nodes)
      if (!(await inactive(n.target)))
        violations.push(`${n.target.join(' ')}: ${n.failureSummary?.split('\n').slice(-1)[0] ?? ''}`);
  const undecided: string[] = [];
  const incomplete = result.incomplete.filter((r) => r.id === 'color-contrast').flatMap((r) => r.nodes);
  /** Per calendar day or weekday name (selector) the classes from its cell down: all its paint depends on. */
  const looks = new Map(
    await page.evaluate(
      (selectors) =>
        selectors.flatMap((sel): [string, string][] => {
          const el = document.querySelector(sel);
          const cell = el?.closest('[role=grid] [data-date], [data-weekdays] > *');
          if (!el || !cell) return [];
          const classes = [cell, ...cell.querySelectorAll('*')].map((e) => e.getAttribute('class') ?? '');
          return [[sel, [el.className, ...classes].join('|')]];
        }),
      incomplete.flatMap((n) =>
        n.target.length === 1 && typeof n.target[0] === 'string' ? [n.target[0]] : [],
      ),
    ),
  );
  const measuredLooks = new Set<string>();
  // Every measured text takes two screenshots and a few style changes, and for each WebKit goes through the whole
  // page again (the gallery is about 28 000 px high: half a second a time). Of the page under a layer with an opaque
  // ground of its own nothing can be seen, so it is taken out meanwhile.
  const alone =
    incomplete.length > 0 &&
    within !== undefined &&
    (await page
      .locator(within)
      .first()
      .evaluate((el) => {
        const c = document.createElement('canvas').getContext('2d')!;
        c.fillStyle = getComputedStyle(el).backgroundColor;
        c.fillRect(0, 0, 1, 1);
        return !el.closest('#root') && c.getImageData(0, 0, 1, 1).data[3] === 255;
      }));
  // Measuring scrolls a text into view; the checks after this one see the page as it was.
  const scroll = await page.evaluate(() => [window.scrollX, window.scrollY] as const);
  const taken = alone ? await page.addStyleTag({ content: '#root { display: none !important; }' }) : null;
  for (const n of incomplete) {
    const look = looks.get(n.target.join(' '));
    if (look && measuredLooks.has(look)) continue;
    if (look) measuredLooks.add(look);
    const data = [...n.any, ...n.all, ...n.none].find((c) => c.id === 'color-contrast')?.data as
      { messageKey?: string } | undefined;
    const key = data?.messageKey ?? 'default';
    if (GEOMETRY_ONLY.has(key) || (await inactive(n.target))) continue;
    const target = n.target.join(' ');
    const selector = n.target.length === 1 && typeof n.target[0] === 'string' ? n.target[0] : null;
    if (MEASURED.has(key) && selector) {
      const m = await measureRendered(page, selector);
      if (typeof m !== 'string' && m.ratio >= m.needed) continue;
      const how =
        typeof m === 'string'
          ? `not measurable: ${m}`
          : `rendered ${m.ratio.toFixed(2)}:1 (needs ${m.needed}:1)`;
      undecided.push(`${target}: undecided (${key}), ${how}`);
      continue;
    }
    undecided.push(`${target}: undecided (${key})`);
  }
  await taken?.evaluate((el) => (el as ChildNode).remove()).catch(() => {});
  await page.evaluate(([x, y]) => window.scrollTo(x, y), scroll);
  return [...violations, ...undecided];
}

/**
 * Every slider of the page (or of `within`) says where it stands: `aria-valuenow`, `aria-valuemin` and
 * `aria-valuemax` are numbers (a native range input reports its own), min is not above max and the
 * value lies between them. A screen reader reads "50 %" of a value outside its range otherwise. One
 * line per slider that does not.
 */
export async function sliderValueViolations(page: Page, within?: string): Promise<string[]> {
  return page.evaluate(findSliderValueViolations, within ?? null);
}

/** The check of `sliderValueViolations`, run inside the page (self-contained). */
export function findSliderValueViolations(root: string | null): string[] {
  const scope: ParentNode = (root && document.querySelector(root)) || document;
  const out: string[] = [];
  for (const el of scope.querySelectorAll<HTMLElement>('[role=slider], input[type=range]')) {
    if (el.closest('[hidden], [inert]')) continue;
    const native = el instanceof HTMLInputElement;
    const read = (attr: string, prop: 'value' | 'min' | 'max') => {
      const raw = native ? (el as HTMLInputElement)[prop] : el.getAttribute(attr);
      return raw === null || raw.trim() === '' ? NaN : Number(raw);
    };
    const [now, min, max] = [
      read('aria-valuenow', 'value'),
      read('aria-valuemin', 'min'),
      read('aria-valuemax', 'max'),
    ];
    const name = el.getAttribute('aria-label') ?? el.textContent?.trim().slice(0, 40) ?? el.tagName;
    if ([now, min, max].some(Number.isNaN))
      out.push(`slider "${name}": valuenow ${now}, valuemin ${min}, valuemax ${max} (not a number)`);
    else if (min > max) out.push(`slider "${name}": valuemin ${min} above valuemax ${max}`);
    else if (now < min || now > max) out.push(`slider "${name}": valuenow ${now} outside ${min} to ${max}`);
  }
  return out;
}

/** A box on the screen (left, top, right, bottom in CSS px). */
export interface HeadBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** The parts of one card head (`Section`): its title text, its meta, every control of its action. */
export interface HeadParts {
  /** The card's title text, for the report. */
  label: string;
  /** The card's box: every part stays inside it. */
  card: HeadBox;
  /** What is drawn in the head, each with a name for the report. */
  parts: { name: string; box: HeadBox }[];
  /** Words of a plain title broken over two lines ("Trainin" / "g"): the title got too little room. */
  brokenWords?: string[];
}

const overlap = (a: HeadBox, b: HeadBox, by = 0.5) =>
  Math.min(a.right, b.right) - Math.max(a.left, b.left) > by &&
  Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > by;

/**
 * The one card head: title text, meta and the controls of the
 * action never lie on each other, none reaches out of its card, and no word of a plain title is broken
 * over two lines (a title may wrap between words; a name runs in `MarqueeText` and never wraps). One line per finding. Pure, tested
 * in `test/head-overlap.test.ts`.
 */
export function headOverlaps(heads: readonly HeadParts[]): string[] {
  const out: string[] = [];
  for (const head of heads) {
    const { card, parts } = head;
    for (const p of parts) {
      const b = p.box;
      if (b.left < card.left - 0.5 || b.right > card.right + 0.5 || b.top < card.top - 0.5)
        out.push(`card head "${head.label}": ${p.name} reaches out of its card`);
    }
    for (const word of head.brokenWords ?? [])
      out.push(`card head "${head.label}": the title breaks inside "${word}"`);
    for (let i = 0; i < parts.length; i++)
      for (let j = i + 1; j < parts.length; j++)
        if (overlap(parts[i]!.box, parts[j]!.box))
          out.push(`card head "${head.label}": ${parts[i]!.name} lies on ${parts[j]!.name}`);
  }
  return out;
}

/**
 * Collects every visible card head (`[data-section-head]` of `Section`) inside the page or `within`
 * (self-contained: Playwright sends only its source). The title is the box of its visible text (text
 * clipped by the title or a name that runs counts only where it shows); meta is its box (it keeps its
 * width, so a meta pushed out of its column lies on the icons); each control
 * of the action (`[data-section-action]`) its visible box (not its hit area).
 */
export function collectHeads([root]: readonly [string | null]): HeadParts[] {
  const scope: ParentNode = (root && document.querySelector(root)) || document;
  const shown = (e: Element) =>
    e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !e.closest('[hidden], [inert]');
  const box = (r: DOMRect | HeadBox) => ({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
  /** The visible part of the text under `el`: its text rects, clipped by every box up to `head` that clips. */
  const textBox = (el: Element, head: Element): HeadBox | null => {
    let out: HeadBox | null = null;
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const parent = n.parentElement;
      if (!n.textContent?.trim() || !parent || parent.closest('.sr-only') || !shown(parent)) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      for (const rect of range.getClientRects()) {
        let r: HeadBox = box(rect);
        for (let a: Element | null = parent; a && a !== head.parentElement; a = a.parentElement) {
          const s = getComputedStyle(a);
          if (s.overflowX === 'visible' && s.overflowY === 'visible') continue;
          const c = a.getBoundingClientRect();
          r = {
            left: Math.max(r.left, c.left),
            top: Math.max(r.top, c.top),
            right: Math.min(r.right, c.right),
            bottom: Math.min(r.bottom, c.bottom),
          };
        }
        if (r.right - r.left <= 0 || r.bottom - r.top <= 0) continue;
        out = out
          ? {
              left: Math.min(out.left, r.left),
              top: Math.min(out.top, r.top),
              right: Math.max(out.right, r.right),
              bottom: Math.max(out.bottom, r.bottom),
            }
          : r;
      }
    }
    return out;
  };
  const heads: HeadParts[] = [];
  for (const head of scope.querySelectorAll('[data-section-head]')) {
    const card = head.closest('section');
    if (!card || !shown(head)) continue;
    const parts: HeadParts['parts'] = [];
    const title = head.querySelector('h2');
    const titleBox = title && textBox(title, head);
    if (titleBox) parts.push({ name: 'the title', box: titleBox });
    const brokenWords: string[] = [];
    if (title) {
      const walker = document.createTreeWalker(title, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const text = n.textContent ?? '';
        for (const m of text.matchAll(/\S+/g)) {
          const range = document.createRange();
          range.setStart(n, m.index);
          range.setEnd(n, m.index + m[0].length);
          const tops = new Set(
            [...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top)),
          );
          if (tops.size > 1) brokenWords.push(m[0]);
        }
      }
    }
    const meta = head.querySelector('[data-section-meta]');
    if (meta && shown(meta)) {
      parts.push({ name: 'the meta', box: box(meta.getBoundingClientRect()) });
    }
    const action = head.querySelector('[data-section-action]');
    for (const c of action?.querySelectorAll('button, a, [role=button], [role=link]') ?? []) {
      if (!shown(c) || c.parentElement?.closest('button, a, [role=button], [role=link]')) continue;
      const r = c.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) continue;
      parts.push({ name: `"${c.getAttribute('aria-label') ?? c.textContent?.trim() ?? ''}"`, box: box(r) });
    }
    heads.push({
      label: (title?.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 40),
      card: box(card.getBoundingClientRect()),
      parts,
      brokenWords,
    });
  }
  return heads;
}

/** The findings of the card head check on the page or inside `within`. */
export async function headOverlapViolations(page: Page, within?: string): Promise<string[]> {
  return headOverlaps(await page.evaluate(collectHeads, [within ?? null] as const));
}

/** The controls of one head's action box: the names of those that act (status signs and values left out). */
export interface HeadActions {
  /** The head's title, for the report. */
  label: string;
  /** Every visible control that is no `data-head-indicator` (the cloud, the syringe, the meal picker, the steps). */
  actions: string[];
}

/**
 * One action per head (plan 2026-12-koepfe-ein-menue, H1): a head holds at most one action control; two or
 * more go into one `HeadMenu`. Status signs and values (`data-head-indicator`) do not count. Pure, tested in
 * `test/head-actions.test.ts`.
 */
export function headActions(heads: readonly HeadActions[]): string[] {
  return heads
    .filter((h) => h.actions.length > 1)
    .map(
      (h) =>
        `head "${h.label}": ${h.actions.length} actions (${h.actions.join(', ')}), put them into HeadMenu`,
    );
}

/**
 * Collects the action boxes of every visible head (`data-head-cluster`: `Page`, `Section`, `DialogHeader`;
 * `data-head-action`: the head of `IngredientCard`) inside the page or `within` (self-contained).
 */
export function collectHeadActions([root, selector]: readonly [string | null, string]): HeadActions[] {
  const scope: ParentNode = (root && document.querySelector(root)) || document;
  const shown = (e: Element) =>
    e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !e.closest('[hidden], [inert]');
  const out: HeadActions[] = [];
  for (const box of scope.querySelectorAll('[data-head-cluster], [data-head-action]')) {
    if (!shown(box) || box.parentElement?.closest('[data-head-cluster], [data-head-action]')) continue;
    const title =
      box.closest('[data-section-head]')?.querySelector('h2') ??
      box.closest('[data-slot=dialog-header]')?.querySelector('[data-slot=dialog-title]') ??
      box.closest('header')?.querySelector('h1') ??
      box.parentElement;
    const actions: string[] = [];
    for (const c of box.querySelectorAll(selector)) {
      if (!shown(c) || c.matches('.sr-only') || c.closest('[data-head-indicator]')) continue;
      if (c.parentElement?.closest(selector)) continue;
      const r = c.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      actions.push(`"${c.getAttribute('aria-label') ?? c.textContent?.trim().slice(0, 40) ?? ''}"`);
    }
    out.push({ label: (title?.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 40), actions });
  }
  return out;
}

/** The findings of the one action check on the page or inside `within`. */
export async function headActionViolations(page: Page, within?: string): Promise<string[]> {
  return headActions(await page.evaluate(collectHeadActions, [within ?? null, CONTROLS] as const));
}

/** The text of one head title: the boxes of its visible text, line by line as the browser broke it. */
export interface HeadLine {
  /** "page title" or "card title" and its text, for the report. */
  label: string;
  rects: HeadBox[];
}

/**
 * One line heads (plan 2026-12-koepfe-ein-menue, H5): every page title (`header h1`) and card title (the `h2`
 * of a `Section` head) is one line; a long one runs in `MarqueeText`. A text box that lies wholly below
 * another (they do not share a line) is a wrap. Pure, tested in `test/head-overlap.test.ts`.
 */
export function headLines(heads: readonly HeadLine[]): string[] {
  const out: string[] = [];
  for (const head of heads) {
    const wraps = head.rects.some((a) => head.rects.some((b) => b.top >= a.bottom - 1));
    if (wraps) out.push(`${head.label} wraps to a second line`);
  }
  return out;
}

/** Collects every visible page and card title inside the page or `within` (self-contained). */
export function collectHeadLines([root]: readonly [string | null]): HeadLine[] {
  const scope: ParentNode = (root && document.querySelector(root)) || document;
  const shown = (e: Element) =>
    e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !e.closest('[hidden], [inert]');
  const out: HeadLine[] = [];
  const titles = [
    ...[...scope.querySelectorAll('header h1')].map((t) => ['page title', t] as const),
    ...[...scope.querySelectorAll('[data-section-head] h2')].map((t) => ['card title', t] as const),
  ];
  for (const [kind, title] of titles) {
    if (!shown(title)) continue;
    const rects: HeadBox[] = [];
    const walker = document.createTreeWalker(title, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const parent = n.parentElement;
      if (!n.textContent?.trim() || !parent || parent.closest('.sr-only') || !shown(parent)) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      for (const r of range.getClientRects())
        if (r.width > 0 && r.height > 0)
          rects.push({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
    }
    const text = (title.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);
    out.push({ label: `${kind} "${text}"`, rects });
  }
  return out;
}

/** The findings of the one line check on the page or inside `within`. */
export async function headLineViolations(page: Page, within?: string): Promise<string[]> {
  return headLines(await page.evaluate(collectHeadLines, [within ?? null] as const));
}

/** One head cluster: the pitch and the hit area (box plus `after:` area) of every control in it. */
export interface HeadCluster {
  label: string;
  /** `--head-icon-pitch` in px. */
  pitch: number;
  cells: { name: string; icon: boolean; area: HeadBox }[];
}

/**
 * The head cluster (plan 2026-12-koepfe-ein-menue, H6): every control of a head's action box is at least 44 px
 * high to hit, an icon at least one pitch wide, and the areas of neighbours touch (at most 1 px apart) and never
 * overlap, so a tap between two icons always reaches one of them. Pure, tested in `test/head-overlap.test.ts`.
 */
export function headClusters(clusters: readonly HeadCluster[]): string[] {
  const out: string[] = [];
  for (const c of clusters) {
    const cells = [...c.cells].sort((a, b) => a.area.left - b.area.left);
    for (const cell of cells) {
      const h = cell.area.bottom - cell.area.top;
      const w = cell.area.right - cell.area.left;
      if (h < 43.5) out.push(`head "${c.label}": ${cell.name} is ${Math.round(h)} px high to hit`);
      if (cell.icon && w < c.pitch - 0.5)
        out.push(`head "${c.label}": ${cell.name} is ${Math.round(w)} px wide to hit, less than the pitch`);
    }
    for (let i = 0; i + 1 < cells.length; i++) {
      const [a, b] = [cells[i]!, cells[i + 1]!];
      const gap = b.area.left - a.area.right;
      if (gap > 1) out.push(`head "${c.label}": ${a.name} and ${b.name} are ${Math.round(gap)} px apart`);
      else if (gap < -0.5)
        out.push(`head "${c.label}": the areas of ${a.name} and ${b.name} overlap by ${Math.round(-gap)} px`);
    }
  }
  return out;
}

/** Collects every visible head cluster (`data-head-cluster`) inside the page or `within` (self-contained). */
export function collectHeadClusters([root, selector]: readonly [string | null, string]): HeadCluster[] {
  const scope: ParentNode = (root && document.querySelector(root)) || document;
  const shown = (e: Element) =>
    e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !e.closest('[hidden], [inert]');
  const rootStyle = getComputedStyle(document.documentElement);
  const raw = rootStyle.getPropertyValue('--head-icon-pitch').trim();
  const pitch = raw.endsWith('rem') ? parseFloat(raw) * parseFloat(rootStyle.fontSize) : parseFloat(raw);
  /** The box together with its absolutely placed `::before`/`::after` areas. */
  const area = (el: Element): HeadBox => {
    const r = el.getBoundingClientRect();
    let out: HeadBox = { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    const cs = getComputedStyle(el);
    if (cs.position === 'static') return out;
    for (const pseudo of ['::before', '::after']) {
      const ps = getComputedStyle(el, pseudo);
      if (ps.content === 'none' || ps.position !== 'absolute' || ps.pointerEvents === 'none') continue;
      const px = (v: string) => (v === 'auto' ? null : parseFloat(v));
      const [l, t, rr, b] = [px(ps.left), px(ps.top), px(ps.right), px(ps.bottom)];
      const x0 = r.left + parseFloat(cs.borderLeftWidth);
      const y0 = r.top + parseFloat(cs.borderTopWidth);
      const x1 = r.right - parseFloat(cs.borderRightWidth);
      const y1 = r.bottom - parseFloat(cs.borderBottomWidth);
      if (l === null || t === null || rr === null || b === null) continue;
      out = {
        left: Math.min(out.left, x0 + l),
        top: Math.min(out.top, y0 + t),
        right: Math.max(out.right, x1 - rr),
        bottom: Math.max(out.bottom, y1 - b),
      };
    }
    return out;
  };
  const clusters: HeadCluster[] = [];
  for (const box of scope.querySelectorAll('[data-head-cluster]')) {
    if (!shown(box)) continue;
    const title =
      box.closest('[data-section-head]')?.querySelector('h2') ??
      box.closest('[data-slot=dialog-header]')?.querySelector('[data-slot=dialog-title]') ??
      box.closest('header')?.querySelector('h1');
    const cells: HeadCluster['cells'] = [];
    for (const c of box.querySelectorAll(selector)) {
      if (!shown(c) || c.matches('.sr-only') || c.parentElement?.closest(selector)) continue;
      const r = c.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      cells.push({
        name: `"${c.getAttribute('aria-label') ?? c.textContent?.trim().slice(0, 40) ?? ''}"`,
        icon: c.getAttribute('data-size') === 'icon',
        area: area(c),
      });
    }
    clusters.push({
      label: (title?.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 40),
      pitch,
      cells,
    });
  }
  return clusters;
}

/** The findings of the head cluster check on the page or inside `within`. */
export async function headClusterViolations(page: Page, within?: string): Promise<string[]> {
  return headClusters(await page.evaluate(collectHeadClusters, [within ?? null, CONTROLS] as const));
}
