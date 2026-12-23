import { describe, expect, it } from 'vitest';
import {
  dropHead,
  dropRows,
  headShift,
  headTarget,
  intoKey,
  rowsAlong,
  rowTarget,
  sectionsAfter,
  shownKeys,
  type SortSection,
} from '@/components/sortOrder';

/** Rows a, b without a group, the group G (c, d), the closed group K (x, y) and the group M (e). */
const LIST: SortSection[] = [
  { head: null, rows: ['a', 'b'] },
  { head: 'G', rows: ['c', 'd'] },
  { head: 'K', rows: ['x', 'y'], closed: true },
  { head: 'M', rows: ['e'] },
];
const ORDER = ['a', 'b', 'G', 'c', 'd', 'K', 'M', 'e'];
const HEADS = new Set(['G', 'K', 'M']);
const CLOSED = new Set(['K']);
/** Every row 60 px high: `a` from 0, `K` from 300. */
const BOXES = ORDER.map((key, i) => ({ key, top: i * 60, bottom: (i + 1) * 60 }));

/** The list after a drop of `lead` with the finger at `y`. */
function drop(lead: string, y: number, moved = [lead]) {
  const over = rowTarget(BOXES, CLOSED, lead, moved, y)!;
  return sectionsAfter(LIST, dropRows(ORDER, lead, over, moved)).map((s) =>
    [s.head ?? '', ...s.rows].join(' ').trim(),
  );
}

describe('rows of a list with groups', () => {
  it('the keys on the screen leave out what a closed group hides', () => {
    expect(shownKeys(LIST)).toEqual(ORDER);
    expect(sectionsAfter(LIST, ORDER)).toEqual(LIST);
  });

  it.each([
    ['between rows', 'a', 90, ['b a', 'G c d', 'K x y', 'M e']],
    ['into a group from above', 'a', 200, ['b', 'G c a d', 'K x y', 'M e']],
    ['first into a group: onto its head from above', 'b', 150, ['a', 'G b c d', 'K x y', 'M e']],
    ['out of its group: onto its head from below', 'c', 150, ['a b c', 'G d', 'K x y', 'M e']],
    ['onto a closed group from above', 'a', 340, ['b', 'G c d', 'K x y a', 'M e']],
    ['onto a closed group from below', 'e', 340, ['a b', 'G c d', 'K x y e', 'M']],
    [
      'the upper edge of a closed head from above is the end of the group before',
      'a',
      305,
      ['b', 'G c d a', 'K x y', 'M e'],
    ],
    ['and from below too', 'e', 305, ['a b', 'G c d e', 'K x y', 'M']],
    [
      'onto the head behind a closed group from below goes into the closed one',
      'e',
      390,
      ['a b', 'G c d', 'K x y e', 'M'],
    ],
    ['above everything', 'c', -500, ['c a b', 'G d', 'K x y', 'M e']],
    ['below everything', 'a', 5000, ['b', 'G c d', 'K x y', 'M e a']],
  ])('%s', (_, lead, y, after) => {
    expect(drop(lead, y)).toEqual(after);
  });

  it('the last row leaves an empty section, the rows without a group vanish with theirs', () => {
    const one: SortSection[] = [
      { head: null, rows: ['a'] },
      { head: 'G', rows: ['c'] },
    ];
    expect(sectionsAfter(one, ['G', 'a', 'c'])[0]).toEqual({ head: null, rows: [] });
    expect(sectionsAfter(one.slice(1), ['G', 'c'])).toEqual(one.slice(1));
  });

  it('chosen rows gather where the lifted one goes, folded away ones too', () => {
    expect(rowsAlong(LIST, new Set(['a']), 'b')).toEqual(['b']);
    const moved = rowsAlong(LIST, new Set(['a', 'y', 'e']), 'e');
    expect(moved).toEqual(['a', 'y', 'e']);
    expect(drop('e', 200, moved)).toEqual(['b', 'G a y e c d', 'K x', 'M']);
    expect(drop('e', 340, moved)).toEqual(['b', 'G c d', 'K x a y e', 'M']);
  });
});

describe('a group moves with its rows', () => {
  it('changes places once the finger has passed the middle of another group', () => {
    // K (one head) and M (120 px) below G (180 px, 120 to 300).
    expect(headTarget(BOXES, HEADS, 'G', 200)).toBe('G');
    expect(headTarget(BOXES, HEADS, 'G', 325)).toBe('G');
    expect(headTarget(BOXES, HEADS, 'G', 335)).toBe('K');
    expect(headTarget(BOXES, HEADS, 'G', 430)).toBe('M');
    expect(headTarget(BOXES, HEADS, 'M', 220)).toBe('K');
    expect(headTarget(BOXES, HEADS, 'M', 200)).toBe('G');
    // Never above the rows without a group.
    expect(headTarget(BOXES, HEADS, 'M', -50)).toBe('G');
  });

  it('the order and the way every row goes agree', () => {
    for (const lead of HEADS)
      for (const over of HEADS) {
        const next = dropHead(ORDER, HEADS, lead, over);
        const tops = Object.fromEntries(next.map((key, i) => [key, i * 60]));
        ORDER.forEach((key, index) => {
          const shift = headShift(ORDER, HEADS, BOXES, {
            active: ORDER.indexOf(lead),
            over: ORDER.indexOf(over),
            index,
          });
          expect(index * 60 + shift, `${lead} onto ${over}: ${key}`).toBe(tops[key]);
        });
      }
    expect(dropHead(ORDER, HEADS, 'M', 'G')).toEqual(['a', 'b', 'M', 'e', 'G', 'c', 'd', 'K']);
  });

  it('a closed group is a target of its own', () => {
    expect(dropRows(ORDER, 'a', intoKey('K'), ['a'])).toEqual(['b', 'G', 'c', 'd', 'K', 'a', 'M', 'e']);
  });
});
