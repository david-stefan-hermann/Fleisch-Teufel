import { today } from './day';
import { useNavigate, useRouter } from '@tanstack/react-router';
import { knowsMeal, prepareMealTarget, type LogTarget, type MealPick, type MealRef } from '@/db/diaryMeals';
import type { UserDb } from '@/db/dexie';
import { setDiaryFocus, type DiaryFocus } from '@/features/diary/diaryScroll';
import type { IndexedHistory } from './history';

/**
 * A logging flow: from the diary through camera, search, food page or review until something is
 * logged. Back always means the page before, with one exception this module takes care of: after
 * logging, the finished forms are dropped from the history, so the diary is one step and "back"
 * from it never reopens a filled form (an invitation to log twice).
 */

const START_KEY = 'ft.logStart';

interface LogStart {
  /** `__TSR_index` of the page the flow started on (-1: not known, the flow only began a meal). */
  index: number;
  path: string;
  /** The day that page showed. */
  date: string;
  /** The new meal a step of this flow began: one flow begins at most one. */
  newMeal?: FlowMeal;
}

export interface FlowMeal {
  date: string;
  id: string;
}

/** Remembers the page a logging flow starts on (the "+" of the diary, the add sheet). */
export function rememberLogStart(history: IndexedHistory, start: { path: string; date: string }): void {
  try {
    sessionStorage.setItem(
      START_KEY,
      JSON.stringify({ ...start, index: history.location.state.__TSR_index ?? -1 } satisfies LogStart),
    );
  } catch {
    // Private mode etc.: the fallback navigation is used instead.
  }
}

/** The diary is on the screen: whatever flow was remembered is over. */
export function clearLogStart(): void {
  try {
    sessionStorage.removeItem(START_KEY);
  } catch {
    // ignore
  }
}

function readLogStart(): LogStart | null {
  try {
    const raw = sessionStorage.getItem(START_KEY);
    const s = raw ? (JSON.parse(raw) as Partial<LogStart>) : null;
    return s && typeof s.index === 'number' && typeof s.path === 'string' && typeof s.date === 'string'
      ? (s as LogStart)
      : null;
  } catch {
    return null;
  }
}

function takeLogStart(): LogStart | null {
  const start = readLogStart();
  clearLogStart();
  return start;
}

/**
 * The meal a step of the flow means (pure): `dm: 'new'` on the day the flow already began a meal is
 * that meal, so going back to the camera or the search and logging again joins it.
 */
export function flowMealFor<R extends Pick<MealRef, 'date' | 'dm'>>(
  ref: R,
  began: FlowMeal | null | undefined,
): R {
  return ref.dm === 'new' && began && began.date === ref.date ? { ...ref, dm: began.id } : ref;
}

/** After a step began a new meal: the rest of the flow logs into it (`flowMealFor`). */
export function rememberFlowMeal(meal: FlowMeal): void {
  try {
    const start = readLogStart() ?? { index: -1, path: '', date: meal.date };
    sessionStorage.setItem(START_KEY, JSON.stringify({ ...start, newMeal: meal } satisfies LogStart));
  } catch {
    // Private mode etc.: the next step begins another meal.
  }
}

/** `flowMealFor` with the remembered flow, while that meal is still there. */
export async function resolveFlowMeal<R extends MealRef>(db: UserDb, ref: R): Promise<R> {
  const began = readLogStart()?.newMeal;
  const resolved = flowMealFor(ref, began);
  if (resolved === ref || !resolved.dm || !(await knowsMeal(db, ref.date, resolved.dm))) return ref;
  return resolved;
}

/**
 * `prepareMealTarget` for a step of a logging flow: `dm: 'new'` joins the meal the flow began, and a
 * meal begun here is remembered for the next steps.
 */
export async function prepareFlowTarget(db: UserDb, ref: MealRef): Promise<LogTarget> {
  const target = await prepareMealTarget(db, await resolveFlowMeal(db, ref));
  if (target.create && target.diaryMealId) rememberFlowMeal({ date: target.date, id: target.diaryMealId });
  return target;
}

/** The part of the router `returnToDiary` needs. */
export interface LogFlowRouter {
  history: IndexedHistory;
  subscribe: (
    event: 'onResolved',
    fn: (e: { toLocation: { pathname: string; search: unknown } }) => void,
  ) => () => void;
  navigate: (opts: { to: '/'; search: { date: string }; replace: true }) => Promise<unknown>;
}

/** How long the way back may take before the form is released anyway. */
const RETURN_MS = 2000;

/**
 * After logging: back to the diary of `date`, which then shows the new rows (`focus`). When the flow
 * started on that diary, the history goes back to it (search, forms and review are gone from it);
 * otherwise (started elsewhere, another day, after a reload) the diary replaces the form. Resolves
 * once the diary is reached, so the submitting button stays busy until then.
 */
export function returnToDiary(
  router: LogFlowRouter,
  { date, focus }: { date: string; focus?: Omit<DiaryFocus, 'date'> },
): Promise<void> {
  setDiaryFocus(focus ? { date, ...focus } : null);
  const start = takeLogStart();
  const current = router.history.location.state.__TSR_index ?? -1;
  const replace = () => router.navigate({ to: '/', search: { date }, replace: true }).then(() => {});
  if (!start || start.path !== '/' || start.date !== date || start.index < 0 || start.index >= current)
    return replace();
  return new Promise<void>((resolve) => {
    const done = () => {
      off();
      clearTimeout(timer);
    };
    const off = router.subscribe('onResolved', ({ toLocation }) => {
      done();
      // The entry is not the diary of that day after all (e.g. midnight passed on an undated URL).
      const shown = (toLocation.search as { date?: string } | undefined)?.date ?? today();
      if (toLocation.pathname === '/' && shown === date) resolve();
      else void replace().then(resolve);
    });
    const timer = setTimeout(() => {
      done();
      resolve();
    }, RETURN_MS);
    router.history.go(start.index - current);
  });
}

/** For the taps that start a logging flow: remembers the current page and the day it shows. */
export function useRememberLogStart(): (date: string) => void {
  const router = useRouter();
  return (date) => rememberLogStart(router.history, { path: router.state.location.pathname, date });
}

/** `returnToDiary` with the app's router. */
export function useReturnToDiary(): (opts: Parameters<typeof returnToDiary>[1]) => Promise<void> {
  const router = useRouter();
  return (opts) =>
    returnToDiary(
      {
        history: router.history,
        subscribe: (event, fn) => router.subscribe(event, fn),
        navigate: (o) => router.navigate(o),
      },
      opts,
    );
}

/**
 * The pick of a page's `HeaderMealPicker` into its URL (`meal`, `dm`, `mn` the name of a new meal, with replace), the one way of every
 * page that logs food (the search, the food page, "Meal eintragen"): back and the following pages keep it.
 */
export function useMealPickInUrl(): (pick: MealPick) => void {
  const navigate = useNavigate();
  return (pick) =>
    void navigate({
      to: '.',
      search: (s: Record<string, unknown>) => ({ ...s, meal: pick.meal, dm: pick.dm, mn: pick.name }),
      replace: true,
      resetScroll: false,
    });
}
