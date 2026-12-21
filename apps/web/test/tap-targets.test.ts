import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CONTROLS, findSmallTargets, placeForMeasure, restoreAfterMeasure } from '../e2e/tapTargets';

/**
 * The in-page check of the tap target test (`e2e/tapTargets.ts`) on a hand-made layout: jsdom has no
 * layout, so boxes and hit testing are given here (later areas lie on top).
 */

type Box = { left: number; top: number; width: number; height: number };
const rects = new Map<Element, Box>();
let areas: [Element, Box][] = [];
/** The elements `scrollIntoView` was called on, in order. */
let scrolled: Element[] = [];

function place(el: Element, box: Box, hitArea: Box = box) {
  rects.set(el, box);
  areas.push([el, hitArea]);
}

const inside = (b: Box, x: number, y: number) =>
  x >= b.left && x < b.left + b.width && y >= b.top && y < b.top + b.height;

const original = {
  rect: Element.prototype.getBoundingClientRect,
  scroll: Element.prototype.scrollIntoView,
  fromPoint: document.elementFromPoint,
  style: window.getComputedStyle,
  scrollTo: window.scrollTo,
};

beforeEach(() => {
  Element.prototype.getBoundingClientRect = function (this: Element) {
    const b = rects.get(this) ?? { left: 0, top: 0, width: 0, height: 0 };
    return {
      ...b,
      x: b.left,
      y: b.top,
      right: b.left + b.width,
      bottom: b.top + b.height,
      toJSON: () => b,
    } as DOMRect;
  };
  window.scrollTo = (() => {}) as typeof window.scrollTo;
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled.push(this);
  };
  // jsdom computes no pseudo elements: none of the layout here has an `after:` area.
  window.getComputedStyle = (el: Element, pseudo?: string | null) =>
    pseudo ? ({ content: 'none' } as CSSStyleDeclaration) : original.style(el);
  // A layer the contrast measurement hid (`data-contrast-uncover`) takes no hits, as in a browser.
  document.elementFromPoint = (x: number, y: number) =>
    [...areas].reverse().find(([e, b]) => inside(b, x, y) && !e.closest('[data-contrast-uncover]'))?.[0] ??
    null;
});

afterEach(() => {
  Element.prototype.getBoundingClientRect = original.rect;
  Element.prototype.scrollIntoView = original.scroll;
  document.elementFromPoint = original.fromPoint;
  window.getComputedStyle = original.style;
  window.scrollTo = original.scrollTo;
  rects.clear();
  areas = [];
  scrolled = [];
  document.body.innerHTML = '';
});

const run = () => findSmallTargets([CONTROLS, null]);

describe('tap targets: big controls (M6)', () => {
  function tiles(xInside: boolean) {
    document.body.innerHTML = `
      <div style="display:block">
        <button id="a" style="display:block">A</button>
        <button id="x" aria-label="„A“ löschen" style="display:block">x</button>
        <button id="b" style="display:block">B</button>
      </div>`;
    const [a, x, b] = ['a', 'x', 'b'].map((id) => document.getElementById(id)!);
    place(a!, { left: 20, top: 100, width: 100, height: 120 });
    place(b!, { left: 130, top: 100, width: 100, height: 120 });
    // The X: 28 px with a 9 px area around it, at the outer corner (8 px out) or 4 px inside.
    const xBox = xInside
      ? { left: 120 - 4 - 28, top: 104, width: 28, height: 28 }
      : { left: 120 + 8 - 28, top: 92, width: 28, height: 28 };
    place(x!, xBox, { left: xBox.left - 9, top: xBox.top - 9, width: 46, height: 46 });
  }

  it('reports a tile whose corner lies under the invisible area of the neighbouring X', () => {
    tiles(false);
    expect(run()).toEqual(['button "B" 100×120 (covered by the area of "„A“ löschen")']);
  });

  it('accepts the X inside its own tile: it is drawn on top and visible', () => {
    tiles(true);
    expect(run()).toEqual([]);
  });
});

describe('tap targets: a link inside a sentence (M7)', () => {
  function link(html: string) {
    document.body.innerHTML = html;
    const l = document.querySelector('button')!;
    place(l, { left: 100, top: 100, width: 60, height: 20 });
  }

  it('exempts an inline link with text of its own around it', () => {
    link(
      '<p style="display:block">Nichts gefunden. <button data-tap-exempt="inline" style="display:inline">Selbst anlegen</button></p>',
    );
    expect(run()).toEqual([]);
  });

  it('measures an inline link that stands alone in its block', () => {
    link(
      '<div style="display:block"><p style="display:block">Nichts gefunden.</p><div style="display:block"><button data-tap-exempt="inline" style="display:inline">Selbst anlegen</button></div></div>',
    );
    expect(run()).toEqual(['button "Selbst anlegen" 60×20']);
  });
});

describe('tap targets: the head cluster (plan 2026-12-koepfe-ein-menue, H6)', () => {
  /** Three head icons 36 by 40 px, their areas 44 px high, meeting at their edges, 4 px beyond the outer ends. */
  function head(cluster: boolean) {
    document.documentElement.style.setProperty('--head-icon-pitch', '36px');
    document.body.innerHTML = `<div style="display:flex" ${cluster ? 'data-head-cluster=""' : ''}>${[
      'Bolus',
      'Aktionen',
      'Teilen',
    ]
      .map((n) => `<button aria-label="${n}" style="display:block">x</button>`)
      .join('')}</div>`;
    document.querySelectorAll('button').forEach((b, i, all) => {
      const left = 200 + i * 36;
      const out = (side: 'left' | 'right') => ((side === 'left' ? i === 0 : i === all.length - 1) ? 4 : 0);
      place(
        b,
        { left, top: 100, width: 36, height: 40 },
        { left: left - out('left'), top: 98, width: 36 + out('left') + out('right'), height: 44 },
      );
    });
  }

  afterEach(() => document.documentElement.style.removeProperty('--head-icon-pitch'));

  it('accepts touching icons one pitch apart inside a head cluster', () => {
    head(true);
    expect(run()).toEqual([]);
  });

  it('still reports the same icons outside a head cluster (21 px reach a neighbour)', () => {
    head(false);
    expect(run()).toEqual(['button "Bolus" 36×40', 'button "Aktionen" 36×40', 'button "Teilen" 36×40']);
  });
});

describe('tap targets: dense grid (M8)', () => {
  function grid(gap: number) {
    document.body.innerHTML = `<ol style="display:block">${[1, 2, 3]
      .map((d) => `<li style="display:block"><a href="#" data-tap-exempt="grid">${d}</a></li>`)
      .join('')}</ol>`;
    document
      .querySelectorAll('a')
      .forEach((a, i) => place(a, { left: i * (38 + gap), top: 0, width: 38, height: 56 }));
  }

  it('accepts touching cells', () => {
    grid(0);
    expect(run()).toEqual([]);
  });

  it('reports cells with a gap between them', () => {
    grid(4);
    expect(run()).toHaveLength(3);
    expect(run()[0]).toContain('(grid, cells 4 px apart)');
  });
});

describe('tap targets: controls under aria-hidden (B10)', () => {
  function hidden(coveredByOverlay: boolean) {
    document.body.innerHTML = `
      <div aria-hidden="true" style="display:block"><button id="b" style="display:block">Weiter</button></div>
      <div id="overlay" style="display:block"></div>`;
    place(document.getElementById('b')!, { left: 10, top: 10, width: 100, height: 48 });
    if (coveredByOverlay)
      place(document.getElementById('overlay')!, { left: 0, top: 0, width: 400, height: 400 });
  }

  it('reports a control that shows and takes a tap', () => {
    hidden(false);
    expect(run()).toEqual(['button "Weiter" (in aria-hidden, yet visible and clickable)']);
  });

  it('skips a control under a layer (the page behind an open dialog)', () => {
    hidden(true);
    expect(run()).toEqual([]);
  });
});

describe('contrast measurement: where a text stands (B8)', () => {
  it('hides what lies over the text (tab bar, a stretched link area), then puts everything back', () => {
    document.body.innerHTML = `
      <main style="display:block"><span id="t">Wiederherstellen</span></main>
      <a id="link" href="#">Titel</a>
      <nav id="bar" style="display:block">Tab-Leiste</nav>`;
    const t = document.getElementById('t')!;
    place(t, { left: 20, top: 700, width: 120, height: 20 });
    // A neighbouring link's invisible area reaches over the left of the text, the tab bar over all of it.
    place(
      document.getElementById('link')!,
      { left: 0, top: 0, width: 50, height: 20 },
      {
        left: 0,
        top: 690,
        width: 60,
        height: 40,
      },
    );
    place(document.getElementById('bar')!, { left: 0, top: 690, width: 400, height: 78 });
    const result = placeForMeasure(t);
    expect(result).toMatchObject({ state: 'ready', x: 20, y: 700, w: 120, h: 20, uncovered: 2 });
    expect(scrolled).toEqual([t]);
    expect(document.querySelectorAll('[data-contrast-uncover]')).toHaveLength(2);
    restoreAfterMeasure();
    expect(document.querySelectorAll('[data-contrast-uncover], [data-contrast-probe]')).toHaveLength(0);
    expect(document.querySelectorAll('style[data-contrast-style]')).toHaveLength(0);
  });

  it('reports a text that stays covered', () => {
    document.body.innerHTML = `<span id="t">Text</span>${Array.from({ length: 7 }, (_, i) => `<div id="l${i}"></div>`).join('')}`;
    const t = document.getElementById('t')!;
    place(t, { left: 20, top: 100, width: 60, height: 20 });
    for (let i = 0; i < 7; i++)
      place(document.getElementById(`l${i}`)!, { left: 0, top: 0, width: 400, height: 400 });
    expect(placeForMeasure(t)).toMatchObject({ state: 'covered' });
    restoreAfterMeasure();
  });

  it('passes a wheel row outside the wheel window as clipped and never scrolls the wheel', () => {
    document.body.innerHTML = `
      <div id="wheel" data-keep-scroll style="overflow-y:auto;display:block"><div id="row">120 g</div></div>`;
    const wheel = document.getElementById('wheel')!;
    const row = document.getElementById('row')!;
    place(wheel, { left: 0, top: 100, width: 100, height: 132 });
    place(row, { left: 0, top: 300, width: 100, height: 44 });
    expect(placeForMeasure(row)).toEqual({ state: 'clipped' });
    expect(scrolled).toEqual([wheel]);
    restoreAfterMeasure();
  });

  it('measures a text in an own scroll area: it is scrolled into view, not passed', () => {
    document.body.innerHTML = `
      <div id="body" style="overflow-y:auto;display:block"><p id="t">Hinweis</p></div>`;
    const body = document.getElementById('body')!;
    const t = document.getElementById('t')!;
    place(body, { left: 0, top: 100, width: 300, height: 200 });
    // Half of it below the area's window (the mock does not scroll): scrolled, then what shows is measured.
    place(t, { left: 10, top: 290, width: 200, height: 20 });
    expect(placeForMeasure(t)).toMatchObject({ state: 'ready', y: 290, h: 10, uncovered: 0 });
    expect(scrolled).toEqual([t]);
    restoreAfterMeasure();
    // Wholly in view and uncovered: nothing scrolls.
    scrolled = [];
    place(t, { left: 10, top: 150, width: 200, height: 20 });
    expect(placeForMeasure(t)).toMatchObject({ state: 'ready', y: 150, h: 20 });
    expect(scrolled).toEqual([]);
    restoreAfterMeasure();
  });

  it('passes a text that is not drawn (opacity 0 on an ancestor)', () => {
    document.body.innerHTML = `<div style="opacity:0;display:block"><span id="t">Text</span></div>`;
    const t = document.getElementById('t')!;
    place(t, { left: 0, top: 0, width: 40, height: 20 });
    expect(placeForMeasure(t)).toEqual({ state: 'hidden' });
    restoreAfterMeasure();
  });
});

describe('tap targets: disabled controls', () => {
  it('skips a small control that is disabled or aria-disabled, measures the others', () => {
    document.body.innerHTML = `
      <div style="display:block">
        <button id="a" disabled>a</button>
        <button id="b" aria-disabled="true" aria-label="Nächster Zeitraum">b</button>
        <button id="c" aria-label="Vorheriger Zeitraum">c</button>
      </div>`;
    for (const [id, left] of [
      ['a', 0],
      ['b', 100],
      ['c', 200],
    ] as const)
      place(document.getElementById(id)!, { left, top: 100, width: 40, height: 40 });
    expect(run()).toEqual(['button "Vorheriger Zeitraum" 40×40']);
  });
});
