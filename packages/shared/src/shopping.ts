/**
 * Shopping lists: from the five synced tables to what a list shows, and the pure half of every change
 * (which record gets which group and position). Used by the app (`apps/web/src/db/shopping.ts` writes) and
 * by the API.
 *
 * Order: `position` is a number between its neighbours, equal ones are ordered by id. A change writes only
 * what was moved; when the gap is used up, the rows of that section are numbered again.
 */
import { madeAfter } from './ids.js';
import {
  MAX_SHOPPING_GROUP_NAME,
  MAX_SHOPPING_TEXT,
  SHOPPING_STEP,
  type ShoppingCheck,
  type ShoppingGroup,
  type ShoppingItem,
  type ShoppingList,
  type ShoppingPhoto,
} from './schemas.js';

/** What a list without a name is called. */
export const UNNAMED_SHOPPING_LIST = 'Neue Liste';
export const shoppingListName = (list: Pick<ShoppingList, 'name'>) => list.name || UNNAMED_SHOPPING_LIST;
/** Text of the entry made for photos sent without one (`autoNamed`). */
export const SHOPPING_PHOTOS_TEXT = 'Fotos';

interface Positioned {
  id: string;
  position: number;
}

/** Order of lists, groups, entries and photos: by position, equal ones by id (the same on every device). */
export const byPosition = (a: Positioned, b: Positioned) =>
  a.position - b.position || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** Position behind all `rows`. Pass deleted ones too: a row that comes back never ties with a new one. */
export const nextPosition = (rows: readonly { position: number }[]): number =>
  rows.reduce((max, r) => Math.max(max, r.position), 0) + SHOPPING_STEP;

// ---------------------------------------------------------------- reading

/** Records as stored, tombstones and records of other lists included. */
export interface ShoppingRecords {
  groups: readonly ShoppingGroup[];
  items: readonly ShoppingItem[];
  checks: readonly ShoppingCheck[];
  photos: readonly ShoppingPhoto[];
}

export interface ShoppingEntry {
  item: ShoppingItem;
  /** When it was ticked; null while it is open. A ticked entry keeps its place until it is put away. */
  doneAt: number | null;
  /** Ticked and put away into "Erledigt". */
  hidden: boolean;
  photos: ShoppingPhoto[];
}

export interface ShoppingGroupView {
  group: ShoppingGroup;
  /** Without those put away. */
  entries: ShoppingEntry[];
}

export interface ShoppingListView {
  /** Entries without a group, open and ticked ones, without those put away. */
  ungrouped: ShoppingEntry[];
  /** The groups the list shows: those with an entry that is not put away. */
  groups: ShoppingGroupView[];
  /** The ticked entries put away into "Erledigt", the last ticked first. */
  hidden: ShoppingEntry[];
  /** Every group that exists, also those the list does not show (targets to pick, the AI's groups). */
  allGroups: ShoppingGroup[];
}

/** The entries that stand in their place, open or ticked, from top to bottom. */
export const placedEntries = (view: ShoppingListView): ShoppingEntry[] => [
  ...view.ungrouped,
  ...view.groups.flatMap((g) => g.entries),
];

/** Every entry the list shows, in its order, those put away last. */
export const allEntries = (view: ShoppingListView): ShoppingEntry[] => [
  ...placedEntries(view),
  ...view.hidden,
];

/** Whether a tick was put away. `hiddenAt` of an earlier tick (an older app keeps it when it ticks again) does not count. */
export const isPutAway = ({ doneAt, hiddenAt }: Pick<ShoppingCheck, 'doneAt' | 'hiddenAt'>): boolean =>
  doneAt !== null && (hiddenAt ?? -1) >= doneAt;

/**
 * What a list shows. An entry of a group that is gone stands without a group; an entry made for photos
 * (`autoNamed`) is hidden while it has none, without a tombstone, so a photo arriving late brings it back.
 */
export function buildShoppingList(listId: string, records: ShoppingRecords): ShoppingListView {
  const allGroups = records.groups.filter((g) => !g.deleted && g.listId === listId).sort(byPosition);
  const byGroup = new Map<string, ShoppingEntry[]>(allGroups.map((g) => [g.id, []]));
  const ungrouped: ShoppingEntry[] = [];
  const hidden: ShoppingEntry[] = [];
  for (const entry of visibleEntries(records, listId)) {
    if (entry.hidden) hidden.push(entry);
    else (byGroup.get(entry.item.groupId ?? '') ?? ungrouped).push(entry);
  }
  hidden.sort((a, b) => b.doneAt! - a.doneAt! || byPosition(a.item, b.item));
  const groups = allGroups
    .map((group) => ({ group, entries: byGroup.get(group.id)! }))
    .filter((g) => g.entries.length > 0);
  return { ungrouped, groups, hidden, allGroups };
}

/**
 * The group of this name (in any case) the list does not show, because nothing stands in it: what "a new group"
 * of that name means when last week's was emptied. Of several, one that still has entries under "Erledigt", then
 * the first, so every device takes the same. Null: there is none.
 */
export function emptiedGroup(view: ShoppingListView, name: string): ShoppingGroup | null {
  const shown = new Set(view.groups.map((g) => g.group.id));
  const found = view.allGroups.filter((g) => !shown.has(g.id) && nameKey(g.name) === nameKey(name));
  return found.find((g) => view.hidden.some((e) => e.item.groupId === g.id)) ?? found[0] ?? null;
}

export interface ShoppingCounts {
  open: number;
  done: number;
}

/** Open and ticked entries of every list ("9 offen · 3 erledigt"); a list without entries is missing. */
export function countShoppingLists(records: Omit<ShoppingRecords, 'groups'>): Map<string, ShoppingCounts> {
  const counts = new Map<string, ShoppingCounts>();
  for (const { item, doneAt } of visibleEntries(records)) {
    const c = counts.get(item.listId) ?? { open: 0, done: 0 };
    if (doneAt === null) c.open++;
    else c.done++;
    counts.set(item.listId, c);
  }
  return counts;
}

function visibleEntries(records: Omit<ShoppingRecords, 'groups'>, listId?: string): ShoppingEntry[] {
  const checks = new Map(records.checks.filter((c) => !c.deleted).map((c) => [c.itemId, c]));
  const photos = new Map<string, ShoppingPhoto[]>();
  for (const p of records.photos) {
    if (p.deleted) continue;
    const of = photos.get(p.itemId);
    if (of) of.push(p);
    else photos.set(p.itemId, [p]);
  }
  return records.items
    .filter((i) => !i.deleted && (listId === undefined || i.listId === listId))
    .filter((i) => !i.autoNamed || photos.has(i.id))
    .sort(byPosition)
    .map((item) => {
      const check = checks.get(item.id);
      return {
        item,
        doneAt: check?.doneAt ?? null,
        hidden: check !== undefined && isPutAway(check),
        photos: (photos.get(item.id) ?? []).sort(byPosition),
      };
    });
}

// ---------------------------------------------------------------- text

/**
 * The entries of a typed or pasted text: one per line, blank lines fall away, only the space around a line
 * goes. A line longer than an entry can hold becomes several entries, so nothing is cut off.
 */
export function splitEntries(text: string): string[] {
  const out: string[] = [];
  for (const line of text.split(LINE_BREAK)) {
    let rest = line.trim();
    while (rest.length > MAX_SHOPPING_TEXT) {
      const space = rest.lastIndexOf(' ', MAX_SHOPPING_TEXT);
      const part = cutText(rest, space > 0 ? space : MAX_SHOPPING_TEXT);
      out.push(part.trim());
      rest = rest.slice(part.length).trim();
    }
    if (rest) out.push(rest);
  }
  return out;
}

const LINE_BREAK = /\r\n|[\n\r\u2028\u2029]/;

/** A name (a group, a list): line breaks become spaces. */
export const oneLine = (text: string): string =>
  text
    .split(LINE_BREAK)
    .map((l) => l.trim())
    .filter(Boolean)
    .join(' ');

// ---------------------------------------------------------------- the same entry again

/** Two texts with the same key are the same thing to buy: only case and the space around them differ. */
export const shoppingTextKey = (text: string) => text.trim().toLocaleLowerCase('de');

/**
 * Which group each text belongs into (null: none), by its key, from every entry of a list, deleted ones included: the entry
 * made last decides, where it stands now, so dragging it elsewhere is learned. Made last and not written last: deleting
 * writes all of them at once. A group that is gone counts as none. An entry of a program with an id of its own (Home
 * Assistant, which knows no groups) decides only while there is no other (`madeAfter`).
 */
export function formerGroups(
  listId: string,
  { groups, items }: Pick<ShoppingRecords, 'groups' | 'items'>,
): Map<string, string | null> {
  const living = new Set(groups.filter((g) => !g.deleted && g.listId === listId).map((g) => g.id));
  const last = new Map<string, ShoppingItem>();
  for (const item of items) {
    if (item.listId !== listId || item.autoNamed) continue;
    const key = shoppingTextKey(item.text);
    const before = last.get(key);
    if (!before || madeAfter(item.id, before.id)) last.set(key, item);
  }
  return new Map(
    [...last].map(([key, { groupId }]) => [key, groupId !== null && living.has(groupId) ? groupId : null]),
  );
}

export interface HeldBack {
  /** What is sent now. */
  now: string;
  /** The lines that stand open on the list already, for the field; empty when there are none. */
  rest: string;
  /** Their keys. */
  keys: string[];
  /** The entry the first of them is the same as. */
  twin: string | null;
  /** The first line is one of them: photos wait with it. */
  first: boolean;
}

/** Splits what is about to be sent: lines that are already open on the list stay back, unless `anyway` has their key. */
export function holdBackTwins(
  view: ShoppingListView,
  text: string,
  anyway: ReadonlySet<string> = new Set(),
): HeldBack {
  const open = new Map<string, string>();
  for (const { item, doneAt } of allEntries(view))
    if (doneAt === null && !item.autoNamed) open.set(shoppingTextKey(item.text), item.id);
  const lines = splitEntries(text);
  const isTwin = (line: string) => open.has(shoppingTextKey(line)) && !anyway.has(shoppingTextKey(line));
  const held = lines.filter(isTwin);
  if (held.length === 0) return { now: text, rest: '', keys: [], twin: null, first: false };
  return {
    now: lines.filter((l) => !isTwin(l)).join('\n'),
    rest: held.join('\n'),
    keys: held.map(shoppingTextKey),
    twin: open.get(shoppingTextKey(held[0]!))!,
    first: isTwin(lines[0]!),
  };
}

/** Something that was bought before. */
export interface KnownEntry {
  key: string;
  /** As it was written last. */
  text: string;
}

/**
 * What was bought before, on any list, the most frequent first, then the latest. Only what was ticked at least once: a
 * typing error that was deleted would come back for good otherwise.
 */
export function knownEntries({ items, checks }: Pick<ShoppingRecords, 'items' | 'checks'>): KnownEntry[] {
  const ticked = new Set(checks.map((c) => c.itemId));
  const found = new Map<string, { id: string; text: string; count: number }>();
  for (const { id, text, autoNamed } of items) {
    if (autoNamed || !ticked.has(id)) continue;
    const key = shoppingTextKey(text);
    const same = found.get(key);
    if (!same) found.set(key, { id, text, count: 1 });
    else {
      same.count++;
      if (madeAfter(id, same.id)) Object.assign(same, { id, text });
    }
  }
  return [...found]
    .sort(([, a], [, b]) => b.count - a.count || (madeAfter(b.id, a.id) ? 1 : -1))
    .map(([key, { text }]) => ({ key, text }));
}

/** At most `max` known entries for a line being typed: those that begin with it, then those with a word that does. */
export function suggestEntries(
  known: readonly KnownEntry[],
  line: string,
  taken: ReadonlySet<string>,
  max = 3,
): string[] {
  const typed = shoppingTextKey(line);
  const free = known.filter((k) => k.key !== typed && !taken.has(k.key));
  const begins = free.filter((k) => k.key.startsWith(typed));
  const inside = (key: string) =>
    !key.startsWith(typed) && key.split(/[^\p{L}\p{N}]+/u).some((w) => w.startsWith(typed));
  const more = typed && begins.length < max ? free.filter((k) => inside(k.key)) : [];
  return [...begins, ...more].slice(0, max).map((k) => k.text);
}

// ---------------------------------------------------------------- order

/** Smallest distance of two positions; below it the section is numbered again. */
export const MIN_POSITION_GAP = 1e-6;

/** So many positions between two neighbours (null: none on that side); null when there is no room left. */
export function positionsBetween(
  before: number | null,
  after: number | null,
  count: number,
): number[] | null {
  const steps = Array.from({ length: count }, (_, i) => i + 1);
  if (after === null) return steps.map((i) => (before ?? 0) + i * SHOPPING_STEP);
  if (before === null) return steps.map((i) => after - (count + 1 - i) * SHOPPING_STEP);
  const gap = (after - before) / (count + 1);
  return gap < MIN_POSITION_GAP ? null : steps.map((i) => before + i * gap);
}

/**
 * New positions for the `moved` rows of a section given in its new order; the others keep theirs. Without
 * room between two neighbours every row of the section is numbered again. Rows whose number stays are left out.
 */
function reposition(rows: readonly Positioned[], moved: ReadonlySet<string>): Map<string, number> {
  const next = new Map<string, number>();
  for (let i = 0; i < rows.length; i++) {
    if (!moved.has(rows[i]!.id)) continue;
    let end = i;
    while (end < rows.length && moved.has(rows[end]!.id)) end++;
    const found = positionsBetween(rows[i - 1]?.position ?? null, rows[end]?.position ?? null, end - i);
    if (!found) {
      return new Map(
        rows
          .map((r, n) => [r, (n + 1) * SHOPPING_STEP] as const)
          .filter(([r, position]) => r.position !== position)
          .map(([r, position]) => [r.id, position]),
      );
    }
    found.forEach((position, n) => next.set(rows[i + n]!.id, position));
    i = end;
  }
  return next;
}

export interface PositionChange {
  id: string;
  position: number;
}

const sameOrder = (a: readonly { id: string }[], b: readonly { id: string }[]) =>
  a.length === b.length && a.every((r, i) => r.id === b[i]!.id);

/**
 * Rows of one kind (lists, photos) dragged into another order: `order` holds the ids as shown afterwards,
 * `moved` the dragged ones. A row missing in `order` (it arrived during the drag) keeps its place.
 */
export function placeInOrder(
  rows: readonly Positioned[],
  order: readonly string[],
  moved: readonly string[],
): PositionChange[] {
  const current = [...rows].sort(byPosition);
  const byId = new Map(current.map((r) => [r.id, r]));
  const dragged = new Set(moved.filter((id) => byId.has(id) && order.includes(id)));
  const next = current.filter((r) => !dragged.has(r.id));
  let anchor: string | null = null;
  for (const id of order) {
    if (!byId.has(id)) continue;
    if (dragged.has(id)) insertAfter(next, anchor, byId.get(id)!);
    anchor = id;
  }
  if (sameOrder(current, next)) return [];
  return [...reposition(next, dragged)].map(([id, position]) => ({ id, position }));
}

function insertAfter<T extends { id: string }>(rows: T[], anchor: string | null, row: T): void {
  rows.splice(anchor === null ? 0 : rows.findIndex((r) => r.id === anchor) + 1, 0, row);
}

/** Key of a group's head among the rows of a list; an entry's key is its id. */
export const shoppingGroupKey = (groupId: string) => `group:${groupId}`;

export interface ItemPlacement {
  id: string;
  groupId: string | null;
  position: number;
}

export interface Placement {
  items: ItemPlacement[];
  groups: PositionChange[];
}

/**
 * Rows of a list dragged to another place. `order` is the sequence of keys shown after the drop (entry ids and
 * `shoppingGroupKey` of the heads), `moved` the dragged keys, standing in `order` where they were dropped.
 *
 * The group of an entry is the head before it, above the first head it has none. An entry dropped right behind
 * a head comes first in that group; when none of the group's entries is shown (collapsed) it comes last. A
 * dragged head takes its entries along by itself: they keep their records. Entries not in `order` (put
 * away, collapsed, arrived during the drag) and unknown keys change nothing.
 */
export function placeRows(
  records: Pick<ShoppingRecords, 'groups' | 'items'>,
  listId: string,
  order: readonly string[],
  moved: readonly string[],
): Placement {
  const groups = records.groups.filter((g) => !g.deleted && g.listId === listId);
  const items = records.items.filter((i) => !i.deleted && i.listId === listId).sort(byPosition);
  const byId = new Map(items.map((i) => [i.id, i]));
  const byKey = new Map(groups.map((g) => [shoppingGroupKey(g.id), g.id]));
  const shown = new Set(order);
  const dragged = new Set(moved.filter((k) => shown.has(k) && byId.has(k)));
  const sectionOf = (i: ShoppingItem) =>
    i.groupId !== null && byKey.has(shoppingGroupKey(i.groupId)) ? i.groupId : null;

  const before = new Map<string | null, ShoppingItem[]>([[null, []]]);
  for (const g of groups) before.set(g.id, []);
  for (const i of items) before.get(sectionOf(i))!.push(i);
  const after = new Map([...before].map(([id, rows]) => [id, rows.filter((r) => !dragged.has(r.id))]));

  /** Where the next dropped row goes in the section; null: at its start. */
  const startOf = (id: string | null): string | null => {
    const rows = after.get(id)!;
    return rows.some((r) => shown.has(r.id)) ? null : (rows.at(-1)?.id ?? null);
  };
  let section: string | null = null;
  let anchor = startOf(null);
  for (const key of order) {
    const groupId = byKey.get(key);
    if (groupId !== undefined) {
      section = groupId;
      anchor = startOf(groupId);
      continue;
    }
    const item = byId.get(key);
    if (!item) continue;
    if (dragged.has(key)) insertAfter(after.get(section)!, anchor, item);
    // A row that stood elsewhere already (another device moved it) is no neighbour here.
    else if (sectionOf(item) !== section) continue;
    anchor = key;
  }

  const changes: ItemPlacement[] = [];
  for (const [groupId, rows] of after) {
    if (sameOrder(before.get(groupId)!, rows)) continue;
    const positions = reposition(rows, dragged);
    for (const [id, position] of positions) {
      changes.push({ id, position, groupId: dragged.has(id) ? groupId : byId.get(id)!.groupId });
    }
    // Numbered again and by chance the same number: the group still changed.
    for (const r of rows) {
      if (dragged.has(r.id) && !positions.has(r.id) && sectionOf(r) !== groupId)
        changes.push({ id: r.id, position: r.position, groupId });
    }
  }
  const heads = (keys: readonly string[]) => keys.flatMap((k) => byKey.get(k) ?? []);
  return { items: changes, groups: placeInOrder(groups, heads(order), heads(moved)) };
}

/**
 * Places for new entries right behind another one, in its group (lines added while it was changed). Besides `ids` it
 * holds the neighbours that had to be numbered again.
 */
export function placeBehind(
  records: Pick<ShoppingRecords, 'groups' | 'items'>,
  listId: string,
  itemId: string,
  ids: readonly string[],
): ItemPlacement[] {
  const anchor = records.items.find((i) => i.id === itemId);
  if (!anchor) return [];
  const group = records.groups.find((g) => g.id === anchor.groupId && !g.deleted && g.listId === listId);
  const groupId = group?.id ?? null;
  // They begin before everything else, so putting them behind the entry is always a move.
  const added = ids.map((id) => ({ ...anchor, id, groupId, position: -Infinity }));
  return placeRows(
    { groups: records.groups, items: [...records.items, ...added] },
    listId,
    [...(groupId === null ? [] : [shoppingGroupKey(groupId)]), itemId, ...ids],
    ids,
  ).items;
}

// ---------------------------------------------------------------- sorting with the AI

/** One group of the AI's answer: an existing one by id, or a new one by its name; the entries in the wanted order. */
export interface ShoppingSortGroup {
  existing: string | null;
  newName: string | null;
  items: string[];
}

/** The first `max` characters, never ending in half an emoji (PostgreSQL refuses a lone surrogate). */
const cutText = (text: string, max: number) => text.slice(0, max).replace(/[\uD800-\uDBFF]$/, '');
const nameKey = (name: string) => name.trim().toLocaleLowerCase('de');

/**
 * Makes an answer safe: unknown entries and groups fall away, of an entry named twice the first counts, a new
 * name is shortened, groups of the same name (also an existing one) become one, empty ones go. Entries the
 * answer forgot are simply not in it.
 */
export function normalizeSort(
  answer: readonly ShoppingSortGroup[],
  itemIds: Iterable<string>,
  groups: readonly Pick<ShoppingGroup, 'id' | 'name'>[],
): ShoppingSortGroup[] {
  const left = new Set(itemIds);
  const known = new Set(groups.map((g) => g.id));
  const byName = new Map(groups.map((g) => [nameKey(g.name), g.id]));
  const out = new Map<string, ShoppingSortGroup>();
  for (const g of answer) {
    const name = cutText(oneLine(g.newName ?? ''), MAX_SHOPPING_GROUP_NAME).trim();
    const existing = g.existing !== null ? g.existing : (byName.get(nameKey(name)) ?? null);
    if (existing !== null ? !known.has(existing) : !name) continue;
    const items = g.items.filter((id) => left.delete(id));
    if (items.length === 0) continue;
    const key = existing !== null ? `id:${existing}` : `name:${nameKey(name)}`;
    const same = out.get(key);
    if (same) same.items.push(...items);
    else out.set(key, { existing, newName: existing !== null ? null : name, items });
  }
  return [...out.values()];
}

export interface SortChanges {
  newGroups: { id: string; name: string; position: number }[];
  /** Entries whose group or position changes. */
  items: ItemPlacement[];
  /** Entries the answer placed, also those that already stood right ("34 Einträge sortiert"). */
  sorted: number;
}

/**
 * The changes an answer of the AI makes to the list as it is now. `sent` holds `updatedAt` of the entries as
 * they were sent: what was changed, deleted or put away since stays as it is, like everything the answer does not
 * name. A tick is no change: a ticked entry has its place like an open one. Existing groups keep their name and place, new ones come behind them in the order of the answer. In
 * each group the sorted entries follow those that stay.
 */
export function applySort(
  listId: string,
  records: ShoppingRecords,
  answer: readonly ShoppingSortGroup[],
  sent: ReadonlyMap<string, number>,
  newId: () => string,
): SortChanges {
  const view = buildShoppingList(listId, records);
  const items = new Map(
    placedEntries(view)
      .filter(({ item }) => sent.get(item.id) === item.updatedAt)
      .map(({ item }) => [item.id, item]),
  );
  const changes: SortChanges = { newGroups: [], items: [], sorted: 0 };
  let groupPosition = nextPosition(records.groups.filter((g) => g.listId === listId));
  const itemBase = records.items.filter((i) => i.listId === listId);
  for (const g of normalizeSort(answer, items.keys(), view.allGroups)) {
    changes.sorted += g.items.length;
    let groupId = g.existing;
    if (groupId === null) {
      groupId = newId();
      changes.newGroups.push({ id: groupId, name: g.newName!, position: groupPosition });
      groupPosition += SHOPPING_STEP;
    }
    const rows = g.items.map((id) => items.get(id)!);
    const inPlace = rows.every((r) => r.groupId === groupId) && sameOrder(rows, [...rows].sort(byPosition));
    if (inPlace) continue;
    const named = new Set(g.items);
    // Everything that stays in the group, those put away too: they come back to their place.
    let position = nextPosition(itemBase.filter((i) => i.groupId === groupId && !named.has(i.id)));
    for (const { id } of rows) {
      changes.items.push({ id, groupId, position });
      position += SHOPPING_STEP;
    }
  }
  return changes;
}
