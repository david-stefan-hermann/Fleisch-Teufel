/**
 * Two devices at the same session or the same exercise of a session, without knowing of each other (docs/sync.md,
 * "Trainingsplan"). Last write wins would throw one of the two versions away; a value of a training must never vanish
 * silently. So every write leaves a stamp (`stampTraining`), and where two versions meet (`push`, the pull, a backup)
 * `mergeTraining` takes the place of plain last write wins.
 *
 * - `seen` is a version vector: of each device the last write this version builds on. When one version has seen all of
 *   the other it simply follows it, and is taken as it is. That is the normal case, and why an undo needs no special care.
 * - `marks` say which write a part of the record comes from (a set, the clock, ...). Of two parts the one counts that has
 *   seen the other. Only when neither has, both were entered independently: what a person did beats what finishing filled
 *   in, done beats typed, later beats earlier, and the other value comes back as a `TrainingChange` with `lost`.
 *
 * The result does not depend on the order or the place of merging: server and devices get the same record and the same ids.
 */
import {
  MAX_SEEN_DEVICES,
  MAX_SEEN_EDITS,
  SYNC_SCHEMAS,
  type RowContent,
  type SessionRow,
  type SetCell,
  type SetCells,
  type SyncTable,
  type TrainingChange,
  type TrainingSession,
} from './schemas.js';
import { incomingWins, nextVersion, stableStringify } from './sync.js';
import { finishClock, reopenClock, shortened } from './trainingClock.js';
import { madeValue, rowPlace, setLabel, shownSets } from './trainingPlan.js';

/** The tables whose records carry `seen` and `marks`. */
export type MergedTable = 'trainingSessions' | 'trainingRows';
export const isMergedTable = (table: SyncTable): table is MergedTable =>
  table === 'trainingSessions' || table === 'trainingRows';

type Tracked = Pick<SessionRow, 'id' | 'updatedAt' | 'deleted' | 'seen' | 'marks'>;
type Any = TrainingSession | SessionRow;

// ---------------------------------------------------------------- parts

const SESSION_PARTS = {
  life: ['deleted', 'purgedAt'],
  place: ['planId', 'unitId', 'unitName'],
  state: ['state'],
  time: ['log', 'baseMs', 'minutes'],
  date: ['date'],
  logged: ['logged'],
} as const satisfies Record<string, readonly (keyof TrainingSession)[]>;
const ROW_PARTS = {
  life: ['deleted'],
  info: ['name', 'position', 'extra', 'target'],
  added: ['added'],
  skipped: ['skipped'],
} as const satisfies Record<string, readonly (keyof SessionRow)[]>;

const pickFields = (record: object, fields: readonly string[]) =>
  Object.fromEntries(fields.map((f) => [f, (record as Record<string, unknown>)[f]]));

/** The replacement without its sets, which are parts of their own. */
const byHead = (by: RowContent['by'] | undefined) => (by ? { ...by, sets: null } : null);

/** Every part of a record with its content. */
function partsOf(table: MergedTable, record: Any): Map<string, unknown> {
  const fields: Record<string, readonly string[]> = table === 'trainingRows' ? ROW_PARTS : SESSION_PARTS;
  const parts = new Map<string, unknown>(
    Object.entries(fields).map(([part, names]) => [part, pickFields(record, names)]),
  );
  if (table === 'trainingRows') {
    const row = record as SessionRow;
    parts.set('by', byHead(row.by));
    for (const [key, cell] of Object.entries(row.sets)) parts.set(`set/${key}`, cell);
    for (const [key, cell] of Object.entries(row.by?.sets ?? {})) parts.set(`by/${key}`, cell);
  }
  return parts;
}

// ---------------------------------------------------------------- stamps

/** A write: device and time. */
export interface Mark {
  device: string;
  at: number;
}
export const markText = (m: Mark) => `${m.device}:${m.at.toString(36)}`;
export function markOf(record: Tracked, part: string): Mark | null {
  const text = record.marks?.[part] ?? record.marks?.['*'];
  if (!text) return null;
  const [device, at] = text.split(':') as [string, string];
  return { device, at: parseInt(at, 36) };
}

/** The id of a change an older app version made in the diary (`trainingEntry.ts`): a device of its own. */
export const isEdit = (device: string): boolean => device.startsWith('_');

/**
 * Kept to the devices that wrote last, and apart from them to the last such changes: many of these never push a device out.
 * Forgetting one can only report a value too many, never lose one. Every `seen` that is written passes here.
 */
export function limitedSeen(seen: Record<string, number>): Record<string, number> {
  const all = Object.entries(seen).sort(([a, x], [b, y]) => y - x || (a < b ? -1 : 1));
  return Object.fromEntries([
    ...all.filter(([device]) => !isEdit(device)).slice(0, MAX_SEEN_DEVICES),
    ...all.filter(([device]) => isEdit(device)).slice(0, MAX_SEEN_EDITS),
  ]);
}

/** Why a record does not pass its schema; null: it does. */
export function misfit(table: SyncTable, record: unknown): string | null {
  const parsed = SYNC_SCHEMAS[table].safeParse(record);
  return parsed.success
    ? null
    : parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
}

/** The changes that can be stored: one that is too long without what stood there instead. */
export function fittingLost(lost: readonly TrainingChange[]): { lost: TrainingChange[]; refused: string[] } {
  const refused: string[] = [];
  const fits = (c: TrainingChange) => !misfit('trainingChanges', c);
  const kept = lost.flatMap((c) => {
    const fitting = [c, { ...c, after: null }].find(fits);
    if (!fitting) refused.push(`trainingChanges ${c.id}: ${misfit('trainingChanges', c)}`);
    return fitting ? [fitting] : [];
  });
  return { lost: kept, refused };
}

/**
 * The record as it is stored by a write of `device`: `next` with its new `updatedAt` over the stored `prev`. Whatever
 * `seen` and `marks` the caller brings along do not count, so an undo may write the old record. Every write of these
 * tables on a device passes here (`writeRecord`).
 */
export function stampTraining<T extends Any>(
  table: MergedTable,
  prev: T | undefined,
  next: T,
  device: string,
): T {
  // Not before the last write of this device, also when its version was set back to the time of the server.
  const at = nextVersion(prev?.seen?.[device], next.updatedAt);
  const mark = markText({ device, at });
  const seen = limitedSeen({ ...prev?.seen, [device]: at });
  if (!prev?.marks) return { ...next, seen, marks: { '*': mark } };
  const marks = { ...prev.marks };
  const before = partsOf(table, prev);
  const after = partsOf(table, next);
  for (const part of new Set([...before.keys(), ...after.keys()]))
    if (stableStringify(before.get(part)) !== stableStringify(after.get(part))) marks[part] = mark;
  return { ...next, seen, marks };
}

export const hasSeen = (record: Tracked, mark: Mark | null) =>
  !mark || (record.seen?.[mark.device] ?? -1) >= mark.at;
const follows = (a: Tracked, b: Tracked) =>
  Object.entries(b.seen ?? {}).every(([device, at]) => (a.seen?.[device] ?? -1) >= at);

// ---------------------------------------------------------------- merging

export interface MergedTraining<T extends Any> {
  /** The winner itself when it had seen all of the other, else a version newer than both. */
  record: T;
  /** Values that are in `record` no more: stored under their id unless it is there already, a deleted one too. */
  lost: TrainingChange[];
  /** What was derived but would not pass its schema, for the log. */
  refused?: string[];
}

/** `a` or `b` by what each has seen; `both`: neither knew of the other. */
function compareParts(a: Tracked, b: Tracked, part: string): 'a' | 'b' | 'same' | 'both' {
  const [ma, mb] = [markOf(a, part), markOf(b, part)];
  if (!ma || !mb || markText(ma) === markText(mb)) return 'same';
  const [aKnown, bKnown] = [hasSeen(b, ma), hasSeen(a, mb)];
  if (aKnown && bKnown) return 'same';
  return aKnown ? 'b' : bKnown ? 'a' : 'both';
}
/** Whether the part of `a` was written later than that of `b`. */
function isLater(a: Tracked, b: Tracked, part: string): boolean {
  const [x, y] = [markOf(a, part), markOf(b, part)];
  if (!x || !y) return !!x;
  return x.at !== y.at ? x.at > y.at : x.device > y.device;
}

/** How much a set says: nothing, filled in by finishing, typed, done. */
const weightOf = (c: SetCell | undefined): number =>
  !c || (c.l === null && c.r === null && !c.done) ? 0 : c.auto ? 1 : madeValue(c) ? 3 : 2;
/** What a person entered in a set, also when finishing left it open; null: nothing. */
function enteredIn(c: SetCell | undefined): SetCell | null {
  if (!c || weightOf(c) === 0) return null;
  if (!c.auto) return c;
  return c.open ? { ...c, ...c.open, open: null, auto: false } : null;
}
const sameValue = (a: SetCell | null | undefined, b: SetCell | null | undefined) =>
  a?.l === b?.l && a?.r === b?.r && a?.done === b?.done;

/** A value that lost, as a change. Its id comes from the write it was made in: the same wherever it is found. */
export function lostChange(
  p: Pick<TrainingChange, 'sessionId' | 'kind' | 'place' | 'label'> & {
    record: Tracked;
    short: string;
    before: object;
    after: object | null | undefined;
    mark: Mark;
    at: number;
  },
): TrainingChange {
  const { record, short, mark, before, after, at, ...rest } = p;
  return {
    ...rest,
    id: `tl:${record.id.replace(/^t[rs]:/, '')}:${short}:${markText(mark)}`,
    // Older than every deletion of this change: found again, it does not come back.
    updatedAt: mark.at,
    deleted: false,
    before: before as Record<string, unknown>,
    after: (after ?? null) as Record<string, unknown> | null,
    at,
    lost: true,
    purgedAt: null,
  };
}

/** Picks part by part from two versions and keeps the marks of what it took. */
function merger<T extends Any>(a: T, b: T) {
  const marks: Record<string, string> = {};
  /** Takes `part` from `side`; `marks` has one of its own only where it differs from the common one. */
  const take = (part: string, side: T) => {
    const mark = markOf(side, part);
    if (mark) marks[part] = markText(mark);
    return side;
  };
  const later = (part: string) => (isLater(a, b, part) ? a : b);
  return {
    marks,
    take,
    later,
    /** The side a part comes from; `tie` decides when neither knew of the other. */
    side(part: string, tie: (later: T) => T = (x) => x): T {
      const c = compareParts(a, b, part);
      return take(part, c === 'a' ? a : c === 'b' ? b : c === 'same' ? later(part) : tie(later(part)));
    },
  };
}

function mergeRows(a: SessionRow, b: SessionRow): { record: SessionRow; lost: TrainingChange[] } {
  const m = merger(a, b);
  const lost: TrainingChange[] = [];
  const other = (side: SessionRow) => (side === a ? b : a);

  const cells = (kind: 'set' | 'by', x: SetCells, y: SetCells): SetCells => {
    const out: SetCells = {};
    // Of a set taken away only the mark is left: it keeps a version that still has the set from bringing it back.
    const marked = [a, b]
      .flatMap((r) => Object.keys(r.marks ?? {}))
      .flatMap((part) => (part.startsWith(`${kind}/`) ? [part.slice(kind.length + 1)] : []));
    for (const key of new Set([...Object.keys(x), ...Object.keys(y), ...marked])) {
      const part = `${kind}/${key}`;
      const cellOf = (side: SessionRow) => (side === a ? x : y)[key];
      const won = m.side(part, (later) => {
        const diff = weightOf(x[key]) - weightOf(y[key]);
        return diff > 0 ? a : diff < 0 ? b : later;
      });
      const cell = cellOf(won);
      if (cell) out[key] = cell;
      if (compareParts(a, b, part) !== 'both') continue;
      const entered = enteredIn(cellOf(other(won)));
      if (!entered || sameValue(entered, cell) || sameValue(entered, enteredIn(cell))) continue;
      const name = kind === 'by' ? won.by!.name : won.name;
      lost.push(
        lostChange({
          record: a,
          short: `${kind === 'by' ? 'b' : ''}${key}`,
          sessionId: a.sessionId,
          kind: 'value',
          place: rowPlace(a.exerciseId, key, kind === 'by'),
          label: `${name}, ${setLabel(key)}`,
          before: entered,
          after: cell,
          mark: markOf(other(won), part)!,
          at: markOf(won, part)!.at,
        }),
      );
    }
    return out;
  };

  /** What a person entered on `side` that the other has not seen: of the exercise it shows, or of all. */
  const news = (side: SessionRow, all = false): { cell: SetCell; mark: Mark }[] =>
    [...partsOf('trainingRows', side)].flatMap(([part, content]) => {
      const mark = markOf(side, part);
      if (!/^(set|by)\//.test(part) || !mark || hasSeen(other(side), mark)) return [];
      if (!all && part.startsWith(side.by ? 'set/' : 'by/')) return [];
      const cell = enteredIn(content as SetCell);
      return cell ? [{ cell, mark }] : [];
    });
  const didMore = (side: SessionRow) => news(side).some((n) => madeValue(n.cell));

  // Which exercise was done: where only one of them has new sets that were done, that one.
  const sameBy = stableStringify(byHead(a.by)) === stableStringify(byHead(b.by));
  const didA = didMore(a);
  const shown = sameBy || didA === didMore(b) ? m.side('by') : m.take('by', didA ? a : b);
  let by = shown.by;
  if (a.by && b.by && a.by.name === b.by.name) by = { ...by!, sets: cells('by', a.by.sets, b.by.sets) };
  else for (const key of Object.keys(by?.sets ?? {})) m.take(`by/${key}`, shown);
  const sets = cells('set', a.sets, b.sets);

  const skipped = m.side('skipped');
  const life = m.side('life');
  const record: SessionRow = {
    ...a,
    ...pickFields(m.side('info'), ROW_PARTS.info),
    added: m.side('added').added,
    // A set done elsewhere is stronger than leaving the exercise out; anything entered stronger than removing it.
    skipped: skipped.skipped && !news(other(skipped)).some((n) => madeValue(n.cell)),
    deleted: life.deleted && news(other(life), true).length === 0,
    by,
    sets,
  };

  // Values of an exercise that does not show any more: the whole row is kept.
  const hidden = other(shown);
  const gone = news(hidden);
  if (shownSets(hidden).name !== shownSets(record).name && gone.length > 0) {
    const mark = gone.map((n) => n.mark).reduce((x, y) => (y.at > x.at ? y : x));
    const content = (r: SessionRow) =>
      pickFields(r, ['name', 'position', 'extra', 'target', 'added', 'skipped', 'by', 'sets']);
    lost.push(
      lostChange({
        record: a,
        short: 'row',
        sessionId: a.sessionId,
        kind: 'row',
        place: rowPlace(a.exerciseId),
        label: shownSets(hidden).name,
        before: content(hidden),
        after: content(record),
        mark,
        at: Math.max(a.updatedAt, b.updatedAt),
      }),
    );
  }
  return { record: { ...record, marks: m.marks }, lost };
}

function mergeSessions(
  a: TrainingSession,
  b: TrainingSession,
): { record: TrainingSession; lost: TrainingChange[] } {
  const m = merger(a, b);
  const lost: TrainingChange[] = [];
  const other = (side: TrainingSession) => (side === a ? b : a);
  /** What finishing entered, before the nothing of a session begun elsewhere. */
  const said = (field: 'unitName' | 'logged') => (later: TrainingSession) =>
    a[field] === null ? b : b[field] === null ? a : later;
  const keep = (part: 'time' | 'date', label: string, won: TrainingSession, differs: boolean) => {
    if (compareParts(a, b, part) !== 'both' || !differs) return;
    lost.push(
      lostChange({
        record: a,
        short: part,
        sessionId: a.id,
        kind: part,
        place: part,
        label,
        before: pickFields(other(won), SESSION_PARTS[part]),
        after: pickFields(won, SESSION_PARTS[part]),
        mark: markOf(other(won), part)!,
        at: markOf(won, part)!.at,
      }),
    );
  };

  // Begun on both, or restored on one: it is there, also when the other one deleted it. The same write with two contents: one
  // of them met a finishing it had not known of (below), and that still counts.
  const goneness = (s: TrainingSession) => (!s.deleted ? 0 : s.purgedAt ? 2 : 1);
  const lessGone = (later: TrainingSession) =>
    goneness(a) === goneness(b) ? later : goneness(a) < goneness(b) ? a : b;
  const sameLife = compareParts(a, b, 'life') === 'same';
  let life = sameLife
    ? m.take('life', lessGone(m.later('life')))
    : m.side('life', (later) => (a.deleted === b.deleted ? later : a.deleted ? b : a));
  let { purgedAt } = life;
  // For good it goes only by a device that knew everything of it, else into the trash. And only what was open was deleted
  // while the other one had finished it: nobody deleted a finished session.
  const unknown = other(life);
  if (life.deleted && !follows(life, unknown)) {
    purgedAt = null;
    const isFinished = unknown.state === 'done' && !hasSeen(life, markOf(unknown, 'state'));
    if (isFinished && life.state === 'open' && !unknown.deleted) life = m.take('life', unknown);
  }
  const { state } = m.side('state', (later) => (a.state === b.state ? later : a.state === 'done' ? a : b));
  // The clock that fits the state.
  const time = m.side('time', (later) => (a.state === b.state ? later : a.state === state ? a : b));
  const clock = other(time);
  const began = (clock.log ?? []).every((e, i) => stableStringify(e) === stableStringify(time.log?.[i]));
  keep(
    'time',
    'Dauer',
    time,
    !began || !!clock.baseMs || (clock.minutes !== null && clock.minutes !== time.minutes),
  );
  // Finished without a clock while it ran elsewhere: it ends there, too. Going on elsewhere, the duration is part of the clock.
  let fitting: Pick<TrainingSession, 'log' | 'baseMs' | 'minutes'> = time;
  if (state === 'done' && time.state === 'open' && time.minutes === null) {
    const finished = markOf(a.state === 'done' ? a : b, 'state')?.at ?? 0;
    fitting = { ...fitting, ...finishClock(time, finished, false) };
  } else if (state === 'open' && time.minutes !== null)
    fitting = { ...reopenClock(time, 0, false), minutes: null };
  const date = m.side('date');
  keep('date', 'Datum', date, a.date !== b.date);

  return {
    record: {
      ...a,
      ...{ deleted: life.deleted, purgedAt },
      ...pickFields(m.side('place', said('unitName')), SESSION_PARTS.place),
      ...pickFields(shortened(fitting), SESSION_PARTS.time),
      ...pickFields(date, SESSION_PARTS.date),
      state,
      logged: m.side('logged', said('logged')).logged,
      marks: m.marks,
    },
    lost,
  };
}

/**
 * Two versions of one session or row, `winner` the one of the two that last write wins would keep (`incomingWins`). Both
 * are complete records of the same id. Without stamps (none of this app's) the winner stays.
 */
export function mergeTraining<T extends Any>(table: MergedTable, winner: T, loser: T): MergedTraining<T> {
  if (!winner.seen || !loser.seen || follows(winner, loser)) return { record: winner, lost: [] };
  const updatedAt = Math.max(winner.updatedAt, loser.updatedAt) + 1;
  // It builds on the winner, only its clock is behind.
  if (follows(loser, winner)) return { record: { ...loser, updatedAt }, lost: [] };
  const { record, lost } =
    table === 'trainingRows'
      ? mergeRows(winner as SessionRow, loser as SessionRow)
      : mergeSessions(winner as TrainingSession, loser as TrainingSession);
  const seen = { ...winner.seen };
  for (const [device, at] of Object.entries(loser.seen)) seen[device] = Math.max(seen[device] ?? 0, at);
  const merged = { ...record, updatedAt, seen: limitedSeen(seen) } as unknown as T;
  // Both versions are valid, so the merged one is, too; should that ever fail, the winner stays as it is.
  const error = misfit(table, merged);
  if (error) return { record: winner, lost: [], refused: [`${table} ${winner.id}: ${error}`] };
  return { record: merged, ...fittingLost(lost) };
}

/** `mergeTraining` of the stored version and the one that arrives, in the place of `incomingWins`. */
export const meetTraining = <T extends Any>(table: MergedTable, stored: T, incoming: T): MergedTraining<T> =>
  incomingWins(stored, incoming)
    ? mergeTraining(table, incoming, stored)
    : mergeTraining(table, stored, incoming);
