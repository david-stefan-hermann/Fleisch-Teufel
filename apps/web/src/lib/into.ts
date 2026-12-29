import type { UseNavigateResult } from '@tanstack/react-router';
import { continueLogVisit } from './logVisit';

/**
 * Target of the food search when it is not the diary: a saved meal being edited, the ingredient
 * list of an AI photo analysis under review, or a diary group being edited (its day is the `date`
 * search param). Carried as `?into=meal:<id>` / `ai:<n>` / `group:<id>` through search → food page
 * (and barcode scan), so the normal search UI can be reused. The training search has its own
 * targets: a saved training being edited (`?into=training:<id>`) or a logged training package being
 * edited (`?into=tgroup:<id>`, its day is the `date` search param), both on `/exercise` and `/sport/$typeKey`.
 * A saved meal being logged (`?into=log:<id>:<visit>`) takes ingredients, a saved training being logged
 * (`?into=tlog:<id>:<visit>`) activities for that entry only.
 * A shopping list (`?into=shopping:<id>`) takes only the names of foods: the search page `/add` alone knows it.
 */
export type Into =
  | { kind: 'meal'; mealId: string }
  | { kind: 'log'; mealId: string; visit: string }
  | { kind: 'ai'; localId: number }
  | { kind: 'group'; groupId: string }
  | { kind: 'training'; templateId: string }
  | { kind: 'trainingLog'; templateId: string; visit: string }
  | { kind: 'trainingGroup'; groupId: string }
  | { kind: 'shopping'; listId: string };

const MEAL = /^meal:([A-Za-z0-9_-]{1,64})$/;
const LOG = /^log:([A-Za-z0-9_-]{1,64}):([A-Za-z0-9_-]{1,64})$/;
const AI = /^ai:(\d{1,9})$/;
const GROUP = /^group:([A-Za-z0-9_-]{1,64})$/;
const TRAINING = /^training:([A-Za-z0-9_-]{1,64})$/;
const TRAINING_LOG = /^tlog:([A-Za-z0-9_-]{1,64}):([A-Za-z0-9_-]{1,64})$/;
const TRAINING_GROUP = /^tgroup:([A-Za-z0-9_-]{1,64})$/;
const SHOPPING = /^shopping:([A-Za-z0-9:_.-]{1,64})$/;

/** A target of the training search: a saved training, one being logged, or a logged training package. */
export type TrainingInto = Extract<Into, { kind: 'training' | 'trainingLog' | 'trainingGroup' }>;

/** A shopping list: no editor and no diary, so the pages behind the search never see it. */
export type ShoppingInto = Extract<Into, { kind: 'shopping' }>;

/** A target that takes a food with its amount (not the training targets, not a shopping list). */
export type FoodInto = Exclude<Into, TrainingInto | ShoppingInto>;

const isTrainingInto = (p: Into): p is TrainingInto =>
  p.kind === 'training' || p.kind === 'trainingLog' || p.kind === 'trainingGroup';

const isFoodInto = (p: Into): p is FoodInto => !isTrainingInto(p) && p.kind !== 'shopping';

/** The target of the food search in a search param, or null (a training target or a shopping list is none). */
export function parseFoodInto(v: unknown): FoodInto | null {
  const p = parseInto(v);
  return p && isFoodInto(p) ? p : null;
}

/** The shopping list the search page writes on, or null. */
export function parseShoppingInto(v: unknown): ShoppingInto | null {
  const p = parseInto(v);
  return p?.kind === 'shopping' ? p : null;
}

export function parseInto(v: unknown): Into | null {
  if (typeof v !== 'string') return null;
  const m = MEAL.exec(v);
  if (m) return { kind: 'meal', mealId: m[1]! };
  const l = LOG.exec(v);
  if (l) return { kind: 'log', mealId: l[1]!, visit: l[2]! };
  const a = AI.exec(v);
  if (a) return { kind: 'ai', localId: Number(a[1]) };
  const g = GROUP.exec(v);
  if (g) return { kind: 'group', groupId: g[1]! };
  const t = TRAINING.exec(v);
  if (t) return { kind: 'training', templateId: t[1]! };
  const tl = TRAINING_LOG.exec(v);
  if (tl) return { kind: 'trainingLog', templateId: tl[1]!, visit: tl[2]! };
  const tg = TRAINING_GROUP.exec(v);
  if (tg) return { kind: 'trainingGroup', groupId: tg[1]! };
  const s = SHOPPING.exec(v);
  if (s) return { kind: 'shopping', listId: s[1]! };
  return null;
}

export function formatInto(into: Into): string {
  switch (into.kind) {
    case 'meal':
      return `meal:${into.mealId}`;
    case 'log':
      return `log:${into.mealId}:${into.visit}`;
    case 'ai':
      return `ai:${into.localId}`;
    case 'group':
      return `group:${into.groupId}`;
    case 'training':
      return `training:${into.templateId}`;
    case 'trainingLog':
      return `tlog:${into.templateId}:${into.visit}`;
    case 'trainingGroup':
      return `tgroup:${into.groupId}`;
    case 'shopping':
      return `shopping:${into.listId}`;
  }
}

/** Router validator helper of the pages behind the food search: keeps only well-formed food targets. */
export const intoParam = (v: unknown): string | undefined => {
  const p = parseFoodInto(v);
  return p ? formatInto(p) : undefined;
};

/** The same for the search page itself, which also writes on a shopping list. */
export const searchIntoParam = (v: unknown): string | undefined => {
  const p = parseShoppingInto(v);
  return p ? formatInto(p) : intoParam(v);
};

/** Router validator helper of the training search: keeps only its own well-formed targets. */
export const trainingIntoParam = (v: unknown): string | undefined => {
  const p = parseInto(v);
  return p && isTrainingInto(p) ? formatInto(p) : undefined;
};

/** What a training search adds to, or null. */
export const trainingTarget = (v: unknown): TrainingInto | null => {
  const p = parseInto(v);
  return p && isTrainingInto(p) ? p : null;
};

interface HistoryLike {
  location: { state: { __TSR_index?: number } };
  go: (delta: number) => void;
}

const START_KEY = 'ft.intoStart';

/** Remembers the screen that opened the search (meal editor / analysis), to return to it later. */
export function rememberIntoStart(history: HistoryLike): void {
  try {
    sessionStorage.setItem(START_KEY, String(history.location.state.__TSR_index ?? -1));
  } catch {
    // Private mode etc.: the fallback navigation is used instead.
  }
}

/**
 * Goes back to the screen that opened the search, dropping search/food pages from the history so
 * "back" from there does not lead into the search again. Falls back to `fallback` (e.g. after a reload).
 */
export function returnFromInto(history: HistoryLike, fallback: () => void): void {
  let start = -1;
  try {
    start = Number(sessionStorage.getItem(START_KEY) ?? -1);
    sessionStorage.removeItem(START_KEY);
  } catch {
    // ignore
  }
  const current = history.location.state.__TSR_index ?? -1;
  if (start >= 0 && current > start) history.go(start - current);
  else fallback();
}

/** Opens the screen of a target directly: the fallback of `returnFromInto` (e.g. after a reload). */
export function openTarget(
  navigate: UseNavigateResult<string>,
  target: FoodInto | TrainingInto,
  date: string,
  meal: number,
  dm?: string,
): void {
  if (target.kind === 'meal')
    void navigate({ to: '/meals/$mealId', params: { mealId: target.mealId }, replace: true });
  else if (target.kind === 'log') {
    continueLogVisit(target.visit);
    void navigate({
      to: '/meals/$mealId',
      params: { mealId: target.mealId },
      search: { date, meal, dm },
      replace: true,
    });
  } else if (target.kind === 'training')
    void navigate({ to: '/trainings/$templateId', params: { templateId: target.templateId }, replace: true });
  else if (target.kind === 'trainingLog') {
    continueLogVisit(target.visit);
    void navigate({
      to: '/trainings/$templateId',
      params: { templateId: target.templateId },
      search: { date },
      replace: true,
    });
  } else if (target.kind === 'trainingGroup')
    void navigate({
      to: '/diary-training/$groupId',
      params: { groupId: target.groupId },
      search: { date },
      replace: true,
    });
  else if (target.kind === 'group')
    void navigate({
      to: '/diary-group/$groupId',
      params: { groupId: target.groupId },
      search: { date },
      replace: true,
    });
  else void navigate({ to: '/photo', search: { date, meal, dm, review: target.localId }, replace: true });
}
