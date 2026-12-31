import { useHasCamera } from '@/hooks/useHasCamera';
import { MAX_ANALYSIS_PHOTOS, uuidv7 } from '@ft/shared';
import { useEffect, useRef, useState } from 'react';
import { useDb } from '@/app/session';
import { AnalyzingOverlay } from '@/components/AnalyzingOverlay';
import { PhotoCaptureSheet } from '@/components/PhotoCaptureSheet';
import { addAnalysisToTarget, targetGoneText } from '@/features/meals/addToTarget';
import { fmtIngredients } from '@/lib/format';
import type { FoodInto } from '@/lib/into';
import { notify } from '@/lib/notify';
import { analysisError } from './analysisError';
import { IMAGE_PRESETS } from './image';
import { analyzePhotos } from './queue';

/**
 * "Foto aufnehmen" of the food search with a target (`into`): photos of further ingredients, one Claude call, and
 * what it found is added to the target's draft. The photos live in memory while the sheet is open and go nowhere
 * else; nothing is queued, since a result that comes later could meet another draft. X during the analysis and
 * leaving the page drop the answer. After a failure the photos stay for another try by the person.
 */
export function IngredientPhotoSheet({
  into,
  date,
  onAdded,
  onClose,
}: {
  into: FoodInto;
  /** The day of a diary group. */
  date: string;
  /** The ingredients are in the target. */
  onAdded: () => void;
  onClose: () => void;
}) {
  const hasCamera = useHasCamera();
  const db = useDb();
  const [busy, setBusy] = useState(false);
  const request = useRef<AbortController | null>(null);
  // The key of photos without an answer: sent again, the server gives the analysis it finished meanwhile.
  const unanswered = useRef<{ photos: readonly Blob[]; id: string } | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  async function analyze(photos: readonly Blob[]) {
    // Not `busy`: a second tap comes before the next render.
    if (request.current || photos.length === 0) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    const last = unanswered.current;
    const same = last?.photos.length === photos.length && photos.every((p, i) => p === last.photos[i]);
    const id = same ? last.id : uuidv7();
    unanswered.current = { photos, id };
    let added = false;
    try {
      const result = await analyzePhotos(photos, '', null, id, controller.signal);
      if (controller.signal.aborted) return;
      const count = await addAnalysisToTarget(db, into, result, date);
      // Only now: a device that failed to add it gets the same analysis again, not a second one to pay.
      unanswered.current = null;
      if (count === null) return void notify.error(targetGoneText(into));
      if (count === 0)
        return void notify.error('Kein Essen erkannt', { description: result.notes ?? undefined });
      notify.success(`${fmtIngredients(count)} hinzugefügt`);
      added = true;
      // Left while the draft was written: the person is somewhere else already.
      if (!controller.signal.aborted) onAdded();
    } catch (e) {
      if (!controller.signal.aborted) notify.error(analysisError(e, 'Analysieren'));
    } finally {
      // Added: the sheet stays locked until its page is gone, a tap on the way back would analyse again.
      if (!added) {
        request.current = null;
        setBusy(false);
      }
    }
  }

  return (
    <PhotoCaptureSheet
      title={hasCamera ? 'Foto aufnehmen oder wählen' : 'Aus Mediathek'}
      max={MAX_ANALYSIS_PHOTOS}
      preset={IMAGE_PRESETS.analysis}
      busy={busy}
      closeLabel={busy ? 'Abbrechen' : 'Schließen'}
      footerLabel={(n) => (n === 0 ? 'Analysieren' : `Analysieren (${n} ${n === 1 ? 'Foto' : 'Fotos'})`)}
      hint={`Bis zu ${MAX_ANALYSIS_PHOTOS} Fotos insgesamt`}
      onSubmit={(photos) => void analyze(photos)}
      onClose={onClose}
      overlay={busy && <AnalyzingOverlay />}
    />
  );
}
