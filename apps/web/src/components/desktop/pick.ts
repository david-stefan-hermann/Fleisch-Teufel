/**
 * Selecting as on the phone, the same for every list: press and hold (`pressHold` of the app) marks a row,
 * dragged on also the next ones; then a click adds or removes further ones. Ctrl takes single ones, Shift a
 * range, Space the focused row. No checkboxes. What one does with the marked rows is in `SelectionMenu`. A
 * plain click chooses exactly one row (`chosen`): it is selected too, but no multiple selection runs yet.
 * Ctrl, Shift and holding start one together with the chosen row. How both look: `pickState`.
 */
import { useEffect, useRef, type MouseEvent, type PointerEvent } from 'react';
import { pressHold } from '@/components/hold';

const OWN_USE = 'button,a[href],input,textarea,select,label';
const keysIn = (el: Element) =>
  [...(el.closest('[data-pick-list]') ?? document).querySelectorAll<HTMLElement>('[data-pick]')].map(
    (x) => x.dataset.pick!,
  );
/** A field or button in the row keeps its click; the row itself may be a button. */
const inOwnUse = (e: MouseEvent | PointerEvent) => {
  const hit = (e.target as Element).closest(OWN_USE);
  return !!hit && hit !== e.currentTarget && e.currentTarget.contains(hit);
};

/** The look of a row, card or photo: chosen (frame) or marked (stripe with a check); marked wins. */
export const pickState = ({ chosen = false, marked = false }: { chosen?: boolean; marked?: boolean }) => ({
  'data-chosen': chosen && !marked ? '' : undefined,
  'data-marked': marked ? '' : undefined,
});

/** What the tile's menu acts on: the marked ones, without them the chosen one. */
export const pickedOf = (
  marked: ReadonlySet<string>,
  chosen: string | null | undefined,
): ReadonlySet<string> => (marked.size > 0 || !chosen ? marked : new Set([chosen]));

export function usePick({
  selected,
  onChange,
  chosen = null,
  ids = (key) => [key],
  order,
  most = Infinity,
}: {
  selected: ReadonlySet<string>;
  onChange: (next: Set<string>) => void;
  /** The plainly chosen row: a multiple selection starts with it. */
  chosen?: string | null;
  /** What a row comprises when it is more than itself (a meal with its ingredients). */
  ids?: (key: string) => readonly string[];
  /** All keys in their order, for a list that does not draw all of its rows; else what stands in it. */
  order?: () => readonly string[];
  /** A range of more rows marks nothing. */
  most?: number;
}) {
  const latest = useRef({ selected, onChange, chosen, ids, order });
  useEffect(() => {
    latest.current = { selected, onChange, chosen, ids, order };
  });
  const anchor = useRef<string | null>(null);
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);

  const mark = (keys: readonly string[], on: boolean) => {
    const now = latest.current;
    const next = new Set(now.selected.size || !now.chosen ? now.selected : now.ids(now.chosen));
    for (const id of keys.flatMap(now.ids))
      if (on) next.add(id);
      else next.delete(id);
    now.selected = next;
    now.onChange(next);
  };
  const isOn = (key: string) => {
    const now = latest.current;
    const own = now.ids(key);
    return own.length > 0 && own.every((id) => now.selected.has(id));
  };
  const toggle = (key: string) => {
    anchor.current = key;
    mark([key], !isOn(key));
  };
  const range = (key: string, list: Element) => {
    const { chosen, order } = latest.current;
    const keys = order?.() ?? keysIn(list);
    // From the row clicked last, unless a filter hides it.
    const from = [anchor.current, chosen].find((k) => k != null && keys.includes(k)) ?? key;
    const [a, b] = [keys.indexOf(from), keys.indexOf(key)].sort((x, y) => x - y);
    if (b! - a! >= most) return;
    mark(keys.slice(Math.max(0, a!), b! + 1), true);
  };
  return {
    toggle,
    range,
    /** The next range counts from this row. */
    from: (key: string) => {
      anchor.current = key;
    },
    all: (list: Element) => mark(keysIn(list), true),
    /** If the click belongs to the selection it is handled (true). */
    click: (e: MouseEvent, key: string): boolean => {
      if (e.shiftKey) range(key, e.currentTarget);
      else if (e.ctrlKey || e.metaKey) toggle(key);
      else if (latest.current.selected.size > 0 && !inOwnUse(e)) toggle(key);
      else return false;
      return true;
    },
    /** On `onPointerDown` of the row that carries `data-pick={key}`. */
    press: (e: PointerEvent, key: string) => {
      if (e.shiftKey || e.ctrlKey || e.metaKey || inOwnUse(e)) return;
      stop.current?.();
      let on = true;
      const seen = new Set([key]);
      stop.current = pressHold(e, {
        onHold: () => {
          on = !isOn(key);
          toggle(key);
        },
        onHeldMove: (ev) => {
          // From here on nothing else drags along (sorting, swiping).
          ev.stopPropagation();
          const over = document.elementFromPoint(ev.clientX, ev.clientY)?.closest<HTMLElement>('[data-pick]')
            ?.dataset.pick;
          if (!over || seen.has(over)) return;
          seen.add(over);
          mark([over], on);
        },
        holdScroll: true,
        onEnd: () => {
          stop.current = null;
        },
      });
    },
  };
}
export type Pick = ReturnType<typeof usePick>;

/**
 * `ref` of a field in a row that can be pulled: inside it the mouse selects text instead of pulling the row.
 */
export const keepsMouse = (el: HTMLElement | null) => {
  if (!el) return;
  const halt = (e: Event) => e.stopPropagation();
  el.addEventListener('pointerdown', halt);
  return () => el.removeEventListener('pointerdown', halt);
};
