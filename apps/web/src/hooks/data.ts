import {
  latestPortions,
  isStraySteps,
  SETTINGS_ID,
  summarizeDay,
  trainingWeight,
  weightForDay,
  type DaySummary,
  type ExerciseEntry,
  type FoodEntry,
  type FoodPortion,
  type Goal,
  type ISODate,
  type Portion,
  type ResolvedTargets,
  type Settings,
  type StripMark,
  type WeightEntry,
} from '@ft/shared';
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useState } from 'react';
import { useDb } from '@/app/session';
import { marksOf } from '@/hooks/calendarData';
import { CLIPBOARD_TTL_MS, pruneClipboard, readClipboard, type AnyClipboard } from '@/db/clipboard';
import { readDay, readMealChoice, type DiaryDayMeal, type MealChoice } from '@/db/diaryMeals';
import { resolveFlowMeal } from '@/lib/logFlow';
import { readDaySums } from '@/db/calendar';
import { openPastDays } from '@/db/notes';
import type { UserDb } from '@/db/dexie';
import { DEFAULT_SETTINGS, sameButLook } from '@/db/settings';
import { nextDayStart, subscribeDayStart, today as todayOf } from '@/lib/day';
import { daySuggestions, type MealSuggestions } from '@/db/suggestions';
import { trainingHistory, type TrainingHistory } from '@/db/trainingSuggestions';

export { DEFAULT_SETTINGS };

/** The person's own portions of every food (`foodPortions`), one per name, for the rows of a list. */
export function useUserPortions(): Map<string, Portion[]> {
  const db = useDb();
  const list = useLiveQuery(() => db.foodPortions.filter((p) => !p.deleted).toArray(), [db]);
  return useMemo(() => {
    const byFood = new Map<string, FoodPortion[]>();
    for (const p of list ?? []) byFood.set(p.foodId, [...(byFood.get(p.foodId) ?? []), p]);
    return new Map([...byFood].map(([foodId, own]) => [foodId, latestPortions(own)]));
  }, [list]);
}

/**
 * The app's current day (`lib/day.ts`): it changes at the start of the day the account chose, when
 * that setting changes and when the app returns to the foreground.
 */
export function useToday(): ISODate {
  const [d, setD] = useState(() => todayOf());
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    // A timer at the boundary itself; the interval only catches a device that slept through it.
    const arm = () => {
      clearTimeout(timer);
      const wait = nextDayStart().getTime() - Date.now() + 50;
      timer = setTimeout(update, Math.min(Math.max(wait, 1000), 0x7fffffff));
    };
    const update = () => {
      setD(todayOf());
      arm();
    };
    arm();
    const id = setInterval(update, 60_000);
    const stop = subscribeDayStart(update);
    document.addEventListener('visibilitychange', update);
    return () => {
      clearTimeout(timer);
      clearInterval(id);
      stop();
      document.removeEventListener('visibilitychange', update);
    };
  }, []);
  return d;
}

const lastSettings = new WeakMap<UserDb, Settings>();

/**
 * The settings, without the look of the app (`useAppearance` and `useStored` read that): a change of the look alone gives
 * the same object again, so nobody calculates or mounts anew for it. Its `updatedAt` can then be behind the stored one;
 * 0 still says that there is no record. `undefined` while loading.
 */
export function useSettings(): Settings | undefined {
  const db = useDb();
  return useLiveQuery(async () => {
    // A record stored by an older app version lacks the fields added since: they read as their defaults.
    const now: Settings = { ...DEFAULT_SETTINGS, ...(await db.settings.get(SETTINGS_ID)), look: null };
    const last = lastSettings.get(db);
    if (last && last.updatedAt > 0 === now.updatedAt > 0 && sameButLook(last, now)) return last;
    lastSettings.set(db, now);
    return now;
  }, [db]);
}

export function useGoals(): Goal[] | undefined {
  const db = useDb();
  return useLiveQuery(() => db.goals.filter((g) => !g.deleted).sortBy('validFrom'), [db]);
}

export function useDayEntries(date: ISODate): FoodEntry[] | undefined {
  const db = useDb();
  return useLiveQuery(
    () =>
      db.foodEntries
        .where('date')
        .equals(date)
        .filter((e) => !e.deleted)
        .sortBy('loggedAt'),
    [db, date],
  );
}

/** The meals of a day, in the order the diary shows them, with the analyses waiting in each. */
export function useDayMeals(date: ISODate): DiaryDayMeal[] | undefined {
  const db = useDb();
  return useLiveQuery(() => readDay(db, date), [db, date]);
}

/** The meals a page can log into on a day, and what its `meal`, `dm` and `name` (of a new meal) stand for. */
export function useMealChoice(
  date: ISODate,
  meal: number,
  dm?: string,
  name?: string,
): MealChoice | undefined {
  const db = useDb();
  // `dm: 'new'` is the meal the running logging flow already began, like when logging (`resolveFlowMeal`).
  return useLiveQuery(
    async () => readMealChoice(db, await resolveFlowMeal(db, { date, meal, dm, name })),
    [db, date, meal, dm, name],
  );
}

export function useDayExercises(date: ISODate): ExerciseEntry[] | undefined {
  const db = useDb();
  return useLiveQuery(
    () =>
      db.exerciseEntries
        .where('date')
        .equals(date)
        // A stray steps copy (refused by the server, dropped by the next sync) never shows.
        .filter((e) => !e.deleted && !isStraySteps(e))
        .sortBy('loggedAt'),
    [db, date],
  );
}

/** "Zuletzt" of the trainings for a date and the last values per sport (`trainingHistory`). */
export function useTrainingHistory(date: ISODate, withLogged = false): TrainingHistory | undefined {
  const db = useDb();
  return useLiveQuery(() => trainingHistory(db, date, { withLogged }), [db, date, withLogged]);
}

export function useWeights(): WeightEntry[] | undefined {
  const db = useDb();
  return useLiveQuery(() => db.weightEntries.filter((w) => !w.deleted).sortBy('date'), [db]);
}

/** The weight valid on a date: the last one logged up to it, before the first entry the earliest one. */
export function useCurrentWeight(date: ISODate): number | undefined {
  const weights = useWeights();
  if (!weights) return undefined;
  return weightForDay(weights, date);
}

/**
 * The weight a training's computed kcal use on a date (`trainingWeight`: the weight of that day, the
 * standard weight only without any weighing); undefined while reading.
 */
export function useTrainingWeight(date: ISODate): { kg: number; standard: boolean } | undefined {
  const weights = useWeights();
  if (!weights) return undefined;
  return trainingWeight(weights, date);
}

export function useDayNote(date: ISODate) {
  const db = useDb();
  return useLiveQuery(async () => (await db.dayNotes.get(`n:${date}`)) ?? null, [db, date]);
}

/** Days before `before` with entries and without "Tag abgeschlossen" (`openPastDays`). */
export function useOpenPastDays(before: ISODate) {
  const db = useDb();
  return useLiveQuery(() => openPastDays(db, before), [db, before]);
}

export function useDaySummary(date: ISODate): DaySummary | undefined {
  const entries = useDayEntries(date);
  const exercises = useDayExercises(date);
  const goals = useGoals();
  const settings = useSettings();
  if (!entries || !exercises || !goals || !settings) return undefined;
  return summarizeDay({ date, entries, exercises, goals, settings });
}

/**
 * What a food, meal or diary group is measured at on a day (`NutrientBreakdown` variant `item`): the kcal at the
 * day's budget (target plus the credited training and steps, as in the calorie card), macros and micros at their
 * targets. While loading: the stand-in targets, or those without the training.
 */
export function useDayTargets(date: ISODate): ResolvedTargets {
  const exercises = useDayExercises(date);
  const goals = useGoals();
  const settings = useSettings();
  const { targets, budgetKcal } = summarizeDay({
    date,
    entries: [],
    exercises: (settings && exercises) ?? [],
    goals: goals ?? [],
    settings,
  });
  return { ...targets, kcal: budgetKcal };
}

/**
 * What the week strip draws for each day in [from, to]: food, training (steps alone are none) and
 * how it stands against its budget (`stripMark`); a day without anything has no mark. One live query, the same reading and the same marks as the calendar (`calendarData.ts`).
 */
export function useStripMarks(from: ISODate, to: ISODate): ReadonlyMap<ISODate, StripMark> | undefined {
  const db = useDb();
  const goals = useGoals();
  const settings = useSettings();
  const today = useToday();
  const sums = useLiveQuery(() => readDaySums(db, from, to), [db, from, to]);
  return useMemo(
    () => (sums && goals && settings ? marksOf(sums, goals, settings, today) : undefined),
    [sums, goals, settings, today],
  );
}

/**
 * Name and photo of saved meals by id (also deleted ones: diary groups keep showing them; `deleted`
 * tells the pin of a group to restore its meal).
 */
export function useMealInfo(
  ids: (string | null)[],
): Map<string, { id: string; name: string; photoId: string | null; deleted: boolean }> | undefined {
  const db = useDb();
  const key = [...new Set(ids.filter((id): id is string => !!id))].sort().join(',');
  return useLiveQuery(async () => {
    const list = key ? await db.meals.bulkGet(key.split(',')) : [];
    return new Map(
      list
        .filter((m) => !!m)
        .map((m) => [m.id, { id: m.id, name: m.name, photoId: m.photoId ?? null, deleted: m.deleted }]),
    );
  }, [db, key]);
}

/**
 * "Zuletzt" of every diary meal of a day (`db/suggestions.ts`, one live query for all cards): per
 * meal id (`NEXT_MEAL_KEY` for the card of a day without meals) the suggestions and the meal of the
 * day before that "Wie gestern" copies. Undefined while loading.
 */
export function useDaySuggestions(date: ISODate): Map<string, MealSuggestions> | undefined {
  const db = useDb();
  return useLiveQuery(() => daySuggestions(db, date), [db, date]);
}

const PRUNE_MARGIN_MS = 1000;

/**
 * The diary clipboard on this device (`db/clipboard.ts`); null when empty or expired, undefined while
 * loading. Deletes the content once it expires (a timer, and on return to the app: iOS stops timers in
 * the background); the live query then answers null.
 */
export function useClipboard(): AnyClipboard | null | undefined {
  const db = useDb();
  const clip = useLiveQuery(() => readClipboard(db), [db]);
  const copiedAt = clip?.copiedAt;
  // Content that had expired before the app opened is never read, only deleted here.
  useEffect(() => {
    void pruneClipboard(db);
  }, [db]);
  useEffect(() => {
    if (copiedAt === undefined) return;
    // A timer may fire a moment early against `Date.now()`; the content would then not count as
    // expired yet and stay until the app is shown again. A second later is safe.
    const timer = setTimeout(
      () => void pruneClipboard(db),
      Math.max(0, copiedAt + CLIPBOARD_TTL_MS - Date.now()) + PRUNE_MARGIN_MS,
    );
    const onVisible = () => {
      if (document.visibilityState === 'visible') void pruneClipboard(db);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [db, copiedAt]);
  return clip;
}
