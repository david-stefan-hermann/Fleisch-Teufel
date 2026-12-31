import { addDays, diffDays, KCAL_PER_KG_BODY_WEIGHT, N, round, type ISODate } from '@ft/shared';
import type { DeskData } from '../data/deskData';

export interface Week {
  from: ISODate;
  to: ISODate;
  eaten: number | null;
  need: number | null;
  /** Need minus eaten; negative is a surplus. */
  deficit: number | null;
  /** The change the deficit lets expect. */
  expected: number | null;
  /** The change of the trend weight. */
  delta: number | null;
  /** The trend weight on the last day. */
  kg: number | null;
}

const avg = (l: readonly number[]) => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : null);
const minus = (a: number | null, b: number | null) => (a === null || b === null ? null : a - b);

/**
 * A period as a row. It is calculated with the rounded figures that stand there: need minus eaten is exactly the
 * deficit, weight minus the weight of the week before exactly the change.
 */
export function weekOf(desk: DeskData, from: ISODate, to: ISODate): Week {
  const full = desk.rowsIn(from, to).filter(desk.isComplete);
  const eaten = avg(full.map((r) => desk.nutrientOf(r, N.kcal)));
  const base = desk.expenditureOn(to)?.kcal ?? null;
  const movement = avg(full.map((r) => desk.budgetOf(r) - r.targetKcal));
  const need = base === null || movement === null ? null : Math.round(base + movement);
  const deficit = minus(need, eaten === null ? null : Math.round(eaten));
  const at = (d: ISODate) => {
    const v = desk.trendOn(d);
    return v === null ? null : round(v, 2);
  };
  const days = diffDays(from, to) + 1;
  return {
    from,
    to,
    eaten: eaten === null ? null : Math.round(eaten),
    need,
    deficit,
    expected: deficit === null ? null : round((-deficit * days) / KCAL_PER_KG_BODY_WEIGHT, 2),
    delta: minus(at(to), at(addDays(from, -1))),
    kg: at(to),
  };
}
