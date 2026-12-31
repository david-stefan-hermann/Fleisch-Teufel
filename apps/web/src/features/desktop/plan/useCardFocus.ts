import { useEffect, useRef, useState } from 'react';

type Find = () => HTMLElement | null | undefined;
/** How long the focus waits for the card the data are still on their way to. */
const WAIT_MS = 3000;

export const cardOf = (key: string) =>
  document.querySelector<HTMLElement>(`[data-week-grid] [data-pick="${CSS.escape(key)}"]`);
const cellAt = (cell: string) => document.querySelector<HTMLElement>(`[data-cell="${CSS.escape(cell)}"]`);
const freeIn = (place: Element | null) => place?.querySelector<HTMLElement>('[data-grid-free] button');

/** The first free place of a day, for the keyboard. */
export const focusDay = (date: string) =>
  freeIn(document.querySelector(`[data-week-grid] [data-column="${date}"]`))?.focus({ preventScroll: true });

/** After a window over the page has closed the keyboard is at the free place of the cell it was for. */
export function focusCell(cell: string) {
  setTimeout(() => {
    if (document.activeElement === document.body) freeIn(cellAt(cell))?.focus({ preventScroll: true });
  }, 250);
}

/** Keeps the keyboard in the week when a key moved or removed the card with the focus: it waits for the new data. */
export function useCardFocus() {
  const wanted = useRef<{ find: Find; until: number } | null>(null);
  const [settle] = useState(() => () => {
    const want = wanted.current;
    if (!want) return;
    const at = document.activeElement;
    if (at && at !== document.body) {
      // Still on the card at its old place; elsewhere the person has gone on.
      if (!at.closest('[data-week-grid], [role="menu"]')) wanted.current = null;
      return;
    }
    if (Date.now() > want.until) wanted.current = null;
    const el = wanted.current && want.find();
    if (!el) return;
    wanted.current = null;
    el.focus({ preventScroll: true });
    el.scrollIntoView({ block: 'nearest' });
  });
  useEffect(settle);
  const [focus] = useState(() => {
    const later = (find: Find) => {
      wanted.current = { find, until: Date.now() + WAIT_MS };
      // The new data can have been faster.
      settle();
    };
    return {
      /** This card, once it stands. */
      card: (key: string) => later(() => cardOf(key)),
      /** The card goes: its place in the cell is next. */
      after: (key: string) => {
        const el = cardOf(key);
        const cell = el?.closest<HTMLElement>('[data-cell]')?.dataset.cell;
        // From its menu the focus is not on the card yet.
        if (
          !el ||
          cell === undefined ||
          (el !== document.activeElement && !document.querySelector('[role="menu"]'))
        )
          return;
        const items = () => [...(cellAt(cell)?.querySelectorAll<HTMLElement>('[data-grid-item]') ?? [])];
        const at = items().indexOf(el);
        later(() => (cardOf(key) ? null : (items()[at] ?? items().at(-1))));
      },
    };
  });
  return focus;
}
