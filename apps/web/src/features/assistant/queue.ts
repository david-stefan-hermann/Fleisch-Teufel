/**
 * The assistant's line of utterances (pattern of `features/ai/queue.ts`): a recording or a typed
 * sentence becomes an `assistantTurns` row first, then one serial run sends it with the device's
 * context and applies what comes back (`applyOps`, one transaction with the turn's undo steps).
 * Offline a turn waits (the button shows the count) and is sent once connected: then it is "late",
 * which keeps the microphone closed and asks before the camera opens. A timeout is never repeated by
 * itself: the server may have answered and paid; "Wiederholen" keeps the `requestId`, so a repeat
 * costs nothing when it did.
 */
import {
  addDays,
  get,
  isStepsEntry,
  MAX_CONTEXT_SHOPPING,
  N,
  placedEntries,
  targetsForDate,
  today as todayOf,
  toISODate,
  uuidv7,
  type AssistantContext,
  type AssistantTurnResult,
  type ContextDay,
  type ContextShopping,
  type ISODate,
} from '@ft/shared';
import type { AssistantTurn, Change, UserDb } from '@/db/dexie';
import { readDay } from '@/db/diaryMeals';
import { readShoppingByUse, readShoppingDraft } from '@/db/shopping';
import { runUndo, undoTables } from '@/db/undo';
import { trackChange } from '@/db/write';
import { notifyNewer } from '@/lib/notifyChanged';
import { DEFAULT_SETTINGS } from '@/db/settings';
import { api, ApiError, OfflineError, TimeoutError, errorMessage } from '@/lib/api';
import { historyOf, remember, showNewer } from '@/features/shopping/actions';
import { applyOps, lastTarget, summaryText, type ApplyResult } from './execute';

/** How long a turn may take on the server (transcription and all rounds); tests shorten it. */
export const queueOptions = { timeoutMs: 120_000 };

/** What the button shows after a run: the turn as stored, what was applied, whether it waited. */
export interface TurnEvent {
  turn: AssistantTurn;
  result: ApplyResult | null;
  /** Sent later than spoken (it waited for a connection, or another device's answer). */
  late: boolean;
  error?: string;
}

const listeners = new Set<(e: TurnEvent) => void>();

/** Subscribes to finished turns (the button shows toast, question or "Nicht verstanden"). */
export function onAssistantTurn(fn: (e: TurnEvent) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

const pad = (n: number) => String(n).padStart(2, '0');
/** Local "YYYY-MM-DDTHH:MM" of an epoch ms. */
export function localStamp(ms: number): string {
  const d = new Date(ms);
  return `${toISODate(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Local "HH:MM" of an epoch ms. */
const clockOf = (ms: number) => (Number.isFinite(ms) ? localStamp(ms).slice(11) : '00:00');

async function dayOf(db: UserDb, date: ISODate): Promise<ContextDay> {
  const [entries, trainings, weight, meals, dayMeals] = await Promise.all([
    db.foodEntries.where('date').equals(date).sortBy('loggedAt'),
    db.exerciseEntries.where('date').equals(date).sortBy('loggedAt'),
    db.weightEntries.where('date').equals(date).toArray(),
    db.meals.toArray(),
    readDay(db, date),
  ]);
  const mealName = new Map(meals.map((m) => [m.id, m.name]));
  const mealOfEntry = new Map(dayMeals.flatMap((m) => m.entries.map((e) => [e.id, m.id] as const)));
  const closed = (await db.dayNotes.where('date').equals(date).toArray()).some(
    (n) => !n.deleted && n.completedAt,
  );
  return {
    date,
    closed,
    // The meals as the diary shows them (names of old days as they were, not the renamed ones).
    meals: dayMeals.map((m) => ({
      id: m.id,
      name: m.name.slice(0, 40),
      time: clockOf(m.eatenAt),
      night: m.night,
      slot: m.slot,
    })),
    entries: entries
      .filter((e) => !e.deleted)
      .map((e) => ({
        id: e.id,
        meal: e.meal,
        name: e.name,
        grams: e.grams,
        kcal: Math.round(get(e.nutrients, N.kcal)),
        proteinG: Math.round(get(e.nutrients, N.protein) * 10) / 10,
        group: e.groupName ?? (e.mealId ? (mealName.get(e.mealId) ?? null) : null),
        diaryMealId: mealOfEntry.get(e.id) ?? null,
      })),
    trainings: trainings
      .filter((t) => !t.deleted && !isStepsEntry(t))
      .map((t) => ({ id: t.id, name: t.name, minutes: t.minutes, intensity: t.intensity })),
    weightKg: weight.find((w) => !w.deleted)?.kg ?? null,
  };
}

/**
 * The shopping lists for the assistant's tools: names, groups and open entries, the list entries go to first (on screen
 * when the person spoke, also a new one without a record, else the one used last).
 */
async function shoppingOf(db: UserDb, shownListId: string | undefined): Promise<ContextShopping> {
  const byUse = await readShoppingByUse(db);
  const shown = byUse.find((l) => l.list.id === shownListId);
  const isNew = shownListId && !shown && (await readShoppingDraft(db, shownListId))?.isNew;
  const sorted = shown ? [shown, ...byUse.filter((l) => l !== shown)] : byUse;
  let room = MAX_CONTEXT_SHOPPING.entries;
  const lists: ContextShopping['lists'] = sorted.map(({ list, view }) => {
    const groups = view.allGroups
      .slice(0, MAX_CONTEXT_SHOPPING.groups)
      .map((g) => ({ id: g.id, name: g.name }));
    const known = new Set(groups.map((g) => g.id));
    const open = placedEntries(view).filter((e) => e.doneAt === null);
    const entries = open.slice(0, room).map(({ item }) => ({
      id: item.id,
      text: item.text,
      groupId: item.groupId && known.has(item.groupId) ? item.groupId : null,
    }));
    room -= entries.length;
    return { id: list.id, name: list.name, groups, open: open.length, entries };
  });
  if (isNew) lists.unshift({ id: shownListId, name: '', groups: [], open: 0, entries: [] });
  return { currentId: lists[0]?.id ?? null, lists: lists.slice(0, MAX_CONTEXT_SHOPPING.lists) };
}

/** Utterances older than this before the new one no longer belong to the conversation. */
export const RECENT_UTTERANCE_MS = 3 * 60 * 60_000;

/**
 * What the device tells the server about this utterance: its time, the app's day at that moment
 * (`settings.dayStartHour`), the diary of that day, the day before and an earlier day the diary
 * showed, the shopping lists, targets, the last three utterances of the window before it (`RECENT_UTTERANCE_MS`, counted
 * from the utterance, so one that waited offline keeps its conversation), where the directly previous
 * one of the window wrote, an open question.
 */
export async function contextFor(db: UserDb, turn: AssistantTurn): Promise<AssistantContext> {
  const settings = (await db.settings.toArray())[0] ?? DEFAULT_SETTINGS;
  const today = todayOf(new Date(turn.createdAt), settings.dayStartHour);
  const yesterday = addDays(today, -1);
  const goals = (await db.goals.toArray()).filter((g) => !g.deleted);
  const targets = goals.length ? targetsForDate(goals, today) : null;
  const before = (
    await db.assistantTurns
      .where('createdAt')
      .between(turn.createdAt - RECENT_UTTERANCE_MS, turn.createdAt)
      .toArray()
  )
    .filter((t) => t.status === 'done' || t.status === 'asking')
    .sort((a, b) => a.createdAt - b.createdAt);
  const prev = before.at(-1);
  const asked = turn.answersTo !== undefined ? await db.assistantTurns.get(turn.answersTo) : undefined;
  const target = prev && !prev.undoneAt ? lastTarget(prev.applied ?? []) : null;
  return {
    now: localStamp(turn.createdAt),
    today,
    shownDate: turn.shownDate,
    mealNames: settings.mealNames,
    targets: targets ? { kcal: targets.kcal, proteinG: targets.proteinG } : null,
    days: [
      await dayOf(db, today),
      await dayOf(db, yesterday),
      ...(turn.shownDate < yesterday ? [await dayOf(db, turn.shownDate)] : []),
    ],
    recent: before.slice(-3).map((t) => ({
      date: localStamp(t.createdAt).slice(0, 10),
      at: localStamp(t.createdAt).slice(11),
      said: (t.transcript ?? t.text ?? '').slice(0, 2000),
      done: (t.undoneAt
        ? 'rückgängig gemacht'
        : (t.applied ?? []).map((a) => a.text).join('; ') || 'nothing'
      ).slice(0, 2000),
      reply: (t.question ? `asked: ${t.question.text}` : (t.reply ?? '')).slice(0, 500),
    })),
    previousTarget: target
      ? { date: target.date, meal: target.meal, diaryMealId: target.diaryMealId ?? null }
      : null,
    openQuestion: asked?.question ?? null,
    shopping: await shoppingOf(db, turn.shownListId),
  };
}

/** Sends one turn: a recording (field `audio`) or text, with the context and its key. */
export async function sendTurn(turn: AssistantTurn, context: AssistantContext): Promise<AssistantTurnResult> {
  const form = new FormData();
  if (turn.text?.trim()) form.set('text', turn.text.trim());
  else if (turn.audio)
    form.set(
      'audio',
      new File([turn.audio], `utterance.${turn.audioType?.includes('mp4') ? 'm4a' : 'webm'}`, {
        type: turn.audioType ?? 'audio/webm',
      }),
    );
  form.set('context', JSON.stringify(context));
  form.set('requestId', turn.requestId);
  return api<AssistantTurnResult>('/api/assistant/turn', {
    method: 'POST',
    body: form,
    timeoutMs: queueOptions.timeoutMs,
  });
}

/** Text mode during a recording: the recording as text to edit (same key as the later turn). */
export async function transcribeTurn(audio: Blob, requestId: string, signal?: AbortSignal): Promise<string> {
  const form = new FormData();
  form.set('audio', new File([audio], audio.type.includes('mp4') ? 'u.m4a' : 'u.webm', { type: audio.type }));
  form.set('requestId', requestId);
  const r = await api<{ text: string }>('/api/assistant/transcribe', {
    method: 'POST',
    body: form,
    timeoutMs: 60_000,
    ...(signal ? { signal } : {}),
  });
  return r.text;
}

/** Tells the server what became of a turn (history); best effort. */
function reportOutcome(requestId: string, outcome: 'applied' | 'undone' | 'discarded'): void {
  void api(`/api/assistant/turns/${encodeURIComponent(requestId)}`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ outcome }),
    timeoutMs: 10_000,
  }).catch(() => {});
}

/** Queues an utterance; returns its `localId`. The run starts right away. */
export async function enqueueTurn(
  db: UserDb,
  input: Pick<
    AssistantTurn,
    'source' | 'shownDate' | 'shownListId' | 'text' | 'audio' | 'audioType' | 'durationMs' | 'answersTo'
  > & {
    requestId?: string;
  },
): Promise<number> {
  // The answer closes the question it answers.
  if (input.answersTo !== undefined) await closeQuestion(db, input.answersTo);
  const localId = (await db.assistantTurns.add({
    ...input,
    requestId: input.requestId ?? uuidv7(),
    createdAt: Date.now(),
    status: 'waiting',
    // Spoken while offline: whatever comes back comes back later.
    ...(typeof navigator !== 'undefined' && navigator.onLine === false && { late: true }),
  })) as number;
  void processAssistantQueue(db);
  return localId;
}

let current: Promise<void> | null = null;
let again = false;

/** Sends waiting turns one by one; stops at the first network failure. */
export async function processAssistantQueue(db: UserDb): Promise<void> {
  if (current) {
    again = true;
    return current;
  }
  current = (async () => {
    try {
      do {
        again = false;
        await exclusive(db, () => runQueue(db));
      } while (again);
    } finally {
      current = null;
    }
  })();
  return current;
}

/**
 * One queue run at a time across tabs of this account: another tab would put a turn this one is
 * sending back to "waiting" and apply its answer a second time.
 */
function exclusive(db: UserDb, fn: () => Promise<void>): Promise<void> {
  if (typeof navigator === 'undefined' || !navigator.locks) return fn();
  return navigator.locks.request(`ft-assistant-queue:${db.name}`, fn);
}

async function runQueue(db: UserDb): Promise<void> {
  // A turn stuck in "sending" (app closed mid-request) is sent again with the same key: free when
  // the server finished it.
  await db.assistantTurns
    .where('status')
    .equals('sending')
    .modify((t) => {
      t.status = 'waiting';
      t.late = true;
    });
  for (;;) {
    // Taken in one transaction: a "Verwerfen" in between cannot be overwritten.
    const turn = await db.transaction('rw', db.assistantTurns, async () => {
      const next = (await db.assistantTurns.where('status').equals('waiting').sortBy('createdAt'))[0];
      if (next) await db.assistantTurns.update(next.localId!, { status: 'sending' });
      return next;
    });
    if (!turn) break;
    let answer: AssistantTurnResult;
    try {
      answer = await sendTurn(turn, await contextFor(db, turn));
    } catch (e) {
      if (e instanceof OfflineError) {
        await db.assistantTurns.update(turn.localId!, { status: 'waiting', late: true });
        break;
      }
      const error = e instanceof TimeoutError ? 'Der Server hat zu lange nicht geantwortet' : errorMessage(e);
      await db.assistantTurns.update(turn.localId!, { status: 'failed', error });
      const failed = (await db.assistantTurns.get(turn.localId!))!;
      emit({ turn: failed, result: null, late: !!turn.late, error });
      if (e instanceof ApiError && (e.status === 401 || e.code === 'ai_budget')) break;
      continue;
    }
    await finishTurn(db, turn, answer);
  }
}

function emit(e: TurnEvent) {
  for (const fn of listeners) fn(e);
}

/** Applies the answer and stores it on the turn in the same transaction. */
async function finishTurn(db: UserDb, turn: AssistantTurn, answer: AssistantTurnResult): Promise<void> {
  const settings = (await db.settings.toArray())[0] ?? DEFAULT_SETTINGS;
  let result: ApplyResult;
  try {
    result = await applyOps(
      db,
      answer.ops,
      {
        now: turn.createdAt,
        today: todayOf(new Date(turn.createdAt), settings.dayStartHour),
        dayStartHour: settings.dayStartHour,
        mealNames: settings.mealNames,
      },
      async (r) => {
        // Discarded meanwhile (swipe in the history): nothing of it may land in the diary.
        const now = await db.assistantTurns.get(turn.localId!);
        if (!now || now.status === 'discarded') throw new Discarded();
        await db.assistantTurns.update(turn.localId!, {
          status: answer.question ? 'asking' : 'done',
          transcript: answer.transcript,
          ops: answer.ops,
          question: answer.question,
          reply: answer.reply,
          applied: r.applied,
          skipped: r.skipped,
          undo: r.undo,
          audio: undefined,
          audioType: undefined,
          error: undefined,
        });
      },
    );
  } catch (e) {
    if (e instanceof Discarded) return;
    // The answer cannot be written (invalid data, storage full): nothing of it is in the diary.
    await db.assistantTurns.update(turn.localId!, {
      status: 'failed',
      transcript: answer.transcript,
      error: errorMessage(e),
    });
    emit({
      turn: (await db.assistantTurns.get(turn.localId!))!,
      result: null,
      late: !!turn.late,
      error: errorMessage(e),
    });
    return;
  }
  rememberShopping(db, turn.localId!, result);
  if (result.applied.length > 0) reportOutcome(turn.requestId, 'applied');
  emit({ turn: (await db.assistantTurns.get(turn.localId!))!, result, late: !!turn.late });
}

class Discarded extends Error {}

/** What a message calls something a turn wrote. */
const TURN_ENTRY = 'Eintrag';

/** What the turns did on shopping lists, as the pages of the lists offer to take it back; `change`: what that wrote. */
const onLists = new WeakMap<UserDb, Map<number, (change: Change) => Promise<void>>>();

/**
 * Puts what a turn did on a list into "Rückgängig" of the list. Taken back there, the turn counts as undone when that was
 * all it did, until "Wiederholen" there; what else it did (the diary) stays. Taken back as a turn, it is no longer offered
 * on the list, only "Wiederholen" of a turn that did nothing else.
 */
function rememberShopping(db: UserDb, localId: number, { applied, shopping }: ApplyResult): void {
  const alone = applied.length === 1 && shopping.length === 1;
  /** What taking the turn back wrote. */
  let written: Change = [];
  const entries = shopping.flatMap(({ listId, label, undo }) => {
    let steps = undo;
    const entry = remember(db, listId, label, undo, {
      tables: [db.assistantTurns],
      undo: async () => {
        if ((await db.assistantTurns.get(localId))?.undoneAt) return alone ? written : [];
        const newer = () => showNewer(listId);
        if (alone) await takeTurnBack(db, localId, newer);
        else if ((await runUndo(db, steps)).left > 0) newer();
      },
      redone: async (change) => {
        steps = [{ kind: 'change', records: change }];
        if (!alone) return;
        const turn = await db.assistantTurns.get(localId);
        await db.assistantTurns.update(localId, { undoneAt: undefined, undo: steps });
        if (turn) reportOutcome(turn.requestId, 'applied');
      },
    });
    return entry ? [{ listId, entry }] : [];
  });
  if (!entries.length) return;
  const turns = onLists.get(db) ?? new Map<number, (change: Change) => Promise<void>>();
  onLists.set(
    db,
    turns.set(localId, async (change) => {
      written = change;
      for (const { listId, entry } of entries) await historyOf(db).run(listId, entry);
    }),
  );
}

/**
 * "Rückgängig" from the toast or the history: the turn's writes are taken back, each operation as a whole. One
 * whose records changed since stays, `newer` says so. False when nothing was taken back: then the turn does not count
 * as undone.
 */
export async function undoTurn(
  db: UserDb,
  localId: number,
  newer: () => void = () => notifyNewer(TURN_ENTRY),
): Promise<boolean> {
  const change = await takeTurnBack(db, localId, newer);
  if (!change) return false;
  await onLists.get(db)?.get(localId)?.(change);
  return true;
}

/** `undoTurn` without the lists' part: what it wrote, null when nothing was taken back. */
async function takeTurnBack(db: UserDb, localId: number, newer: () => void): Promise<Change | null> {
  const turn = await db.assistantTurns.get(localId);
  if (!turn?.undo?.length || turn.undoneAt) return null;
  const steps = turn.undo;
  let left = 0;
  // Together: a turn never shows "Rückgängig" again after its writes were taken back.
  const done = await db.transaction(
    'rw',
    [...undoTables(db, steps), db.outbox, db.assistantTurns],
    async () => {
      const now = await db.assistantTurns.get(localId);
      if (!now || now.undoneAt) return null;
      const change = trackChange();
      const r = await runUndo(db, steps);
      left = r.left;
      if (r.undone === 0) return null;
      await db.assistantTurns.update(localId, { undoneAt: Date.now() });
      return change;
    },
  );
  if (left > 0) newer();
  if (done) reportOutcome(turn.requestId, 'undone');
  return done;
}

/**
 * "Verwerfen" of a waiting or failed turn (history): it is never sent and its recording leaves the device. Returns
 * the turn as it was, which is all `restoreTurn` needs; null when there was nothing to discard (a second tap, or the
 * queue has taken it meanwhile). The server hears of it from `reportDiscarded`, once it can no longer be undone.
 */
export async function discardTurn(db: UserDb, localId: number): Promise<AssistantTurn | null> {
  return db.transaction('rw', db.assistantTurns, async () => {
    const t = await db.assistantTurns.get(localId);
    if (!t || (t.status !== 'waiting' && t.status !== 'failed')) return null;
    await db.assistantTurns.update(localId, { status: 'discarded', audio: undefined, audioType: undefined });
    return t;
  });
}

/** Tells the server that a turn was discarded, unless it was brought back. */
export async function reportDiscarded(db: UserDb, was: AssistantTurn): Promise<void> {
  if ((await db.assistantTurns.get(was.localId!))?.status === 'discarded')
    reportOutcome(was.requestId, 'discarded');
}

/**
 * "Rückgängig" of "Verwerfen": the turn as `discardTurn` returned it, with its recording and its key. A waiting one is
 * sent as before, late like everything sent after it was spoken; a failed one waits for "Wiederholen" again.
 */
export async function restoreTurn(db: UserDb, was: AssistantTurn): Promise<boolean> {
  // Only a discarded one: a second call must not send again what was sent meanwhile.
  const restored = await db.transaction('rw', db.assistantTurns, async () => {
    if ((await db.assistantTurns.get(was.localId!))?.status !== 'discarded') return false;
    await db.assistantTurns.update(was.localId!, {
      status: was.status,
      audio: was.audio,
      audioType: was.audioType,
      ...(was.status === 'waiting' && { late: true }),
    });
    return true;
  });
  if (restored && was.status === 'waiting') void processAssistantQueue(db);
  return restored;
}

/** "Wiederholen" of a failed turn: same key, so the server answers a finished one for free. */
export async function retryTurn(db: UserDb, localId: number): Promise<void> {
  // Only a failed one: a second tap after the first retry finished must not apply it again.
  const retried = await db.transaction('rw', db.assistantTurns, async () => {
    if ((await db.assistantTurns.get(localId))?.status !== 'failed') return false;
    await db.assistantTurns.update(localId, { status: 'waiting', error: undefined, late: true });
    return true;
  });
  if (retried) void processAssistantQueue(db);
}

/** A question nobody answered is closed (bubble X): the turn counts as done. */
export async function closeQuestion(db: UserDb, localId: number): Promise<void> {
  const turn = await db.assistantTurns.get(localId);
  if (turn?.status === 'asking') await db.assistantTurns.update(localId, { status: 'done' });
}

export { summaryText };

export function startAssistantQueue(db: UserDb): () => void {
  const run = () => void processAssistantQueue(db);
  window.addEventListener('online', run);
  document.addEventListener('visibilitychange', run);
  run();
  return () => {
    window.removeEventListener('online', run);
    document.removeEventListener('visibilitychange', run);
  };
}
