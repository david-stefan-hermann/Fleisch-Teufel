/**
 * The arithmetic of dragging on the desktop's shopping page: the keys a list shows after a drop, as `moveShoppingRows`
 * takes them (entry ids and `shoppingGroupKey` of the heads, those without a group first).
 */
import { placedEntries, shoppingGroupKey, type ShoppingListView } from '@ft/shared';

export interface ShopDrop {
  /** Null: without a group. */
  groupId: string | null;
  /** Null: at the end of the group. */
  before: string | null;
}

interface Section {
  groupId: string | null;
  rows: string[];
}

/** `empty`: groups without an entry that the page shows all the same, behind the others. */
function sectionsOf(view: ShoppingListView, empty: readonly string[]): Section[] {
  const shown = new Set(view.groups.map((g) => g.group.id));
  return [
    { groupId: null, rows: view.ungrouped.map((e) => e.item.id) },
    ...view.groups.map((g) => ({ groupId: g.group.id, rows: g.entries.map((e) => e.item.id) })),
    ...empty.filter((id) => !shown.has(id)).map((groupId) => ({ groupId, rows: [] })),
  ];
}

const keysOf = (sections: readonly Section[]) =>
  sections.flatMap((s) => [...(s.groupId === null ? [] : [shoppingGroupKey(s.groupId)]), ...s.rows]);

/** Entries dropped into a group, before an entry or at its end. Null: nothing changes. */
export function orderAfterRows(
  view: ShoppingListView,
  moved: readonly string[],
  to: ShopDrop,
  empty: readonly string[] = [],
): { order: string[]; moved: string[] } | null {
  const sections = sectionsOf(view, empty);
  const along = new Set(moved);
  if (to.before !== null && along.has(to.before)) return null;
  const rows = placedEntries(view).flatMap((e) => (along.has(e.item.id) ? [e.item.id] : []));
  const target = sections.find((s) => s.groupId === to.groupId);
  if (!target || rows.length === 0) return null;
  const next = sections.map((s) => ({ ...s, rows: s.rows.filter((r) => !along.has(r)) }));
  const own = next.find((s) => s.groupId === to.groupId)!;
  const at = to.before === null ? -1 : own.rows.indexOf(to.before);
  own.rows.splice(at < 0 ? own.rows.length : at, 0, ...rows);
  const order = keysOf(next);
  return order.join() === keysOf(sections).join() ? null : { order, moved: rows };
}

/** A group dropped before (`after`: behind) another one. Null: nothing changes. */
export function orderAfterGroup(
  view: ShoppingListView,
  groupId: string,
  target: string,
  after: boolean,
  empty: readonly string[] = [],
): { order: string[]; moved: string[] } | null {
  const sections = sectionsOf(view, empty);
  const own = sections.find((s) => s.groupId === groupId);
  if (!own || groupId === target) return null;
  const rest = sections.filter((s) => s !== own);
  const at = rest.findIndex((s) => s.groupId === target);
  if (at < 0) return null;
  rest.splice(at + (after ? 1 : 0), 0, own);
  const order = keysOf(rest);
  return order.join() === keysOf(sections).join() ? null : { order, moved: [shoppingGroupKey(groupId)] };
}

/** The open entries as text: without a group first, then each group under its name. */
export function listAsText(view: ShoppingListView): string {
  return [
    { name: '', entries: view.ungrouped },
    ...view.groups.map((g) => ({ name: g.group.name, entries: g.entries })),
  ]
    .map(({ name, entries }) => ({ name, open: entries.filter((e) => e.doneAt === null) }))
    .filter((g) => g.open.length > 0)
    .map((g) => [g.name, ...g.open.map((e) => e.item.text)].filter(Boolean).join('\n'))
    .join('\n\n');
}
