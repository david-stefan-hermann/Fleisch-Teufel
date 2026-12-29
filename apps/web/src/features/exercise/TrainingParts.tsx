import { formatDuration, metFor, trainingKcal, type ExerciseTemplate } from '@ft/shared';
import { useState } from 'react';
import { useDb } from '@/app/session';
import { ComputedValueField } from '@/components/ComputedValueField';
import { DraftPhoto } from '@/components/DraftPhoto';
import { ItemList } from '@/components/ItemRow';
import { Section, SectionBody } from '@/components/Page';
import { DashedAddButton } from '@/components/tappable';
import type { DraftPhoto as PickedPhoto } from '@/db/draftPhotos';
import type { DraftStore, EditorDraftBase } from '@/db/editorDraft';
import type { TrainingDraft } from '@/db/trainingDraft';
import type { KeyedActivity } from '@/db/trainingLogDraft';
import { usePinIndex } from '@/hooks/usePins';
import { useRowSwipe } from '@/hooks/useRowSwipe';
import { describe, type TypeOption } from './training';
import { TrainingFields, TrainingKcal } from './TrainingFields';
import { TrainingRow } from './TrainingRow';

/**
 * What both modes of the training editor show and change, "Training bearbeiten" (`TrainingEditorPage`) and
 * "Eintragen" (`TrainingLogEditor`), the twin of `MealParts`: the photo, the activities, "Aktivität hinzufügen",
 * and the sum of the kcal. The page owns the draft, its head and its footer.
 *
 * `logging`: every activity also takes typed kcal, and the sum is what gets logged.
 */
export function TrainingParts<D extends EditorDraftBase>({
  template,
  name,
  draft,
  drafts,
  slot,
  photo,
  onPhoto,
  options,
  weightKg,
  logging,
  openLast,
  onItems,
  onRemove,
  onAdd,
  onBadMinutes,
}: {
  template: ExerciseTemplate;
  name: string;
  draft: TrainingDraft;
  /** Where the draft lies: a picked photo waits beside it. */
  drafts: DraftStore<D>;
  slot: string;
  photo: PickedPhoto | null;
  onPhoto: (photo: TrainingDraft['photo']) => void;
  options: readonly TypeOption[];
  /** The weight the kcal are computed with. */
  weightKg: number;
  /** `marks`: short states beside the kcal of an activity ("Standardgewicht"). */
  logging?: { marks: string[] };
  /** Back from "Aktivität hinzufügen" the new activity is open, else the first. */
  openLast: boolean;
  onItems: (items: KeyedActivity[]) => void;
  onRemove: (index: number, name: string) => void;
  onAdd: () => void;
  /**
   * The open activity's duration field holds no valid duration: saving waits (like the sport page). A closed row
   * shows its kept duration again, so this belongs to the open one only.
   */
  onBadMinutes: (bad: boolean) => void;
}) {
  const db = useDb();
  // Each activity's head copies it (with the weight above) and pins its sport.
  const swipe = useRowSwipe(usePinIndex(), { weightKg });
  const items: KeyedActivity[] = draft.items;
  const [open, setOpen] = useState(items.at(openLast ? -1 : 0)?.key ?? null);
  const toggle = (key: string | null) => {
    setOpen(key);
    onBadMinutes(false);
  };
  const update = (i: number, patch: Partial<KeyedActivity>) =>
    onItems(items.map((it, j) => (j === i ? { ...it, ...patch } : it)));
  const rows = items.map((item) => {
    const type = options.find((o) => o.key === item.typeKey);
    const met = type ? metFor(type, item.intensity) : null;
    const computed = met ? trainingKcal(met, weightKg, item.minutes) : 0;
    // An emptied kcal field (NaN) counts as nothing typed here; the page refuses to log it.
    return { item, type, met, computed, kcal: item.own != null && item.own >= 0 ? item.own : computed };
  });
  const totalMinutes = items.reduce((s, i) => s + i.minutes, 0);
  return (
    <>
      <DraftPhoto
        name={name}
        draftKey={drafts.key(slot)}
        savedPhotoId={template.photoId}
        state={draft.photo}
        pending={photo}
        store={(p) => drafts.setPhoto(db, slot, p)}
        onChange={onPhoto}
      />
      <Section title="Aktivitäten" subtitle={totalMinutes > 0 && formatDuration(totalMinutes)}>
        <ItemList label="Aktivitäten">
          {rows.map(({ item, type, met, computed, kcal }, i) => {
            const key = item.key ?? String(i);
            const title = type?.name ?? item.typeName;
            return (
              <li key={key}>
                <TrainingRow
                  title={title}
                  detail={describe(null, item.minutes, item.intensity, item.note?.trim() || null)}
                  kcal={kcal}
                  open={open === key}
                  onToggle={() => toggle(open === key ? null : key)}
                  onRemove={() => {
                    onRemove(i, title);
                    if (open === key) toggle(null);
                  }}
                  {...(type &&
                    swipe.activity(type, {
                      minutes: item.minutes,
                      intensity: item.intensity,
                      note: item.note,
                    }))}
                >
                  <TrainingFields
                    name={title}
                    intensity={item.intensity}
                    onIntensityChange={(intensity) => update(i, { intensity })}
                    // A deleted own sport is locked as it was.
                    intensityDisabled={!type || type.custom}
                    minutes={item.minutes}
                    onMinutesChange={(minutes) => {
                      onBadMinutes(minutes === null);
                      if (minutes !== null) update(i, { minutes });
                    }}
                    note={item.note ?? ''}
                    onNoteChange={(note) => update(i, { note })}
                    kcal={
                      logging && (
                        <TrainingKcal
                          computed={computed}
                          own={item.own ?? null}
                          onOwnChange={(own) => update(i, { own })}
                          met={met}
                          weightKg={weightKg}
                          minutes={item.minutes}
                          marks={logging.marks}
                        />
                      )
                    }
                  />
                </TrainingRow>
              </li>
            );
          })}
        </ItemList>
        <div className="px-4 pt-1 pb-4">
          <DashedAddButton onClick={onAdd}>Aktivität hinzufügen</DashedAddButton>
        </div>
      </Section>
      {/* The sum goes with the last activity (as the meal editor's "Summe"), also of a new training. */}
      {items.length > 0 && (
        <Section>
          <SectionBody>
            <ComputedValueField
              label={logging ? 'Verbrauch gesamt' : 'Verbrauch beim aktuellen Gewicht'}
              computed={rows.reduce((s, r) => s + r.kcal, 0)}
              unit="kcal"
              tone="exercise"
            />
          </SectionBody>
        </Section>
      )}
    </>
  );
}
