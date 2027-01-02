import { MAX_ANALYSIS_PHOTOS } from '@ft/shared';
import { useEffect, useRef, useState } from 'react';
import { notify } from '@/lib/notify';
import { notifyLogged } from '@/lib/notifyLogged';
import { useDb } from '@/app/session';
import { mealIdOf } from '@/db/diaryMeals';
import { logQuickEntry } from '@/db/entries';
import { quickEntryHasText, quickEntryValid, quickEntryValues } from '@/features/foods/QuickEntryFields';
import { useQuickDraft } from '@/features/foods/quickDraft';
import type { AssistantHint } from '@/features/assistant/hint';
import { usePhotoUndo } from '@/hooks/usePhotoUndo';
import { useSubmitting } from '@/hooks/useSubmitting';
import { errorMessage } from '@/lib/api';
import { fmt0 } from '@/lib/format';
import { prepareFlowTarget, rememberFlowMeal, resolveFlowMeal, useReturnToDiary } from '@/lib/logFlow';
import { compressImage, IMAGE_PRESETS } from './image';
import { enqueueDescription, enqueuePhotos, leaveAnalysis, processQueue } from './queue';
import type { CapturedShot } from './types';

/**
 * State and actions of the food page ("Essen eintragen") apart from its URL: the photos of the
 * preview, the "Eingeben" form, and the analysis the page waits for.
 *
 * Contract of the waiting: `waiting` holds the queue item the page waits for, `gone` says the page
 * was left. Both are refs because they are read after awaits, where the component may be gone (state
 * would be stale there). After an await, navigate only when `waiting.current === id && !gone.current`;
 * otherwise the analysis was handed over to the diary (`leaveAnalysis`) and is logged there by itself.
 */
export function usePhotoFlow({
  date,
  meal,
  dm,
  mn,
  form,
  openReview,
  closeForm,
}: {
  date: string;
  meal: number;
  /** The meal of the day (`new`: the next one); without it `meal` alone says where entries go. */
  dm?: string;
  /** With `dm: 'new'`: the name picked for the new meal (missing: the automatic one). */
  mn?: string;
  /** "Eingeben" shows. */
  form: boolean;
  /** Opens the review of a queue item; `replace` puts it in place of the form in the history. */
  openReview: (id: number, replace?: boolean) => void;
  /** Leaves "Eingeben" for the camera it was opened from. */
  closeForm: () => void;
}) {
  const db = useDb();
  const returnToDiary = useReturnToDiary();
  // Photos waiting for "Analysieren" (preview), already compressed. Leaving the page drops them.
  const [shots, setShots] = useState<CapturedShot[]>([]);
  const nextShot = useRef(1);
  // The X of a photo has "Rückgängig"; with the last one the preview goes, and its hint waits here for it.
  const photoUndo = usePhotoUndo(shots.length >= MAX_ANALYSIS_PHOTOS);
  const [leftHint, setLeftHint] = useState<AssistantHint | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [adding, setAdding] = useState(false);
  // "Eingeben": what was typed stays on the device until it is logged, analysed or deleted.
  const { entry, setEntry, remove: removeEntry, done: entryDone } = useQuickDraft(form);
  // The queue item the preview waits for, and whether the page was left meanwhile.
  const waiting = useRef<number | null>(null);
  const gone = useRef(false);

  // Leaving the page while the analysis runs (swipe, browser back, a header link): it is logged by
  // itself. StrictMode runs this cleanup once on mount, when nothing waits yet.
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
      const id = waiting.current;
      waiting.current = null;
      if (id !== null) void leaveAnalysis(db, id);
    };
  }, [db]);

  /** Back arrow during the analysis: straight to the diary, the result is logged there. */
  function leaveToDiary() {
    const id = waiting.current;
    waiting.current = null;
    if (id !== null) void leaveAnalysis(db, id);
    void (async () => {
      const item = id === null ? undefined : await db.aiQueue.get(id);
      const place = item ?? { date, meal, diaryMealId: dm === 'new' ? null : dm };
      await returnToDiary({
        date,
        focus: { rows: id === null ? [] : [`pending:${id}`], mealId: mealIdOf(place) },
      });
    })();
  }

  /** Compresses taken or picked photos and adds them to the preview. */
  async function addShots(blobs: Blob[]) {
    setAdding(true);
    setLeftHint(null);
    const added: CapturedShot[] = [];
    for (const blob of blobs) {
      try {
        added.push({ id: nextShot.current++, blob: await compressImage(blob, IMAGE_PRESETS.analysis) });
      } catch {
        notify.error('Das Bild konnte nicht gelesen werden. Versuche ein anderes Foto');
      }
    }
    setAdding(false);
    setShots((s) => [...s, ...added].slice(0, MAX_ANALYSIS_PHOTOS));
  }

  /** The X of a photo; "Rückgängig" puts it back at its place (the ids count up). */
  function removeShot(id: number, hint: AssistantHint) {
    const shot = shots.find((s) => s.id === id);
    if (!shot) return;
    setShots((s) => s.filter((x) => x.id !== id));
    setLeftHint(hint);
    photoUndo.removed(() =>
      setShots((s) => [...s.filter((x) => x.id !== id), shot].sort((a, b) => a.id - b.id)),
    );
  }

  /** Back from the preview: its photos are dropped. */
  function clearShots() {
    photoUndo.dismiss();
    setLeftHint(null);
    setShots([]);
  }

  /**
   * Queues into the meal this logging flow began (`dm: 'new'` after a first step began one); a new
   * meal the queued item begins is remembered for the next steps.
   */
  async function inFlowMeal(
    enqueue: (to: { dm: string | undefined; mealName: string | undefined }) => Promise<number>,
  ): Promise<number> {
    const to = (await resolveFlowMeal(db, { date, meal, dm })).dm;
    const id = await enqueue({ dm: to, mealName: to === 'new' ? mn : undefined });
    const item = await db.aiQueue.get(id);
    if (item?.newMeal && item.diaryMealId) rememberFlowMeal({ date, id: item.diaryMealId });
    return id;
  }

  /** Queues the preview photos with the hint (and the entries they replace) and waits for the result. */
  async function analyze(text: string, replaces: string[] = []) {
    if (analyzing || shots.length === 0) return;
    await follow(false, () =>
      inFlowMeal((to) =>
        enqueuePhotos(
          db,
          { date, meal, ...to, text, ...(replaces.length > 0 && { replaces }) },
          shots.map((s) => s.blob),
        ),
      ),
    );
  }

  /**
   * "Analysieren" of the form: queues the description (no photo) for the meal and waits for
   * the result. Typed values go along as a clue; the review shows what the AI found.
   */
  async function describeMeal() {
    if (analyzing || !entry || !quickEntryHasText(entry)) return;
    const typed = {
      // Calories computed from the macros say nothing the macros do not.
      kcal: entry.kcalOwn ? (entry.kcal ?? undefined) : undefined,
      proteinG: entry.protein ?? undefined,
      carbsG: entry.carbs ?? undefined,
      fatG: entry.fat ?? undefined,
    };
    await follow(true, () =>
      inFlowMeal(async (to) => {
        const id = await enqueueDescription(db, { date, meal, ...to, text: entry.text, typed });
        // It waits in the queue now, also when the page is left before the result.
        await entryDone();
        return id;
      }),
    );
  }

  const { busy: logging, run } = useSubmitting();
  /** "Eintragen" of the form: a quick entry with the typed values; the text is its note and title. */
  async function logEntry() {
    if (!entry || !quickEntryValid(entry)) return;
    const target = await prepareFlowTarget(db, { date, meal, dm, name: mn });
    const values = quickEntryValues(entry, target.meal);
    const id = await logQuickEntry(db, date, values, target);
    await entryDone();
    notifyLogged(db, 'foodEntries', [id], `${fmt0(values.kcal)} kcal`);
    await returnToDiary({ date, focus: { rows: [id], mealId: mealIdOf(target) } });
  }

  /**
   * Queues an analysis and waits for it while the person stays here: a finished one opens its review,
   * an offline one goes to the diary as a placeholder, a failed one says so.
   */
  async function follow(fromForm: boolean, enqueue: () => Promise<number>) {
    setAnalyzing(true);
    // The analysis runs without the removed photos.
    photoUndo.dismiss();
    let id: number;
    try {
      id = await enqueue();
    } catch (e) {
      // Only storing can fail here; the analysis itself reports through the queue item.
      notify.error(errorMessage(e));
      setAnalyzing(false);
      return;
    }
    try {
      if (gone.current) return void leaveAnalysis(db, id);
      waiting.current = id;
      // The preview stays (with its overlay and the hint) while the analysis runs; `analyzing`
      // keeps its button inactive, so the photos cannot be queued a second time.
      await processQueue(db);
      // Left meanwhile (or handed over): never navigate from here any more.
      if (waiting.current !== id) return;
      const item = await db.aiQueue.get(id);
      // Left during the read: the result goes to the diary by itself.
      if (waiting.current !== id || gone.current) return void leaveAnalysis(db, id);
      waiting.current = null;
      // Stored and analysed: the preview (or the form) is done, whatever the outcome.
      setShots([]);
      if (item?.status === 'done' && !item.deferred) return openReview(id, fromForm);
      if (item?.status === 'pending') {
        // Offline: the photos are safe and already show in the diary; logged once analysed.
        notify(
          item?.textOnly
            ? 'Offline gespeichert. Die Beschreibung steht im Tagebuch und wird analysiert, sobald du wieder verbunden bist'
            : 'Offline gespeichert. Das Foto steht im Tagebuch und wird analysiert, sobald du wieder verbunden bist',
        );
        return void returnToDiary({
          date,
          focus: { rows: [`pending:${id}`], mealId: mealIdOf(item) },
        });
      }
      if (item?.status === 'failed') notify.error(item.error ?? 'Analyse fehlgeschlagen');
      // The description waits under "Offene Analysen" now (to repeat or discard), not in the form.
      if (fromForm) closeForm();
    } finally {
      setAnalyzing(false);
    }
  }

  return {
    /** Photos of the preview. */
    shots,
    /** Photos being compressed. */
    adding,
    /** An analysis was queued and the page waits for it. */
    analyzing,
    /** The quick entry being logged ("Eintragen" of the form). */
    logging,
    entry,
    setEntry,
    removeEntry,
    addShots,
    removeShot,
    clearShots,
    /** The hint of the preview when its last photo was removed. */
    leftHint,
    analyze,
    describeMeal,
    logEntry: () => void run(logEntry),
    leaveToDiary,
  };
}
