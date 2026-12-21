import { describe, expect, it } from 'vitest';
import { headClusters, headLines, headOverlaps, type HeadBox, type HeadParts } from '../e2e/tapTargets';

/**
 * The pure part of the card head check (`headOverlaps` in `e2e/tapTargets.ts`, plan
 * 2026-12-tagebuch-koepfe, point 1) on the boxes of a 390 px iPhone: the card from 17 to 373, the head
 * 52 px high.
 */

const CARD: HeadBox = { left: 17, top: 100, right: 373, bottom: 300 };
const at = (left: number, width: number, top = 110, height = 24): HeadBox => ({
  left,
  top,
  right: left + width,
  bottom: top + height,
});
/** Four 40 px icons 4 px apart, the last one ending 10 px before the card edge. */
const icons = (names = ['Schritte', 'Einfügen', 'Aktionen', 'Eintragen']) =>
  names.map((name, i) => ({ name: `"${name}"`, box: at(373 - 10 - 40 - (3 - i) * 44, 40, 108, 40) }));

describe('headOverlaps', () => {
  it('passes the fixed training head: title, kcal and four icons side by side', () => {
    const head: HeadParts = {
      label: 'Training',
      card: CARD,
      parts: [{ name: 'the title', box: at(33, 66) }, { name: 'the meta', box: at(119, 58) }, ...icons()],
    };
    expect(headOverlaps([head])).toEqual([]);
  });

  it('reports the broken training head of production: title under the kcal, the badge over the icons', () => {
    // The h2 got 0 px: "Training" drawn from 33 on; the meta (kcal plus badge, 184 px) pushed past
    // the column into the first icons.
    const head: HeadParts = {
      label: 'Training',
      card: CARD,
      parts: [{ name: 'the title', box: at(33, 66) }, { name: 'the meta', box: at(53, 184) }, ...icons()],
    };
    expect(headOverlaps([head])).toEqual([
      'card head "Training": the title lies on the meta',
      'card head "Training": the meta lies on "Schritte"',
      'card head "Training": the meta lies on "Einfügen"',
    ]);
  });

  it('reports a part that reaches out of its card', () => {
    const head: HeadParts = {
      label: 'Abendessen',
      card: CARD,
      parts: [
        { name: 'the title', box: at(33, 80) },
        { name: '"Eintragen"', box: at(340, 40, 108, 40) },
      ],
    };
    expect(headOverlaps([head])).toEqual(['card head "Abendessen": "Eintragen" reaches out of its card']);
  });

  it('lets parts touch: icons 4 px apart and a meta that ends where an icon starts', () => {
    const head: HeadParts = {
      label: 'Frühstück',
      card: CARD,
      parts: [{ name: 'the meta', box: at(100, 79) }, ...icons()],
    };
    expect(headOverlaps([head])).toEqual([]);
  });

  it('reports a word of a plain title broken over two lines', () => {
    const head: HeadParts = {
      label: 'Training',
      card: CARD,
      parts: [{ name: 'the title', box: at(33, 58, 110, 48) }, ...icons()],
      brokenWords: ['Training'],
    };
    expect(headOverlaps([head])).toEqual(['card head "Training": the title breaks inside "Training"']);
  });
});

describe('headLines', () => {
  it('passes a title on one line: a name, its kcal and a smaller subtitle share the line', () => {
    expect(
      headLines([
        { label: 'card title "Training 75 Min."', rects: [at(33, 66, 110, 24), at(103, 50, 114, 20)] },
      ]),
    ).toEqual([]);
  });

  it('reports a title whose words wrap to a second line', () => {
    expect(
      headLines([{ label: 'page title "Ergebnis prüfen"', rects: [at(56, 80, 10, 28), at(56, 60, 38, 28)] }]),
    ).toEqual(['page title "Ergebnis prüfen" wraps to a second line']);
  });

  it('reports a subtitle pushed under its title', () => {
    expect(
      headLines([{ label: 'card title "Fotos 3 Fotos"', rects: [at(33, 50, 110, 24), at(33, 48, 134, 20)] }]),
    ).toEqual(['card title "Fotos 3 Fotos" wraps to a second line']);
  });
});

describe('headClusters', () => {
  /** The areas of icons one 36 px pitch apart, 44 px high; the outer ends reach 4 px beyond the box. */
  const cells = (n: number, start = 200) =>
    Array.from({ length: n }, (_, i) => ({
      name: `"Icon ${i + 1}"`,
      icon: true,
      area: {
        left: start + i * 36 - (i === 0 ? 4 : 0),
        right: start + (i + 1) * 36 + (i === n - 1 ? 4 : 0),
        top: 100,
        bottom: 144,
      },
    }));

  it('passes icons one pitch wide whose areas touch', () => {
    expect(headClusters([{ label: 'Frühstück', pitch: 36, cells: cells(3) }])).toEqual([]);
  });

  it('passes a meal picker whose area ends where the menu begins', () => {
    const picker = { name: '"Mahlzeit: Frühstück"', icon: false, area: at(100, 96, 100, 44) };
    const menu = { name: '"Aktionen"', icon: true, area: { left: 196, right: 240, top: 100, bottom: 144 } };
    expect(headClusters([{ label: 'Suche', pitch: 36, cells: [picker, menu] }])).toEqual([]);
  });

  it('reports areas that overlap, a gap between them, and a target too small', () => {
    const [a, b] = cells(2);
    const overlapping = { ...b!, area: { ...b!.area, left: b!.area.left - 4 } };
    expect(headClusters([{ label: 'A', pitch: 36, cells: [a!, overlapping] }])).toEqual([
      'head "A": the areas of "Icon 1" and "Icon 2" overlap by 4 px',
    ]);
    const apart = { ...b!, area: { ...b!.area, left: b!.area.left + 4, right: b!.area.right + 4 } };
    expect(headClusters([{ label: 'B', pitch: 36, cells: [a!, apart] }])).toEqual([
      'head "B": "Icon 1" and "Icon 2" are 4 px apart',
    ]);
    const small = { name: '"Klein"', icon: true, area: { left: 0, right: 30, top: 100, bottom: 140 } };
    expect(headClusters([{ label: 'C', pitch: 36, cells: [small] }])).toEqual([
      'head "C": "Klein" is 40 px high to hit',
      'head "C": "Klein" is 30 px wide to hit, less than the pitch',
    ]);
  });
});
