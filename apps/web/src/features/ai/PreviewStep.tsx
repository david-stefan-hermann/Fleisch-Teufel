import { MAX_ANALYSIS_PHOTOS, MAX_HINT_LENGTH } from '@ft/shared';
import { useEffect, useState } from 'react';
import { clearAssistantHint, readAssistantHint, type AssistantHint } from '@/features/assistant/hint';
import { AnalyzingOverlay } from '@/components/AnalyzingOverlay';
import { warmUpCamera } from '@/components/cameraWarmup';
import { HintField } from '@/components/HintField';
import { PhotoCaptureSheet } from '@/components/PhotoCaptureSheet';
import { PhotoStrip } from '@/components/PhotoStrip';
import { ActionChips } from '@/components/ChoiceChips';
import { IMAGE_PRESETS } from './image';
import { addLabel, HINT_CHIPS, type CapturedShot } from './types';

/**
 * Taken or picked photos before they go to the AI: the photo strip (X removes one with undo, the last X goes
 * back to the camera, "+" adds more through `PhotoCaptureSheet`) and the optional hint. "Analysieren"
 * (page footer, submits this form) queues and analyzes them.
 */
export function PhotoPreview({
  shots,
  busy,
  adding,
  start,
  onAdd,
  onRemove,
  onAnalyze,
}: {
  shots: CapturedShot[];
  /** Analysis running (state of the page: its footer button is disabled meanwhile). */
  busy: boolean;
  /** Photos being compressed. */
  adding: boolean;
  /** The hint the preview was left with, when "Rückgängig" brings its last photo back. */
  start: AssistantHint | null;
  onAdd: (photos: Blob[]) => void;
  /** With the hint as it stands: the last photo takes the preview with it. */
  onRemove: (id: number, hint: AssistantHint) => void;
  /** `replaces`: entries the assistant said these photos replace. */
  onAnalyze: (text: string, replaces: string[]) => void;
}) {
  // What the person told the assistant about these photos ("die Soße war Kräutersoße").
  const [carried] = useState(() => start ?? readAssistantHint());
  const [text, setText] = useState(carried.hint);
  useEffect(() => clearAssistantHint(), []);
  const [sheet, setSheet] = useState(false);
  const room = MAX_ANALYSIS_PHOTOS - shots.length;

  return (
    <form
      id="photo-preview"
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        onAnalyze(text, carried.replaces);
      }}
    >
      <PhotoStrip
        photos={shots.map((s) => ({ key: `shot:${s.id}`, blob: s.blob, removable: true }))}
        alt={shots.length > 1 ? 'Gewähltes Foto' : 'Aufgenommenes Foto'}
        max={MAX_ANALYSIS_PHOTOS}
        busy={busy || adding}
        addLabel="Fotos hinzufügen"
        onAdd={() => {
          warmUpCamera();
          setSheet(true);
        }}
        onRemove={(key) =>
          onRemove(Number(key.slice('shot:'.length)), { hint: text, replaces: carried.replaces })
        }
      >
        {busy && <AnalyzingOverlay />}
      </PhotoStrip>
      <HintField
        id="ai-text"
        label="Hinweis für die Analyse (optional)"
        value={text}
        disabled={busy}
        onChange={setText}
        placeholder="z. B. „mit Butter gebraten“, „halbe Portion“, „250 g Hähnchen“…"
      >
        {!busy && (
          <ActionChips
            label="Häufige Hinweise"
            items={HINT_CHIPS.map((chip) => ({
              label: chip,
              onClick: () =>
                setText((t) => (t.trim() ? `${t.trim()}, ${chip}` : chip).slice(0, MAX_HINT_LENGTH)),
            }))}
          />
        )}
      </HintField>
      {sheet && (
        <PhotoCaptureSheet
          title="Fotos hinzufügen"
          max={room}
          preset={IMAGE_PRESETS.analysis}
          footerLabel={addLabel}
          hint={`Bis zu ${MAX_ANALYSIS_PHOTOS} Fotos insgesamt`}
          onSubmit={(photos) => {
            setSheet(false);
            onAdd(photos);
          }}
          onClose={() => setSheet(false)}
        />
      )}
    </form>
  );
}
