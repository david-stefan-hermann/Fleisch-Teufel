import { describe, expect, it } from 'vitest';
import {
  buildShoppingList,
  formerGroups,
  holdBackTwins,
  knownEntries,
  suggestEntries,
  uuidv7,
  type ShoppingCheck,
  type ShoppingGroup,
  type ShoppingItem,
} from '../src/index.js';

const item = (id: string, text: string, over: Partial<ShoppingItem> = {}): ShoppingItem => ({
  ...{
    id,
    listId: 'L',
    groupId: null,
    text,
    autoNamed: null,
    position: 1,
    origin: null,
    deleted: false,
    updatedAt: 1,
  },
  ...over,
});
const check = (itemId: string, doneAt: number | null = 5): ShoppingCheck => ({
  ...{ id: `sc:${itemId}`, itemId, doneAt, hiddenAt: null, deleted: false, updatedAt: 1 },
});
const group = (id: string, over: Partial<ShoppingGroup> = {}): ShoppingGroup => ({
  ...{ id, listId: 'L', name: id, position: 1, deleted: false, updatedAt: 1 },
  ...over,
});

describe('the group a text had last', () => {
  const groups = [group('kühl'), group('weg', { deleted: true }), group('fremd', { listId: 'M' })];
  const of = (...items: ShoppingItem[]) => formerGroups('L', { groups, items }).get('milch');

  it('is that of the entry made last, also a deleted one, also none', () => {
    const cold = item('1', 'Milch', { groupId: 'kühl', deleted: true });
    expect(of(cold)).toBe('kühl');
    expect(of(item('2', ' MILCH '), cold)).toBeNull();
    // Deleting the older one later (all of them at once) changes nothing.
    expect(of({ ...cold, updatedAt: 99 }, item('2', 'Milch', { deleted: true, updatedAt: 98 }))).toBeNull();
    expect(of(item('0', 'Milch'), cold)).toBe('kühl');
  });

  it('an entry of a program with an id of its own decides only while there is no other', () => {
    const [older, younger] = [uuidv7(1_760_000_000_000), uuidv7(1_770_000_000_000)];
    const program = item(`ha-${'f'.repeat(32)}`, 'Milch', { deleted: true });
    expect(of(program, item(older, 'Milch', { groupId: 'kühl' }))).toBe('kühl');
    expect(of(item(older, 'Milch', { groupId: 'kühl' }), program)).toBe('kühl');
    expect(of(item(older, 'Milch', { groupId: 'kühl' }), program, item(younger, 'Milch'))).toBeNull();
    expect(of({ ...program, groupId: 'kühl' })).toBe('kühl');
  });

  it('counts only a living group of this list, and no other list', () => {
    const cold = item('1', 'Milch', { groupId: 'kühl' });
    expect(of(cold, item('2', 'Milch', { groupId: 'weg' }))).toBeNull();
    expect(of(item('1', 'Milch', { groupId: 'fremd' }))).toBeNull();
    expect(of(item('1', 'Milch', { listId: 'M', groupId: 'fremd' }))).toBeUndefined();
    expect(of(cold, item('2', 'Milch', { listId: 'M' }))).toBe('kühl');
  });
});

describe('lines that stand open on the list', () => {
  const items = [
    item('1', 'Brot'),
    item('2', 'Milch'),
    item('3', 'Eier'),
    item('4', 'Fotos', { autoNamed: true }),
  ];
  const view = buildShoppingList('L', {
    groups: [],
    items,
    checks: [check('3')],
    photos: [{ id: 'p', itemId: '4', photoId: 'x', position: 1, deleted: false, updatedAt: 1 }],
  });

  it('stay back until they are sent again; the others go', () => {
    expect(holdBackTwins(view, ' brot ')).toEqual({
      now: '',
      rest: 'brot',
      keys: ['brot'],
      twin: '1',
      first: true,
    });
    expect(holdBackTwins(view, 'Käse\nMilch\n\nBROT\nWurst')).toEqual({
      now: 'Käse\nWurst',
      rest: 'Milch\nBROT',
      keys: ['milch', 'brot'],
      twin: '2',
      first: false,
    });
    const all = { rest: '', keys: [], twin: null, first: false };
    expect(holdBackTwins(view, 'brot', new Set(['brot']))).toEqual({ now: 'brot', ...all });
  });

  it('a ticked one, one like it and "Fotos" made for a photo are no reason', () => {
    for (const now of ['Eier', 'Brot, dunkel', 'Fotos', ''])
      expect(holdBackTwins(view, now)).toMatchObject({ now, rest: '', twin: null });
  });
});

describe('suggestions', () => {
  const items = [
    item('1', 'Milch', { deleted: true }),
    item('2', 'milch', { deleted: true }),
    item('3', 'Mlich', { deleted: true }),
    item('4', 'Mandeln', { listId: 'M' }),
    item('5', 'Bio-Milchreis'),
    item('6', 'Fotos', { autoNamed: true }),
    item('7', 'Brot'),
  ];
  // Once ticked counts, also when the tick was taken back.
  const known = knownEntries({
    items,
    checks: [check('1'), check('2'), check('4', null), check('5'), check('6')],
  });
  const suggest = (line: string, taken: string[] = []) => suggestEntries(known, line, new Set(taken));

  it('hold what was ticked once, the frequent ones first, never a typing error that was not', () => {
    expect(known.map((k) => k.text)).toEqual(['milch', 'Bio-Milchreis', 'Mandeln']);
    expect(suggest('')).toEqual(['milch', 'Bio-Milchreis', 'Mandeln']);
  });

  it('begin with the line, then have a word that does; not what is there already', () => {
    expect(suggest('M')).toEqual(['milch', 'Mandeln', 'Bio-Milchreis']);
    expect(suggest(' mil')).toEqual(['milch', 'Bio-Milchreis']);
    expect(suggest('Milch')).toEqual(['Bio-Milchreis']);
    expect(suggest('ilch')).toEqual([]);
    expect(suggest('m', ['milch'])).toEqual(['Mandeln', 'Bio-Milchreis']);
    const many = Array.from({ length: 9 }, (_, i) => ({ key: `a${i}`, text: `A${i}` }));
    expect(suggestEntries(many, 'a', new Set())).toEqual(['A0', 'A1', 'A2']);
  });
});
