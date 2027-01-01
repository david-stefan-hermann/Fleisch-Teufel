/**
 * How the app looks, the same on every device of an account (`settings.look`): the choices of "Aussehen" (`app.*`) and
 * those of the desktop variant (`desk.*`). Every choice carries the time it was made, so two devices are merged choice
 * by choice and not as a whole: whatever version of the settings record wins, no choice of the other one is lost
 * (`absorbLook`, like `absorbWeight`). The server, the devices and the backup all go through the functions here.
 *
 * A choice nobody knows here (a newer app version) or whose value does not fit is kept and passed on; only reading
 * it (`fitsLook`) falls back to the default.
 */
import type { Settings } from './schemas.js';
import { stableStringify } from './sync.js';

export interface LookEntry {
  v: unknown;
  /** When it was chosen (epoch ms); a tiny number: it was only handed in from what a device had before (`HANDED_IN`). */
  at: number;
}
export type Look = Record<string, LookEntry>;

/** Times below any real one: a value a device had before the look was synced never beats a choice. */
export const HANDED_IN = { computer: 1, phone: 2 } as const;

/** Limits of what is kept. The app stays far below them; what is over them never reaches the database. */
export const MAX_LOOK_ENTRIES = 64;
export const MAX_LOOK_VALUE_CHARS = 24_000;
export const MAX_LOOK_CHARS = 64_000;
/** Saved views of the analysis and the length of their names (the form keeps to both). */
export const MAX_LOOK_VIEWS = 50;
export const MAX_VIEW_NAME = 40;

const KEY = /^[a-z][\w.-]{0,63}$/i;

/** JSON of a value as PostgreSQL's jsonb takes it: no NUL and no half of a surrogate pair. Null: not JSON. */
function jsonOf(v: unknown): string | null {
  try {
    return (
      JSON.stringify(v, (_, x: unknown) =>
        typeof x === 'string'
          ? x
              .replace(/[\ud800-\udfff]/gu, '')
              .split('\0')
              .join('')
          : x,
      ) ?? null
    );
  } catch {
    return null;
  }
}

/** What of `raw` can be kept: entries of the right shape within the limits, the latest first when it is too much. */
export function tidyLook(raw: unknown): Look | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const entries: [string, LookEntry, number][] = [];
  for (const [key, entry] of Object.entries(raw)) {
    const { v, at } = (entry ?? {}) as Partial<LookEntry>;
    if (!KEY.test(key) || typeof at !== 'number' || !Number.isSafeInteger(at) || at < 0) continue;
    const json = jsonOf(v);
    if (json === null || json.length > MAX_LOOK_VALUE_CHARS || /\\u(0000|d[89a-f])/i.test(json)) continue;
    entries.push([key, { v: JSON.parse(json), at }, json.length + key.length]);
  }
  entries.sort((a, b) => b[1].at - a[1].at || (a[0] < b[0] ? -1 : 1));
  const kept: Look = {};
  let count = 0;
  let size = 0;
  for (const [key, entry, chars] of entries) {
    if (count >= MAX_LOOK_ENTRIES || size + chars > MAX_LOOK_CHARS) continue;
    kept[key] = entry;
    count++;
    size += chars;
  }
  return count > 0 ? kept : null;
}

const later = (a: LookEntry | undefined, b: LookEntry) =>
  !a || b.at > a.at || (b.at === a.at && stableStringify(b.v) > stableStringify(a.v)) ? b : a;

/** Both together, of every choice the later one. The order of the two does not matter. */
export function mergeLook(a: unknown, b: unknown): Look | null {
  const merged: Look = { ...tidyLook(a) };
  for (const [key, entry] of Object.entries(tidyLook(b) ?? {})) merged[key] = later(merged[key], entry);
  return tidyLook(merged);
}

export const sameLook = (a: unknown, b: unknown) =>
  stableStringify(tidyLook(a)) === stableStringify(tidyLook(b));

/**
 * Last write wins keeps one version of the settings: this takes over the later choices of the losing one. The winner
 * comes back unchanged when it has them all, else as a version 1 ms newer, so every device gets it with its next pull.
 */
export function absorbLook(winner: Settings, loser: Settings): Settings {
  const look = mergeLook(winner.look, loser.look);
  if (sameLook(look, winner.look)) return winner;
  return { ...winner, look, updatedAt: winner.updatedAt + 1 };
}

const oneOf =
  (...values: unknown[]) =>
  (v: unknown) =>
    values.includes(v);
const isText = (max: number) => (v: unknown) => typeof v === 'string' && v.length > 0 && v.length <= max;
const isList = (max: number, item: (v: unknown) => boolean) => (v: unknown) =>
  Array.isArray(v) && v.length <= max && v.every(item);
const isBool = oneOf(true, false);
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

/** The choices this version knows, and what it can show of them. */
const KNOWN: Record<string, (v: unknown) => boolean> = {
  'app.theme': oneOf('system', 'light', 'dark'),
  'app.icon': oneOf('auto', 'light', 'dark'),
  'app.diaryMacros': oneOf('numbers', 'bar'),
  'app.weekStrip': oneOf('week', 'recent'),
  'app.weekMarks': oneOf('dots', 'ring', 'ringArc', 'field', 'fieldFrame', 'fieldFoot'),
  'app.teufelIcons': isBool,
  'app.assistantButton': isBool,
  'app.assistantSkin': (v) => typeof v === 'string' && /^[\w-]{1,64}$/.test(v),
  'app.assistantSize': oneOf('small', 'medium', 'large'),
  'desk.nav.closed': isBool,
  'desk.trainingPlan.active': isText(60),
  'desk.overview.hidden': isList(MAX_LOOK_ENTRIES, isText(40)),
  'desk.meals.basis': oneOf('100', 'portion', 'kcal'),
  'desk.foods.basis': oneOf('100', 'portion', 'kcal'),
  'desk.overview.map': oneOf('all', 'budget', 'protein', 'training', 'steps'),
  'desk.analysis.picked': isList(200, isText(60)),
  'desk.analysis.sets': isList(
    MAX_LOOK_VIEWS,
    (v) => isObject(v) && isText(MAX_VIEW_NAME)(v.name) && isList(200, isText(60))(v.keys),
  ),
  'desk.weight.days-ahead': oneOf('14', '30', '60', '120'),
  'desk.photos.mode': oneOf('side', 'slider'),
  'desk.photos.speed': oneOf('slow', 'normal', 'fast'),
  'desk.photos.scale': (v) => Number.isInteger(v) && (v as number) >= 40 && (v as number) <= 300,
  'desk.photos.size': (v) => Number.isInteger(v) && (v as number) >= 100 && (v as number) <= 600,
  'desk.glucose.days': oneOf('all', 'work', 'weekend'),
  'desk.glucose.meal': isText(200),
  'desk.period.compare': isBool,
  'desk.period.grain': oneOf(null, 'hour', 'day', 'week', 'month'),
  'desk.assistant.aside': isBool,
  'desk.assistant.place': (v) => isObject(v) && oneOf('left', 'right')(v.edge) && Number.isFinite(v.at),
};

/** Whether this version can show `v` for `key`; of a key it does not know the reader decides. */
export const fitsLook = (key: string, v: unknown) => !Object.hasOwn(KNOWN, key) || KNOWN[key]!(v);
