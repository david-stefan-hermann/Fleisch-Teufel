import type { ISODate } from '@ft/shared';
import { useSyncExternalStore } from 'react';
import type { Energy } from './week';

/** What the sums of the days become if what is dragged is dropped where the pointer is. Only the feet of the days listen. */
type Preview = ReadonlyMap<ISODate, Energy>;
const NONE: Preview = new Map();

let now: Preview = NONE;
const listeners = new Set<() => void>();
const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => void listeners.delete(f);
};
export function setPreview(next: Preview | null) {
  now = next ?? NONE;
  listeners.forEach((f) => f());
}
export const usePreview = (date: ISODate): Energy | undefined =>
  useSyncExternalStore(subscribe, () => now.get(date));

/** The change per day when `parts` go `by` days on; a copy takes nothing away. */
export function shifted(parts: readonly (Energy & { date: ISODate; to: ISODate })[], copy: boolean): Preview {
  const out = new Map<ISODate, Energy>();
  const add = (date: ISODate, { kcal, protein }: Energy, sign: 1 | -1) => {
    const was = out.get(date) ?? { kcal: 0, protein: 0 };
    out.set(date, { kcal: was.kcal + sign * kcal, protein: was.protein + sign * protein });
  };
  for (const p of parts) {
    add(p.to, p, 1);
    if (!copy) add(p.date, p, -1);
  }
  return out;
}
