import { RecordPhoto } from '@/components/RecordPhoto';
import { DashedAddButton } from '@/components/tappable';
import {
  DEFAULT_WEIGHT_KG,
  formatDuration,
  metFor,
  trainingKcal,
  type ExerciseTemplate,
  type TrainingItem,
} from '@ft/shared';
import {
  useBlocker,
  useNavigate,
  useParams,
  useRouter,
  useSearch,
  type ShouldBlockFn,
} from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { IconDelete } from '@/components/icons';
import { useCallback, useEffect, useRef, useState } from 'react';
import { notify } from '@/lib/notify';
import { useDb } from '@/app/session';
import { ConflictBanner } from '@/components/ConflictBanner';
import { ComputedValueField } from '@/components/ComputedValueField';
import { DiscardDialog } from '@/components/DiscardDialog';
import { Page, Section, SectionBody } from '@/components/Page';
import { NotFoundPage } from '@/components/NotFoundPage';
import { Button } from '@/components/ui/button';
import { TextField } from '@/components/Field';
import {
  clearTrainingDraft,
  draftFromTraining,
  isTrainingDirty,
  isTrainingDraftStale,
  newTrainingPlaceholder,
  patchTrainingDraft,
  readTrainingDraft,
  readTrainingDraftPhoto,
  saveTrainingDraft,
  setTrainingDraftPhoto,
  writeTrainingDraft,
  type TrainingDraft,
  type TrainingDraftPhoto,
} from '@/db/trainingDraft';
import { deleteRecord, restoreRecord } from '@/db/write';
import { compressImage, IMAGE_PRESETS } from '@/features/ai/image';
import { useToday, useTrainingWeight } from '@/hooks/data';
import { usePinIndex } from '@/hooks/usePins';
import { useRemoveWithUndo } from '@/hooks/useRemoveWithUndo';
import { useRowSwipe } from '@/hooks/useRowSwipe';
import { useSubmitting } from '@/hooks/useSubmitting';
import { goBackOr } from '@/lib/history';
import { formatInto, rememberIntoStart } from '@/lib/into';
import { describe, useTypeOptions, type TypeOption } from './training';
import { TrainingFields } from './TrainingFields';
import { TrainingLogView } from './TrainingLogView';
import { TrainingRow } from './TrainingRow';

/**
 * A saved training. With a day in the URL (training search, diary) it is logged (`TrainingLogView`);
 * without one (Mehr → Trainings, the pencil of the log view) it is edited, also a new one
 * that has only its draft ("Neues Training").
 */
export function TrainingEditorPage() {
  const { templateId } = useParams({ from: '/authed/trainings/$templateId' });
  const search = useSearch({ from: '/authed/trainings/$templateId' });
  const db = useDb();
  const template = useLiveQuery(
    async () => (await db.exerciseTemplates.get(templateId)) ?? null,
    [db, templateId],
  );
  const isNew = useLiveQuery(
    async () => (await readTrainingDraft(db, templateId))?.isNew === true,
    [db, templateId],
  );
  if (template === undefined || isNew === undefined) return null;
  if (!template && isNew) return <TrainingEditor template={newTrainingPlaceholder(templateId)} />;
  if (!template || template.deleted) return <NotFoundPage title="Training" what="Training nicht gefunden" />;
  if (search.date !== undefined)
    // A new key after an edit (pencil and back, or saved from here) starts again from the saved values.
    return <TrainingLogView key={template.updatedAt} template={template} date={search.date} />;
  return <TrainingEditor template={template} fromLog={search.from === 'log'} />;
}

/** Waits for the draft, drops one that is only old, and mounts the form with it (see `MealEditor`). */
function TrainingEditor({ template, fromLog = false }: { template: ExerciseTemplate; fromLog?: boolean }) {
  const db = useDb();
  const draft = useLiveQuery(() => readTrainingDraft(db, template.id), [db, template.id]);
  const photo = useLiveQuery(() => readTrainingDraftPhoto(db, template.id), [db, template.id]);
  const stale = !!draft && !draft.isNew && isTrainingDraftStale(draft, template);
  const conflict = stale && (isTrainingDirty(draft, template) || photo !== null);
  useEffect(() => {
    if (stale && !conflict) void clearTrainingDraft(db, template.id);
  }, [stale, conflict, db, template.id]);
  // Mount only once both answered, or the form would start from the saved training and miss the draft.
  if (draft === undefined || photo === undefined) return null;
  if (stale && !conflict) return null;
  return (
    <TrainingEditorForm
      key={`${template.id}:${draft ? (draft.baseUpdatedAt ?? 'draft') : template.updatedAt}`}
      template={template}
      initial={draft ?? draftFromTraining(template)}
      photo={photo}
      fromDraft={!!draft}
      fromLog={fromLog}
      conflict={
        conflict
          ? {
              reload: () => void clearTrainingDraft(db, template.id),
              keep: () => void writeTrainingDraft(db, { ...draft, baseUpdatedAt: template.updatedAt }),
            }
          : null
      }
    />
  );
}

function TrainingEditorForm({
  template,
  initial,
  photo,
  fromDraft,
  fromLog,
  conflict,
}: {
  template: ExerciseTemplate;
  initial: TrainingDraft;
  photo: TrainingDraftPhoto | null;
  fromDraft: boolean;
  fromLog: boolean;
  conflict: { reload: () => void; keep: () => void } | null;
}) {
  const db = useDb();
  const navigate = useNavigate();
  const router = useRouter();
  const today = useToday();
  const options = useTypeOptions();
  const weight = useTrainingWeight(today)?.kg ?? DEFAULT_WEIGHT_KG;
  // Each activity copies (with today's weight) and pins its sport; the editor itself has no pin (D10, D11).
  const swipe = useRowSwipe(usePinIndex(), { weightKg: weight });
  const [draft, setDraft] = useState(initial);
  // Back from "Aktivität hinzufügen" the new activity is open, else the first.
  const [open, setOpen] = useState<number | null>(fromDraft ? initial.items.length - 1 : 0);
  // The open row's duration field holds no valid duration: saving waits (like the sport page). A
  // closed row shows its saved duration again, so this belongs to the open row only.
  const [badMinutes, setBadMinutes] = useState(false);
  const toggle = (i: number | null) => {
    setOpen(i);
    setBadMinutes(false);
  };
  /**
   * Write-through: local state for smooth typing, the `kv` draft for surviving navigation. Only the
   * changed fields go in, on top of the current state and the stored draft: a handler that finishes
   * late (a photo pick) must not bring back what another change replaced meanwhile (as `MealEditor`).
   */
  const commit = (patch: Partial<Omit<TrainingDraft, 'templateId'>>) => {
    setDraft((d) => ({ ...d, ...patch }));
    void patchTrainingDraft(db, draft, patch);
  };
  const commitItems = (items: TrainingItem[]) => commit({ items });
  // The trash of an activity: gone at once, "Rückgängig" puts it back at its place.
  const activities = useRemoveWithUndo<TrainingItem>(draft.items, commitItems);
  const updateItem = (i: number, patch: Partial<TrainingItem>, persist = true) => {
    const items = draft.items.map((it, j) => (j === i ? { ...it, ...patch } : it));
    if (persist) commit({ items });
    else setDraft((d) => ({ ...d, items }));
  };

  const isNew = draft.isNew === true;
  const dirty = isNew
    ? draft.name.trim().length > 0 || draft.items.length > 0 || draft.photo !== 'keep'
    : isTrainingDirty(draft, template);
  const canSave = dirty && draft.name.trim().length > 0 && draft.items.length > 0 && !badMinutes;
  const into = formatInto({ kind: 'training', templateId: template.id });
  // Set right before leaving after a save or delete: the template prop still shows the old state then.
  const leaving = useRef(false);
  const shouldBlockFn = useCallback<ShouldBlockFn>(
    ({ next }) => {
      // The way through the training search keeps the draft, so it does not count as leaving.
      const toSearch =
        (next.pathname === '/exercise' || next.pathname.startsWith('/sport/')) &&
        (next.search as { into?: string }).into === into;
      // A new training left without any input leaves nothing behind.
      if (isNew && !dirty && !toSearch && !leaving.current) void clearTrainingDraft(db, template.id);
      return !leaving.current && dirty && !toSearch;
    },
    [dirty, into, isNew, db, template.id],
  );
  const blocker = useBlocker({ shouldBlockFn, withResolver: true, enableBeforeUnload: false });

  const typeOf = (key: string): TypeOption | undefined => options.find((o) => o.key === key);
  const kcalOf = (item: TrainingItem) => {
    const type = typeOf(item.typeKey);
    return type ? trainingKcal(metFor(type, item.intensity), weight, item.minutes) : 0;
  };
  const totalKcal = draft.items.reduce((s, i) => s + kcalOf(i), 0);
  const totalMinutes = draft.items.reduce((s, i) => s + i.minutes, 0);
  const name = draft.name.trim() || template.name || 'Neues Training';

  async function save(): Promise<boolean> {
    if (!canSave) return false;
    if (!(await saveTrainingDraft(db, draft))) {
      notify.error('Das Training gibt es nicht mehr');
      return false;
    }
    setDraft((d) => ({ ...d, photo: 'keep' }));
    notify.success(`„${name}“ gespeichert`);
    return true;
  }

  /** Saving closes the editor: back to the page that opened it ("Training eintragen" or the list). */
  const { busy: saving, run, active } = useSubmitting();
  async function saveAndClose() {
    if (!(await save())) return;
    leaving.current = true;
    activities.dismiss();
    goBackOr(router.history, 1, () => void navigate({ to: '/trainings', ignoreBlocker: true }));
  }

  async function remove() {
    await deleteRecord(db, 'exerciseTemplates', template.id);
    await clearTrainingDraft(db, template.id);
    activities.dismiss();
    notify.undo(
      `„${template.name}“ gelöscht`,
      () => void restoreRecord(db, 'exerciseTemplates', template.id),
    );
    leaving.current = true;
    // From "Training eintragen" back past that page (it would show a deleted training).
    goBackOr(router.history, fromLog ? 2 : 1, () => void navigate({ to: '/trainings', ignoreBlocker: true }));
  }

  function addActivity() {
    rememberIntoStart(router.history);
    void navigate({ to: '/exercise', search: { date: today, into } });
  }

  return (
    <Page
      title={name}
      back="/trainings"
      withTabBar={false}
      actions={
        !isNew && (
          <Button
            variant="ghost"
            size="icon"
            aria-label="Training löschen"
            disabled={saving}
            busy={active === 'delete'}
            onClick={() => void run(remove, 'delete')}
          >
            <IconDelete className="text-destructive" aria-hidden />
          </Button>
        )
      }
      footer={
        <Button
          size="lg"
          disabled={!canSave || saving}
          busy={active === 'save'}
          onClick={() => void run(saveAndClose, 'save')}
        >
          Speichern
        </Button>
      }
    >
      {conflict && <ConflictBanner onReload={conflict.reload} onKeep={conflict.keep} />}
      <PhotoSection template={template} draft={draft} photo={photo} name={name} onChange={commit} />
      <Section>
        <SectionBody>
          <TextField
            label="Name"
            maxLength={80}
            value={draft.name}
            placeholder={isNew ? 'z. B. Gym-Besuch' : undefined}
            onChange={(name) => commit({ name })}
          />
        </SectionBody>
      </Section>
      <Section title="Aktivitäten" subtitle={totalMinutes > 0 && formatDuration(totalMinutes)}>
        <ul className="divide-y divide-border/70">
          {draft.items.map((item, i) => {
            const type = typeOf(item.typeKey);
            return (
              <li key={i}>
                <TrainingRow
                  title={type?.name ?? item.typeName}
                  detail={describe(null, item.minutes, item.intensity, item.note?.trim() || null)}
                  kcal={kcalOf(item)}
                  open={open === i}
                  onToggle={() => toggle(open === i ? null : i)}
                  removeKind="delete"
                  removeDisabled={draft.items.length === 1}
                  onRemove={() => {
                    activities.remove(i, type?.name ?? item.typeName);
                    toggle(null);
                  }}
                  {...(type &&
                    swipe.activity(type, {
                      minutes: item.minutes,
                      intensity: item.intensity,
                      note: item.note,
                    }))}
                >
                  <TrainingFields
                    name={type?.name ?? item.typeName}
                    intensity={item.intensity}
                    onIntensityChange={(intensity) => updateItem(i, { intensity })}
                    intensityDisabled={type?.custom}
                    minutes={item.minutes}
                    onMinutesChange={(minutes) => {
                      setBadMinutes(minutes === null);
                      if (minutes !== null) updateItem(i, { minutes });
                    }}
                    note={item.note ?? ''}
                    onNoteChange={(note) => updateItem(i, { note })}
                  />
                </TrainingRow>
              </li>
            );
          })}
        </ul>
        <div className="px-4 pt-1 pb-4">
          <DashedAddButton onClick={addActivity}>Aktivität hinzufügen</DashedAddButton>
        </div>
      </Section>
      {!isNew && draft.items.length > 0 && (
        <Section>
          <SectionBody>
            <ComputedValueField
              label="Verbrauch beim aktuellen Gewicht"
              computed={totalKcal}
              unit="kcal"
              tone="exercise"
            />
          </SectionBody>
        </Section>
      )}
      <DiscardDialog
        open={blocker.status === 'blocked'}
        name={name}
        onKeepEditing={() => blocker.reset?.()}
        canSave={canSave}
        onDiscard={async () => {
          await clearTrainingDraft(db, template.id);
          activities.dismiss();
          blocker.proceed?.();
        }}
        onSave={async () => {
          if (await save()) {
            leaving.current = true;
            activities.dismiss();
            blocker.proceed?.();
          } else blocker.reset?.();
        }}
      />
    </Page>
  );
}

/** Photo of the draft: the saved one, a newly picked one (bytes in `kv`), or none (as `MealEditor`). */
function PhotoSection({
  template,
  draft,
  photo,
  name,
  onChange,
}: {
  template: ExerciseTemplate;
  draft: TrainingDraft;
  photo: TrainingDraftPhoto | null;
  name: string;
  /** Patches the draft: only the photo field, never a copy of the draft from this render. */
  onChange: (patch: Pick<TrainingDraft, 'photo'>) => void;
}) {
  const db = useDb();
  const pending = draft.photo === 'pending' && photo ? photo : null;
  return (
    <RecordPhoto
      name={name}
      photoId={draft.photo === 'keep' ? template.photoId : null}
      pending={
        pending && {
          bytes: pending.bytes,
          type: pending.type,
          key: `trainingDraft:${template.id}:${pending.at}`,
        }
      }
      onPick={async (file) => {
        const blob = await compressImage(file, IMAGE_PRESETS.mealPhoto);
        await setTrainingDraftPhoto(db, template.id, {
          bytes: await blob.arrayBuffer(),
          type: blob.type || 'image/jpeg',
          at: Date.now(),
        });
        onChange({ photo: 'pending' });
      }}
      onRemove={async () => {
        await setTrainingDraftPhoto(db, template.id, null);
        onChange({ photo: template.photoId ? 'remove' : 'keep' });
      }}
    />
  );
}
