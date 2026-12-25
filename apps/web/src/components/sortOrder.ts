/**
 * The arithmetic of a list with groups whose rows are dragged (`SortableList` in `Sortable.tsx`), as pure functions.
 *
 * The rows on the screen are one flat sequence of keys, group heads among them: the group of a row is the head
 * before it, above the first head it has none. Behind the head of a closed group stands none of its rows, so a row
 * dropped right behind it goes into that group.
 */

/** A part of the list: the rows without a group (`head: null`, first) or a group. */
export interface SortSection {
  /** The key of the group's head. */
  head: string | null;
  rows: readonly string[];
  /** A group whose rows are folded away. */
  closed?: boolean;
}

/** Where a key stands on the screen. */
export interface SortBox {
  key: string;
  top: number;
  bottom: number;
}

/** The place "into this closed group", a drop target of its own. */
export const intoKey = (head: string) => `into:${head}`;

/** The keys on the screen from top to bottom. */
export const shownKeys = (sections: readonly SortSection[]): string[] =>
  sections.flatMap((s) => [...(s.head === null ? [] : [s.head]), ...(s.closed ? [] : s.rows)]);

/** What a drag of `lead` takes along: every chosen row when it is one of them (folded away ones too), else itself. */
export function rowsAlong(
  sections: readonly SortSection[],
  chosen: ReadonlySet<string> | undefined,
  lead: string,
): string[] {
  if (!chosen?.has(lead)) return [lead];
  return sections.flatMap((s) => s.rows.filter((key) => chosen.has(key)));
}

/** The keys after `lead` took the place of `over` and the rows `moved` gathered there; `over` may be `intoKey(head)`. */
export function dropRows(
  order: readonly string[],
  lead: string,
  over: string,
  moved: readonly string[],
): string[] {
  const along = new Set(moved);
  const rest = (keys: readonly string[]) => keys.filter((key) => !along.has(key));
  const head = order.findIndex((key) => intoKey(key) === over);
  if (head >= 0) return [...rest(order.slice(0, head + 1)), ...moved, ...rest(order.slice(head + 1))];
  const next = order.filter((key) => key !== lead);
  next.splice(order.indexOf(over), 0, lead);
  const at = next.indexOf(lead);
  return [...rest(next.slice(0, at)), ...moved, ...rest(next.slice(at + 1))];
}

interface Block {
  head: string;
  from: number;
  /** Behind its last row. */
  to: number;
}

/** The groups as runs of `order`: a head and its rows on the screen. */
function blocksOf(order: readonly string[], heads: ReadonlySet<string>): Block[] {
  const blocks: Block[] = [];
  order.forEach((key, i) => {
    if (heads.has(key)) blocks.push({ head: key, from: i, to: i + 1 });
    else if (blocks.length > 0) blocks.at(-1)!.to = i + 1;
  });
  return blocks;
}

/** The keys after the group `lead` with its rows took the place of the group `over`. */
export function dropHead(
  order: readonly string[],
  heads: ReadonlySet<string>,
  lead: string,
  over: string,
): string[] {
  const blocks = blocksOf(order, heads);
  const from = blocks.findIndex((b) => b.head === lead);
  const to = blocks.findIndex((b) => b.head === over);
  if (from < 0 || to < 0) return [...order];
  const [own] = blocks.splice(from, 1);
  blocks.splice(to, 0, own!);
  const first = order.findIndex((key) => heads.has(key));
  return [...order.slice(0, first), ...blocks.flatMap((b) => order.slice(b.from, b.to))];
}

/** The sections of a new order: what stands behind the head of a closed group joins the end of its folded rows. */
export function sectionsAfter(sections: readonly SortSection[], order: readonly string[]): SortSection[] {
  const byHead = new Map(sections.map((s) => [s.head, s]));
  const placed = new Set(order);
  const after: (SortSection & { rows: string[] })[] = [{ ...byHead.get(null), head: null, rows: [] }];
  for (const key of order) {
    const group = byHead.get(key);
    if (group) after.push({ ...group, rows: group.closed ? group.rows.filter((r) => !placed.has(r)) : [] });
    else after.at(-1)!.rows.push(key);
  }
  return after.filter((s) => s.head !== null || s.rows.length > 0 || byHead.has(null));
}

/** The box at `y`; above the first the first, below the last the last. */
function boxAt(boxes: readonly SortBox[], y: number): number {
  const i = boxes.findIndex((b) => y < b.bottom);
  return i < 0 ? boxes.length - 1 : i;
}

/**
 * The target of the row `lead` with the finger at `y`: the key whose place it takes, or `intoKey(head)` over a closed
 * group. The upper third of a closed head still means the place before it, or a row could never be dropped behind the last
 * one above it.
 */
export function rowTarget(
  boxes: readonly SortBox[],
  closed: ReadonlySet<string>,
  lead: string,
  moved: readonly string[],
  y: number,
): string | null {
  const from = boxes.findIndex((b) => b.key === lead);
  if (from < 0) return null;
  let i = boxAt(boxes, y);
  const box = boxes[i]!;
  if (closed.has(box.key)) {
    if (y >= box.top + (box.bottom - box.top) / 3) return intoKey(box.key);
    if (from < i) i -= 1;
  }
  const over = boxes[i]!.key;
  const next = dropRows(
    boxes.map((b) => b.key),
    lead,
    over,
    moved,
  );
  const before = next[next.indexOf(moved[0]!) - 1];
  return before !== undefined && closed.has(before) ? intoKey(before) : over;
}

/** The target of the group `lead`: the group whose middle the finger has passed. */
export function headTarget(
  boxes: readonly SortBox[],
  heads: ReadonlySet<string>,
  lead: string,
  y: number,
): string | null {
  const blocks = blocksOf(
    boxes.map((b) => b.key),
    heads,
  );
  const from = blocks.findIndex((b) => b.head === lead);
  if (from < 0) return null;
  const middle = (b: Block) => (boxes[b.from]!.top + boxes[b.to - 1]!.bottom) / 2;
  const up = blocks.findIndex((b, i) => i < from && y < middle(b));
  if (up >= 0) return blocks[up]!.head;
  const down = blocks.findLastIndex((b, i) => i > from && y > middle(b));
  return down >= 0 ? blocks[down]!.head : lead;
}

/** How far the key at `index` moves while the group at `active` takes the place of the group at `over`. */
export function headShift(
  order: readonly string[],
  heads: ReadonlySet<string>,
  boxes: readonly ({ top: number; bottom: number } | undefined)[],
  { active, over, index }: { active: number; over: number; index: number },
): number {
  const blocks = blocksOf(order, heads);
  const at = (i: number) => blocks.findIndex((b) => i >= b.from && i < b.to);
  const [from, to, own] = [at(active), at(over), at(index)];
  if (from < 0 || to < 0 || own < 0) return 0;
  const height = (b: Block) => (boxes[b.to - 1]?.bottom ?? 0) - (boxes[b.from]?.top ?? 0);
  if (own === from) {
    const passed = to > from ? blocks.slice(from + 1, to + 1) : blocks.slice(to, from);
    return Math.sign(to - from) * passed.reduce((sum, b) => sum + height(b), 0);
  }
  if (own > from && own <= to) return -height(blocks[from]!);
  if (own < from && own >= to) return height(blocks[from]!);
  return 0;
}
