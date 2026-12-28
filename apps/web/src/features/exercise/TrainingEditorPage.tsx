import { DraftPhoto } from '@/components/DraftPhoto';
import { DashedAddButton } from '@/components/tappable';
import {
  DEFAULT_WEIGHT_KG,
  formatDuration,
  metFor,
  trainingKcal,
  type ExerciseTemplate,
  type TrainingItem,
} from '@ft/shared';
import { useNavigate, useParams, useRouter, useSearch } from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useState } from 'react';
import { notify } from '@/lib/notify';
import { useDb } from '@/app/session';
import { ConflictBanner } from '@/components/ConflictBanner';
import { ComputedValueField } from '@/components/ComputedValueField';
import { DiscardDialog } from '@/components/DiscardDialog';
import { Page, Section, SectionBody } from '@/components/Page';
import { NotFoundPage } from '@/components/NotFoundPage';
import { ItemList } from '@/components/ItemRow';
import { HeadMenu } from '@/components/HeadMenu';
import { Button } from '@/components/ui/button';
import { NameTitle } from '@/components/NameTitle';
import {
  draftFromTraining,
  isNewTrainingDirty,
  isTrainingDirty,
  trainingDrafts,
  trainingFormVersion,
  newTrainingPlaceholder,
  readTrainingDraft,
  saveTrainingDraft,
  type TrainingDraft,
} from '@/db/trainingDraft';
import { trainingPin } from '@/db/pins';
import { deleteRecord, restoreRecord } from '@/db/write';
import { useToday, useTrainingWeight } from '@/hooks/data';
import { useDraftLeave } from '@/hooks/useDraftLeave';
import { useDraftForm, useEditorDraft, type EditorFormProps, type EditorKind } from '@/hooks/useEditorDraft';
import { usePinAction, usePinIndex } from '@/hooks/usePins';
import { useRemoveWithUndo } from '@/hooks/useRemoveWithUndo';
import { useRowSwipe } from '@/hooks/useRowSwipe';
import { useNameAsk } from '@/hooks/useNameAsk';
import { useSubmitting } from '@/hooks/useSubmitting';
import { goBackOr } from '@/lib/history';
import { formatInto, rememberIntoStart } from '@/lib/into';
import { describe, useTypeOptions, type TypeOption } from './training';
import { TrainingFields } from './TrainingFields';
import { TrainingLogView } from './TrainingLogView';
import { TrainingRow } from './TrainingRow';

/** The training editor for the shared draft hooks. */
const trainingEditor: EditorKind<ExerciseTemplate, TrainingDraft> = {
  drafts: trainingDrafts,
  tables: (db) => [db.exerciseTemplates],
  stored: (db, id) => db.exerciseTemplates.get(id),
  start: draftFromTraining,
  isDirty: (draft, t) => (draft.isNew ? isNewTrainingDirty(draft) : isTrainingDirty(draft, t)),
  // The pin is a field of the record: it changes `updatedAt`, but nothing the form shows.
  version: trainingFormVersion,
};
const isTrainingSearch = (pathname: string) => pathname === '/exercise' || pathname.startsWith('/sport/');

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
  // "Neues Training": no record yet, only the draft (a pasted one with what it started with).
  const fresh = useLiveQuery(async () => {
    const draft = await readTrainingDraft(db, templateId);
    return { isNew: draft?.isNew === true, pasted: draft?.pasted ?? null };
  }, [db, templateId]);
  if (template === undefined || fresh === undefined) return null;
  if (!template && fresh.isNew)
    return <TrainingEditor template={newTrainingPlaceholder(templateId, fresh.pasted)} />;
  if (!template || template.deleted) return <NotFoundPage title="Training" what="Training nicht gefunden" />;
  if (search.date !== undefined)
    // A change of the training (sync) is taken over while nothing was changed here, else the view asks.
    return <TrainingLogView key={template.id} template={template} date={search.date} />;
  return <TrainingEditor template={template} fromLog={search.from === 'log'} />;
}

function TrainingEditor({ template, fromLog = false }: { template: ExerciseTemplate; fromLog?: boolean }) {
  const editor = useEditorDraft(trainingEditor, template.id, template);
  if (!editor) return null;
  const { key, ...form } = editor;
  return <TrainingEditorForm key={key} {...form} fromLog={fromLog} />;
}

function TrainingEditorForm({
  record: template,
  initial,
  photo,
  fromDraft,
  fromLog,
  conflict,
}: EditorFormProps<ExerciseTemplate, TrainingDraft> & { fromLog: boolean }) {
  const db = useDb();
  const navigate = useNavigate();
  const router = useRouter();
  const today = useToday();
  const options = useTypeOptions();
  const weight = useTrainingWeight(today)?.kg ?? DEFAULT_WEIGHT_KG;
  // Each activity copies (with today's weight) and pins its sport; the head pin pins the saved training
  // at once (never through the draft, so "Verwerfen" keeps it), only once it is stored (plan G).
  const pinIndex = usePinIndex();
  const swipe = useRowSwipe(pinIndex, { weightKg: weight });
  const { draft, setDraft, commit } = useDraftForm(trainingEditor, initial, template);
  const headPin = usePinAction(pinIndex)(draft.isNew ? null : trainingPin(template));
  // Back from "Aktivität hinzufügen" the new activity is open, else the first.
  const [open, setOpen] = useState<number | null>(fromDraft ? initial.items.length - 1 : 0);
  // The open row's duration field holds no valid duration: saving waits (like the sport page). A
  // closed row shows its saved duration again, so this belongs to the open row only.
  const [badMinutes, setBadMinutes] = useState(false);
  const toggle = (i: number | null) => {
    setOpen(i);
    setBadMinutes(false);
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
  const dirty = trainingEditor.isDirty(draft, template);
  // A saved training needs a name and an activity: "Speichern" of a new one without a name asks for it
  // (`useNameAsk`, as `MealEditor`), the leave dialog cannot. The last activity can be removed (a photo may
  // wait in the draft while the person goes on); saving waits for a new one. A new training saves without
  // a change too: a pasted copy is stored as it came (as `MealEditor`).
  const hasItems = draft.items.length > 0;
  const named = draft.name.trim().length > 0;
  const canSubmit = (isNew || dirty) && hasItems && !badMinutes;
  const canSave = canSubmit && named;
  const nameAsk = useNameAsk('Training speichern');
  const into = formatInto({ kind: 'training', templateId: template.id });

  const typeOf = (key: string): TypeOption | undefined => options.find((o) => o.key === key);
  const kcalOf = (item: TrainingItem) => {
    const type = typeOf(item.typeKey);
    return type ? trainingKcal(metFor(type, item.intensity), weight, item.minutes) : 0;
  };
  const totalKcal = draft.items.reduce((s, i) => s + kcalOf(i), 0);
  const totalMinutes = draft.items.reduce((s, i) => s + i.minutes, 0);
  const name = draft.name.trim() || template.name || 'Neues Training';

  /** `d`: the draft with a name just given in the dialog (the state follows a render later). */
  async function save(d: TrainingDraft = draft): Promise<boolean> {
    if (!canSubmit || !d.name.trim()) return false;
    if (!(await saveTrainingDraft(db, d))) {
      notify.error('Das Training gibt es nicht mehr');
      return false;
    }
    setDraft((now) => ({ ...now, photo: 'keep' }));
    notify.success(`„${d.name.trim()}“ gespeichert`);
    return true;
  }

  const clear = useCallback(() => trainingDrafts.clear(db, template.id), [db, template.id]);
  const { leave, dialog } = useDraftLeave({
    dirty,
    isNew,
    into,
    searches: isTrainingSearch,
    clear,
    save,
    onLeave: activities.dismiss,
  });

  /** Saving closes the editor: back to the page that opened it ("Training eintragen" or the list). */
  const { busy: saving, run, active } = useSubmitting();
  async function saveAndClose(d: TrainingDraft = draft) {
    if (!(await save(d))) return;
    leave();
    activities.dismiss();
    goBackOr(router.history, 1, () => void navigate({ to: '/trainings', ignoreBlocker: true }));
  }

  async function remove() {
    await deleteRecord(db, 'exerciseTemplates', template.id);
    await clear();
    activities.dismiss();
    notify.undo(
      `„${template.name}“ gelöscht`,
      () => void restoreRecord(db, 'exerciseTemplates', template.id),
    );
    leave();
    // From "Training eintragen" back past that page (it would show a deleted training).
    goBackOr(router.history, fromLog ? 2 : 1, () => void navigate({ to: '/trainings', ignoreBlocker: true }));
  }

  function addActivity() {
    rememberIntoStart(router.history);
    void navigate({ to: '/exercise', search: { date: today, into } });
  }

  return (
    <Page
      title="Training"
      docTitle={name}
      back="/trainings"
      withTabBar={false}
      actions={
        <HeadMenu
          label={`Aktionen für ${name}`}
          size="page"
          items={[
            !isNew && headPin && { kind: 'pin', pin: headPin },
            !isNew && {
              kind: 'destructive',
              label: 'Training löschen',
              disabled: saving,
              onSelect: remove,
            },
          ]}
        />
      }
      footer={
        <Button
          size="lg"
          disabled={!canSubmit || saving}
          busy={active === 'save'}
          onClick={() => (named ? void run(() => saveAndClose(), 'save') : nameAsk.ask())}
        >
          Speichern
        </Button>
      }
    >
      <NameTitle
        name={draft.name.trim() || template.name}
        empty="Neues Training"
        maxLength={80}
        placeholder="z. B. Gym-Besuch"
        {...nameAsk.title}
        onRename={async (next) => {
          commit({ name: next });
          // "Speichern" asked for the name: it saves now, with the name just given.
          if (nameAsk.asking) await run(() => saveAndClose({ ...draft, name: next }), 'save');
        }}
      />

      {conflict && <ConflictBanner onReload={conflict.reload} onKeep={conflict.keep} />}
      <DraftPhoto
        name={name}
        draftKey={trainingDrafts.key(template.id)}
        savedPhotoId={template.photoId}
        state={draft.photo}
        pending={photo}
        store={(p) => trainingDrafts.setPhoto(db, template.id, p)}
        onChange={(photo) => commit({ photo })}
      />
      <Section title="Aktivitäten" subtitle={totalMinutes > 0 && formatDuration(totalMinutes)}>
        <ItemList label="Aktivitäten">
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
                    // A deleted own sport is locked as it was.
                    intensityDisabled={!type || type.custom}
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
        </ItemList>
        <div className="px-4 pt-1 pb-4">
          <DashedAddButton onClick={addActivity}>Aktivität hinzufügen</DashedAddButton>
        </div>
      </Section>
      {/* The sum goes with the last activity (as the meal editor's "Summe"), also of a new training. */}
      {hasItems && (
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
      <DiscardDialog {...dialog} name={name} canSave={canSave} />
    </Page>
  );
}
