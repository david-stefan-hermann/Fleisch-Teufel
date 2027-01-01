/**
 * The diary entry of a finished training session (docs/sync.md, "Trainingsplan"). Session and entry are two records, and the
 * diary changes the entry alone. So the entry notes what the session said when it was written (`fromPlan`): what differs from
 * that was done by a person in the diary, and belongs into the session. After that the entry only follows: alive with the
 * duration and day of the session while that is finished and wanted in the diary, else a tombstone.
 *
 * - `writeEntry`: on the device, in the transaction of the write itself. The change is a write of this device to the session,
 *   like one made in the plan; from there on only the session is merged (`mergeTraining`).
 * - `settleSession`: wherever two versions meet (`push`, the pull, a backup, a write of the plan). There only the changes of an
 *   older app version are still open, which knows nothing of sessions. Settled once, a second time changes nothing.
 */
import { EXERCISE_TYPE_MAP, isAutoTrainingKcal, metFor, trainingKcal } from './exercise.js';
import { MAX_SEEN_EDITS, type ExerciseEntry, type TrainingChange, type TrainingSession } from './schemas.js';
import { incomingWins, nextVersion, stableStringify } from './sync.js';
import {
  fittingLost,
  hasSeen,
  isEdit,
  limitedSeen,
  lostChange,
  markOf,
  markText,
  misfit,
  type Mark,
} from './trainingMerge.js';
import { sessionEntryId } from './trainingPlan.js';

/** The session an entry stands for; null for every other entry. */
export const entrySessionId = (entryId: string): string | null =>
  entryId.startsWith('te:') ? `ts:${entryId.slice(3)}` : null;

/** 8 characters of `text`. No protection, only to tell one write from another. */
function shortHash(text: string): string {
  let [a, b] = [0xdeadbeef, 0x41c6ce57];
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2_654_435_761);
    b = Math.imul(b ^ c, 1_597_334_677);
  }
  a = Math.imul(a ^ (a >>> 16), 2_246_822_507) ^ Math.imul(b ^ (b >>> 13), 3_266_489_909);
  b = Math.imul(b ^ (b >>> 16), 2_246_822_507) ^ Math.imul(a ^ (a >>> 13), 3_266_489_909);
  const n = (2 ** 20 * (b >>> 0) + (a >>> 12)) % 36 ** 8;
  return n.toString(36).padStart(8, '0');
}

/** What the entry holds of its own: typed kcal, note, intensity and the like. */
const detailsOf = (e: ExerciseEntry): string =>
  shortHash(
    stableStringify([
      ...[e.typeKey, e.name, e.intensity, e.met, e.note ?? null, e.templateId ?? null, e.groupId ?? null],
      ...[e.groupName ?? null, e.photoIds ?? null, e.loggedAt, isAutoTrainingKcal(e) ? null : e.kcal],
    ]),
  );
/**
 * When a person last changed that. A change is always later than the one it was made on, whatever the clocks say: the device
 * before may have been ahead.
 */
const detailsAt = (e: ExerciseEntry): number =>
  !e.fromPlan
    ? e.updatedAt
    : e.fromPlan.details === detailsOf(e)
      ? e.fromPlan.at
      : Math.max(e.updatedAt, e.fromPlan.at + 1);

const belongsInDiary = (s: TrainingSession): boolean =>
  !s.deleted && s.state === 'done' && s.logged === true && (s.minutes ?? 0) >= 1;

/** Written by an older app version after the entry was last settled. */
const isForeign = (e: ExerciseEntry): boolean => !!e.fromPlan && e.updatedAt > e.fromPlan.version;
/** The entry says just what the session said. */
const isPlain = (e: ExerciseEntry): boolean =>
  e.fromPlan?.minutes === Math.round(e.minutes) &&
  e.fromPlan.date === e.date &&
  e.fromPlan.deleted === e.deleted &&
  e.fromPlan.details === detailsOf(e);

/**
 * Takes into the session what a person did with its entry in the diary. The session itself when there is nothing new.
 * `device`: done here and now. Without: by an older app version, somewhere.
 */
function absorbEntry(
  session: TrainingSession,
  entry: ExerciseEntry,
  device?: string,
): { session: TrainingSession; lost: TrainingChange[] } {
  const said = entry.fromPlan;
  const minutes = Math.round(entry.minutes);
  const edited = {
    minutes: said ? minutes !== said.minutes : !entry.deleted && minutes !== session.minutes,
    date: said ? entry.date !== said.date : !entry.deleted && entry.date !== session.date,
    deleted: entry.deleted && !said?.deleted,
    back: !entry.deleted && (said ? said.deleted : session.logged === false),
  };
  // Written again just as it was: a change taken back that had arrived meanwhile. Only such a change can be meant.
  if (!device && isForeign(entry) && isPlain(entry)) {
    const isMeant = (part: string) => {
      const mark = markOf(session, part);
      return !!mark && isEdit(mark.device) && mark.at < entry.updatedAt;
    };
    edited.minutes = isMeant('time');
    edited.date = isMeant('date');
    edited.back = !entry.deleted && isMeant('logged');
  }
  if (!Object.values(edited).some(Boolean)) return { session, lost: [] };
  // Each version of an older app is a device of its own: nobody knows which one it was, and two must not pass for one.
  const edit: Mark = device
    ? { device, at: nextVersion(session.seen?.[device], entry.updatedAt) }
    : {
        device: `_${shortHash(stableStringify([entry.id, entry.updatedAt, minutes, entry.date, entry.deleted])).slice(1)}`,
        at: entry.updatedAt,
      };
  if (!device && hasSeen(session, edit)) return { session, lost: [] };
  // Older than every such change that is remembered: it may have been taken in and forgotten. It changes nothing any more.
  const known = Object.entries(session.seen ?? {}).filter(([id]) => isEdit(id));
  const isForgotten =
    !device && known.length >= MAX_SEEN_EDITS && known.every(([, at]) => at > entry.updatedAt);

  let next = session;
  const lost: TrainingChange[] = [];
  const write = (part: 'time' | 'date' | 'logged', patch: Partial<TrainingSession>) => {
    next = {
      ...next,
      ...patch,
      marks: next.marks && { ...next.marks, [part]: markText(edit) },
    };
  };
  /** `knew`: the person saw the value the session has. Else both were changed, and the later one counts. */
  const take = (
    part: 'time' | 'date',
    label: string,
    knew: boolean,
    fits: boolean,
    is: Partial<TrainingSession>,
    was: Partial<TrainingSession>,
  ) => {
    const mark = markOf(session, part);
    const wins =
      fits &&
      !isForgotten &&
      (knew || !mark || (mark.at !== edit.at ? edit.at > mark.at : markText(edit) > markText(mark)));
    if (wins) write(part, is);
    if (wins && (knew || !mark)) return;
    const { before, after, by } = wins
      ? { before: was, after: is, by: mark! }
      : { before: part === 'time' ? { log: null, baseMs: null, ...is } : is, after: was, by: edit };
    lost.push(
      lostChange({
        record: session,
        short: part,
        sessionId: session.id,
        ...{ kind: part, place: part, label, before, after, mark: by },
        at: (wins ? edit : (mark ?? edit)).at,
      }),
    );
  };
  const { log, baseMs } = session;
  if (edited.minutes && !(session.state === 'done' && session.minutes === minutes))
    take(
      ...(['time', 'Dauer', said?.minutes === session.minutes, session.state === 'done'] as const),
      ...([{ minutes }, { log, baseMs, minutes: session.minutes }] as const),
    );
  if (edited.date && session.date !== entry.date)
    take('date', 'Datum', said?.date === session.date, true, { date: entry.date }, { date: session.date });
  // Here the entry may also go because its session did, in the same transaction: nobody deleted it in the diary.
  const isMeant = !isForgotten && (!device || !edited.deleted || belongsInDiary(session));
  if (isMeant && edited.deleted && session.logged === true) write('logged', { logged: false });
  if (isMeant && edited.back && session.logged === false) write('logged', { logged: true });
  if (device && next === session) return { session, lost };
  return {
    session: { ...next, seen: next.seen && limitedSeen({ ...next.seen, [edit.device]: edit.at }) },
    lost,
  };
}

/** The session as the plan shows it: with what was changed in the diary and is not settled yet. */
export const effectiveSession = (
  session: TrainingSession,
  entry: ExerciseEntry | undefined,
): TrainingSession => (entry ? absorbEntry(session, entry).session : session);

const unversioned = (e: ExerciseEntry) =>
  stableStringify({ ...e, updatedAt: 0, fromPlan: e.fromPlan && { ...e.fromPlan, version: 0 } });

const latestOf = (versions: readonly ExerciseEntry[]): ExerciseEntry =>
  versions.reduce((a, b) => (incomingWins(a, b) ? b : a));
/** The version with the details a person entered last; `last` itself where none has later ones. */
const detailedOf = (versions: readonly ExerciseEntry[], last: ExerciseEntry): ExerciseEntry =>
  versions.reduce((a, b) => (detailsAt(b) > detailsAt(a) ? b : a), last);

type Followed = Pick<ExerciseEntry, 'minutes' | 'date' | 'weightKg' | 'deleted' | 'purgedAt'>;
/** The details of `own` with what comes from the session; calculated kcal follow the duration. */
const withDetails = (own: ExerciseEntry, p: Followed): ExerciseEntry => ({
  ...own,
  ...p,
  kcal:
    (p.minutes !== own.minutes || p.weightKg !== own.weightKg) && isAutoTrainingKcal(own)
      ? trainingKcal(own.met, p.weightKg, p.minutes)
      : own.kcal,
});

/**
 * Two versions of an entry while its session may still be on the way (a page of a pull): the later one, with the details a
 * person entered last. `settleSession` does the rest when all is here.
 */
export function meetEntry(a: ExerciseEntry, b: ExerciseEntry): ExerciseEntry {
  const last = latestOf([a, b]);
  const own = detailedOf([a, b], last);
  if (own === last || !last.fromPlan) return last;
  const { minutes, date, weightKg, deleted, purgedAt } = last;
  const entry = withDetails(own, { minutes, date, weightKg, deleted, purgedAt });
  const updatedAt = last.updatedAt + 1;
  const version = isForeign(last) ? last.fromPlan.version : updatedAt;
  const fromPlan = { ...last.fromPlan, details: detailsOf(entry), at: detailsAt(own), version };
  return { ...entry, updatedAt, fromPlan };
}

/**
 * The entry as it follows from its session, from every version of it that is at hand: the latest itself when it says so
 * already, undefined when there is none. `write` is for a write of the plan, which knows the weight of the day: only that
 * can make the first entry.
 */
export function entryFor(
  session: TrainingSession,
  versions: readonly ExerciseEntry[],
  write?: { weightKg: number; now: number },
): ExerciseEntry | undefined {
  const wanted = belongsInDiary(session);
  if (!versions.length) {
    if (!wanted || !write) return undefined;
    const type = EXERCISE_TYPE_MAP.get('strength')!;
    const met = metFor(type, 'moderate');
    const id = sessionEntryId(session.id);
    const minutes = session.minutes!;
    const entry: ExerciseEntry = {
      ...{ id, groupId: id, groupName: session.unitName, typeKey: type.key, name: type.name },
      ...{ intensity: 'moderate', met, minutes, date: session.date, weightKg: write.weightKg },
      kcal: trainingKcal(met, write.weightKg, minutes),
      loggedAt: session.log?.at(-1)?.t ?? write.now,
      ...{ photoIds: [], templateId: null, note: null, steps: null, distanceM: null },
      ...{ updatedAt: write.now, deleted: false, purgedAt: null, fromPlan: null },
    };
    const said = { minutes, date: session.date, deleted: false, details: detailsOf(entry) };
    // Nobody entered these details: what a person adds to the entry of another device counts, however late this one is.
    return { ...entry, fromPlan: { ...said, at: 0, version: write.now } };
  }
  const last = latestOf(versions);
  const own = detailedOf(versions, last);
  const minutes = wanted && Math.round(last.minutes) !== session.minutes ? session.minutes! : last.minutes;
  const date = wanted ? session.date : last.date;
  const moved = wanted && (last.deleted || minutes !== last.minutes || date !== last.date);
  const weightKg = moved && write ? write.weightKg : last.weightKg;
  const purgedAt = wanted ? null : last.purgedAt;
  const entry = withDetails(own, { minutes, date, weightKg, deleted: !wanted, purgedAt });
  entry.fromPlan = {
    ...{ minutes: Math.round(minutes), date, deleted: !wanted },
    ...{ details: detailsOf(entry), at: detailsAt(own), version: last.fromPlan?.version ?? 0 },
  };
  if (!isForeign(last) && unversioned(entry) === unversioned(last)) return last;
  const version = Math.max(...versions.map((v) => v.updatedAt)) + 1;
  return { ...entry, updatedAt: version, fromPlan: { ...entry.fromPlan, version } };
}

export interface Settled {
  session: TrainingSession;
  entry: ExerciseEntry | undefined;
  lost: TrainingChange[];
  /** What was derived but would not pass its schema, for the log. */
  refused: string[];
}

/** Only what can be stored: else session and entry stay as they were. */
function checked(
  before: { session: TrainingSession; entry: ExerciseEntry | undefined },
  after: Omit<Settled, 'refused'>,
): Settled {
  const errors = [
    after.session !== before.session && misfit('trainingSessions', after.session),
    !!after.entry && after.entry !== before.entry && misfit('exerciseEntries', after.entry),
  ].filter((e) => typeof e === 'string');
  if (errors.length)
    return { ...before, lost: [], refused: errors.map((e) => `${before.session.id} and its entry: ${e}`) };
  return { ...after, ...fittingLost(after.lost) };
}

/**
 * A write of the entry on `device`, `next` over the stored `prev`, with the session as it is stored. What the person changed is
 * told by `prev`, never by the `fromPlan` the caller brings along, so an undo may write the old record. Every such write
 * passes here (`writeRecord`), one of the plan too: its session is stored already and says the same.
 */
export function writeEntry(
  session: TrainingSession,
  prev: ExerciseEntry | undefined,
  next: ExerciseEntry,
  device: string,
): Settled & { entry: ExerciseEntry } {
  const said = prev ? prev.fromPlan : next.fromPlan;
  const [was, is] = [prev && detailsOf(prev), detailsOf(next)];
  const changedAt = prev ? Math.max(next.updatedAt, detailsAt(prev) + 1) : next.updatedAt;
  const written: ExerciseEntry = {
    ...next,
    fromPlan: said
      ? { ...said, details: is, at: !prev ? said.at : was === is ? detailsAt(prev) : changedAt }
      : null,
  };
  const taken = absorbEntry(session, written, device);
  const after =
    taken.session === session
      ? session
      : { ...taken.session, updatedAt: Math.max(session.updatedAt, next.updatedAt) + 1 };
  const entry = entryFor(after, [written])!;
  const stamped = { ...entry, fromPlan: { ...entry.fromPlan!, version: entry.updatedAt } };
  return checked(
    { session, entry: next },
    { session: after, entry: stamped, lost: taken.lost },
  ) as Settled & {
    entry: ExerciseEntry;
  };
}

/**
 * Session and entry as they belong together. `versions`: the entry as stored and every other version of it that came in,
 * also one that lost. What comes back unchanged is the very same object.
 */
export function settleSession(session: TrainingSession, versions: readonly ExerciseEntry[]): Settled {
  const lost: TrainingChange[] = [];
  let next = session;
  for (const version of [...versions].sort((a, b) => (incomingWins(a, b) ? -1 : 1))) {
    const taken = absorbEntry(next, version);
    next = taken.session;
    lost.push(...taken.lost);
  }
  if (next !== session)
    next = { ...next, updatedAt: Math.max(session.updatedAt, ...versions.map((v) => v.updatedAt)) + 1 };
  const last = versions.length ? latestOf(versions) : undefined;
  return checked({ session, entry: last }, { session: next, entry: entryFor(next, versions), lost });
}
