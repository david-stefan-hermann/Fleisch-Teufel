/**
 * Training plans: the pure half. What was done last time, what is next, finishing a session and going on with it, and
 * what the diary holds of it. The clock is in `trainingClock.ts`, two devices at once in `trainingMerge.ts`.
 *
 * A session has one version of every set: what was open when it was finished stays in the set itself (`SetCell.open`).
 */
import { EXERCISE_TYPE_MAP, isAutoTrainingKcal, metFor, trainingKcal } from './exercise.js';
import {
  CYCLE_REST,
  type ExerciseEntry,
  type PlanExercise,
  type PlanUnit,
  type RowContent,
  type SessionRow,
  type SetCell,
  type SetCells,
  type TrainingChange,
  type TrainingPlan,
  type TrainingSession,
} from './schemas.js';
import { finishClock, reopenClock } from './trainingClock.js';

// ---------------------------------------------------------------- ids

const ID_CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789';

/** Random id of a unit or an exercise (10 characters), or of a device (8, `trainingMerge.ts`). */
export function shortId(length = 10): string {
  let id = '';
  while (id.length < length)
    // 252 is the largest multiple of 36 in a byte: every character is as likely as the others.
    for (const b of crypto.getRandomValues(new Uint8Array(length * 2)))
      if (b < 252 && id.length < length) id += ID_CHARS[b % 36];
  return id;
}

/**
 * The id of a new session: the unit, the day it begins and the first number not in `taken` (all ids of this day, deleted
 * sessions too). Two devices that begin the same unit offline on one day meet in one session.
 */
export function freeSessionId(unitId: string, date: string, taken: readonly string[]): string {
  const used = new Set(taken);
  let n = 0;
  while (used.has(`ts:${unitId}:${date}:${n}`)) n++;
  return `ts:${unitId}:${date}:${n}`;
}

/** The diary entry of a session: fixed, so it can never be there twice. */
export const sessionEntryId = (sessionId: string): string => `te:${sessionId.replace(/^ts:/, '')}`;

// ---------------------------------------------------------------- values

/** Load and repetitions of one set. */
export interface SetValue {
  l: string;
  r: string;
}
/** A row without what the sync needs. */
export type SessionRowContent = Pick<SessionRow, 'sessionId' | 'exerciseId'> & RowContent;

const NOT_DONE = 'x';
const number = (s: string): number | null => {
  const n = parseFloat(s.replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};

/** Whether these values are those of a set that was done: no `x`, with repetitions, not zero of nothing. */
const isValue = ({ l, r }: SetValue): boolean =>
  l !== NOT_DONE && r !== NOT_DONE && r !== '' && !(r === '0' && (l === '0' || l === ''));

/** The values of a set that was done; null for one that was not (also one typed and never ticked). */
export function madeValue(cell: SetCell | undefined): SetValue | null {
  if (!cell?.done) return null;
  const value = { l: cell.l ?? '', r: cell.r ?? '' };
  return isValue(value) ? value : null;
}

/** A load as it is stored, null when it is none. `known`: loads of the plan, written the way they are there. */
export function cleanLoad(input: string, known: readonly string[] = []): string | null {
  const s = input.trim();
  const low = s.toLowerCase();
  if (s.length > 40) return null;
  if (!s || low === NOT_DONE) return low;
  const same = known.find((k) => k.toLowerCase() === low);
  if (same) return same;
  // A name (a band, a bar) stays as typed.
  if (/^\p{L}{2}[\p{L}\d -]*$/u.test(s)) return s;
  return /^\d+([.,]\d+)?(\s*\+\s*[\p{L}\d ]+)?$/u.test(s)
    ? s.replace('.', ',').replace(/\s*\+\s*/, '+')
    : null;
}

/** Repetitions (or seconds, "45s") as they are stored, null when they are none. */
export function cleanReps(input: string): string | null {
  const s = input.trim().toLowerCase().replace(/s$/, '');
  return s === '' || s === NOT_DONE || /^\d{1,4}$/.test(s) ? s : null;
}

/** A load that is only a name, such as a band. */
export const isTextLoad = (load: string): boolean => /^\p{L}{2}/u.test(load);

const COLORS = {
  black: ['schwarz', 'black', 'noir'],
  white: ['weiß', 'weiss', 'white'],
  grey: ['grau', 'silber', 'grey', 'gray'],
  red: ['rot', 'red'],
  orange: ['orange'],
  yellow: ['gelb', 'gold', 'yellow'],
  green: ['grün', 'gruen', 'green'],
  blue: ['blau', 'türkis', 'blue'],
  purple: ['lila', 'violett', 'purple'],
  pink: ['rosa', 'pink'],
  brown: ['braun', 'brown'],
} as const;
export type LoadColor = keyof typeof COLORS;

/** The color a load is named after ("rot", "hellblau"); null for any other. */
export function loadColor(load: string): LoadColor | null {
  const s = load.trim().toLowerCase();
  const hit = Object.entries(COLORS).find(([, words]) => words.some((w) => s.endsWith(w)));
  return hit ? (hit[0] as LoadColor) : null;
}

/** 1 more than before, -1 less, 0 the same or not comparable. Kilograms only with the same addition ("20+Mini"). */
export function compareSets(now: SetCell | undefined, before: SetCell | undefined): -1 | 0 | 1 {
  const a = madeValue(now);
  const b = madeValue(before);
  if (!a || !b) return 0;
  const reps = Math.sign((number(a.r) ?? 0) - (number(b.r) ?? 0)) as -1 | 0 | 1;
  if (a.l === b.l) return reps;
  const [x, y] = [number(a.l), number(b.l)];
  const rest = (s: string) => s.replace(/^[\d,]+/, '');
  if (x === null || y === null || rest(a.l) !== rest(b.l)) return 0;
  return x > y ? 1 : x < y ? -1 : reps;
}

/** The numbers of the exercises: a superset shares one (5A, 5B). */
export function exerciseNumbers(list: readonly Pick<PlanExercise, 'superset'>[]): string[] {
  let n = 0;
  let letter = 0;
  return list.map((e, i) => {
    const joined = i > 0 && list[i - 1]!.superset;
    letter = joined ? letter + 1 : 0;
    if (!joined) n++;
    return joined || e.superset ? `${n}${String.fromCharCode(65 + letter)}` : String(n);
  });
}

// ---------------------------------------------------------------- sets of a row

const EMPTY: SetCell = { l: null, r: null, done: false, at: null, open: null, auto: false };

/** A set after a person typed into it. */
export const typeCell = (cell: SetCell | undefined, typed: Partial<SetValue>): SetCell => ({
  ...(cell ?? EMPTY),
  ...typed,
  auto: false,
});

/** A set after it was ticked: what was only suggested is written down for good. */
export function tickCell(cell: SetCell | undefined, suggested: SetValue | undefined, at: number): SetCell {
  const own = cell?.auto && cell.l === NOT_DONE ? EMPTY : (cell ?? EMPTY);
  return {
    l: own.l ?? suggested?.l ?? '0',
    r: own.r ?? suggested?.r ?? '',
    done: true,
    at,
    open: null,
    auto: false,
  };
}

/** What was really done in a row: the exercise, or the one done instead. */
export const shownSets = (row: Pick<RowContent, 'name' | 'by' | 'sets'>): { name: string; sets: SetCells } =>
  row.by ?? row;

/** An `x` in every set. */
export function allOut(sets: SetCells): boolean {
  const cells = Object.values(sets);
  return cells.length > 0 && cells.every((c) => c.l === NOT_DONE && c.r === NOT_DONE);
}

/** Left out: by the person, or because no set was done. An added exercise that is left out is not shown at all. */
export const isLeftOut = (row: Pick<RowContent, 'name' | 'skipped' | 'by' | 'sets'>): boolean =>
  row.skipped || allOut(shownSets(row).sets);

const keys = (warmup: number, sets: number) => [
  ...Array.from({ length: warmup }, (_, i) => `W${i + 1}`),
  ...Array.from({ length: Math.max(0, sets) }, (_, i) => String(i + 1)),
];
const lastKey = (sets: SetCells, counts: (c: SetCell) => boolean) =>
  Math.max(0, ...Object.entries(sets).flatMap(([k, c]) => (/^\d/.test(k) && counts(c) ? [Number(k)] : [])));

/**
 * The sets of an exercise on a day, warm-up first. One that was done always shows, also beyond the number of sets (two
 * devices). `exercise` null: only added on this day.
 */
export function setKeysOf(
  exercise: Pick<PlanExercise, 'warmup' | 'sets'> | null,
  row: Pick<RowContent, 'name' | 'added' | 'by' | 'sets'> | undefined,
): string[] {
  const made = row ? lastKey(shownSets(row).sets, (c) => madeValue(c) !== null) : 0;
  return keys(
    row?.by ? 0 : (exercise?.warmup ?? 0),
    Math.max((exercise?.sets ?? 0) + (row?.added ?? 0), made),
  );
}

// ---------------------------------------------------------------- the past

/** A session with its rows, its date the one that counts (`effectiveSession`). */
export interface PastSession {
  session: TrainingSession;
  rows: readonly SessionRowContent[];
}
/** An exercise to look for. */
export type Wanted = Pick<PlanExercise, 'name'> & { id: string | null };

const plain = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase();

/**
 * The row an exercise was done in: by its id, else by its name, which also finds it under a new id, in another unit, done
 * instead of another one or added. Undefined: it was not done there.
 */
export function rowIn<R extends SessionRowContent>(rows: readonly R[], wanted: Wanted): R | undefined {
  const live = rows.filter((r) => !isLeftOut(r));
  const own = live.find((r) => r.exerciseId === wanted.id && !r.by);
  return own ?? live.find((r) => plain(shownSets(r).name) === plain(wanted.name));
}

/** The sets an exercise had in a session, those done only (`rowIn`). Null: it was not done there. */
export function valuesIn(
  rows: readonly SessionRowContent[],
  wanted: Wanted,
): Record<string, SetValue> | null {
  const row = rowIn(rows, wanted);
  if (!row) return null;
  return Object.fromEntries(
    Object.entries(shownSets(row).sets).flatMap(([key, cell]) => {
      const value = madeValue(cell);
      return value ? [[key, value]] : [];
    }),
  );
}

const isDone = (s: TrainingSession) => s.state === 'done' && !s.deleted;
const order = (a: TrainingSession, b: TrainingSession) =>
  a.date.localeCompare(b.date) || (a.log?.at(-1)?.t ?? 0) - (b.log?.at(-1)?.t ?? 0) || (a.id < b.id ? -1 : 1);

/** The values of an exercise in every finished session it was done in, the oldest first. */
const history = (past: readonly PastSession[], wanted: Wanted, until?: string) =>
  past
    .filter((p) => isDone(p.session) && (until === undefined || p.session.date <= until))
    .sort((a, b) => order(a.session, b.session))
    .map((p) => valuesIn(p.rows, wanted))
    .filter((sets) => sets !== null);

/**
 * What is suggested for each set: what was done the last time it was done at all, in whatever unit. An additional set
 * without a past begins with the one before. `past`: the sessions of the plan; `until`: for an older session that goes on.
 */
export function lastValues(
  past: readonly PastSession[],
  wanted: Wanted,
  setKeys: readonly string[],
  until?: string,
): Record<string, SetValue> {
  const list = history(past, wanted, until).reverse();
  const out: Record<string, SetValue> = {};
  for (const key of setKeys) {
    const value = list.find((sets) => sets[key])?.[key] ?? (/^\d/.test(key) && out[String(Number(key) - 1)]);
    if (value) out[key] = value;
  }
  return out;
}

/** Every working set at the upper end last time: time for more. */
export function readyForMore(past: readonly PastSession[], e: PlanExercise): boolean {
  const last = history(past, e).at(-1);
  if (!last || e.load === 'body') return false;
  return keys(0, e.sets).every((k) => (number(last[k]?.r ?? '') ?? -1) >= e.to);
}

/** The unit after the one done last; without an order of the units that of the plan. Null without any. */
export function nextUnit(plan: TrainingPlan, sessions: readonly TrainingSession[]): string | null {
  const units = plan.units.map((u) => u.id);
  const cycle = plan.cycle.filter((id) => id !== CYCLE_REST && units.includes(id));
  const list = cycle.length ? cycle : units;
  const last = sessions
    .filter((s) => s.planId === plan.id && isDone(s) && list.includes(s.unitId))
    .sort(order)
    .at(-1);
  return list[last ? (list.indexOf(last.unitId) + 1) % list.length : 0] ?? null;
}

// ---------------------------------------------------------------- finishing and going on

/**
 * A set when the session is finished. Ticked: stays. Else its value is taken over (`takeAll`), or it becomes an `x` that
 * remembers what was typed.
 */
function closeCell(
  cell: SetCell | undefined,
  suggested: SetValue | undefined,
  takeAll: boolean,
): { cell: SetCell; open: boolean } {
  const c = cell ?? EMPTY;
  // Nothing open, or half a value that was there before the session went on (`reopenCell`).
  if (c.done || (c.l === NOT_DONE && c.r === NOT_DONE)) return { cell: c, open: false };
  if (c.open && c.open.l === c.l && c.open.r === c.r) return { cell: { ...c, open: null }, open: false };
  const value = { l: c.l ?? suggested?.l ?? '0', r: c.r ?? suggested?.r ?? '' };
  const has = value.l !== NOT_DONE && value.r !== NOT_DONE && value.r !== '';
  const untouched = c.l === null && c.r === null;
  if (takeAll && has)
    return { cell: { ...value, done: true, at: null, open: null, auto: untouched }, open: true };
  const open = untouched ? null : { l: c.l, r: c.r };
  return { cell: { l: NOT_DONE, r: NOT_DONE, done: false, at: null, open, auto: true }, open: has };
}

/** The way back; null: the set was not touched. */
function reopenCell(c: SetCell): SetCell | null {
  if (c.auto && c.l === NOT_DONE) return c.open ? { ...EMPTY, ...c.open } : null;
  const half = !c.done && !!c.l && c.l !== NOT_DONE && !c.r;
  return half ? { ...c, open: { l: c.l, r: c.r } } : c;
}

const reopenCells = (sets: SetCells): SetCells =>
  Object.fromEntries(
    Object.entries(sets).flatMap(([key, c]) => {
      const cell = reopenCell(c);
      return cell ? [[key, cell]] : [];
    }),
  );

export interface Closed {
  session: Pick<TrainingSession, 'state' | 'log' | 'minutes' | 'unitName' | 'logged'>;
  /** A row for every exercise of the unit and every added one. Other rows of the session stay as they are. */
  rows: SessionRowContent[];
  /** Sets with a value that were not ticked. */
  open: number;
  /** Sets done, with those taken over. */
  done: number;
}

/**
 * Finishes a session. `rows`: what is stored of it, which may be nothing; `past`: the sessions of its plan. A row that
 * exists keeps its name and place: renaming an exercise changes no session.
 */
export function closeSession(p: {
  session: TrainingSession;
  rows: readonly SessionRowContent[];
  unit: PlanUnit;
  past: readonly PastSession[];
  takeAll: boolean;
  at: number;
  today: string;
}): Closed {
  let open = 0;
  let done = 0;
  const past = p.past.filter((x) => x.session.id !== p.session.id);
  const close = (row: SessionRowContent, exercise: PlanExercise | null): SessionRowContent => {
    // Left out on purpose: whatever is in it stays as it was.
    if (row.skipped) return row;
    const shown = shownSets(row);
    const setKeys = setKeysOf(exercise, row);
    const id = row.by ? null : row.exerciseId;
    const suggested = lastValues(past, { id, name: shown.name }, setKeys, p.session.date);
    const sets = { ...shown.sets };
    for (const key of setKeys) {
      const closed = closeCell(sets[key], suggested[key], p.takeAll);
      sets[key] = closed.cell;
      if (closed.open) open++;
      if (madeValue(closed.cell)) done++;
    }
    return row.by ? { ...row, by: { ...row.by, sets } } : { ...row, sets };
  };
  const rows = p.unit.exercises.map((e, position) =>
    close(
      p.rows.find((r) => r.exerciseId === e.id) ?? {
        sessionId: p.session.id,
        exerciseId: e.id,
        name: e.name,
        position,
        extra: false,
        target: null,
        added: null,
        skipped: false,
        by: null,
        sets: {},
      },
      e,
    ),
  );
  const known = new Set(rows.map((r) => r.exerciseId));
  rows.push(...p.rows.filter((r) => r.extra && !known.has(r.exerciseId)).map((r) => close(r, null)));
  return {
    session: {
      state: 'done',
      ...finishClock(p.session, p.at, p.session.date === p.today),
      unitName: p.session.unitName ?? `${p.unit.code} ${p.unit.name}`.trim().slice(0, 80),
      logged: true,
    },
    rows,
    open,
    done,
  };
}

/**
 * "Weiter trainieren": the session is open again, from its rows alone. Every set is as it was before finishing; one that
 * was ticked or taken over stays ticked. A row keeps its number of sets when the plan has another one by now. `unit`
 * null: it is gone from the plan.
 */
export function reopenSession(p: {
  session: TrainingSession;
  rows: readonly SessionRowContent[];
  unit: PlanUnit | null;
  at: number;
  today: string;
}): {
  session: Pick<TrainingSession, 'state' | 'log' | 'baseMs' | 'minutes'>;
  rows: SessionRowContent[];
} {
  const planned = new Map(p.unit?.exercises.map((e) => [e.id, e.sets]));
  const rows = p.rows.map((row): SessionRowContent => {
    if (row.skipped || !(row.extra || planned.has(row.exerciseId))) return row;
    const count = lastKey(shownSets(row).sets, () => true);
    const added = count ? count - (planned.get(row.exerciseId) ?? 0) || null : row.added;
    const sets = reopenCells(shownSets(row).sets);
    return row.by ? { ...row, added, by: { ...row.by, sets } } : { ...row, added, sets };
  });
  return {
    session: {
      state: 'open',
      ...reopenClock(p.session, p.at, p.session.date === p.today),
      minutes: null,
    },
    rows,
  };
}

// ---------------------------------------------------------------- the diary

/**
 * The session with the duration and the day that count: those of its diary entry while that lives, so a change made there
 * (on the phone, too) needs nothing of its own.
 */
export function effectiveSession(
  session: TrainingSession,
  entry: Pick<ExerciseEntry, 'deleted' | 'minutes' | 'date'> | undefined,
): TrainingSession {
  if (!entry || entry.deleted || session.state !== 'done') return session;
  return { ...session, minutes: Math.round(entry.minutes), date: entry.date };
}

const belongsInDiary = (s: TrainingSession | null): boolean =>
  !!s && !s.deleted && s.state === 'done' && s.logged === true && (s.minutes ?? 0) >= 1;

export type EntryWrite =
  | { do: 'none' }
  | { do: 'delete' }
  | { do: 'write'; data: Omit<ExerciseEntry, 'updatedAt' | 'deleted' | 'purgedAt'> };

/**
 * What a write of a session does to its diary entry, and what its `logged` becomes. `before` and `after` are effective
 * (`effectiveSession`), `entry` as stored, a deleted one too. An entry deleted in the diary stays deleted until the
 * session is finished again. Typed kcal, note, intensity and the time of logging stay.
 */
export function entryFor(p: {
  before: TrainingSession | null;
  after: TrainingSession;
  entry: ExerciseEntry | undefined;
  /** `readTrainingWeight` of the day of `after`. */
  weightKg: number;
  now: number;
}): { entry: EntryWrite; logged: boolean | null } {
  const { before, after, entry } = p;
  const live = !!entry && !entry.deleted;
  let logged = after.logged;
  if (live && after.state === 'done') logged = true;
  else if (entry?.deleted && belongsInDiary(before)) logged = false;
  if (!belongsInDiary({ ...after, logged })) return { entry: { do: live ? 'delete' : 'none' }, logged };
  const minutes = after.minutes!;
  if (live && Math.round(entry.minutes) === minutes && entry.date === after.date)
    return { entry: { do: 'none' }, logged };
  const type = EXERCISE_TYPE_MAP.get('strength')!;
  const met = entry?.met ?? metFor(type, 'moderate');
  const id = sessionEntryId(after.id);
  return {
    entry: {
      do: 'write',
      data: {
        id,
        groupId: id,
        groupName: entry?.groupName ?? after.unitName,
        typeKey: entry?.typeKey ?? type.key,
        name: entry?.name ?? type.name,
        intensity: entry?.intensity ?? 'moderate',
        met,
        minutes,
        date: after.date,
        weightKg: p.weightKg,
        kcal: entry && !isAutoTrainingKcal(entry) ? entry.kcal : trainingKcal(met, p.weightKg, minutes),
        loggedAt: entry?.loggedAt ?? after.log?.at(-1)?.t ?? p.now,
        photoIds: entry?.photoIds ?? [],
        templateId: entry?.templateId ?? null,
        note: entry?.note ?? null,
        steps: null,
        distanceM: null,
      },
    },
    logged,
  };
}

// ---------------------------------------------------------------- changes

/** German name of a set: "Satz 2", "Aufwärmsatz 1". */
export const setLabel = (key: string): string =>
  key.startsWith('W') ? `Aufwärmsatz ${key.slice(1)}` : `Satz ${key}`;

/** Where a change was made: a set of an exercise (`by`: of the one done instead), or its whole row. */
export const rowPlace = (exerciseId: string, set?: string, by = false): string =>
  `row:${exerciseId}${set ? `${by ? '/by' : ''}/${set}` : ''}`;

/**
 * The changes that go when this one is taken back: it and the newer ones of the same place (a row holds its sets), the
 * oldest first. What another device had replaced (`lost`) is no step of that chain and goes alone.
 */
export function placeBefore(all: readonly TrainingChange[], change: TrainingChange): TrainingChange[] {
  if (change.lost) return [change];
  const after = (c: TrainingChange) => c.at > change.at || (c.at === change.at && c.id >= change.id);
  return all
    .filter(
      (c) =>
        !c.deleted &&
        !c.lost &&
        c.sessionId === change.sessionId &&
        (c.place === change.place || c.place.startsWith(`${change.place}/`)) &&
        after(c),
    )
    .sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
}
