/** Entries, groups and photos of a shopping list picked up with the mouse (`dragRows`). */
import type { PointerEvent } from 'react';
import { dragRows, rowBelow, type Dragged, type DropPlace } from '@/components/desktop/drag';
import type { ShopDrop } from './shopOrder';

/** What `dragRows` reads of the press, with the row as its target: a press on a button of the row drags it as well. */
function pressOn(e: PointerEvent, target: Element) {
  const { button, pointerType, shiftKey, ctrlKey, metaKey, clientX, clientY, timeStamp } = e;
  return { button, pointerType, shiftKey, ctrlKey, metaKey, clientX, clientY, timeStamp, target };
}

function drag<T>(
  e: PointerEvent,
  target: Element,
  item: Dragged,
  sources: readonly HTMLElement[],
  free: boolean,
  aim: (under: Element | null, y: number) => DropPlace<T> | null,
  onDrop: (to: T) => void,
) {
  const scroller = document.scrollingElement as HTMLElement | null;
  if (scroller) dragRows<T>(pressOn(e, target), { item, scroller, sources, free, aim, onDrop });
}

const rowsOf = (zone: Element) =>
  [...zone.querySelectorAll<HTMLElement>('li[data-pick]')].map((el) => {
    const { top, height } = el.getBoundingClientRect();
    return { el, top, height };
  });

/** A group card as the place entries are dropped on. */
function aimEntry(under: Element | null, y: number): DropPlace<ShopDrop> | null {
  const zone = under?.closest<HTMLElement>('[data-shop-group]');
  if (!zone) return null;
  const rows = rowsOf(zone);
  const below = rowBelow(rows, y);
  const last = rows.at(-1)?.el;
  return {
    target: { groupId: zone.dataset.shopGroup || null, before: below?.el.dataset.pick ?? null },
    name: zone.dataset.name ?? '',
    zone,
    insert: below ? { row: below.el, at: 'before' } : last ? { row: last, at: 'end' } : undefined,
  };
}

export function dragEntries(
  e: PointerEvent<HTMLElement>,
  row: HTMLElement,
  {
    name,
    ids,
    free,
    onDrop,
  }: { name: string; ids: readonly string[]; free: boolean; onDrop: (to: ShopDrop) => void },
) {
  // A field or a button of the row keeps its press, the row and its words do not.
  if ((e.target as Element).closest('button, input, textarea, a, [data-photo]')) return;
  const along = new Set(ids);
  const sources = [...document.querySelectorAll<HTMLElement>('li[data-pick]')].filter((r) =>
    along.has(r.dataset.pick!),
  );
  drag(e, row, { name, count: ids.length }, sources, free, aimEntry, onDrop);
}

export function dragGroup(
  e: PointerEvent<HTMLElement>,
  card: HTMLElement,
  name: string,
  onDrop: (target: string, after: boolean) => void,
) {
  if ((e.target as Element).closest('button, input, textarea, a')) return;
  const aim = (under: Element | null, y: number) => {
    const zone = under?.closest<HTMLElement>('[data-shop-group]');
    const id = zone?.dataset.shopGroup;
    if (!zone || !id || zone === card) return null;
    const { top, height } = zone.getBoundingClientRect();
    const after = y > top + height / 2;
    return { target: { id, after }, name: zone.dataset.name ?? '', zone };
  };
  drag(e, card, { name }, [card], true, aim, ({ id, after }) => onDrop(id, after));
}

/** A photo of an entry onto another one. */
export function dragPhoto(
  e: PointerEvent<HTMLElement>,
  thumb: HTMLElement,
  { count, source, onDrop }: { count: number; source: string; onDrop: (entry: string) => void },
) {
  const aim = (under: Element | null) => {
    const zone = under?.closest<HTMLElement>('li[data-pick]');
    const id = zone?.dataset.pick;
    if (!zone || !id || id === source || zone.dataset.done !== undefined) return null;
    return { target: id, name: zone.dataset.name ?? '', zone };
  };
  drag(e, thumb, { name: count === 1 ? 'Foto' : `${count} Fotos`, count }, [thumb], true, aim, onDrop);
}

export function dragList(
  e: PointerEvent<HTMLElement>,
  row: HTMLElement,
  name: string,
  onDrop: (before: string | null) => void,
) {
  const box = row.closest<HTMLElement>('[data-shop-lists]');
  if (!box) return;
  const aim = (under: Element | null, y: number) => {
    if (!under || !box.contains(under)) return null;
    const rows = [...box.querySelectorAll<HTMLElement>('[data-list]')].map((el) => {
      const { top, height } = el.getBoundingClientRect();
      return { el, top, height };
    });
    const below = rowBelow(rows, y);
    const zone = below?.el ?? rows.at(-1)!.el;
    return {
      target: { before: below?.el.dataset.list ?? null },
      name: '',
      zone,
      insert: { row: zone, at: below ? ('before' as const) : ('end' as const) },
    };
  };
  drag(e, row, { name }, [row], false, aim, (to) => onDrop(to.before));
}
