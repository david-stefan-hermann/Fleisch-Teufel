/**
 * The diary entry of a finished training session (docs/sync.md, "Trainingsplan"). Session and entry are two records, and the
 * diary (an older app version, too) changes the entry alone. So the entry notes what the session said when it was written
 * (`fromPlan`): what differs from that was done by a person in the diary, and is taken into the session as a write of its own,
 * merged by the rules of `mergeTraining`. After that the entry only follows: alive with the duration and day of the session
 * while that is finished and wanted in the diary, else a tombstone.
 *
 * `settleSession` does both, wherever two versions meet: `push`, the pull, a backup, a write of the plan. Settled once,
 * nothing differs any more, so a second time changes nothing.
 */
import { EXERCISE_TYPE_MAP, isAutoTrainingKcal, metFor, trainingKcal } from './exercise.js';
import type { ExerciseEntry, TrainingChange, TrainingSession } from './schemas.js';
import { incomingWins, stableStringify } from './sync.js';
import { hasSeen, lostChange, markOf, markText, type Mark } from './trainingMerge.js';
import { sessionEntryId } from './trainingPlan.js';

/** The session an entry stands for; null for every other entry. */
export const entrySessionId = (entryId: string): string | null =>
  entryId.startsWith('te:') ? `ts:${entryId.slice(3)}` : null;

/** 8 characters of `text`, as a device has them (`seen`). No protection, only to tell one write from another. */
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
/** When a person last changed that. */
const detailsAt = (e: ExerciseEntry): number =>
  e.fromPlan?.details === detailsOf(e) ? e.fromPlan.at : e.updatedAt;

const belongsInDiary = (s: TrainingSession): boolean =>
  !s.deleted && s.state === 'done' && s.logged === true && (s.minutes ?? 0) >= 1;

/** Takes into the session what a person did with its entry in the diary. The session itself when there is nothing new. */
function absorbEntry(
  session: TrainingSession,
  entry: ExerciseEntry,
): { session: TrainingSession; lost: TrainingChange[] } {
  const said = entry.fromPlan;
  const minutes = Math.round(entry.minutes);
  const edited = {
    minutes: said ? minutes !== said.minutes : !entry.deleted && minutes !== session.minutes,
    date: said ? entry.date !== said.date : !entry.deleted && entry.date !== session.date,
    deleted: entry.deleted && !said?.deleted,
    back: !entry.deleted && (said ? said.deleted : session.logged === false),
  };
  if (!Object.values(edited).some(Boolean)) return { session, lost: [] };
  // Each such version is a device of its own: nobody knows which one it was, and two must not pass for one.
  const edit: Mark = {
    device: shortHash(stableStringify([entry.id, entry.updatedAt, minutes, entry.date, entry.deleted])),
    at: entry.updatedAt,
  };
  if (hasSeen(session, edit)) return { session, lost: [] };

  let next = session;
  const lost: TrainingChange[] = [];
  const write = (part: 'time' | 'date' | 'logged', patch: Partial<TrainingSession>) => {
    next = {
      ...next,
      ...patch,
      marks: next.marks && { ...next.marks, [part]: markText(edit) },
    };
  };
  /** `known`: the person saw the value the session has. Else both were changed, and the later one counts. */
  const take = (
    part: 'time' | 'date',
    label: string,
    known: boolean,
    fits: boolean,
    is: Partial<TrainingSession>,
    was: Partial<TrainingSession>,
  ) => {
    const mark = markOf(session, part);
    const wins =
      fits && (known || !mark || (mark.at !== edit.at ? edit.at > mark.at : markText(edit) > markText(mark)));
    if (wins) write(part, is);
    if ((known && fits) || (wins && !mark)) return;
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
  if (edited.deleted && session.logged === true) write('logged', { logged: false });
  if (edited.back && session.logged === false) write('logged', { logged: true });
  return { session: { ...next, seen: next.seen && { ...next.seen, [edit.device]: edit.at } }, lost };
}

/** The session as the plan shows it: with what was changed in the diary and is not settled yet. */
export const effectiveSession = (
  session: TrainingSession,
  entry: ExerciseEntry | undefined,
): TrainingSession => (entry ? absorbEntry(session, entry).session : session);

const unversioned = (e: ExerciseEntry) => stableStringify({ ...e, updatedAt: 0 });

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
    const said = { minutes, date: session.date, deleted: false, details: detailsOf(entry), at: write.now };
    return { ...entry, fromPlan: said };
  }
  const last = versions.reduce((a, b) => (incomingWins(a, b) ? b : a));
  const own = versions.reduce((a, b) => (detailsAt(b) > detailsAt(a) ? b : a), last);
  const minutes = wanted && Math.round(last.minutes) !== session.minutes ? session.minutes! : last.minutes;
  const date = wanted ? session.date : last.date;
  const moved = wanted && (last.deleted || minutes !== last.minutes || date !== last.date);
  const weightKg = moved && write ? write.weightKg : last.weightKg;
  const counted = minutes !== own.minutes || weightKg !== own.weightKg;
  const entry: ExerciseEntry = {
    ...own,
    ...{ minutes, date, weightKg, deleted: !wanted, purgedAt: wanted ? null : last.purgedAt },
    kcal: counted && isAutoTrainingKcal(own) ? trainingKcal(own.met, weightKg, minutes) : own.kcal,
  };
  entry.fromPlan = {
    ...{ minutes: Math.round(minutes), date, deleted: !wanted },
    ...{ details: detailsOf(entry), at: detailsAt(own) },
  };
  if (unversioned(entry) === unversioned({ ...last })) return last;
  return { ...entry, updatedAt: Math.max(...versions.map((v) => v.updatedAt)) + 1 };
}

/**
 * Session and entry as they belong together. `versions`: the entry as stored and every other version of it that came in,
 * also one that lost. What comes back unchanged is the very same object.
 */
export function settleSession(
  session: TrainingSession,
  versions: readonly ExerciseEntry[],
): { session: TrainingSession; entry: ExerciseEntry | undefined; lost: TrainingChange[] } {
  const lost: TrainingChange[] = [];
  let next = session;
  for (const version of [...versions].sort((a, b) => (incomingWins(a, b) ? -1 : 1))) {
    const taken = absorbEntry(next, version);
    next = taken.session;
    lost.push(...taken.lost);
  }
  if (next !== session)
    next = { ...next, updatedAt: Math.max(session.updatedAt, ...versions.map((v) => v.updatedAt)) + 1 };
  return { session: next, entry: entryFor(next, versions), lost };
}
