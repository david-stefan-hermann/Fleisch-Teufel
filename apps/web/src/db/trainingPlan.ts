/**
 * Training plans: every write of `trainingPlans`, `trainingSessions`, `trainingRows` and `trainingChanges`, with the diary
 * entry of a finished session, and what the hooks and the trash read. The pure half is `packages/shared/src/trainingPlan.ts`
 * and `trainingClock.ts`; two devices at once are merged by the sync (`docs/sync.md`, "Trainingsplan").
 *
 * Every write is one transaction over what is stored at that moment, never over a copy of the page, writes only what
 * differs, and hands back its `Change` for one "Rückgängig" (`notifyChanged`, `undoChange`); empty when nothing changed.
 * A write to a finished session also leaves a `trainingChanges` record, which the trash takes back (`undoStoredChange`).
 *
 * Free of `@/` aliases on purpose (the API test suite imports `db/*`).
 */
import {
  allOut,
  closeSession,
  CYCLE_REST,
  effectiveSession,
  entryFor,
  exerciseNote,
  finishClock,
  freeSessionId,
  madeValue,
  isTextLoad,
  MAX_CYCLE,
  MAX_PLAN_EXERCISES,
  MAX_PLAN_UNITS,
  MAX_SETS,
  MAX_WARMUP_SETS,
  noteWithoutSide,
  placeBefore,
  reopenClock,
  reopenSession as reopened,
  rowPlace,
  sessionEntryId,
  setKeysOf,
  setLabel,
  shortened,
  shortId,
  shownSets,
  stableStringify,
  tickCell,
  timerState,
  trainingRowId,
  typeCell,
  uuidv7,
  validLog,
  type ClockEvent,
  type Closed,
  type ISODate,
  type PastSession,
  type PlanExercise,
  type PlanUnit,
  type RowContent,
  type SessionRow,
  type SessionRowContent,
  type SetCell,
  type SetCells,
  type SetValue,
  type TrainingChange,
  type TrainingPlan,
  type TrainingSession,
} from '@ft/shared';
import type { Table } from 'dexie';
import { changing } from './change';
import type { Change, UserDb } from './dexie';
import { readTrainingWeight } from './entries';
import { deleteRecord, patchRecord, purgedFields, settleStored, upsertRecord } from './write';

/** The tables every write here may touch. */
const tables = (db: UserDb): Table[] => [
  db.trainingPlans,
  db.trainingSessions,
  db.trainingRows,
  db.trainingChanges,
  db.exerciseEntries,
  db.weightEntries,
];
const run = (db: UserDb, write: () => Promise<unknown>) => changing(db, tables(db), write);

const same = (a: unknown, b: unknown) => stableStringify(a) === stableStringify(b);
const live = <T extends { deleted: boolean }>(record: T | undefined): T | undefined =>
  record && !record.deleted ? record : undefined;

// ---------------------------------------------------------------- reading

/** An open session with its rows. */
export interface OpenSession {
  session: TrainingSession;
  rows: SessionRow[];
}

const rowsOf = async (db: UserDb, sessionId: string): Promise<SessionRow[]> =>
  (await db.trainingRows.where('sessionId').equals(sessionId).toArray())
    .filter((r) => !r.deleted)
    .sort((a, b) => a.position - b.position || (a.id < b.id ? -1 : 1));

/** Tables `readPast` and `readOpen` read, for a transaction around them. */
export const sessionTables = (db: UserDb): Table[] => [
  db.trainingSessions,
  db.trainingRows,
  db.exerciseEntries,
];

/**
 * The finished sessions of a plan, the oldest first, with the day and duration that count (`effectiveSession`). Reads
 * through `state` and session by session, so a live query on it does not run again when an open session is written.
 */
export async function readPast(
  db: UserDb,
  planId: string,
): Promise<(PastSession & { rows: SessionRow[] })[]> {
  const sessions = (await db.trainingSessions.where('state').equals('done').toArray()).filter(
    (s) => !s.deleted && s.planId === planId,
  );
  const entries = await db.exerciseEntries.bulkGet(sessions.map((s) => sessionEntryId(s.id)));
  const rows = await Promise.all(sessions.map((s) => rowsOf(db, s.id)));
  return sessions
    .map((s, i) => ({ session: effectiveSession(s, entries[i]), rows: rows[i]! }))
    .sort(
      (a, b) =>
        a.session.date.localeCompare(b.session.date) ||
        (a.session.log?.at(-1)?.t ?? 0) - (b.session.log?.at(-1)?.t ?? 0) ||
        (a.session.id < b.session.id ? -1 : 1),
    );
}

/** The open sessions of a plan (`null`: of all), the one that shows first per unit (`openSessionOf`). */
export async function readOpen(db: UserDb, planId: string | null): Promise<OpenSession[]> {
  const sessions = (await db.trainingSessions.where('state').equals('open').toArray()).filter(
    (s) => !s.deleted && (planId === null || s.planId === planId),
  );
  const open = await Promise.all(
    sessions.map(async (session) => ({ session, rows: await rowsOf(db, session.id) })),
  );
  const begun = (o: OpenSession) =>
    !!o.session.log?.length ||
    !!o.session.baseMs ||
    o.rows.some((r) => Object.values(shownSets(r).sets).some((c) => c.done));
  return open.sort(
    (a, b) =>
      Number(begun(b)) - Number(begun(a)) ||
      b.session.date.localeCompare(a.session.date) ||
      (a.session.id < b.session.id ? 1 : -1),
  );
}

/** The open session of a unit: of several (two devices) the one with ticks or time, else the later. `open`: `readOpen`. */
export const openSessionOf = (open: readonly OpenSession[], unitId: string): OpenSession | undefined =>
  open.find((o) => o.session.unitId === unitId);

/**
 * Rows of a session to show beside the exercises of its unit: those added on the day, and those of an exercise the unit
 * does not have any more, if something was entered in them.
 */
export const rowsBeside = <R extends SessionRowContent>(
  rows: readonly R[],
  unit: PlanUnit | undefined,
): R[] =>
  rows.filter(
    (r) =>
      r.extra ||
      (!unit?.exercises.some((e) => e.id === r.exerciseId) &&
        Object.values(shownSets(r).sets).some((c) => !c.auto && (c.done || c.l !== null || c.r !== null))),
  );

// ---------------------------------------------------------------- writing records

type PlanContent = Pick<TrainingPlan, 'name' | 'units' | 'cycle'>;

/** A session with the day and duration that count, as it is stored; undefined when it is gone. */
async function sessionNow(db: UserDb, id: string): Promise<TrainingSession | undefined> {
  const session = live(await db.trainingSessions.get(id));
  return session && effectiveSession(session, await db.exerciseEntries.get(sessionEntryId(id)));
}

/**
 * Writes a session and what follows from it for its diary entry (`entryFor`). `after`: on top of `sessionNow`. What was
 * done in the diary since is taken in first: this write builds on it.
 */
async function writeSession(db: UserDb, session: TrainingSession): Promise<void> {
  const after = shortened(session);
  await settleStored(db, after.id);
  const stored = await db.trainingSessions.get(after.id);
  const entry = await db.exerciseEntries.get(sessionEntryId(after.id));
  const weightKg =
    after.state === 'done' && !after.deleted ? (await readTrainingWeight(db, after.date)).kg : 0;
  const next = entryFor(after, entry ? [entry] : [], { weightKg, now: Date.now() + db.clockOffset });
  if (!stored || !same(stored, after)) await upsertRecord(db, 'trainingSessions', after.id, () => after);
  if (next && next !== entry) await upsertRecord(db, 'exerciseEntries', next.id, () => next);
}

const contentOf = (r: RowContent): RowContent => ({
  name: r.name,
  position: r.position,
  extra: r.extra,
  target: r.target ?? null,
  added: r.added ?? null,
  skipped: r.skipped,
  by: r.by ?? null,
  sets: r.sets,
});

/** Writes what a row says, null: takes it away. Only when it differs. */
async function writeRow(
  db: UserDb,
  sessionId: string,
  exerciseId: string,
  content: RowContent | null,
): Promise<void> {
  const id = trainingRowId(sessionId, exerciseId);
  const stored = live(await db.trainingRows.get(id));
  if (!content) {
    if (stored) await deleteRecord(db, 'trainingRows', id);
  } else if (!stored || !same(contentOf(stored), contentOf(content)))
    await upsertRecord(db, 'trainingRows', id, (prev) => ({
      id,
      sessionId,
      exerciseId,
      ...contentOf(content),
      seen: prev?.seen ?? null,
      marks: prev?.marks ?? null,
    }));
}

const plannedRow = (e: PlanExercise, position: number): RowContent => ({
  name: e.name,
  position,
  extra: false,
  target: null,
  added: null,
  skipped: false,
  by: null,
  sets: {},
});

/** Keeps what a change of a finished session replaced. Later than every other change of the session. */
async function keepChange(
  db: UserDb,
  c: Pick<TrainingChange, 'sessionId' | 'kind' | 'place' | 'label'> & {
    before: object | null;
    after: object | null;
  },
): Promise<void> {
  const others = await db.trainingChanges.where('sessionId').equals(c.sessionId).toArray();
  const id = uuidv7();
  await upsertRecord(db, 'trainingChanges', id, () => ({
    ...c,
    id,
    label: c.label.slice(0, 120),
    before: c.before as Record<string, unknown> | null,
    after: c.after as Record<string, unknown> | null,
    at: Math.max(Date.now() + db.clockOffset, ...others.map((o) => o.at + 1)),
    lost: null,
  }));
}

// ---------------------------------------------------------------- which session

/** The column of today: the open session of the unit, else a new one that begins with the first thing entered. */
export interface TodayOf {
  planId: string;
  unitId: string;
  /** The app's day (`lib/day.ts`). */
  today: ISODate;
}
/** A stored session (its id), open or finished, or the column of today. */
export type SessionRef = string | TodayOf;

interface Found {
  session: TrainingSession;
  /** False: only begins, nothing is stored yet. */
  stored: boolean;
  unit: PlanUnit | undefined;
}

const unitOf = async (db: UserDb, planId: string, unitId: string) =>
  (await db.trainingPlans.get(planId))?.units.find((u) => u.id === unitId);

/** Undefined: the session was deleted, or the unit of today is gone. */
async function find(db: UserDb, ref: SessionRef): Promise<Found | undefined> {
  if (typeof ref === 'string') {
    const session = await sessionNow(db, ref);
    return session && { session, stored: true, unit: await unitOf(db, session.planId, session.unitId) };
  }
  const { planId, unitId, today } = ref;
  const unit = live(await db.trainingPlans.get(planId))?.units.find((u) => u.id === unitId);
  const open = openSessionOf(await readOpen(db, planId), unitId);
  if (open) return { session: open.session, stored: true, unit };
  if (!unit) return undefined;
  const taken = await db.trainingSessions.where('id').startsWith(`ts:${unitId}:${today}:`).primaryKeys();
  const session: TrainingSession = {
    id: freeSessionId(unitId, today, taken),
    updatedAt: 0,
    deleted: false,
    planId,
    unitId,
    unitName: null,
    date: today,
    state: 'open',
    log: null,
    baseMs: null,
    minutes: null,
    logged: null,
    seen: null,
    marks: null,
    purgedAt: null,
  };
  return { session, stored: false, unit };
}

// ---------------------------------------------------------------- sets and exercises of a session

interface RowEdit {
  row: RowContent;
  exercise: PlanExercise | undefined;
  /** The session is finished. */
  done: boolean;
}

/**
 * Changes one row of a session. `edit` gets the stored row, or a new one for an exercise of the plan; null takes the row
 * away, undefined leaves all as it is. `set`: only this set is changed, so a finished session keeps the set alone.
 */
function editRow(
  db: UserDb,
  ref: SessionRef,
  exerciseId: string,
  edit: (e: RowEdit) => RowContent | null | undefined,
  set?: string,
): Promise<Change> {
  return run(db, async () => {
    const found = await find(db, ref);
    if (!found) return;
    const { session, unit } = found;
    const done = session.state === 'done';
    const position = unit?.exercises.findIndex((e) => e.id === exerciseId) ?? -1;
    const exercise = unit?.exercises[position];
    const stored = live(await db.trainingRows.get(trainingRowId(session.id, exerciseId)));
    const before = stored ? contentOf(stored) : null;
    const row = before ?? (exercise && plannedRow(exercise, position));
    if (!row) return;
    const after = edit({ row, exercise, done });
    if (after === undefined || same(after, before ?? row)) return;
    if (!found.stored) await writeSession(db, session);
    await writeRow(db, session.id, exerciseId, after);
    if (!done) return;
    const shown = after ?? row;
    const one = set !== undefined && !!before && !!after && before.skipped === after.skipped;
    await keepChange(db, {
      sessionId: session.id,
      ...(one
        ? {
            kind: 'value',
            place: rowPlace(exerciseId, set, !!shown.by),
            label: `${shownSets(shown).name}, ${setLabel(set)}`,
            before: shownSets(before).sets[set] ?? null,
            after: shownSets(after).sets[set] ?? null,
          }
        : { kind: 'row', place: rowPlace(exerciseId), label: shownSets(shown).name, before, after }),
    });
  });
}

const withSets = (row: RowContent, sets: SetCells): RowContent =>
  row.by ? { ...row, by: { ...row.by, sets } } : { ...row, sets };
/** With one set changed, null: taken away. Entering something in an exercise that was left out brings it back. */
const withCell = (row: RowContent, set: string, cell: SetCell | null): RowContent => {
  const { [set]: _, ...rest } = shownSets(row).sets;
  return withSets({ ...row, skipped: false }, cell ? { ...rest, [set]: cell } : rest);
};

/** A set of a finished session after typing: with repetitions it is done, without any value there is none. */
function pastCell(cell: SetCell | undefined, typed: Partial<CellText>): SetCell | null {
  const [wasL, wasR] = [cell?.l ?? '', cell?.r ?? ''];
  let l = typed.l === undefined ? wasL : (typed.l ?? '');
  let r = typed.r === undefined ? wasR : (typed.r ?? '');
  // A set that was not done gets its first value: the other half is open, not "x".
  if (typed.l !== undefined && l !== 'x' && typed.r === undefined && r === 'x') r = '';
  if (typed.r !== undefined && r !== 'x' && typed.l === undefined && l === 'x') l = '';
  if (!l && !r) return null;
  const next = { ...typeCell(cell, { l, r }), open: null };
  return { ...next, done: madeValue({ ...next, done: true }) !== null };
}

/** What is typed into a set; null: as if nobody had touched it, so the value of last time shows. */
export type CellText = Pick<SetCell, 'l' | 'r'>;

/**
 * Types into a set: `cleanLoad` and `cleanReps` before. In a finished session the set is done once it has repetitions (`x`:
 * not done, two empty halves: no set).
 */
export const typeSet = (
  db: UserDb,
  ref: SessionRef,
  exerciseId: string,
  set: string,
  typed: Partial<CellText>,
): Promise<Change> =>
  editRow(
    db,
    ref,
    exerciseId,
    ({ row, done }) => {
      const cell = shownSets(row).sets[set];
      const next = done ? pastCell(cell, typed) : { ...typeCell(cell, {}), ...typed };
      const now = { l: cell?.l ?? null, r: cell?.r ?? null };
      if (same({ ...now, ...typed }, now) || (!cell && !next)) return undefined;
      return withCell(row, set, next);
    },
    set,
  );

/**
 * Ticks a set, or takes the tick away (its values stay). `suggested`: what the page shows for it (`lastValues`), written down
 * for good where nobody typed.
 */
export const tickSet = (
  db: UserDb,
  ref: SessionRef,
  exerciseId: string,
  set: string,
  ticked: boolean,
  suggested?: SetValue,
): Promise<Change> =>
  editRow(
    db,
    ref,
    exerciseId,
    ({ row, done }) => {
      const cell = shownSets(row).sets[set];
      if (!!cell?.done === ticked) return undefined;
      if (ticked) return withCell(row, set, tickCell(cell, suggested, Date.now()));
      return done ? undefined : withCell(row, set, { ...cell!, done: false, at: null });
    },
    set,
  );

/** One working set more or less than now. Taking one away takes the last one with its values. */
export const changeSets = (db: UserDb, ref: SessionRef, exerciseId: string, by: 1 | -1): Promise<Change> =>
  editRow(db, ref, exerciseId, ({ row, exercise }) => {
    const count = setKeysOf(exercise ?? null, row).filter((k) => !k.startsWith('W')).length;
    const added = count + by - (exercise?.sets ?? 0);
    if (count + by < 1 || Math.abs(added) > MAX_SETS) return undefined;
    const next = { ...row, added: added || null };
    if (by > 0) return next;
    const { [String(count)]: _, ...sets } = shownSets(row).sets;
    return withSets(next, sets);
  });

/**
 * Leaves an exercise out, or takes it back in. Its sets keep what was entered. One that counts as left out because of its
 * x alone (in a finished session: because no set was done) gets those sets back, empty.
 */
export const skipExercise = (
  db: UserDb,
  ref: SessionRef,
  exerciseId: string,
  skipped: boolean,
): Promise<Change> =>
  editRow(db, ref, exerciseId, ({ row, done }) => {
    if (skipped || (!done && (row.skipped || !allOut(shownSets(row).sets)))) return { ...row, skipped };
    const sets = Object.entries(shownSets(row).sets).filter(([, c]) => c.l !== 'x' || c.r !== 'x');
    return withSets({ ...row, skipped }, Object.fromEntries(sets));
  });

export type Replacement = Omit<NonNullable<RowContent['by']>, 'sets'>;
/**
 * Another exercise instead of this one on this day; null: the exercise itself again. Sets of a replacement go along to the
 * next one, those of the exercise stay with it. In a finished session they were those of the replacement all along.
 */
export const swapExercise = (
  db: UserDb,
  ref: SessionRef,
  exerciseId: string,
  by: Replacement | null,
): Promise<Change> =>
  editRow(db, ref, exerciseId, ({ row, done }) => ({
    ...row,
    skipped: by ? false : row.skipped,
    by: by && { ...by, sets: row.by?.sets ?? (done ? row.sets : {}) },
  }));

export interface ExtraExercise {
  name: string;
  sets: number;
  from: number;
  to: number;
  seconds: boolean;
}
/** An exercise only for this day, after the others. */
export async function addExercise(
  db: UserDb,
  ref: SessionRef,
  { name, sets, ...target }: ExtraExercise,
): Promise<{ change: Change; exerciseId: string }> {
  const exerciseId = shortId();
  const change = await run(db, async () => {
    const found = await find(db, ref);
    if (!found) return;
    const { session, unit } = found;
    const rows = await rowsOf(db, session.id);
    const last = Math.max((unit?.exercises.length ?? 0) - 1, ...rows.map((r) => r.position));
    const row: RowContent = {
      ...{ name, position: last + 1, extra: true, target, added: sets },
      ...{ skipped: false, by: null, sets: {} },
    };
    if (!found.stored) await writeSession(db, session);
    await writeRow(db, session.id, exerciseId, row);
    if (session.state === 'done')
      await keepChange(db, {
        ...{ sessionId: session.id, kind: 'row', place: rowPlace(exerciseId), label: name },
        ...{ before: null, after: row },
      });
  });
  return { change, exerciseId };
}

/** Takes an exercise that was added on the day away again, with its sets. */
export const removeAddedExercise = (db: UserDb, ref: SessionRef, exerciseId: string): Promise<Change> =>
  editRow(db, ref, exerciseId, ({ row }) => (row.extra ? null : undefined));

// ---------------------------------------------------------------- the clock

const push = (s: TrainingSession, kind: ClockEvent['kind'], at: number): TrainingSession => ({
  ...s,
  log: [...(s.log ?? []), { t: Math.max(at, s.log?.at(-1)?.t ?? 0), kind }],
});

/** Only one clock runs. */
async function pauseOthers(db: UserDb, own: string | null, at: number, planId: string | null = null) {
  for (const { session } of await readOpen(db, planId))
    if (session.id !== own && timerState(session.log) === 'running')
      await writeSession(db, push(session, 'pause', at));
}

/** Starts, pauses or resumes the clock of an open session; a clock that runs elsewhere is paused. */
export const tapClock = (db: UserDb, ref: SessionRef, at = Date.now()): Promise<Change> =>
  run(db, async () => {
    const found = await find(db, ref);
    if (found?.session.state !== 'open') return;
    const { session } = found;
    if (timerState(session.log) === 'running') return writeSession(db, push(session, 'pause', at));
    await pauseOthers(db, session.id, at);
    const next = { ...session };
    // An end in an open session (two devices) is only a pause.
    if (next.log?.at(-1)?.kind === 'end')
      next.log = [...next.log.slice(0, -1), { ...next.log.at(-1)!, kind: 'pause' }];
    await writeSession(db, push(next, next.log?.length ? 'resume' : 'start', at));
  });

const timeOf = ({ log, baseMs, minutes }: TrainingSession) => ({ log, baseMs, minutes });

/** Writes the time of a session; of a finished one with the change. */
async function writeTime(db: UserDb, session: TrainingSession, time: Partial<ReturnType<typeof timeOf>>) {
  const next = { ...session, ...time };
  if (same(timeOf(next), timeOf(session))) return;
  await writeSession(db, next);
  if (session.state === 'done')
    await keepChange(db, {
      ...{ sessionId: session.id, kind: 'time', place: 'time', label: 'Dauer' },
      ...{ before: timeOf(session), after: timeOf(next) },
    });
}

/**
 * Changes the events of the clock (a forgotten pause: `addPause`). `edit` gets the log as stored and answers null when it
 * does not fit: nothing is written, as with a log that is not valid (`validLog`). A finished session gets the duration of it.
 */
export const editLog = (
  db: UserDb,
  ref: SessionRef,
  edit: (log: readonly ClockEvent[]) => readonly ClockEvent[] | null,
  at = Date.now(),
): Promise<Change> =>
  run(db, async () => {
    const session = (await find(db, ref))?.session;
    const edited = session && edit(session.log ?? []);
    if (!edited || !validLog(edited, at)) return;
    const log = edited.length ? [...edited] : null;
    const { minutes } = finishClock({ log, baseMs: session.baseMs }, at, false);
    await writeTime(db, session, { log, ...(session.state === 'done' && { minutes }) });
  });

/** The duration of a finished session, null: none. Below one minute it has no entry in the diary. */
export const editMinutes = (db: UserDb, sessionId: string, minutes: number | null): Promise<Change> =>
  run(db, async () => {
    const session = await sessionNow(db, sessionId);
    if (session?.state === 'done') await writeTime(db, session, { minutes });
  });

/** The day of a session, with its diary entry. */
export const editDate = (db: UserDb, sessionId: string, date: ISODate): Promise<Change> =>
  run(db, async () => {
    const session = await sessionNow(db, sessionId);
    if (session) await writeDate(db, session, date);
  });
async function writeDate(db: UserDb, session: TrainingSession, date: ISODate) {
  if (session.date === date) return;
  await writeSession(db, { ...session, date });
  if (session.state === 'done')
    await keepChange(db, {
      ...{ sessionId: session.id, kind: 'date', place: 'date', label: 'Datum' },
      ...{ before: { date: session.date }, after: { date } },
    });
}

// ---------------------------------------------------------------- finishing, going on, deleting

export interface FinishOptions {
  /** True: every open set gets the value shown for it, false: it becomes "x". */
  takeAll: boolean;
  today: ISODate;
  at?: number;
}

async function closed(db: UserDb, ref: SessionRef, opts: FinishOptions) {
  const found = await find(db, ref);
  // Nothing begun (a second click after the first one finished it): nothing to finish.
  if (!found?.stored || found.session.state !== 'open') return undefined;
  const { session, unit } = found;
  const done = closeSession({
    session,
    rows: await rowsOf(db, session.id),
    unit: unit ?? { id: session.unitId, code: 'Training', name: '', exercises: [] },
    past: await readPast(db, session.planId),
    takeAll: opts.takeAll,
    at: opts.at ?? Date.now(),
    today: opts.today,
  });
  return { session, done };
}

/** What finishing would do: the sets still open (the page asks what becomes of them) and those done. */
export const previewFinish = (
  db: UserDb,
  ref: SessionRef,
  opts: FinishOptions,
): Promise<Pick<Closed, 'open' | 'done'>> =>
  db.transaction('r', [db.trainingPlans, ...sessionTables(db)], async () => {
    const result = await closed(db, ref, opts);
    return { open: result?.done.open ?? 0, done: result?.done.done ?? 0 };
  });

/** "Beenden": the session with a row for every exercise, and its diary entry when it took a minute or more. */
export const finishSession = (db: UserDb, ref: SessionRef, opts: FinishOptions): Promise<Change> =>
  run(db, async () => {
    const result = await closed(db, ref, opts);
    if (!result) return;
    const { session, done } = result;
    await writeSession(db, { ...session, ...done.session });
    for (const row of done.rows) await writeRow(db, session.id, row.exerciseId, row);
  });

/** "Weiter trainieren": the session is open again, its diary entry goes until it is finished. */
export const reopenSession = (
  db: UserDb,
  sessionId: string,
  { today, at = Date.now() }: { today: ISODate; at?: number },
): Promise<Change> =>
  run(db, async () => {
    const session = await sessionNow(db, sessionId);
    if (session?.state !== 'done') return;
    const unit = (await unitOf(db, session.planId, session.unitId)) ?? null;
    const open = reopened({ session, rows: await rowsOf(db, sessionId), unit, at, today });
    const next = { ...session, ...open.session };
    if (timerState(next.log) === 'running') await pauseOthers(db, sessionId, at);
    await writeSession(db, next);
    for (const row of open.rows) await writeRow(db, sessionId, row.exerciseId, row);
  });

/** Deletes a session, open or finished: into the trash, its diary entry goes. Its rows and changes live on with it. */
export const deleteSession = (db: UserDb, sessionId: string): Promise<Change> =>
  run(db, async () => {
    const session = await sessionNow(db, sessionId);
    if (session) await writeSession(db, { ...session, deleted: true });
  });

/** Brings a deleted session back, with its diary entry unless that was deleted in the diary. */
export const restoreSession = (db: UserDb, sessionId: string): Promise<Change> =>
  run(db, async () => {
    const stored = await db.trainingSessions.get(sessionId);
    if (!stored?.deleted) return;
    const entry = await db.exerciseEntries.get(sessionEntryId(sessionId));
    await writeSession(db, effectiveSession({ ...stored, deleted: false, purgedAt: null }, entry));
  });

// ---------------------------------------------------------------- taking back a stored change

const PLACE = /^row:([a-z0-9]{10})(?:\/(by\/)?(W?\d+))?$/;
type Cells = Record<string, SetCell>;
const saysCell = (c: SetCell | null | undefined) => (c && (c.l || c.r) ? [c.l, c.r, c.done] : null);
const saysCells = (sets: Cells) =>
  Object.fromEntries(Object.entries(sets).flatMap(([k, c]) => (saysCell(c) ? [[k, saysCell(c)]] : [])));
/** What a row says to a person: without what finishing and going on with the session leave in it. */
const saysRow = (r: RowContent | null) =>
  r && {
    skipped: r.skipped,
    added: r.added ?? 0,
    sets: saysCells(r.sets),
    by: r.by && { ...r.by, clip: null, sets: saysCells(r.by.sets) },
  };

/** The clock another device had (`lost`) as it fits the session now. */
function timeBack(session: TrainingSession, before: ReturnType<typeof timeOf>) {
  const time = { log: before.log ?? null, baseMs: before.baseMs ?? null, minutes: before.minutes ?? null };
  // A duration changed in the diary has no clock: that of the finished session stays.
  if (session.state === 'done' && !time.log && time.baseMs === null)
    return { log: session.log ?? null, baseMs: session.baseMs ?? null, minutes: time.minutes };
  const end = time.log?.at(-1);
  if (session.state === 'open')
    return end?.kind === 'end' || time.minutes !== null
      ? { ...reopenClock(time, end?.t ?? 0, false), minutes: null }
      : time;
  if (time.minutes !== null || end?.kind === 'end' || (!end && time.baseMs === null)) return time;
  // That device had not finished: its clock ended when this session did.
  const at = Math.max(end?.t ?? 0, session.log?.at(-1)?.t ?? 0);
  return { ...time, ...finishClock(time, at, end?.kind !== 'pause') };
}

/**
 * "Rückgängig" in the trash: puts back what a change replaced and removes it with the newer ones of the same place. Null
 * when the place does not hold any more what they left there ("Inzwischen geändert"): nothing is written.
 *
 * A value another device had (`lost`) is put back in any case, and what stood there becomes a change itself.
 */
export async function undoStoredChange(db: UserDb, changeId: string): Promise<Change | null> {
  let done = false;
  const change = await run(db, async () => {
    const c = live(await db.trainingChanges.get(changeId));
    const session = c && (await sessionNow(db, c.sessionId));
    if (!c || !session || (session.state === 'open' && !c.lost)) return;
    done = c.lost ? await putBackLost(db, session, c) : await putBack(db, session, c);
  });
  return done ? change : null;
}

async function putBack(db: UserDb, session: TrainingSession, c: TrainingChange): Promise<boolean> {
  const all = await db.trainingChanges.where('sessionId').equals(session.id).toArray();
  const chain = placeBefore(all, c);
  if (c.kind === 'date') {
    if (session.date !== (chain.at(-1)!.after as { date: ISODate }).date) return false;
    await writeSession(db, { ...session, date: (c.before as { date: ISODate }).date });
  } else if (c.kind === 'time') {
    const after = chain.at(-1)!.after as ReturnType<typeof timeOf>;
    if (session.minutes !== (after.minutes ?? null) || !same(session.log, after.log ?? null)) return false;
    await writeSession(db, { ...session, ...(c.before as ReturnType<typeof timeOf>) });
  } else {
    const exerciseId = PLACE.exec(c.place)![1]!;
    const stored = live(await db.trainingRows.get(trainingRowId(session.id, exerciseId)));
    let row = stored ? contentOf(stored) : null;
    // Step by step back: each has to find what it left there.
    for (const step of chain.reverse()) {
      const [, , by, set] = PLACE.exec(step.place)!;
      if (!set) {
        if (!same(saysRow(row), saysRow(step.after as RowContent | null))) return false;
        row = step.before as RowContent | null;
        continue;
      }
      const sets: Cells | undefined = by ? row?.by?.sets : row?.sets;
      if (!row || !sets || !same(saysCell(sets[set]), saysCell(step.after as SetCell | null))) return false;
      row = withPlace(row, !!by, set, step.before as SetCell | null);
    }
    await writeRow(db, session.id, exerciseId, row);
  }
  for (const step of chain) await removeChange(db, step.id);
  return true;
}

function withPlace(row: RowContent, by: boolean, set: string, cell: SetCell | null): RowContent {
  const { [set]: _, ...rest } = by ? row.by!.sets : row.sets;
  const sets = cell ? { ...rest, [set]: cell } : rest;
  return by ? { ...row, by: { ...row.by!, sets } } : { ...row, sets };
}

const removeChange = (db: UserDb, id: string) =>
  patchRecord(db, 'trainingChanges', id, { deleted: true, ...purgedFields(db, 'trainingChanges') });

async function putBackLost(db: UserDb, session: TrainingSession, c: TrainingChange): Promise<boolean> {
  await removeChange(db, c.id);
  const sessionId = session.id;
  const keep = { sessionId, label: c.label };
  if (c.kind === 'date') {
    const before = c.before as { date: ISODate };
    if (before.date === session.date) return true;
    await writeSession(db, { ...session, ...before });
    await keepChange(db, {
      ...keep,
      kind: 'date',
      place: 'date',
      before: { date: session.date },
      after: before,
    });
    return true;
  }
  if (c.kind === 'time') {
    const next = { ...session, ...timeBack(session, c.before as ReturnType<typeof timeOf>) };
    await writeSession(db, next);
    await keepChange(db, {
      ...keep,
      kind: 'time',
      place: 'time',
      before: timeOf(session),
      after: timeOf(next),
    });
    return true;
  }
  const [, exerciseId, by, set] = PLACE.exec(c.place) as unknown as [string, string, string?, string?];
  const stored = live(await db.trainingRows.get(trainingRowId(sessionId, exerciseId)));
  const now = stored ? contentOf(stored) : null;
  if (!set) {
    const row = contentOf(c.before as RowContent);
    await writeRow(db, sessionId, exerciseId, row);
    await keepChange(db, { ...keep, kind: 'row', place: rowPlace(exerciseId), before: now, after: row });
    return true;
  }
  let cell = c.before as SetCell;
  // A finished session has no set that is only typed: with repetitions it was done.
  if (session.state === 'done' && !cell.done)
    cell = { ...cell, done: madeValue({ ...cell, done: true }) !== null };
  const name = c.label.slice(0, -`, ${setLabel(set)}`.length);
  const fresh: RowContent = {
    ...{ name, position: 0, extra: true, target: null, added: null },
    ...{ skipped: false, by: null, sets: {} },
  };
  let row = now ?? fresh;
  // The exercise it was done in instead is another one by now, or none: it comes back with the set.
  const swapped = !!by && row.by?.name !== name;
  if (swapped) row = { ...row, by: { name, clip: null, from: 0, to: 0, seconds: false, sets: {} } };
  const next = { ...withPlace(row, !!by, set, cell), skipped: false };
  await writeRow(db, sessionId, exerciseId, next);
  await keepChange(
    db,
    swapped || !now || now.skipped
      ? { ...keep, kind: 'row', place: rowPlace(exerciseId), before: now, after: next }
      : {
          ...keep,
          kind: 'value',
          place: c.place,
          before: (by ? now.by!.sets : now.sets)[set] ?? null,
          after: cell,
        },
  );
  return true;
}

// ---------------------------------------------------------------- the plan

/** A plan to begin with: units and exercises get their ids here. */
export interface NewPlan {
  name: string;
  units?: { code: string; name: string; exercises: Omit<PlanExercise, 'id'>[] }[];
}

/** A new plan, its units in turn. */
export async function createPlan(
  db: UserDb,
  { name, units = [] }: NewPlan,
): Promise<{ change: Change; planId: string }> {
  const planId = uuidv7();
  const made = units.map((u) => ({
    ...u,
    id: shortId(),
    exercises: u.exercises.map((e) => ({ ...e, id: shortId() })),
  }));
  const change = await run(db, () =>
    upsertRecord(db, 'trainingPlans', planId, () => ({
      ...{ id: planId, name, units: made },
      cycle: made.map((u) => u.id),
    })),
  );
  return { change, planId };
}

/**
 * Changes a plan: `edit` changes a copy of what is stored. No session is touched: what was done keeps its rows and names.
 * An entry of the order whose unit is gone goes with it.
 */
export const editPlan = (db: UserDb, planId: string, edit: (plan: PlanContent) => void): Promise<Change> =>
  run(db, async () => {
    const stored = live(await db.trainingPlans.get(planId));
    if (!stored) return;
    const before = { name: stored.name, units: stored.units, cycle: stored.cycle };
    const plan = structuredClone(before);
    edit(plan);
    plan.cycle = plan.cycle.filter((id) => id === CYCLE_REST || plan.units.some((u) => u.id === id));
    if (!same(before, plan)) await patchRecord(db, 'trainingPlans', planId, plan);
    // An open session still has to say what it was.
    const gone = before.units.filter((u) => !plan.units.some((x) => x.id === u.id));
    for (const { session } of gone.length ? await readOpen(db, planId) : []) {
      const unit = gone.find((u) => u.id === session.unitId);
      if (unit && !session.unitName)
        await writeSession(db, { ...session, unitName: `${unit.code} ${unit.name}`.trim().slice(0, 80) });
    }
  });

export const renamePlan = (db: UserDb, planId: string, name: string): Promise<Change> =>
  editPlan(db, planId, (p) => void (p.name = name));

const at = <T>(list: T[], index: number | undefined, item: T) =>
  void list.splice(index ?? list.length, 0, item);
const takeOut = <T extends { id: string }>(list: T[], id: string): T | undefined => {
  const i = list.findIndex((x) => x.id === id);
  return i < 0 ? undefined : list.splice(i, 1)[0];
};

export interface RemovedUnit {
  unitId: string;
  /** "A1 Rücken", as the last finished session of it says. */
  name: string;
  lastDate: ISODate;
}

/** The finished sessions of the units the plan does not have any more, by unit, the oldest first. */
async function orphaned(db: UserDb, plan: TrainingPlan) {
  const units = new Map<string, Awaited<ReturnType<typeof readPast>>>();
  for (const past of await readPast(db, plan.id)) {
    const id = past.session.unitId;
    if (!plan.units.some((u) => u.id === id)) units.set(id, [...(units.get(id) ?? []), past]);
  }
  return units;
}

/** Units taken out of a plan whose finished sessions still live, the last trained first. */
export async function removedUnits(db: UserDb, planId: string): Promise<RemovedUnit[]> {
  const plan = live(await db.trainingPlans.get(planId));
  if (!plan) return [];
  return [...(await orphaned(db, plan))]
    .map(([unitId, sessions]) => {
      const last = sessions.at(-1)!.session;
      return { unitId, name: last.unitName || 'Einheit', lastDate: last.date };
    })
    .sort((a, b) => b.lastDate.localeCompare(a.lastDate));
}

const workingSets = (row: SessionRow) => Object.keys(row.sets).filter((k) => !k.startsWith('W')).length;

/** An exercise as the row of its last session knows it. */
function exerciseOf(row: SessionRow): PlanExercise {
  const cells = Object.values(row.sets);
  const loads = cells.map((c) => c.l ?? '').filter((l) => l && l !== 'x');
  const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n));
  return {
    id: row.exerciseId,
    name: row.name,
    warmup: clamp(Object.keys(row.sets).length - workingSets(row), 0, MAX_WARMUP_SETS),
    sets: clamp(workingSets(row) || 2, 1, MAX_SETS),
    ...(row.target ?? { from: 8, to: 12, seconds: false }),
    perSide: false,
    load: loads.length
      ? loads.every(isTextLoad)
        ? 'band'
        : 'kg'
      : cells.some((c) => c.r && c.r !== 'x')
        ? 'body'
        : 'kg',
    superset: false,
    alt: null,
    note: '',
    clip: null,
  };
}

/**
 * Puts a removed unit back under its id, so that its sessions are its own again. Its exercises are those of its last
 * finished session, as far as the rows know them; one that lives on in another unit stays there.
 */
export async function restoreUnit(db: UserDb, planId: string, unitId: string): Promise<Change> {
  const plan = live(await db.trainingPlans.get(planId));
  const sessions = plan && (await orphaned(db, plan)).get(unitId);
  const last = sessions?.at(-1);
  if (!plan || !last || plan.units.length >= MAX_PLAN_UNITS) return [];
  const [code = '', ...rest] = (last.session.unitName || 'Einheit').split(' ');
  const taken = new Set(plan.units.flatMap((u) => u.exercises.map((e) => e.id)));
  const rows: SessionRow[] = last.rows;
  const exercises = rows
    .filter((r) => !r.extra && !taken.has(r.exerciseId))
    .slice(0, MAX_PLAN_EXERCISES)
    .map(exerciseOf);
  return editPlan(db, planId, (p) => {
    p.units.push({ id: unitId, code: code.slice(0, 12), name: rest.join(' ').slice(0, 60), exercises });
    if (p.cycle.length < MAX_CYCLE) p.cycle.push(unitId);
  });
}

/** A new unit at the end, also of the order. */
export async function addUnit(
  db: UserDb,
  planId: string,
  unit: Pick<PlanUnit, 'code' | 'name'>,
): Promise<{ change: Change; unitId: string }> {
  const unitId = shortId();
  const change = await editPlan(db, planId, (p) => {
    p.units.push({ ...unit, id: unitId, exercises: [] });
    if (p.cycle.length < MAX_CYCLE) p.cycle.push(unitId);
  });
  return { change, unitId };
}
export const changeUnit = (
  db: UserDb,
  planId: string,
  unitId: string,
  patch: Partial<Pick<PlanUnit, 'code' | 'name'>>,
): Promise<Change> =>
  editPlan(db, planId, (p) => void Object.assign(p.units.find((u) => u.id === unitId) ?? {}, patch));
export const removeUnit = (db: UserDb, planId: string, unitId: string): Promise<Change> =>
  editPlan(db, planId, (p) => void takeOut(p.units, unitId));
/** `index`: its place without itself. */
export const moveUnit = (db: UserDb, planId: string, unitId: string, index: number): Promise<Change> =>
  editPlan(db, planId, (p) => {
    const unit = takeOut(p.units, unitId);
    if (unit) at(p.units, index, unit);
  });

/** The order of the units, `CYCLE_REST` for a day without training. */
export const setCycle = (db: UserDb, planId: string, cycle: readonly string[]): Promise<Change> =>
  editPlan(db, planId, (p) => void (p.cycle = [...cycle]));

const exerciseIn = (p: PlanContent, id: string) =>
  p.units.flatMap((u) => u.exercises).find((e) => e.id === id);

/** A new exercise of a unit, at the end or at `index`. */
export async function addPlanExercise(
  db: UserDb,
  planId: string,
  unitId: string,
  exercise: Omit<PlanExercise, 'id'>,
  index?: number,
): Promise<{ change: Change; exerciseId: string }> {
  const exerciseId = shortId();
  const change = await editPlan(db, planId, (p) => {
    const unit = p.units.find((u) => u.id === unitId);
    if (unit) at(unit.exercises, index, { ...exercise, id: exerciseId });
  });
  return { change, exerciseId };
}
/** Other values or another name for the same exercise: its past stays with it. */
export const changeExercise = (
  db: UserDb,
  planId: string,
  exerciseId: string,
  patch: Partial<Omit<PlanExercise, 'id'>>,
): Promise<Change> => editPlan(db, planId, (p) => void Object.assign(exerciseIn(p, exerciseId) ?? {}, patch));
/** The note as it was typed; empty: none. "je Seite" stays as long as the exercise is done per side. */
export const setNote = (db: UserDb, planId: string, exerciseId: string, note: string): Promise<Change> =>
  editPlan(db, planId, (p) => {
    const e = exerciseIn(p, exerciseId);
    if (e) e.note = exerciseNote({ note, perSide: e.perSide });
  });
/** Done per side or not: the note gets "je Seite" in front or loses it, the rest of it stays. */
export const setPerSide = (
  db: UserDb,
  planId: string,
  exerciseId: string,
  perSide: boolean,
): Promise<Change> =>
  editPlan(db, planId, (p) => {
    const e = exerciseIn(p, exerciseId);
    if (!e) return;
    e.perSide = perSide;
    e.note = perSide ? exerciseNote(e) : noteWithoutSide(e.note);
  });
/** Another exercise in its place, with an id of its own: the past of the old one is not its past. */
export async function replaceExercise(
  db: UserDb,
  planId: string,
  exerciseId: string,
  patch: Partial<Omit<PlanExercise, 'id'>> & Pick<PlanExercise, 'name'>,
): Promise<{ change: Change; exerciseId: string }> {
  const id = shortId();
  const change = await editPlan(
    db,
    planId,
    (p) => void Object.assign(exerciseIn(p, exerciseId) ?? {}, patch, { id }),
  );
  return { change, exerciseId: id };
}
export const removeExercise = (db: UserDb, planId: string, exerciseId: string): Promise<Change> =>
  editPlan(db, planId, (p) => void p.units.forEach((u) => takeOut(u.exercises, exerciseId)));
/** Within its unit or into another one. `index`: its place there without itself. */
export const moveExercise = (
  db: UserDb,
  planId: string,
  exerciseId: string,
  unitId: string,
  index?: number,
): Promise<Change> =>
  editPlan(db, planId, (p) => {
    const target = p.units.find((u) => u.id === unitId);
    const exercise = target && p.units.map((u) => takeOut(u.exercises, exerciseId)).find((e) => !!e);
    if (exercise) at(target.exercises, index, exercise);
  });

/**
 * A copy of a plan with its finished sessions, all under new ids. None of them gets a diary entry (`logged` null), also
 * not when it is changed later.
 */
export async function duplicatePlan(
  db: UserDb,
  planId: string,
  name: string,
): Promise<{ change: Change; planId: string }> {
  const copyId = uuidv7();
  const ids = new Map<string, string>();
  const idOf = (old: string) => ids.get(old) ?? ids.set(old, shortId()).get(old)!;
  const change = await run(db, async () => {
    const plan = live(await db.trainingPlans.get(planId));
    if (!plan) return;
    await upsertRecord(db, 'trainingPlans', copyId, () => ({
      id: copyId,
      name,
      units: plan.units.map((u) => ({
        ...u,
        id: idOf(u.id),
        exercises: u.exercises.map((e) => ({ ...e, id: idOf(e.id) })),
      })),
      cycle: plan.cycle.map((id) => (id === CYCLE_REST ? id : idOf(id))),
    }));
    for (const { session, rows } of await readPast(db, planId)) {
      const id = session.id.replace(session.unitId, idOf(session.unitId));
      await upsertRecord(db, 'trainingSessions', id, () => ({
        ...{ ...session, id, planId: copyId, unitId: idOf(session.unitId) },
        ...{ logged: null, seen: null, marks: null },
      }));
      for (const row of rows) await writeRow(db, id, idOf(row.exerciseId), row);
    }
  });
  return { change, planId: copyId };
}

/** Deletes a plan: into the trash. Its sessions stay, with their diary entries; a clock that runs is paused. */
export const deletePlan = (db: UserDb, planId: string): Promise<Change> =>
  run(db, async () => {
    if (!live(await db.trainingPlans.get(planId))) return;
    await pauseOthers(db, null, Date.now(), planId);
    await deleteRecord(db, 'trainingPlans', planId);
  });

// ---------------------------------------------------------------- the trash

/** What the section "Trainingsplan" of the trash shows, by `at`. */
export type TrainingTrashItem = { id: string; at: number; planName: string | null } & (
  | { kind: 'change'; change: TrainingChange; session: TrainingSession }
  | { kind: 'session'; session: TrainingSession }
  /** `sessions`: finished ones it still holds; with any of them it cannot be deleted for good. */
  | { kind: 'plan'; plan: TrainingPlan; sessions: number; purgeable: boolean }
);

/** Every session of a plan that was not deleted for good and holds something done. */
async function heldBy(db: UserDb, planId: string): Promise<TrainingSession[]> {
  const sessions = (await db.trainingSessions.where('planId').equals(planId).toArray()).filter(
    (s) => !s.purgedAt,
  );
  const held = await Promise.all(
    sessions.map(async (s) => {
      if (s.state === 'done') return true;
      return (await rowsOf(db, s.id)).some((r) =>
        [...Object.values(r.sets), ...Object.values(r.by?.sets ?? {})].some((c) => madeValue(c)),
      );
    }),
  );
  return sessions.filter((_, i) => held[i]);
}

/**
 * Changes of finished sessions, values another device had replaced (also in an open one), deleted sessions and deleted
 * plans, the newest first. Changes of a deleted session come back with it and are not listed. A plan that was deleted for good
 * elsewhere while it still holds sessions is listed, too: else they could not be reached.
 */
export async function trashedTraining(db: UserDb): Promise<TrainingTrashItem[]> {
  const plans = await db.trainingPlans.toArray();
  const planName = (id: string) => plans.find((p) => p.id === id)?.name ?? null;
  const items: TrainingTrashItem[] = [];
  const known = new Map<string, TrainingSession | undefined>();
  for (const change of await db.trainingChanges.filter((c) => !c.deleted).toArray()) {
    const id = change.sessionId;
    if (!known.has(id)) known.set(id, await sessionNow(db, id));
    const session = known.get(id);
    if (session && (session.state === 'done' || change.lost))
      items.push({
        ...{ kind: 'change', id: change.id, planName: planName(session.planId), change, session },
        // A value of another device is as new as the one that replaced it.
        at: change.at,
      });
  }
  for (const session of await db.trainingSessions.filter((s) => s.deleted && !s.purgedAt).toArray())
    items.push({
      ...{
        kind: 'session',
        id: session.id,
        at: session.updatedAt,
        planName: planName(session.planId),
        session,
      },
    });
  for (const plan of plans) {
    if (!plan.deleted) continue;
    const held = await heldBy(db, plan.id);
    if (plan.purgedAt && held.length === 0) continue;
    items.push({
      ...{ kind: 'plan', id: plan.id, at: plan.updatedAt, planName: plan.name, plan },
      ...{
        sessions: held.filter((s) => s.state === 'done' && !s.deleted).length,
        purgeable: held.length === 0,
      },
    });
  }
  return items.sort((a, b) => b.at - a.at || (a.id < b.id ? 1 : -1));
}

/** The tables of the section, for `purgeRecords`. */
export const TRAINING_TRASH = [
  'trainingChanges',
  'trainingSessions',
  'trainingPlans',
  'trainingRows',
] as const;

/**
 * Deletes one record of the section for good, inside the transaction of `purgeRecords`. Of a session its rows and changes
 * are unreachable from then on. False, and nothing is written, for what is not in the trash and for a plan that still holds
 * something done.
 */
export async function purgeTraining(
  db: UserDb,
  table: 'trainingChanges' | 'trainingSessions' | 'trainingPlans',
  id: string,
): Promise<boolean> {
  if (table === 'trainingChanges') {
    const change = live(await db.trainingChanges.get(id));
    if (change) await removeChange(db, id);
    return !!change;
  }
  const record = await db.syncTable(table).get(id);
  if (!record?.deleted || (record as TrainingPlan).purgedAt) return false;
  if (table === 'trainingSessions') {
    await purgeSession(db, id);
    return true;
  }
  if ((await heldBy(db, id)).length > 0) return false;
  await patchRecord(db, 'trainingPlans', id, purgedFields(db, 'trainingPlans'));
  // What is left was only begun.
  for (const s of await db.trainingSessions.where('planId').equals(id).toArray())
    if (!s.purgedAt) await purgeSession(db, s.id);
  return true;
}

/** Its rows and changes stay as they are: another device may bring the session back, or have finished it meanwhile. */
const purgeSession = (db: UserDb, id: string) =>
  patchRecord(db, 'trainingSessions', id, { deleted: true, ...purgedFields(db, 'trainingSessions') });
