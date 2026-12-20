import { describe, expect, it } from 'vitest';
import {
  headActionRow,
  innerSignX,
  misalignedRowEnds,
  rowEndX,
  type HeadAction,
  type HeadControl,
  type RowEndRow,
} from '../e2e/rowEnds';

/**
 * The pure part of the end line check (`e2e/rowEnds.ts`) on given boxes: a card 390 px wide, rows
 * from 0 to 390. The line of the design system lies at 360 (30 px before the edge).
 */

const RIGHT = 390;
/** A 44 px icon button ending 8 px before the edge with a 20 px glyph: centre 360. */
const trashRow = (label: string): RowEndRow => ({ label, right: RIGHT, glyphs: [{ left: 350, width: 20 }] });
/** A 16 px arrow in the 28 px `RowEnd` on the 16 px padding: centre 360. */
const arrowRow = (label: string, centre = 360): RowEndRow => ({
  label,
  right: RIGHT,
  glyphs: [{ left: centre - 8, width: 16 }],
});

describe('rowEndX', () => {
  it('takes the rightmost glyph in the end zone', () => {
    const row: RowEndRow = {
      label: 'Gruppe',
      right: RIGHT,
      // A leading icon, a chevron inside the text, the trash at the end.
      glyphs: [
        { left: 16, width: 20 },
        { left: 120, width: 14 },
        { left: 350, width: 20 },
      ],
    };
    expect(rowEndX(row)).toBe(360);
  });

  it('has no end sign when the row ends with a value or a word', () => {
    expect(rowEndX({ label: 'Apfel', right: RIGHT, glyphs: [{ left: 16, width: 20 }] })).toBeNull();
    expect(rowEndX({ label: 'leer', right: RIGHT, glyphs: [] })).toBeNull();
  });

  it('ignores glyphs without width', () => {
    expect(rowEndX({ label: 'x', right: RIGHT, glyphs: [{ left: 360, width: 0 }] })).toBeNull();
  });
});

describe('misalignedRowEnds', () => {
  it('passes rows whose end signs share one line within 1 px', () => {
    const rows = [trashRow('Snack'), arrowRow('Frühstück'), arrowRow('Mittag', 360.8)];
    expect(misalignedRowEnds([{ label: 'Mahlzeiten-Namen', rows }])).toEqual([]);
  });

  it("reports the pencil that sat 4 px right of the trash rows (the owner's finding)", () => {
    const rows = [
      { label: 'Frühstück', right: RIGHT, glyphs: [{ left: 354, width: 20 }] },
      trashRow('Brotzeit'),
      trashRow('Vesper'),
    ];
    expect(misalignedRowEnds([{ label: 'Mahlzeiten-Namen', rows }])).toEqual([
      'row end off the line in "Mahlzeiten-Namen": "Frühstück" +4 px from "Brotzeit"',
    ]);
  });

  it('reports a footer arrow off the line of the rows above', () => {
    const rows = [trashRow('A'), trashRow('B'), arrowRow('Alle anzeigen', 366)];
    expect(misalignedRowEnds([{ label: 'Karte', rows }])).toEqual([
      'row end off the line in "Karte": "Alle anzeigen" +6 px from "A"',
    ]);
  });

  it('compares only within a group and needs two end signs', () => {
    expect(
      misalignedRowEnds([
        { label: 'eins', rows: [arrowRow('a', 366)] },
        { label: 'zwei', rows: [trashRow('b'), { label: 'Wert', right: RIGHT, glyphs: [] }] },
      ]),
    ).toEqual([]);
  });

  it('takes the line most rows share; on a tie the rightmost', () => {
    expect(misalignedRowEnds([{ label: 'k', rows: [arrowRow('a', 366), trashRow('b')] }])).toEqual([
      'row end off the line in "k": "b" -6 px from "a"',
    ]);
  });

  it('measures a row narrower than the card by its own right edge for the end zone', () => {
    // A `DisclosureRow` inside the card's 16 px padding: its arrow still centres at 360.
    const disclosure: RowEndRow = {
      label: 'Weitere Nährstoffe',
      right: 374,
      glyphs: [{ left: 352, width: 16 }],
    };
    expect(misalignedRowEnds([{ label: 'k', rows: [trashRow('a'), disclosure] }])).toEqual([]);
  });
});

/** A 40 px icon button of a card head ending `end` px before the edge, a 20 px glyph in its middle. */
const iconButton = (end: number): HeadControl => ({
  text: '',
  right: RIGHT - end,
  glyphs: [{ left: RIGHT - end - 30, width: 20 }],
});
const head = (...controls: HeadControl[]): HeadAction => ({ right: RIGHT, controls });

describe('card head action on the end line', () => {
  it('reports the 40 px head button that ended 8 px before the edge (glyph centre 28 px, -2 off the rows)', () => {
    // The paste button 46 px further in, then the "+" as the last control.
    const group = {
      label: 'Frühstück',
      rows: [arrowRow('Apfel'), trashRow('Brot')],
      head: head(iconButton(54), iconButton(8)),
    };
    expect(misalignedRowEnds([group])).toEqual([
      'row end off the line in "Frühstück": "Frühstück (Kopf)" +2 px from "Apfel"',
    ]);
  });

  it('passes a head button ending 10 px before the edge (centre 30 px, the fix in Section)', () => {
    const group = {
      label: 'Frühstück',
      rows: [arrowRow('Apfel')],
      head: head(iconButton(56), iconButton(10)),
    };
    expect(misalignedRowEnds([group])).toEqual([]);
  });

  it('takes only the last control: an icon button further in does not count', () => {
    expect(headActionRow('k', head(iconButton(10), iconButton(56)))?.glyphs).toEqual([
      { left: 350, width: 20 },
    ]);
  });

  it('exempts a text action (a control with words), also when an icon button stands before it', () => {
    const word: HeadControl = { text: 'Alle löschen', right: RIGHT, glyphs: [] };
    expect(headActionRow('Fotos', head(iconButton(110), word))).toBeNull();
    // A button with icon and word ("Fotos hochladen") is a text action too.
    const withIcon: HeadControl = {
      text: 'Hochladen',
      right: RIGHT - 10,
      glyphs: [{ left: 300, width: 16 }],
    };
    expect(headActionRow('Fotos', head(withIcon))).toBeNull();
    const group = { label: 'Fotos', rows: [trashRow('a'), trashRow('b')], head: head(iconButton(110), word) };
    expect(misalignedRowEnds([group])).toEqual([]);
  });

  it('has no end sign for a head without a control (a badge) or a control without a glyph', () => {
    expect(headActionRow('k', head())).toBeNull();
    expect(headActionRow('k', head({ text: '', right: RIGHT - 10, glyphs: [] }))).toBeNull();
  });

  it('needs a second end sign in the card, like the rows', () => {
    expect(misalignedRowEnds([{ label: 'Woche', rows: [], head: head(iconButton(8)) }])).toEqual([]);
  });
});

/**
 * The two heads put on the line on 2026-12-19, with the offsets measured in the gallery (390 px card,
 * distances from the inner edge of the card's or dialog's border).
 */
describe('IngredientCard and DialogHeader action on the end line', () => {
  /** A 44 px trash of the card head ending `end` px before the edge: 20 px glyph in its middle. */
  const trash = (end: number): HeadControl => ({
    text: '',
    right: RIGHT - end,
    glyphs: [{ left: RIGHT - end - 32, width: 20 }],
  });
  // The head row of an `IngredientCard` stands in the card's 16 px padding, like its "Nährwerte" row.
  const nutrients: RowEndRow = { label: 'Nährwerte', right: RIGHT - 16, glyphs: [{ left: 352, width: 16 }] };

  it('reports the IngredientCard trash that ended 16 px before the edge (glyph centre 38 px, -8 off)', () => {
    const group = { label: 'Apfel', rows: [nutrients], head: { right: RIGHT - 16, controls: [trash(16)] } };
    expect(misalignedRowEnds([group])).toEqual([
      'row end off the line in "Apfel": "Apfel (Kopf)" -8 px from "Nährwerte"',
    ]);
  });

  it('passes the IngredientCard trash ending 8 px before the edge (centre 30 px, `-mr-2`)', () => {
    const group = { label: 'Apfel', rows: [nutrients], head: { right: RIGHT - 8, controls: [trash(8)] } };
    expect(misalignedRowEnds([group])).toEqual([]);
  });

  // A `ChoiceList` in a `DialogBody` (`-mx-4`) ends 8 px inside the border; its check centres 30 px
  // before its own edge, 38 px inside the dialog's border. The dialog's head row ends on the 24 px padding.
  const choice = (label: string): RowEndRow => ({
    label,
    right: RIGHT - 8,
    glyphs: [{ left: RIGHT - 38 - 8, width: 16 }],
  });

  it('reports the 40 px DialogHeader action that ended 14 px inside the border (centre 34 px, +4 off)', () => {
    const group = {
      label: 'Meal speichern',
      rows: [choice('Als neues Meal speichern'), choice('„Müsli“ aktualisieren')],
      head: { right: RIGHT - 24, controls: [iconButton(14)] },
    };
    expect(misalignedRowEnds([group])).toEqual([
      'row end off the line in "Meal speichern": "Meal speichern (Kopf)" +4 px from "Als neues Meal speichern"',
    ]);
  });

  it('passes the DialogHeader action ending 18 px inside the border (centre 38 px, `-mr-1.5`)', () => {
    const group = {
      label: 'Meal speichern',
      rows: [choice('Als neues Meal speichern')],
      head: { right: RIGHT - 24, controls: [iconButton(18)] },
    };
    expect(misalignedRowEnds([group])).toEqual([]);
  });
});

/**
 * A list with two columns at the end (`EditableNameList`): deletable rows end with the pencil (the
 * `openIcon` in `RowEnd`, centre 74 px before the edge) and the trash (centre 30 px); a standard row
 * reserves the trash's 44 px place (`data-row-end-reserved`, 52 to 8 px before the edge) for the lock,
 * a passive 20 px sign centred in it.
 */
describe('two columns: a reserved end place with a passive sign', () => {
  const pencil = (centre = RIGHT - 74) => ({ left: centre - 10, width: 20 });
  const both = (label: string, pencilAt?: number): RowEndRow => ({
    label,
    right: RIGHT,
    glyphs: [pencil(pencilAt), { left: 350, width: 20 }],
  });
  /** A standard row: the pencil, then the lock centred at `lockAt` (null: the place holds no sign). */
  const reserved = (
    label: string,
    pencilAt?: number,
    slotEnd = 8,
    lockAt: number | null = RIGHT - slotEnd - 22,
  ): RowEndRow => ({
    label,
    right: RIGHT,
    glyphs: lockAt === null ? [pencil(pencilAt)] : [pencil(pencilAt), { left: lockAt - 10, width: 20 }],
    reservedEnd: { left: RIGHT - slotEnd - 44, width: 44 },
  });

  it('takes the sign in the reserved place as the end sign and the pencil as the sign before it', () => {
    expect(rowEndX(reserved('Frühstück'))).toBe(360);
    expect(innerSignX(reserved('Frühstück'))).toBe(316);
    // A place without a sign stands for it with its own centre.
    expect(rowEndX(reserved('Frühstück', undefined, 8, null))).toBe(360);
    expect(innerSignX(reserved('Frühstück', undefined, 8, null))).toBe(316);
    expect(innerSignX(both('Kuchen'))).toBe(316);
    // A row with a sign only at its end has none before it; a leading icon far left is no column.
    expect(innerSignX(trashRow('a'))).toBeNull();
    expect(
      innerSignX({
        label: 'b',
        right: RIGHT,
        glyphs: [
          { left: 16, width: 20 },
          { left: 350, width: 20 },
        ],
      }),
    ).toBeNull();
  });

  it('passes standard and own rows whose pencils and trashes each share a line', () => {
    const rows = [reserved('Frühstück'), reserved('Mittagessen', 316.6), both('Kuchen'), both('Kino')];
    expect(misalignedRowEnds([{ label: 'Mahlzeiten-Namen', rows }])).toEqual([]);
    // Only standard rows (no own name yet): the pencils still stand one column in.
    expect(misalignedRowEnds([{ label: 'k', rows: [reserved('a'), reserved('b')] }])).toEqual([]);
  });

  it('reports a standard row whose pencil is off the column of the other pencils', () => {
    const rows = [reserved('Frühstück', 320), both('Kuchen'), both('Kino')];
    expect(misalignedRowEnds([{ label: 'Mahlzeiten-Namen', rows }])).toEqual([
      'sign before the end off its column in "Mahlzeiten-Namen": "Frühstück" +4 px from "Kuchen"',
    ]);
  });

  it('reports an own row whose pencil is off the column of the standard rows', () => {
    const rows = [reserved('Frühstück'), reserved('Mittagessen'), both('Kuchen', 313)];
    expect(misalignedRowEnds([{ label: 'k', rows }])).toEqual([
      'sign before the end off its column in "k": "Kuchen" -3 px from "Frühstück"',
    ]);
  });

  it('reports a reserved place that does not end where the trash buttons end', () => {
    const rows = [reserved('Frühstück', undefined, 4), both('Kuchen'), both('Kino')];
    expect(misalignedRowEnds([{ label: 'k', rows }])).toEqual([
      'row end off the line in "k": "Frühstück" +4 px from "Kuchen"',
    ]);
  });

  it('reports a lock off the end line, also inside a place that sits right', () => {
    // The place ends 8 px before the edge, the lock in it 3 px right of its centre.
    const rows = [reserved('Frühstück', undefined, 8, 363), both('Kuchen'), both('Kino')];
    expect(misalignedRowEnds([{ label: 'k', rows }])).toEqual([
      'row end off the line in "k": "Frühstück" +3 px from "Kuchen"',
      'glyph off the centre of the reserved end place in "k": "Frühstück" +3 px',
    ]);
  });

  it('reports a pencil slid into the reserved place and a place without a sign before it', () => {
    // The pencil on the end line inside the place (and no lock): it is no sign before the end.
    const onLine: RowEndRow = { ...reserved('Frühstück', undefined, 8, null), glyphs: [pencil(360)] };
    // A pencil half inside the place, off its centre.
    const half: RowEndRow = { ...reserved('Abend', undefined, 8, null), glyphs: [pencil(340)] };
    const bare: RowEndRow = { ...reserved('Snacks'), glyphs: [] };
    expect(misalignedRowEnds([{ label: 'k', rows: [onLine, half, bare, both('Kuchen')] }])).toEqual([
      'row end off the line in "k": "Abend" -20 px from "Frühstück"',
      'reserved end place without a sign before it in "k": "Frühstück"',
      'glyph off the centre of the reserved end place in "k": "Abend" -20 px',
      'reserved end place without a sign before it in "k": "Abend"',
      'reserved end place without a sign before it in "k": "Snacks"',
    ]);
  });

  it('leaves the sign before the end free in a group without a reserved place', () => {
    // Pencils at different places beside trashes on one line: only the end line counts there.
    const rows = [both('a'), both('b', 300)];
    expect(misalignedRowEnds([{ label: 'k', rows }])).toEqual([]);
  });
});
