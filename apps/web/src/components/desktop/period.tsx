/**
 * What the desktop pages share: one period for all evaluation pages, one selected day for all of them. Changing the
 * page loses neither. A period (or day) that ends today is kept as "today" (`end: null`), so it follows when the app's
 * day changes while the page is open, or before it is opened again.
 */
import { addDays, diffDays, isISODate, type ISODate } from '@ft/shared';
import { createContext, use, useState, type ReactNode } from 'react';
import { deskKey, deviceKey } from '@/lib/deskStore';
import { grainFor, grainsFor, type Grain } from './grain';
import { trailed, type How } from './trail';

export type PeriodKey = '1' | '7' | '30' | '90' | '180' | '365' | 'own';

export interface Period {
  key: PeriodKey;
  from: ISODate;
  to: ISODate;
  /** Days from `from` to `to`, both counted. */
  days: number;
  /** The period of equal length before; null when the data does not reach back that far. */
  prev: { from: ISODate; to: ISODate } | null;
  /** "Vergleichen" is on: charts show the period before as well. */
  compare: boolean;
}
export interface PeriodState extends Period {
  /** The first day with data; today while there is none, the start of the shown period while it loads. */
  first: ISODate;
  today: ISODate;
  setKey: (key: PeriodKey) => void;
  /** An own range, also a single day. One that ends today after 7, 30, … days counts as that length. */
  setOwn: (from: ISODate, to: ISODate) => void;
  setCompare: (on: boolean) => void;
  /** Exactly this day (for example from a chart). `top`: where the page scrolls to. */
  showDay: (day: ISODate, top?: number) => void;
  /** Like `showDay`; the same day once more leads back to the period before. */
  toggleDay: (day: ISODate) => void;
  /** One period back (-1) or forward (1). */
  step: (dir: -1 | 1) => void;
  canStep: (dir: -1 | 1) => boolean;
  /** "Werte je": the step that applies, and those the period offers (`GrainSwitch`). */
  grain: Grain;
  grains: readonly Grain[];
  setGrain: (g: Grain) => void;
  /** Whether "Werte je" was ever chosen; otherwise a page may begin differently. */
  grainChosen: boolean;
}

const PeriodContext = createContext<PeriodState | null>(null);
const DayContext = createContext<{ day: ISODate; setDay: (d: ISODate) => void } | null>(null);

interface StoredPeriod {
  key: PeriodKey;
  /** The last day; null: today. */
  end: ISODate | null;
  /** An own range. With `end: null` only its length counts. */
  own: { from: ISODate; to: ISODate } | null;
  compare: boolean;
  grain: Grain | null;
  /** The period before `toggleDay`. */
  back?: Pick<StoredPeriod, 'key' | 'end' | 'own'>;
}
const LENGTHS: ReadonlySet<string> = new Set(['7', '30', '90', '180', '365']);
const START: StoredPeriod = { key: '7', end: null, own: null, compare: false, grain: null };
const lengthOf = (own: StoredPeriod['own']) => (own ? diffDays(own.from, own.to) : 0);
const isEnd = (v: unknown) => v === null || (typeof v === 'string' && isISODate(v));

function sameRange(a: StoredPeriod, b: StoredPeriod) {
  if (a.key !== b.key || a.end !== b.end) return false;
  if (a.key !== 'own') return true;
  if (a.end === null) return lengthOf(a.own) === lengthOf(b.own);
  return a.own?.from === b.own?.from && a.own?.to === b.own?.to;
}
/** The period is part of the browser history, "Vergleichen" and "Werte je" are not. */
const storedPeriod = trailed<StoredPeriod>('period', START, {
  keep: ({ key, end, own, back }) => ({ key, end, own, back }),
  same: sameRange,
  fits: (v) =>
    isEnd(v?.end) &&
    (v.key === 'own'
      ? isISODate(v.own?.from ?? '') && isISODate(v.own?.to ?? '')
      : v.key === '1' || LENGTHS.has(v.key)),
});

/** Earlier than any day: nothing is clamped to it. */
const NO_LIMIT: ISODate = '0000-01-01';

const clamp = (d: ISODate, min: ISODate, max: ISODate) => (d < min ? min : d > max ? max : d);

function rangeOf({ key, end, own }: StoredPeriod, min: ISODate, today: ISODate) {
  if (key === 'own' && own) {
    const [from, to] = end === null ? [addDays(today, -lengthOf(own)), today] : [own.from, own.to];
    return { from: clamp(from, min, today), to: clamp(to, min, today) };
  }
  const to = clamp(end ?? today, min, today);
  return { from: clamp(addDays(to, 1 - (key === 'own' ? 7 : Number(key))), min, today), to };
}

export function PeriodProvider({
  firstDay,
  today,
  children,
}: {
  /**
   * The first day with data. `undefined` while it loads: the stored period shows as it is, and no day before it can
   * be chosen. `null` for a new account: only today exists.
   */
  firstDay: ISODate | null | undefined;
  today: ISODate;
  children: ReactNode;
}) {
  const stored = storedPeriod.use();
  /** Null: today. */
  const [picked, setPicked] = useState<ISODate | null>(null);

  const loading = firstDay === undefined;
  const min = firstDay != null && firstDay < today ? firstDay : today;
  const { from, to } = rangeOf(stored, loading ? NO_LIMIT : min, today);
  const first = loading ? from : min;
  const days = diffDays(from, to) + 1;
  const prev = { from: addDays(from, -days), to: addDays(from, -1) };
  const hasPrev = firstDay != null && prev.from >= first;
  const endOf = (d: ISODate) => (d >= today ? null : d);
  const patch = (p: Partial<StoredPeriod>, how?: How, top?: number) =>
    storedPeriod.set({ ...storedPeriod.get(), ...p }, how, top);
  // Without a first day nothing is written from what is on the screen: the stored period stays.
  const known = firstDay != null;
  const period: PeriodState = {
    key: stored.key,
    from,
    to,
    days,
    first,
    today,
    prev: hasPrev ? prev : null,
    compare: stored.compare && hasPrev,
    setKey: (key) => patch({ key, end: null }),
    setOwn: (f, t) => {
      if (!known) return;
      const [a, b] = [clamp(f, first, today), clamp(t, first, today)].sort() as [ISODate, ISODate];
      const length = String(diffDays(a, b) + 1);
      if (length === '1' || (b === today && LENGTHS.has(length)))
        patch({ key: length as PeriodKey, end: endOf(b) });
      else patch({ key: 'own', own: { from: a, to: b }, end: endOf(b) });
    },
    setCompare: (on) => patch({ compare: on }, 'note'),
    showDay: (d, top) => {
      if (known) patch({ key: '1', end: endOf(clamp(d, first, today)) }, 'pick', top);
    },
    toggleDay: (d) => {
      if (!known) return;
      const { key, end, own, back } = storedPeriod.get();
      if (key === '1' && clamp(end ?? today, first, today) === d)
        return patch({ ...(back ?? { key: '7', end: null }), back: undefined }, 'undo');
      patch({ key: '1', end: endOf(clamp(d, first, today)), back: key === '1' ? back : { key, end, own } });
    },
    grain: grainFor(days, stored.grain),
    grains: grainsFor(days),
    setGrain: (grain) => patch({ grain }, 'note'),
    grainChosen: stored.grain !== null,
    canStep: (dir) => known && (dir < 0 ? from > first : to < today),
    step: (dir) => {
      if (!known) return;
      // From what is stored now: with quick taps the last render is not there yet.
      const now = storedPeriod.get();
      const range = rangeOf(now, first, today);
      if (dir < 0 ? range.from <= first : range.to >= today) return;
      const long = diffDays(range.from, range.to);
      const by = now.key === 'own' ? long + 1 : Number(now.key);
      let next = clamp(addDays(range.to, dir * by), first, today);
      if (now.key !== 'own') return patch({ end: endOf(next) }, 'step');
      // An own range keeps its length at the first day.
      if (addDays(next, -long) < first) next = clamp(addDays(first, long), first, today);
      patch({ own: { from: addDays(next, -long), to: next }, end: endOf(next) }, 'step');
    },
  };
  const day = picked ?? today;
  const dayValue = { day, setDay: (d: ISODate) => setPicked(d === today ? null : d) };

  return (
    <PeriodContext value={period}>
      <DayContext value={dayValue}>{children}</DayContext>
    </PeriodContext>
  );
}

/** The period of the header. */
export function usePeriod(): PeriodState {
  const p = use(PeriodContext);
  if (!p) throw new Error('PeriodProvider is missing');
  return p;
}
/** The selected day, the same for all pages. */
export function useDay() {
  const d = use(DayContext);
  if (!d) throw new Error('PeriodProvider is missing');
  return d;
}

/** A value that stays in the browser, per account (hidden cards) or for the device (folded navigation). */
export function useStored<T>(
  key: string,
  initial: T,
  per: 'account' | 'device' = 'account',
): [T, (v: T) => void] {
  const name = per === 'device' ? deviceKey(key) : deskKey(key);
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(name);
      return raw === null ? initial : (JSON.parse(raw) as T);
    } catch {
      return initial;
    }
  });
  return [
    value,
    (v) => {
      setValue(v);
      try {
        localStorage.setItem(name, JSON.stringify(v));
      } catch {
        // Storage blocked: the value lasts until the reload.
      }
    },
  ];
}
