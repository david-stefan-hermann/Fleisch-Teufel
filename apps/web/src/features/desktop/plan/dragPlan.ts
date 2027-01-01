import type { ISODate } from '@ft/shared';
import { diffDays, addDays } from '@ft/shared';
import type { PointerEvent } from 'react';
import { dragRows, rowBelow, type DropPlace } from '@/components/desktop/drag';
import { fmtKcal, fmt0 } from '@/lib/format';
import { setPreview, shifted } from './preview';
import { placeName, placeOfCell, type Energy } from './week';
import type { PlanPlace } from '@/db/plan';

export interface PlanDrop {
  place: PlanPlace;
  /** Before this planned entry; null: at the end of the meal. */
  before: string | null;
}

/** What is picked up: its parts with their days, for the sums while it is dragged. */
export interface Lifted {
  name: string;
  /** “250 g”. */
  amount?: string | null;
  count: number;
  parts: readonly (Energy & { date: ISODate })[];
  /** The day of the one under the pointer; null: it comes from the search. */
  from: ISODate | null;
  /** The keys of the cards that go along. */
  keys: readonly string[];
  /** It can only be planned once more: something eaten, of a past day or from the search. */
  copies: boolean;
}

/** The heads that stay on top while the page scrolls: that of the page and those of the days. */
const HEADS_PX = 116;

/** The meal of a day under the pointer; past days are none. With `among` the place between its planned cards. */
export function aimAt(
  under: Element | null,
  y: number,
  { today, standard, among }: { today: ISODate; standard: readonly string[]; among: boolean },
): DropPlace<PlanDrop> | null {
  const zone = under?.closest<HTMLElement>('[data-cell]');
  const place = zone && placeOfCell(zone.dataset.cell!);
  if (!place || place.date < today) return null;
  // What is dragged itself is no place: before it means before the next one.
  const rows = [...zone.querySelectorAll<HTMLElement>('[data-plan]:not([data-drag-source])')].map((el) => {
    const { top, height } = el.getBoundingClientRect();
    return { el, top, height };
  });
  const below = among ? rowBelow(rows, y) : null;
  const last = rows.at(-1)?.el;
  return {
    target: { place, before: below?.el.dataset.plan ?? null },
    name: placeName(place, standard),
    zone,
    insert: below ? { row: below.el, at: 'before' } : last ? { row: last, at: 'end' } : undefined,
  };
}

/** Picks something up, on `pointerdown` of a card or of a row of the search. */
export function dragPlan(
  e: PointerEvent,
  grip: Element,
  {
    lifted,
    today,
    standard,
    onDrop,
  }: {
    lifted: Lifted;
    today: ISODate;
    standard: readonly string[];
    onDrop: (to: PlanDrop, copy: boolean) => void;
  },
): void {
  const { name, amount, count, parts, from, keys, copies } = lifted;
  const scroller = document.scrollingElement;
  if (!(scroller instanceof HTMLElement)) return;
  const kcal = parts.reduce((s, p) => s + p.kcal, 0);
  const protein = parts.reduce((s, p) => s + p.protein, 0);
  const found = from === null;
  dragRows<PlanDrop>(e.nativeEvent, {
    item: {
      name,
      count,
      detail:
        kcal > 0 ? [amount, fmtKcal(kcal), `${fmt0(protein)} g Protein`].filter(Boolean).join(', ') : null,
    },
    scroller,
    grip,
    free: true,
    rests: found,
    covered: HEADS_PX,
    copy: copies ? (found ? undefined : 'always') : 'key',
    sources: found
      ? [grip as HTMLElement]
      : [...document.querySelectorAll<HTMLElement>('[data-week-grid] [data-pick]')].filter((r) =>
          keys.includes(r.dataset.pick!),
        ),
    aim: (under, y) => aimAt(under, y, { today, standard, among: !copies }),
    onAim: (target, copy) => {
      if (!target) return setPreview(null);
      const to = target.place.date;
      const by = from === null ? 0 : diffDays(from, to);
      setPreview(
        shifted(
          parts.map((p) => ({ ...p, to: from === null ? to : addDays(p.date, by) })),
          copy || copies,
        ),
      );
    },
    onDrop: (to, copy) => onDrop(to, copy || copies),
  });
}
