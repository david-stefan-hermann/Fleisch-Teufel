import { describe, expect, it } from 'vitest';
import { headOverlaps, type HeadBox, type HeadParts } from '../e2e/tapTargets';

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
