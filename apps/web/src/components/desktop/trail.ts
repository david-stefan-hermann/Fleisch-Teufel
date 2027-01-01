/**
 * The browser history of the desktop pages knows the choice on a page too: the period (`period.tsx`) and views. Every
 * entry is remembered with what applied while it was shown; back and forward restore it.
 *
 * - `pick`: a deliberate choice is a new entry.
 * - `step`: paging. Several in a row stay one entry; paging back to where it began goes back in the history.
 * - `undo`: the same once more (a day in the heatmap): back in the history when exactly that stands there, else `pick`.
 *
 * Several choices in the same moment (day and view) are one entry. What an entry held is kept beside the history, by
 * the entry's own key and in `sessionStorage`, so it survives a reload and no entry's state is rewritten. Entries of
 * other routes are not touched. Scroll positions of the window belong to `lib/scrollPlaces.ts`.
 */
import type { AnyRouter, RouterHistory } from '@tanstack/react-router';
import { useSyncExternalStore } from 'react';
import { deskKey, onDeskAccount } from '@/lib/deskStore';

declare module '@tanstack/react-router' {
  interface HistoryState {
    /** Tells the entries of a choice apart: the address stays the same. */
    trail?: string;
  }
}

export type How = 'pick' | 'step' | 'undo';
type Values = Readonly<Record<string, unknown>>;
interface Mark {
  now: Values;
  /** What applied on the same page in the entry before, and how this one came to be. */
  was?: Values;
  by?: How;
}
interface Def {
  name: string;
  /** Only matters on this page; without it everywhere. */
  path?: string;
  /** The part that goes into the history. */
  keep: (v: never) => unknown;
  same: (a: never, b: never) => boolean;
  /** The stored value of the account. */
  load: () => unknown;
}
/** An arrival after which scroll positions are set anew: by back and forward (`pop`) or at a named place (`top`). */
export interface Arrival {
  key?: string;
  top?: number;
  pop?: boolean;
}

/** The pages that show the period (`PeriodControls`), so choosing one is a step of the browser history there. */
const DESKTOP_PATHS: ReadonlySet<string> = new Set([
  '/nutrients',
  '/overview',
  '/analysis',
  '/weight',
  '/photos',
  '/glucose',
  '/goals',
  '/trainings',
]);
export const showsPeriod = (path: string): boolean => DESKTOP_PATHS.has(path);
const MARKS = 'trail';
/** Older entries are forgotten: their pages keep the current choice. */
const MARKS_KEPT = 100;

const defs: Def[] = [];
let values: Values = {};
let arrival: Arrival = {};
/** What the page shows; on back to another page it lags until that page stands. */
let shown: { values: Values; arrival: Arrival } = { values, arrival };
let shownPath = '';
const listeners = new Set<() => void>();
const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => void listeners.delete(f);
};
function show() {
  shownPath = router?.history.location.pathname ?? '';
  if (shown.values === values && shown.arrival === arrival) return;
  shown = { values, arrival };
  listeners.forEach((f) => f());
}

// ---------------------------------------------------------------- values

function read<T>(name: string, initial: T): T {
  try {
    const raw = localStorage.getItem(deskKey(name));
    return raw === null ? initial : (JSON.parse(raw) as T);
  } catch {
    return initial;
  }
}
function write(name: string, value: unknown) {
  if (values[name] === value) return;
  values = { ...values, [name]: value };
  try {
    localStorage.setItem(deskKey(name), JSON.stringify(value));
  } catch {
    // Storage blocked: the value lasts until the reload.
  }
}

/** A value that stays in the browser and whose choice is part of the history. Once per name, outside the page. */
export function trailed<T>(
  name: string,
  initial: T,
  {
    path,
    keep = (v) => v,
    same = Object.is,
    fits = () => true,
  }: {
    path?: string;
    keep?: (v: T) => unknown;
    same?: (a: T, b: T) => boolean;
    /** Whether a value stored earlier is still usable. */
    fits?: (v: T) => boolean;
  } = {},
) {
  const load = () => {
    const old = read(name, initial);
    return fits(old) ? old : initial;
  };
  defs.push({ name, path, keep, same, load });
  values = { ...values, [name]: load() };
  shown = { values, arrival };
  return {
    use: () => useSyncExternalStore(subscribe, () => shown.values[name] as T),
    get: () => values[name] as T,
    /** `top`: where the page scrolls afterwards; without it it stays where it is. */
    set: (value: T, how: How = 'pick', top?: number) => {
      choose(how);
      write(name, value);
      if (top !== undefined) arrival = { top };
      show();
    },
  };
}

onDeskAccount(() => {
  values = Object.fromEntries(defs.map((d) => [d.name, d.load()]));
  arrival = {};
  show();
});

const at = (path: string) => defs.filter((d) => !d.path || d.path === path);
const valuesAt = (path: string): Values =>
  Object.fromEntries(at(path).map((d) => [d.name, d.keep(values[d.name] as never)]));
const sameAt = (path: string, a: Values, b: Values) =>
  at(path).every((d) => d.same(a[d.name] as never, b[d.name] as never));

// ---------------------------------------------------------------- history

let router: AnyRouter | null = null;
let marks = new Map<string, Mark>();
/** The entry on the screen; null on a route that is not a desktop page. */
let here: (Mark & { key: string; path: string }) | null = null;
/** The mark of the entry that is being pushed for a choice. */
let pending: Mark | null = null;
/** An own "back" is under way: everything else waits for it. */
let travelling = false;
let waiting: (() => void)[] = [];
let chosen: How | null = null;
let count = 0;
const leavers = new Set<(key: string) => void>();
/** Shortly before an entry is left, while its page still stands. */
export function onLeave(run: (key: string) => void) {
  leavers.add(run);
  return () => void leavers.delete(run);
}
const leave = () => {
  const key = router?.history.location.state.__TSR_key;
  if (key) leavers.forEach((f) => f(key));
};

function readMarks() {
  try {
    marks = new Map(JSON.parse(sessionStorage.getItem(deskKey(MARKS)) ?? '[]') as [string, Mark][]);
  } catch {
    marks = new Map();
  }
}
function stand(key: string, path: string, mark: Mark) {
  here = { ...mark, key, path };
  marks.delete(key);
  marks.set(key, mark);
  for (const old of [...marks.keys()].slice(0, -MARKS_KEPT)) marks.delete(old);
  try {
    sessionStorage.setItem(deskKey(MARKS), JSON.stringify([...marks]));
  } catch {
    // Storage full or blocked: after a reload back keeps the current choice.
  }
}

function choose(how: How) {
  if (!router) return;
  if (chosen === null) {
    leave();
    queueMicrotask(settle);
  }
  // Paging only counts when nothing else was chosen in the same moment.
  if (chosen === null || chosen === 'step') chosen = how;
}
function settle() {
  const how = chosen;
  chosen = null;
  if (how) enter(how);
}
function enter(how: How) {
  if (travelling) return void waiting.push(() => enter(how));
  if (!router || !here) return;
  const { key, path, was, by } = here;
  const now = valuesAt(path);
  if (sameAt(path, now, here.now)) return;
  if (was && sameAt(path, now, was) && (how === 'undo' || (how === 'step' && by === 'step'))) {
    travelling = true;
    router.history.back({ ignoreBlocker: true });
    return;
  }
  if (how === 'step' && by === 'step') return stand(key, path, { now, was, by });
  pending = { now, was: here.now, by: how };
  void router.navigate({
    to: '.',
    search: true,
    hash: true,
    state: (state) => ({ ...state, tab: undefined, trail: `${Date.now().toString(36)}.${++count}` }),
    resetScroll: false,
    ignoreBlocker: true,
  });
}

const isPlain = (v: unknown): v is object => typeof v === 'object' && v !== null;

/** Back, forward or a jump in the history arrived at another entry. */
function arrive(key: string, path: string) {
  const mark = marks.get(key);
  if (!mark) {
    stand(key, path, { now: valuesAt(path) });
  } else {
    here = { ...mark, key, path };
    for (const d of at(path)) {
      const old = values[d.name];
      const kept = mark.now[d.name];
      if (kept === undefined || d.same(old as never, kept as never)) continue;
      write(d.name, isPlain(old) && isPlain(kept) ? { ...old, ...kept } : kept);
    }
  }
  arrival = { key, pop: true };
  // Another page takes its period when it stands: the old one does not flash it.
  if (path === shownPath) show();
}

let stop: (() => void) | null = null;
/**
 * Connects the desktop pages' choices with the router's history. Call once from the desktop frame; calling it again
 * with the same router does nothing. Returns the end.
 */
export function startDesktopHistory(r: AnyRouter): () => void {
  if (router === r && stop) return stop;
  stop?.();
  router = r;
  readMarks();
  const history = r.history as RouterHistory;
  const current = () => {
    const { pathname, state } = history.location;
    return { path: pathname, key: state.__TSR_key ?? '' };
  };
  const offs = [
    history.subscribe(({ location, action }) => {
      const path = location.pathname;
      const key = location.state.__TSR_key ?? '';
      const own = pending;
      pending = null;
      if (action.type === 'PUSH' || action.type === 'REPLACE') {
        if (!DESKTOP_PATHS.has(path)) here = null;
        else if (own) stand(key, path, own);
        else if (action.type === 'REPLACE' && here?.path === path)
          stand(key, path, { was: here.was, by: here.by, now: valuesAt(path) });
        else stand(key, path, { now: valuesAt(path) });
        return;
      }
      if (travelling) {
        travelling = false;
        if (DESKTOP_PATHS.has(path)) here = { ...(marks.get(key) ?? { now: valuesAt(path) }), key, path };
        arrival = { key, pop: true };
        show();
        const rest = waiting;
        waiting = [];
        rest.forEach((f) => f());
        return;
      }
      // The question about unsaved input held "back": it is still the same entry.
      if (here?.key === key) return;
      if (!DESKTOP_PATHS.has(path)) here = null;
      else arrive(key, path);
    }),
    r.subscribe('onBeforeLoad', leave),
    r.subscribe('onBeforeRouteMount', show),
  ];
  const { path, key } = current();
  if (DESKTOP_PATHS.has(path)) stand(key, path, marks.get(key) ?? { now: valuesAt(path) });
  arrival = { key };
  show();
  stop = () => {
    for (const off of offs) off();
    router = null;
    stop = null;
    here = null;
    pending = null;
    travelling = false;
    waiting = [];
    chosen = null;
  };
  return stop;
}

export const currentArrival = () => shown.arrival;
/** Changes with every arrival: by back and forward or at a named place. */
export const useArrival = () => useSyncExternalStore(subscribe, currentArrival);
