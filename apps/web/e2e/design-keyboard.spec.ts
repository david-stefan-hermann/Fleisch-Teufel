import { expect, test, type Page } from '@playwright/test';
import { expectClosed, openGallery } from './gallery';

/**
 * Keyboard, wide screens and motion on the gallery `/design` (review "Bausteine", "Lücken der
 * Durchsetzung"):
 *
 * - every element the Tab key reaches shows a visible focus mark (WCAG 2.4.7);
 * - every text field is at least 16 px at 820 px width too (iOS zooms into smaller ones; `md:` sizes
 *   start at 768 px, which the phone runs never see);
 * - nothing moves endlessly without a way to stop it (WCAG 2.2.2), except loading and busy indicators.
 *
 * Whether a focus mark is strong enough is not checked here: test/focus-ring.test.ts and
 * test/contrast.test.ts check its strength.
 */

const FOCUSABLE =
  'a[href], button, input:not([type=hidden]), textarea, select, summary, [tabindex]:not([tabindex="-1"]), [contenteditable=""], [contenteditable=true]';

test('every element the Tab key reaches shows a focus mark', async ({ page }) => {
  test.setTimeout(180_000);
  await openGallery(page);
  // The look of every focusable element at rest, nothing focused and no pointer over the page.
  await page.mouse.move(0, 0);
  const total = await page.evaluate((selector) => {
    /**
     * The look of an element as far as a focus mark can change it: outline, shadow (Tailwind's rings),
     * fill, borders, text colour and decoration, SVG stroke, opacity, of the element, its
     * `::before`/`::after`, its first three ancestors (rows mark a focused link or button inside them
     * with `has-[…]`) and its first descendants (a mark drawn by a child, `ChartMark`).
     */
    const look = (el: Element): string => {
      const props = [
        'box-shadow',
        'background-color',
        'border-top-color',
        'border-bottom-color',
        'color',
        'text-decoration-line',
        'stroke',
        'stroke-width',
        'opacity',
      ];
      const parts: Element[] = [el];
      for (let a = el.parentElement, i = 0; a && a !== document.body && i < 3; a = a.parentElement, i++)
        parts.push(a);
      parts.push(...Array.from(el.querySelectorAll('*')).slice(0, 12));
      const out: string[] = [];
      for (const part of parts)
        for (const pseudo of [null, '::before', '::after']) {
          const cs = getComputedStyle(part, pseudo);
          if (pseudo && cs.content === 'none') continue;
          // An outline counts only when it is drawn (the browser's own focus rule sets its width under
          // an author's `outline-style: none`).
          const outline =
            cs.outlineStyle === 'none' || parseFloat(cs.outlineWidth) === 0
              ? 'none'
              : `${cs.outlineStyle} ${cs.outlineWidth} ${cs.outlineColor}`;
          out.push([outline, ...props.map((p) => cs.getPropertyValue(p))].join('|'));
        }
      return out.join('\n');
    };
    (document.activeElement as HTMLElement | null)?.blur();
    const rest = new Map<Element, string>();
    for (const el of document.querySelectorAll(selector)) rest.set(el, look(el));
    const w = window as unknown as { __rest: Map<Element, string>; __look: (el: Element) => string };
    w.__rest = rest;
    w.__look = look;
    return rest.size;
  }, FOCUSABLE);
  expect(total).toBeGreaterThan(50);

  const missing: string[] = [];
  const seen = new Set<string>();
  let first: string | null = null;
  let reached = 0;
  for (let i = 0; i < 1500; i++) {
    await page.keyboard.press('Tab');
    const step = await page.evaluate(() => {
      const w = window as unknown as {
        __rest: Map<Element, string>;
        __look: (el: Element) => string;
        __ids?: WeakMap<Element, string>;
        __next?: number;
      };
      const el = document.activeElement;
      if (!el || el === document.body) return null;
      w.__ids ??= new WeakMap();
      w.__next ??= 0;
      let id = w.__ids.get(el);
      if (!id) {
        id = String(w.__next++);
        w.__ids.set(el, id);
      }
      const name =
        el.getAttribute('aria-label') ??
        (el.getAttribute('aria-labelledby') &&
          document.getElementById(el.getAttribute('aria-labelledby')!.split(' ')[0]!)?.textContent) ??
        (el as HTMLInputElement).labels?.[0]?.textContent ??
        el.textContent?.trim().slice(0, 40) ??
        '';
      const what = `${el.tagName.toLowerCase()}${el.getAttribute('role') ? `[role=${el.getAttribute('role')}]` : ''} "${name}"`;
      const rest = w.__rest.get(el);
      if (rest === undefined) return { id, what, known: false, marked: false };
      const now = w.__look(el).split('\n');
      const before = rest.split('\n');
      return {
        id,
        what,
        known: true,
        marked: now.length !== before.length || now.some((line, i) => line !== before[i]),
      };
    });
    if (!step) continue;
    if (step.id === first) break;
    first ??= step.id;
    if (seen.has(step.id)) continue;
    seen.add(step.id);
    reached++;
    if (!step.marked) missing.push(step.known ? step.what : `${step.what} (appeared after the start)`);
  }
  // The walk went round the whole gallery, not a few stops.
  expect(reached).toBeGreaterThan(50);
  expect(missing).toEqual([]);
});

/** Every text field (inputs that take typing, text areas) under `within`: those under 16 px. */
async function smallFields(page: Page, within?: string): Promise<string[]> {
  return page.evaluate((root) => {
    const scope: ParentNode = (root && document.querySelector(root)) || document;
    const NOT_TYPED = [
      'checkbox',
      'radio',
      'range',
      'file',
      'hidden',
      'color',
      'submit',
      'button',
      'image',
      'reset',
    ];
    const out: string[] = [];
    for (const el of scope.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea')) {
      if (el instanceof HTMLInputElement && NOT_TYPED.includes(el.type)) continue;
      if (el.closest('[hidden]')) continue;
      const size = parseFloat(getComputedStyle(el).fontSize);
      if (size < 16) {
        const name = el.getAttribute('aria-label') ?? el.labels?.[0]?.textContent ?? el.name ?? el.type;
        out.push(`${el.tagName.toLowerCase()}[type=${el.getAttribute('type') ?? ''}] "${name}" ${size} px`);
      }
    }
    return out;
  }, within ?? null);
}

/** The gallery's dialogs that hold a text field. */
const FIELD_DIALOGS = [
  'Uhrzeit ändern',
  'Eigener Name',
  'Als Training speichern',
  'Als Meal speichern',
  'Neu analysieren',
  'Pose hinzufügen',
  'Vollbild-Layer öffnen',
];

test.describe('at 820 px width (a tablet)', () => {
  test.use({ viewport: { width: 820, height: 1180 } });

  test('every text field of the gallery and its dialogs has at least 16 px text', async ({ page }) => {
    // Seven dialogs, each opened and closed with a slow WebKit frame (`expectClosed`).
    test.setTimeout(180_000);
    await openGallery(page);
    expect(await page.locator('input, textarea').count()).toBeGreaterThan(10);
    expect(await smallFields(page)).toEqual([]);
    for (const name of FIELD_DIALOGS) {
      await page.getByRole('button', { name, exact: true }).click();
      const dialog = page.getByRole('dialog');
      await expect(dialog).toBeVisible();
      expect(await smallFields(page, '[role=dialog]'), name).toEqual([]);
      await page.keyboard.press('Escape');
      await expectClosed(dialog);
    }
  });
});

/**
 * Endless animations running now, except the allowed ones: loading and busy indicators (inside a
 * `status` or `progressbar`, `aria-busy`, a spinning icon, a skeleton). `MarqueeText` runs two rounds
 * and stops (review "Bausteine" M7), so it needs no exemption.
 */
async function endlessAnimations(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    for (const a of document.getAnimations()) {
      if (a.playState !== 'running' || a.effect?.getTiming().iterations !== Infinity) continue;
      const effect = a.effect instanceof KeyframeEffect ? a.effect : null;
      const target = effect?.target;
      if (!target) continue;
      if (
        target.closest(
          '[role=status], [role=progressbar], [aria-busy=true], .animate-spin, .animate-pulse, [data-slot=skeleton]',
        )
      )
        continue;
      const name = (a as CSSAnimation).animationName ?? 'animation';
      const cls = typeof target.className === 'string' ? target.className.slice(0, 60) : '';
      out.push(`${name} on ${target.tagName.toLowerCase()}${effect.pseudoElement ?? ''} "${cls}"`);
    }
    return out;
  });
}

test('nothing in the gallery moves endlessly without a way to stop it', async ({ page }) => {
  // Two frames per screen down the whole gallery: about 26 s alone in WebKit, more than 60 s beside the
  // other workers since the gallery grew (swipe rows, group rows, pins).
  test.setTimeout(150_000);
  await openGallery(page);
  // Down the whole page once, so everything that starts when it is seen has started.
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += window.innerHeight) {
      window.scrollTo(0, y);
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    }
    window.scrollTo(0, 0);
  });
  expect(await endlessAnimations(page)).toEqual([]);
});
