import type { Page } from '@playwright/test';

/**
 * The end line of rows (design system "A row in a card", `RowEnd` in `components/tappable.tsx`):
 * within one card or list, the glyphs at the end of the rows (the arrow or pencil of a row's link or
 * button, a trash or X button, the arrow of a `FooterRow`, `DisclosureRow` or `SectionToggle`) share
 * one vertical line, and so does the last icon button of a head: the card's head (`Section action`), the
 * head of an `IngredientCard` and a dialog's head (`DialogHeader action`). Shared by the gallery spec and
 * the route run like `tapTargets.ts`.
 *
 * A list with two columns at the end (`EditableNameList`: pencil, then trash; a standard name has the
 * lock instead of the trash): a row that reserves the end place for a passive sign marks it
 * `data-row-end-reserved` (`ItemRow trailingSign`). The sign in that place (or the place itself while it
 * holds none) is its end sign on the end line, and the sign before it (the pencil) forms a second column
 * with the sign right before the end sign of every other row (see `misalignedRowEnds`).
 */

export interface GlyphBox {
  left: number;
  width: number;
}

export interface RowEndRow {
  /** The row's text (cut) or accessible name, for the report. */
  label: string;
  /** The right edge of the row's box. */
  right: number;
  /** The visible glyphs (svg) of the row itself, not of rows nested in it. */
  glyphs: GlyphBox[];
  /** The box of the row's reserved end place (`data-row-end-reserved`), when it has one. */
  reservedEnd?: GlyphBox;
}

/**
 * One control of a head's action: `Section action` (marked `data-section-action`), the trash of
 * `IngredientCard` and `DialogHeader action` (both marked `data-head-action`).
 */
export interface HeadControl {
  /** The control's visible words; empty for an icon button (its name is only an `aria-label`). */
  text: string;
  /** The right edge of the control's box. */
  right: number;
  /** Its visible glyphs (svg). */
  glyphs: GlyphBox[];
}

/** The action of a head: compared with the rows of its card or dialog like one more row. */
export interface HeadAction {
  /** The right edge of the head row the action stands in. */
  right: number;
  controls: HeadControl[];
}

export interface RowEndGroup {
  /** The card's title or the list's name, for the report. */
  label: string;
  rows: RowEndRow[];
  /** The action in the head of the card or dialog, when it has one. */
  head?: HeadAction;
}

/**
 * The end sign of a card head's action as a row of the card, or null when it has none. Only the LAST
 * control counts (several icon buttons side by side: the rightmost stands on the line). A control with
 * words of its own (`SectionTextAction` "Alle löschen", a `TextLink`, a button with icon and word) is a
 * text action and exempt, as is a head that holds no control (a badge).
 */
export function headActionRow(label: string, head: HeadAction): RowEndRow | null {
  let last: HeadControl | null = null;
  for (const c of head.controls) if (!last || c.right > last.right) last = c;
  if (!last || last.text.trim() !== '' || last.glyphs.length === 0) return null;
  return { label: `${label} (Kopf)`, right: head.right, glyphs: last.glyphs };
}

/**
 * A glyph is the row's end sign while its right edge lies at most this far from the row's right edge:
 * a 44 px icon button ending 8 px before the edge has its 20 px glyph end 20 px before it, the 28 px
 * `RowEnd` its glyph 22 px before it. A word button or a value at the end has no glyph there.
 */
export const END_ZONE = 60;

const centre = (g: GlyphBox) => g.left + g.width / 2;
const rightOf = (g: GlyphBox) => g.left + g.width;

/** The glyph of a row's end sign: its rightmost glyph in the end zone, or null. */
function endGlyph(row: RowEndRow): GlyphBox | null {
  let best: GlyphBox | null = null;
  for (const g of row.glyphs) {
    if (g.width <= 0 || rightOf(g) < row.right - END_ZONE) continue;
    if (!best || rightOf(g) > rightOf(best)) best = g;
  }
  return best;
}

/** The glyphs that reach into a row's reserved end place (its passive sign, or something astray). */
function inReserved(row: RowEndRow): GlyphBox[] {
  const slot = row.reservedEnd;
  if (!slot) return [];
  return row.glyphs.filter((g) => g.width > 0 && rightOf(g) > slot.left && g.left < rightOf(slot));
}

/**
 * The centre x of a row's end sign, or null when the row ends without one. In a reserved end place
 * (`reservedEnd`) the sign it holds is the end sign (the rightmost glyph reaching into it); a place
 * without a sign stands for it with its own centre, where the missing button's glyph would stand.
 */
export function rowEndX(row: RowEndRow): number | null {
  if (row.reservedEnd) {
    const sign = inReserved(row).reduce<GlyphBox | null>(
      (best, g) => (!best || rightOf(g) > rightOf(best) ? g : best),
      null,
    );
    return centre(sign ?? row.reservedEnd);
  }
  const g = endGlyph(row);
  return g ? centre(g) : null;
}

/**
 * The centre x of the sign in the column before the end (the pencil left of the trash), or null: the
 * rightmost glyph that ends left of the end sign (the reserved place of a row with `reservedEnd`) and
 * at most `END_ZONE` before its left edge. A row without an end sign has none.
 */
export function innerSignX(row: RowEndRow): number | null {
  const end = row.reservedEnd ?? endGlyph(row);
  if (!end) return null;
  let best: GlyphBox | null = null;
  for (const g of row.glyphs) {
    if (g.width <= 0 || g === end || rightOf(g) > end.left || rightOf(g) < end.left - END_ZONE) continue;
    if (!best || rightOf(g) > rightOf(best)) best = g;
  }
  return best ? centre(best) : null;
}

const px = (n: number) => `${n > 0 ? '+' : ''}${Math.round(n * 10) / 10} px`;

type Sign = { row: RowEndRow; x: number };

/**
 * The signs off the line most of them share (on a tie the rightmost), each with its offset and a row
 * on the line; nothing with fewer than two signs.
 */
function offLine(signs: readonly Sign[], tolerance: number): { sign: Sign; dx: number; line: Sign }[] {
  if (signs.length < 2) return [];
  let line = signs[0]!;
  let most = 0;
  for (const e of signs) {
    const near = signs.filter((o) => Math.abs(o.x - e.x) <= tolerance).length;
    if (near > most || (near === most && e.x > line.x)) {
      line = e;
      most = near;
    }
  }
  return signs.map((sign) => ({ sign, dx: sign.x - line.x, line })).filter((o) => Math.abs(o.dx) > tolerance);
}

const signsOf = (rows: readonly RowEndRow[], at: (row: RowEndRow) => number | null): Sign[] =>
  rows.map((row) => ({ row, x: at(row) })).filter((e): e is Sign => e.x !== null);

/**
 * Pure part of the check: in each group with two or more end signs, every centre lies within
 * `tolerance` of one line. The line is the x most end signs share (on a tie the rightmost); every row
 * off it is one finding, with its offset and the row that stands on the line.
 *
 * Reserved end places (`reservedEnd`, a row of a two-column list without the trash): the passive sign
 * in the place (the lock), or the place itself while it is empty, counts as the row's end sign on that
 * line, and in its group a second column is checked the same way: the sign right before the end
 * (`innerSignX`: the pencil) of every row that has one, the reserved rows and the rows with a real end
 * sign alike, shares one x within `tolerance`. A reserved row must have such a sign (else its place
 * stands for nothing it lines up with), and a glyph reaching into its place must be centred in it (a
 * passive sign on the end line, not a pencil slid into it). Groups without a reserved row are checked as
 * before: there a sign before the end sign is free.
 */
export function misalignedRowEnds(groups: readonly RowEndGroup[], tolerance = 1): string[] {
  const out: string[] = [];
  for (const group of groups) {
    const head = group.head && headActionRow(group.label, group.head);
    const rows = head ? [head, ...group.rows] : group.rows;
    for (const o of offLine(signsOf(rows, rowEndX), tolerance))
      out.push(
        `row end off the line in "${group.label}": "${o.sign.row.label}" ${px(o.dx)} from "${o.line.row.label}"`,
      );
    const reserved = group.rows.filter((r) => r.reservedEnd);
    if (reserved.length === 0) continue;
    for (const r of reserved) {
      const middle = centre(r.reservedEnd!);
      for (const g of inReserved(r))
        if (Math.abs(centre(g) - middle) > tolerance)
          out.push(
            `glyph off the centre of the reserved end place in "${group.label}": "${r.label}" ${px(centre(g) - middle)}`,
          );
      if (innerSignX(r) === null)
        out.push(`reserved end place without a sign before it in "${group.label}": "${r.label}"`);
    }
    for (const o of offLine(signsOf(group.rows, innerSignX), tolerance))
      out.push(
        `sign before the end off its column in "${group.label}": "${o.sign.row.label}" ${px(o.dx)} from "${o.line.row.label}"`,
      );
  }
  return out;
}

/**
 * Collects the rows inside the page (self-contained: Playwright sends only its source). A row is an
 * `li`, a pair of a `KeyValueList` (`dl > div`) or an option of a `ChoiceList` as wide as its list (a
 * strip of tiles, the options of a `RangeSwitch` are no list of rows) or an element marked
 * `data-row-foot` (`FooterRow`, `DisclosureRow`, `SectionToggle`). Rows group by the nearest card (`section`) or
 * dialog, else the page (the gallery's pieces in one card are compared with each other). Glyphs that
 * are hidden (`visibility`, `opacity`, `display`) or belong to a nested row are left out. The action of
 * a head (`data-section-action` of a `Section`, `data-head-action` of an `IngredientCard` or a
 * `DialogHeader`) joins its card or dialog as `head`: its controls with their words (text inside
 * `.sr-only` does not count) and glyphs.
 */
export function collectRowEnds([root]: readonly [string | null]): RowEndGroup[] {
  const scope: ParentNode = (root && document.querySelector(root)) || document;
  const ROW = 'li, dl > div, [role=radiogroup] > [role=radio], [data-row-foot]';
  const shown = (e: Element) =>
    e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !e.closest('[hidden], [inert]');
  const groups = new Map<Element | null, RowEndGroup>();
  const nameOf = (g: Element | null): string => {
    if (!g) return 'page';
    const label = g.getAttribute('aria-label');
    if (label) return label;
    const heading = g.querySelector('h1, h2, h3, code');
    return heading?.textContent?.trim().slice(0, 50) || g.tagName.toLowerCase();
  };
  for (const row of scope.querySelectorAll(ROW)) {
    if (!shown(row)) continue;
    const box = row.getBoundingClientRect();
    if (box.width <= 0 || box.height <= 0) continue;
    if (!row.hasAttribute('data-row-foot')) {
      const list = row.parentElement;
      if (!list) continue;
      if (row.tagName === 'LI' && list.tagName !== 'UL' && list.tagName !== 'OL') continue;
      // A strip of tiles or the options of a `RangeSwitch` are no list of rows.
      if (box.width < list.getBoundingClientRect().width - 2) continue;
    }
    const glyphs: GlyphBox[] = [];
    for (const svg of row.querySelectorAll('svg')) {
      if (svg.parentElement?.closest('svg')) continue;
      // A badge's icon and a picture inside a row (the example week of a `ChoiceList` option) are no
      // signs at its end.
      if (svg.closest(ROW) !== row || svg.closest('[data-slot=badge], [data-row-picture]')) continue;
      if (!shown(svg)) continue;
      const r = svg.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) glyphs.push({ left: r.left, width: r.width });
    }
    // The reserved end place of a two-column list (`ItemRow trailingSign`), of this row only.
    let reservedEnd: GlyphBox | undefined;
    for (const slot of row.querySelectorAll('[data-row-end-reserved]')) {
      if (slot.closest(ROW) !== row) continue;
      const r = slot.getBoundingClientRect();
      if (r.width > 0) reservedEnd = { left: r.left, width: r.width };
    }
    const g = row.closest('section, [role=dialog]');
    let group = groups.get(g);
    if (!group) {
      group = { label: nameOf(g), rows: [] };
      groups.set(g, group);
    }
    const label =
      (row.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 40) ||
      row.getAttribute('aria-label') ||
      row.querySelector('[aria-label]')?.getAttribute('aria-label') ||
      row.tagName.toLowerCase();
    group.rows.push(
      reservedEnd ? { label, right: box.right, glyphs, reservedEnd } : { label, right: box.right, glyphs },
    );
  }
  for (const action of scope.querySelectorAll('[data-section-action], [data-head-action]')) {
    const card = action.closest('section, [role=dialog]');
    const headRow = action.parentElement;
    if (!card || !headRow || !shown(headRow)) continue;
    const controls: HeadControl[] = [];
    for (const c of action.querySelectorAll('button, a, [role=button], [role=link]')) {
      if (!shown(c) || c.parentElement?.closest('button, a, [role=button], [role=link]')) continue;
      const box = c.getBoundingClientRect();
      if (box.width <= 0 || box.height <= 0) continue;
      let text = '';
      const walker = document.createTreeWalker(c, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode())
        if (!n.parentElement?.closest('.sr-only')) text += n.textContent ?? '';
      const glyphs: GlyphBox[] = [];
      for (const svg of c.querySelectorAll('svg')) {
        if (svg.parentElement?.closest('svg') || svg.closest('[data-slot=badge]') || !shown(svg)) continue;
        const r = svg.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) glyphs.push({ left: r.left, width: r.width });
      }
      controls.push({ text: text.trim(), right: box.right, glyphs });
    }
    let group = groups.get(card);
    if (!group) {
      group = { label: nameOf(card), rows: [] };
      groups.set(card, group);
    }
    group.head = { right: headRow.getBoundingClientRect().right, controls };
  }
  return [...groups.values()];
}

/** The findings of the end line check on the page or inside `within` (an open dialog). */
export async function rowEndViolations(page: Page, within?: string): Promise<string[]> {
  return misalignedRowEnds(await page.evaluate(collectRowEnds, [within ?? null] as const));
}
