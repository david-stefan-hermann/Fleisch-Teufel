import { describe, expect, it } from 'vitest';
import {
  allEntries,
  placedEntries,
  applySort,
  buildShoppingList,
  byPosition,
  countShoppingLists,
  emptiedGroup,
  MAX_SHOPPING_TEXT,
  nextPosition,
  normalizeSort,
  oneLine,
  placeBehind,
  placeInOrder,
  placeRows,
  positionsBetween,
  requiredId,
  shoppingCheckId,
  shoppingCheckSchema,
  shoppingGroupKey,
  shoppingItemSchema,
  splitEntries,
  SYNC_TABLES,
  type ShoppingCheck,
  type ShoppingGroup,
  type ShoppingItem,
  type ShoppingPhoto,
  type ShoppingRecords,
} from '../src/index.js';

const base = { updatedAt: 1, deleted: false };
const item = (
  id: string,
  position: number,
  groupId: string | null = null,
  over: Partial<ShoppingItem> = {},
) => ({ ...base, id, listId: 'L', groupId, text: id, autoNamed: null, position, ...over }) as ShoppingItem;
const group = (id: string, position: number, over: Partial<ShoppingGroup> = {}) =>
  ({ ...base, id, listId: 'L', name: id, position, ...over }) as ShoppingGroup;
const tick = (itemId: string, doneAt: number | null, hiddenAt: number | null = null) =>
  ({ ...base, id: shoppingCheckId(itemId), itemId, doneAt, hiddenAt }) as ShoppingCheck;
const photo = (id: string, itemId: string, position = 1, over: Partial<ShoppingPhoto> = {}) =>
  ({ ...base, id, itemId, photoId: `pic-${id}`, position, ...over }) as ShoppingPhoto;
const records = (over: Partial<ShoppingRecords>): ShoppingRecords => ({
  groups: [],
  items: [],
  checks: [],
  photos: [],
  ...over,
});
const ids = (entries: { item: ShoppingItem }[]) => entries.map((e) => e.item.id);

describe('shopping schemas', () => {
  it('gives the tick the fixed id of its entry, which always fits', () => {
    expect(requiredId('shoppingChecks', { itemId: 'abc' })).toBe('sc:abc');
    expect(requiredId('shoppingItems', { id: 'abc' })).toBeNull();
    const longest = item('x'.repeat(60), 1);
    expect(shoppingItemSchema.safeParse(longest).success).toBe(true);
    expect(shoppingCheckSchema.safeParse(tick(longest.id, 1)).success).toBe(true);
    expect(shoppingItemSchema.safeParse(item('x'.repeat(61), 1)).success).toBe(false);
  });

  it('syncs parents before what points to them (order of a backup restore)', () => {
    expect(SYNC_TABLES.slice(-5)).toEqual([
      'shoppingLists',
      'shoppingGroups',
      'shoppingItems',
      'shoppingChecks',
      'shoppingPhotos',
    ]);
  });
});

describe('buildShoppingList', () => {
  it('keeps ticked entries in their place and orders those put away last ticked first', () => {
    const view = buildShoppingList(
      'L',
      records({
        groups: [group('B', 2), group('A', 1), group('empty', 3), group('gone', 0, { deleted: true })],
        items: [
          item('b1', 1, 'B'),
          item('a2', 2, 'A'),
          item('a1', 1, 'A'),
          item('free', 5),
          item('orphan', 6, 'gone'),
          item('deleted', 1, null, { deleted: true }),
          item('elsewhere', 1, null, { listId: 'M' }),
          item('d1', 1, 'empty'),
          item('d2', 2, 'A'),
          item('back', 7),
        ],
        checks: [
          tick('a1', 50),
          // Left from an earlier tick by an app that does not know the field: ticked anew it stands in its place.
          tick('b1', 400, 300),
          tick('d1', 100, 300),
          tick('d2', 200, 200),
          tick('back', null, 300),
        ],
      }),
    );
    expect(ids(view.ungrouped)).toEqual(['free', 'orphan', 'back']);
    expect(view.groups.map((g) => [g.group.id, ids(g.entries)])).toEqual([
      ['A', ['a1', 'a2']],
      ['B', ['b1']],
    ]);
    expect(ids(view.hidden)).toEqual(['d2', 'd1']);
    expect(ids(allEntries(view).filter((e) => e.doneAt !== null))).toEqual(['a1', 'b1', 'd2', 'd1']);
    expect(view.allGroups.map((g) => g.id)).toEqual(['A', 'B', 'empty']);
    expect(ids(placedEntries(view))).toEqual(['free', 'orphan', 'back', 'a1', 'a2', 'b1']);
  });

  it('orders equal positions by id, the same on every device', () => {
    const items = [item('b', 1), item('c', 1), item('a', 1)];
    expect(ids(buildShoppingList('L', records({ items })).ungrouped)).toEqual(['a', 'b', 'c']);
    expect(
      [...items]
        .reverse()
        .sort(byPosition)
        .map((i) => i.id),
    ).toEqual(['a', 'b', 'c']);
  });

  it('hides an entry made for photos while it has none, and leaves it out of the counts', () => {
    const auto = item('p', 1, null, { text: 'Fotos', autoNamed: true });
    const live = records({ items: [auto], photos: [photo('2', 'p', 2), photo('1', 'p', 1)] });
    expect(buildShoppingList('L', live).ungrouped[0]!.photos.map((p) => p.id)).toEqual(['1', '2']);
    expect(countShoppingLists(live).get('L')).toEqual({ open: 1, done: 0 });
    const gone = { ...live, photos: live.photos.map((p) => ({ ...p, deleted: true })) };
    expect(allEntries(buildShoppingList('L', gone))).toEqual([]);
    expect(countShoppingLists(gone).has('L')).toBe(false);
    // Renamed it is an ordinary entry and stays without photos.
    expect(
      allEntries(buildShoppingList('L', { ...gone, items: [{ ...auto, autoNamed: null }] })),
    ).toHaveLength(1);
  });
});

describe('emptiedGroup', () => {
  it('finds a group nothing stands in by its name, the same one on every device', () => {
    const view = buildShoppingList(
      'L',
      records({
        groups: [
          group('g3', 3, { name: 'Obst' }),
          group('g1', 1, { name: 'Obst' }),
          group('g2', 2, { name: 'obst' }),
          group('g4', 4, { name: 'Kühlregal' }),
          group('g5', 5, { name: 'Brot', deleted: true }),
        ],
        items: [item('a', 1, 'g4'), item('b', 2, 'g3')],
        checks: [tick('b', 5, 5)],
      }),
    );
    // Of several, the one with entries under "Erledigt".
    expect(emptiedGroup(view, ' OBST')?.id).toBe('g3');
    expect(emptiedGroup({ ...view, hidden: [] }, 'Obst')?.id).toBe('g1');
    // In sight, deleted, unknown.
    for (const name of ['Kühlregal', 'Brot', 'Käse']) expect(emptiedGroup(view, name)).toBeNull();
  });
});

describe('splitEntries', () => {
  it('makes one entry per line and drops blank ones, the text stays as written', () => {
    expect(splitEntries('Milch\r\n\n  2x Eier (Bio),  groß \n- Brot\u2028Öl')).toEqual([
      'Milch',
      '2x Eier (Bio),  groß',
      '- Brot',
      'Öl',
    ]);
    expect(splitEntries(' \n \n')).toEqual([]);
  });

  it('loses nothing of a line longer than an entry, and never cuts an emoji in half', () => {
    const line = Array.from({ length: 150 }, (_, i) => `Wort${i}`).join(' ');
    const parts = splitEntries(line);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.every((p) => p.length <= MAX_SHOPPING_TEXT)).toBe(true);
    expect(parts.join(' ')).toBe(line);
    const emoji = `a${'🥚'.repeat(400)}`;
    const cut = splitEntries(emoji);
    expect(cut.join('')).toBe(emoji);
    expect(cut.every((p) => p.length <= MAX_SHOPPING_TEXT)).toBe(true);
    // Throws for a lone surrogate.
    for (const p of cut) expect(() => encodeURIComponent(p)).not.toThrow();
  });

  it('joins the lines of one entry with spaces', () => {
    expect(oneLine(' Milch \n\n 3,5 % ')).toBe('Milch 3,5 %');
    expect(oneLine('\n ')).toBe('');
  });
});

describe('positions', () => {
  it('takes a number between the neighbours, or a step past the end', () => {
    expect(nextPosition([])).toBe(1024);
    expect(nextPosition([{ position: 5 }, { position: 3 }])).toBe(1029);
    expect(positionsBetween(1, 2, 1)).toEqual([1.5]);
    expect(positionsBetween(null, 1024, 1)).toEqual([0]);
    expect(positionsBetween(1024, null, 1)).toEqual([2048]);
    expect(positionsBetween(1, 1, 1)).toBeNull();
    expect(positionsBetween(1, 1 + 1e-7, 1)).toBeNull();
  });

  it('survives 200 insertions at the same place, numbering the section again when the gap is used up', () => {
    let rows = ['first', 'last', ...Array.from({ length: 200 }, (_, i) => `n${i}`)].map((id, i) => ({
      id,
      position: (i + 1) * 1024,
    }));
    let renumbered = 0;
    for (let i = 0; i < 200; i++) {
      // Always right behind the first row.
      const order = rows.map((r) => r.id).filter((id) => id !== `n${i}`);
      order.splice(1, 0, `n${i}`);
      const changes = placeInOrder(rows, order, [`n${i}`]);
      if (changes.length > 1) renumbered++;
      const by = new Map(changes.map((c) => [c.id, c.position]));
      rows = rows.map((r) => ({ ...r, position: by.get(r.id) ?? r.position })).sort(byPosition);
      expect(rows.map((r) => r.id)).toEqual(order);
    }
    expect(renumbered).toBeGreaterThan(0);
    expect(renumbered).toBeLessThan(20);
  });

  it('writes only the moved rows, nothing when the order stays, and keeps a row it was not told about', () => {
    const rows = ['a', 'b', 'c', 'late'].map((id, i) => ({ id, position: i + 1 }));
    expect(placeInOrder(rows, ['a', 'b', 'c'], ['b'])).toEqual([]);
    const [change, ...rest] = placeInOrder(rows, ['c', 'a', 'b'], ['c']);
    expect(rest).toEqual([]);
    expect(change!.id).toBe('c');
    expect(change!.position).toBeLessThan(1);
    expect(placeInOrder(rows, ['x', 'a', 'b', 'c'], ['x'])).toEqual([]);
  });
});

describe('placeBehind', () => {
  const list = {
    groups: [group('g', 1)],
    items: [item('a', 1024), item('b', 2048), item('c', 1024, 'g'), item('d', 1024 + 1e-7, 'g')],
  };
  it('puts new entries between the entry and the next one of its group', () => {
    expect(placeBehind(list, 'L', 'a', ['x', 'y'])).toEqual([
      { id: 'x', groupId: null, position: 1024 + 1024 / 3 },
      { id: 'y', groupId: null, position: 1024 + 2048 / 3 },
    ]);
    expect(placeBehind(list, 'L', 'b', ['x'])).toEqual([{ id: 'x', groupId: null, position: 3072 }]);
  });
  it('without room the group is numbered again', () => {
    const placed = placeBehind(list, 'L', 'c', ['x']);
    expect(placed).toEqual([
      { id: 'x', groupId: 'g', position: 2048 },
      { id: 'd', groupId: 'g', position: 3072 },
    ]);
  });
  it('an entry of a deleted group stands without one, so do its new neighbours', () => {
    const gone = { groups: [group('g', 1, { deleted: true })], items: list.items };
    expect(placeBehind(gone, 'L', 'c', ['x']).find((p) => p.id === 'x')?.groupId).toBeNull();
    expect(placeBehind(list, 'L', 'missing', ['x'])).toEqual([]);
  });
});

describe('placeRows', () => {
  const G = shoppingGroupKey;
  const list = records({
    groups: [group('A', 1), group('B', 2)],
    items: [
      item('f1', 1),
      item('f2', 2),
      item('a1', 1, 'A'),
      item('aDone', 1.5, 'A'),
      item('a2', 2, 'A'),
      item('b1', 1, 'B'),
      item('b2', 2, 'B'),
    ],
    checks: [tick('aDone', 5, 5)],
  });
  /** What the list shows after the drop, as keys. */
  const after = (order: string[], moved: string[], from = list) => {
    const placed = placeRows(from, 'L', order, moved);
    const items = new Map(placed.items.map((i) => [i.id, i]));
    const groups = new Map(placed.groups.map((g) => [g.id, g]));
    const view = buildShoppingList('L', {
      ...from,
      items: from.items.map((i) => ({ ...i, ...items.get(i.id) })),
      groups: from.groups.map((g) => ({ ...g, ...groups.get(g.id) })),
    });
    const keys = [...ids(view.ungrouped), ...view.groups.flatMap((g) => [G(g.group.id), ...ids(g.entries)])];
    return { placed, keys };
  };

  it('takes the group of the head before it, and none above the first head', () => {
    const toB = ['f2', G('A'), 'a1', 'a2', G('B'), 'b1', 'f1', 'b2'];
    const r = after(toB, ['f1']);
    expect(r.keys).toEqual(toB);
    expect(r.placed.items).toEqual([{ id: 'f1', groupId: 'B', position: 1.5 }]);
    const out = ['f1', 'a2', 'f2', G('A'), 'a1', G('B'), 'b1', 'b2'];
    expect(after(out, ['a2']).keys).toEqual(out);
    expect(after(out, ['a2']).placed.items[0]!.groupId).toBeNull();
  });

  it('puts an entry first behind an open head and last into a collapsed group', () => {
    const open = [G('A'), 'f1', 'a1', 'a2', G('B'), 'b1', 'b2'];
    expect(after(['f2', ...open], ['f1']).keys).toEqual(['f2', ...open]);
    // A is collapsed: only its head is shown.
    expect(after(['f2', G('A'), 'f1', G('B'), 'b1', 'b2'], ['f1']).keys).toEqual([
      'f2',
      G('A'),
      'a1',
      'a2',
      'f1',
      G('B'),
      'b1',
      'b2',
    ]);
  });

  it('moves several rows at once in their order and a head with its entries', () => {
    const several = [G('A'), 'a1', 'f1', 'b2', 'a2', G('B'), 'b1', 'f2'];
    expect(after(several, ['f1', 'b2', 'f2']).keys).toEqual(several);
    const heads = after(['f1', 'f2', G('B'), 'b1', 'b2', G('A'), 'a1', 'a2'], [G('B')]);
    expect(heads.keys).toEqual(['f1', 'f2', G('B'), 'b1', 'b2', G('A'), 'a1', 'a2']);
    expect(heads.placed.items).toEqual([]);
    expect(heads.placed.groups.map((g) => g.id)).toEqual(['B']);
  });

  it('writes nothing when the row is dropped where it was, or is gone', () => {
    const same = ['f1', 'f2', G('A'), 'a1', 'a2', G('B'), 'b1', 'b2'];
    expect(placeRows(list, 'L', same, ['a1'])).toEqual({ items: [], groups: [] });
    expect(placeRows(list, 'L', ['gone', ...same], ['gone'])).toEqual({ items: [], groups: [] });
  });

  it('numbers a section without room again, those put away included, other sections stay', () => {
    const tight = {
      ...list,
      items: list.items.map((i) => (i.id === 'aDone' ? { ...i, position: 1 + 1e-7 } : i)),
    };
    const order = ['f2', G('A'), 'a1', 'f1', 'a2', G('B'), 'b1', 'b2'];
    const r = after(order, ['f1'], tight);
    expect(r.keys).toEqual(order);
    expect(r.placed.items.map((i) => [i.id, i.groupId])).toEqual([
      ['a1', 'A'],
      ['f1', 'A'],
      ['aDone', 'A'],
      ['a2', 'A'],
    ]);
  });
});

describe('sorting with the AI', () => {
  const list = records({
    groups: [group('A', 1, { name: 'Obst' }), group('gone', 2, { deleted: true })],
    items: [
      item('e1', 1),
      item('e2', 2),
      item('e3', 3),
      item('a1', 1, 'A'),
      item('ticked', 4),
      item('photos', 5, null, { autoNamed: true, text: 'Fotos' }),
    ],
    checks: [tick('ticked', 9, 9)],
    photos: [photo('1', 'photos')],
  });
  const sent = new Map(['e1', 'e2', 'e3', 'a1', 'ticked'].map((id) => [id, 1]));
  const g = (existing: string | null, newName: string | null, ...items: string[]) => ({
    existing,
    newName,
    items,
  });
  const run = (answer: ReturnType<typeof g>[], from = list, at = sent) => {
    let n = 0;
    return applySort('L', from, answer, at, () => `new${++n}`);
  };
  const shown = (from: ShoppingRecords, c: ReturnType<typeof run>) => {
    const by = new Map(c.items.map((i) => [i.id, i]));
    const view = buildShoppingList('L', {
      ...from,
      groups: [...from.groups, ...c.newGroups.map((x) => group(x.id, x.position, { name: x.name }))],
      items: from.items.map((i) => ({ ...i, ...by.get(i.id) })),
    });
    return [ids(view.ungrouped), ...view.groups.map((x) => [x.group.name, ...ids(x.entries)])];
  };

  it('puts entries into existing and new groups in the order of the answer', () => {
    const c = run([g(null, 'Kühlregal', 'e3', 'e1'), g('A', null, 'e2', 'a1')]);
    expect(shown(list, c)).toEqual([['photos'], ['Obst', 'e2', 'a1'], ['Kühlregal', 'e3', 'e1']]);
    expect(c.sorted).toBe(4);
  });

  it('ignores unknown ids, takes the first of duplicates and leaves missing ones where they are', () => {
    const c = run([
      g('nope', null, 'e1'),
      g('gone', null, 'e1'),
      g('A', 'Anders', 'e2', 'x9', 'ticked', 'photos'),
      g(null, 'Rest', 'e2', 'e2'),
      g(null, '  ', 'e1'),
      g(null, null, 'e1'),
    ]);
    expect(shown(list, c)).toEqual([
      ['e1', 'e3', 'photos'],
      ['Obst', 'a1', 'e2'],
    ]);
    expect(c.newGroups).toEqual([]);
    expect(c.sorted).toBe(1);
  });

  it('merges groups of the same name, also with an existing one, and shortens long names', () => {
    expect(
      normalizeSort(
        [g(null, 'obst ', 'e1'), g(null, 'Brot', 'e2'), g('A', null, 'a1'), g(null, 'BROT', 'e3')],
        ['e1', 'e2', 'e3', 'a1'],
        list.groups.slice(0, 1),
      ),
    ).toEqual([g('A', null, 'e1', 'a1'), g(null, 'Brot', 'e2', 'e3')]);
    const [long] = normalizeSort([g(null, 'x'.repeat(59) + '🥚', 'e1')], ['e1'], []);
    expect(long!.newName).toBe('x'.repeat(59));
  });

  it('leaves out what was changed, put away or deleted since it was sent, a ticked one has its place', () => {
    const now = {
      ...list,
      items: list.items.map((i) =>
        i.id === 'e1' ? { ...i, updatedAt: 2 } : i.id === 'e2' ? { ...i, deleted: true } : i,
      ),
      checks: [...list.checks, tick('e3', 10, 10), tick('a1', 11)],
    };
    const c = run([g(null, 'Neu', 'e1', 'e2', 'e3', 'a1')], now);
    expect(c.items.map((i) => i.id)).toEqual(['a1']);
  });

  it('writes nothing for a group that is already right', () => {
    const c = run([g('A', null, 'a1')]);
    expect(c).toEqual({ newGroups: [], items: [], sorted: 1 });
  });
});
