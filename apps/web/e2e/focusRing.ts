import type { Locator, Page } from '@playwright/test';

/**
 * Where a keyboard focus mark ends up: the box the mark covers (the element or the label around a
 * field that carries it, grown by a ring's width, shrunk for an inset ring) against the clip box of every
 * ancestor that cuts what sticks out (`overflow` not visible, per axis). A mark that a clipping ancestor
 * cuts is a defect: it is the only sign where the keyboard (or an iPhone after a tap on a date field) is.
 * Runs in the page (Playwright sends only its source); exported for the specs.
 */
export interface RingReport {
  /** The element that carries the mark and its box with the mark. */
  owner: string;
  ring: { left: number; top: number; right: number; bottom: number };
  /** Each clipping ancestor with the sides on which the mark sticks out of it, by how many px. */
  cuts: { by: string; sides: Record<string, number> }[];
}

export function measureFocusRing(): RingReport | null {
  const active = document.activeElement;
  if (!active || active === document.body) return null;
  const describe = (el: Element) =>
    `${el.tagName.toLowerCase()}${el.getAttribute('aria-label') ? `[${el.getAttribute('aria-label')}]` : ''}${el.textContent ? `"${el.textContent.trim().slice(0, 24)}"` : ''}.${[...el.classList].slice(0, 3).join('.')}`;
  // The mark's owner: the focused element, or a label that shows it by `focus-within`.
  let owner: Element | null = null;
  let grow = 0;
  for (let el: Element | null = active, depth = 0; el && depth < 3; el = el.parentElement, depth++) {
    const cs = getComputedStyle(el);
    // A transparent field laid over a label shows nothing itself (the label carries the mark).
    if (cs.opacity === '0') continue;
    let spread = 0;
    for (const shadow of cs.boxShadow.split(/,(?![^(]*\))/)) {
      if (/inset/.test(shadow)) continue;
      const m = /\)\s+(-?[\d.]+)px\s+(-?[\d.]+)px\s+(-?[\d.]+)px\s+(-?[\d.]+)px/.exec(shadow);
      if (m && Number(m[4]) >= 2 && Number(m[1]) === 0 && Number(m[2]) === 0)
        spread = Math.max(spread, Number(m[4]));
    }
    const outline =
      cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0
        ? parseFloat(cs.outlineWidth) + parseFloat(cs.outlineOffset || '0')
        : 0;
    const here = Math.max(spread, outline);
    if (here > 0 || (/inset/.test(cs.boxShadow) && depth === 0)) {
      owner = el;
      grow = here;
      break;
    }
  }
  owner ??= active;
  const r = owner.getBoundingClientRect();
  const ring = { left: r.left - grow, top: r.top - grow, right: r.right + grow, bottom: r.bottom + grow };
  const cuts: RingReport['cuts'] = [];
  // Past a scroller the far sides belong to content that is scrolled in on focus, not to a cut mark.
  let scrollsX = false;
  let scrollsY = false;
  for (let el = owner.parentElement; el; el = el.parentElement) {
    const cs = getComputedStyle(el);
    const clipsX = cs.overflowX !== 'visible';
    const clipsY = cs.overflowY !== 'visible';
    if (!clipsX && !clipsY) continue;
    const b = el.getBoundingClientRect();
    // The padding box: the border does not hold content.
    const box = {
      left: b.left + parseFloat(cs.borderLeftWidth),
      right: b.right - parseFloat(cs.borderRightWidth),
      top: b.top + parseFloat(cs.borderTopWidth),
      bottom: b.bottom - parseFloat(cs.borderBottomWidth),
    };
    if (/auto|scroll/.test(cs.overflowX) && el.scrollWidth > el.clientWidth + 1) scrollsX = true;
    if (/auto|scroll/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 1) scrollsY = true;
    const sides: Record<string, number> = {};
    // Content scrolled out of a scroller lies wholly outside its box: nothing to see, nothing cut.
    const outX = r.left >= box.right || r.right <= box.left;
    const outY = r.top >= box.bottom || r.bottom <= box.top;
    // `Math.round(x * 10) / 10`: sub-pixel noise of the layout is no cut.
    const add = (side: string, by: number) => {
      if (by > 0.5) sides[side] = Math.round(by * 10) / 10;
    };
    if (clipsX && !outX) {
      add('left', box.left - ring.left);
      if (!scrollsX) add('right', ring.right - box.right);
    }
    if (clipsY && !outY) {
      add('top', box.top - ring.top);
      if (!scrollsY) add('bottom', ring.bottom - box.bottom);
    }
    if (Object.keys(sides).length) cuts.push({ by: describe(el), sides });
  }
  return { owner: describe(owner), ring, cuts };
}

/** Focuses `target` as the keyboard does (a key first, so `:focus-visible` matches) and measures its mark. */
export async function focusRingCuts(page: Page, target: Locator): Promise<RingReport | null> {
  // The first key puts the page into keyboard modality; the focus after it carries the mark in every engine.
  await page.keyboard.press('Shift');
  await target.focus();
  return page.evaluate(measureFocusRing);
}

/** The cuts of the mark of `target` as sentences; empty when it is whole. */
export async function focusRingViolations(page: Page, target: Locator, name: string): Promise<string[]> {
  const report = await focusRingCuts(page, target);
  if (!report) return [`${name}: nothing has the focus`];
  if (report.ring.right - report.ring.left < 1) return [`${name}: no mark box`];
  return report.cuts.map(
    (c) => `${name}: the mark of ${report.owner} is cut by ${c.by}: ${JSON.stringify(c.sides)}`,
  );
}

/**
 * The cuts of the focus mark of every control inside `within` (the whole page by default), one after the
 * other: each gets the focus as the keyboard gives it. A control that is hidden for the eye (`sr-only`, no
 * box, `visibility: hidden`) shows no mark and is skipped.
 */
export async function focusRingSweep(page: Page, within = 'body'): Promise<string[]> {
  await page.keyboard.press('Shift');
  return page.evaluate(
    ([root, source]) => {
      const measure = new Function(`return (${source})`)() as () => RingReport | null;
      const out: string[] = [];
      const controls = document.querySelectorAll<HTMLElement>(
        `${root} :is(button, a[href], input, select, textarea, [tabindex="0"])`,
      );
      for (const el of controls) {
        const b = el.getBoundingClientRect();
        if ((!b.width && !b.height) || el.classList.contains('sr-only')) continue;
        if (getComputedStyle(el).visibility === 'hidden' || el.hasAttribute('disabled')) continue;
        el.focus({ preventScroll: true });
        const report = measure();
        for (const c of report?.cuts ?? [])
          out.push(`${report!.owner} is cut by ${c.by}: ${JSON.stringify(c.sides)}`);
      }
      return [...new Set(out)];
    },
    [within, measureFocusRing.toString()] as const,
  );
}
