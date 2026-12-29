import { DEFAULT_WEIGHT_KG, type ExerciseTemplate } from '@ft/shared';
import { useNavigate, useParams, useRouter, useSearch } from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useState } from 'react';
import { notify } from '@/lib/notify';
import { notifySaved } from '@/lib/notifyChanged';
import { useDb } from '@/app/session';
import { ConflictBanner } from '@/components/ConflictBanner';
import { DiscardDialog } from '@/components/DiscardDialog';
import { Page } from '@/components/Page';
import { NotFoundPage } from '@/components/NotFoundPage';
import { HeadMenu } from '@/components/HeadMenu';
import { Button } from '@/components/ui/button';
import { NameTitle } from '@/components/NameTitle';
import {
  draftFromTraining,
  isNewTrainingDirty,
  isTrainingDirty,
  trainingDrafts,
  newTrainingPlaceholder,
  readTrainingDraft,
  saveTrainingDraft,
  type TrainingDraft,
} from '@/db/trainingDraft';
import { trainingPin } from '@/db/pins';
import type { KeyedActivity } from '@/db/trainingLogDraft';
import { deleteRecord, restoreRecord } from '@/db/write';
import { useToday, useTrainingWeight } from '@/hooks/data';
import { useAfterPhoto, usePhotoComing } from '@/hooks/useAfterPhoto';
import { useDraftLeave } from '@/hooks/useDraftLeave';
import { useDraftForm, useEditorDraft, type EditorFormProps, type EditorKind } from '@/hooks/useEditorDraft';
import { usePinAction, usePinIndex } from '@/hooks/usePins';
import { useRemoveWithUndo } from '@/hooks/useRemoveWithUndo';
import { useNameAsk } from '@/hooks/useNameAsk';
import { useSubmitting } from '@/hooks/useSubmitting';
import { goBackOr } from '@/lib/history';
import { formatInto, rememberIntoStart } from '@/lib/into';
import { useTypeOptions } from './training';
import { isTrainingSearch, trainingSource, withKeys } from './trainingEditorKind';
import { TrainingLogEditor } from './TrainingLogEditor';
import { TrainingParts } from './TrainingParts';

/** The training editor for the shared draft hooks. */
const trainingEditor: EditorKind<ExerciseTemplate, TrainingDraft> = {
  ...trainingSource,
  drafts: trainingDrafts,
  start: draftFromTraining,
  isDirty: (draft, t) => (draft.isNew ? isNewTrainingDirty(draft) : isTrainingDirty(draft, t)),
};

/**
 * A saved training. With a day in the URL (training search, diary) it is logged with the editor's content
 * (`TrainingLogEditor`); without one (Mehr → Trainings, "Bearbeiten" while logging) it is edited, also a new
 * one that has only its draft ("Neues Training"). Both show `TrainingParts`.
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
    return <TrainingLogEditor key={template.id} template={template} date={search.date} />;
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
  const { draft, setDraft, commit } = useDraftForm(
    trainingEditor,
    () => ({ ...initial, items: withKeys(initial.items) }),
    template,
  );
  // The head pin pins the saved training at once (never through the draft, so "Verwerfen" keeps it), only once it
  // is stored (plan G).
  const headPin = usePinAction(usePinIndex())(draft.isNew ? null : trainingPin(template));
  const [badMinutes, setBadMinutes] = useState(false);
  const commitItems = (items: KeyedActivity[]) => commit({ items });
  // The trash of an activity: gone at once, "Rückgängig" puts it back at its place.
  const activities = useRemoveWithUndo<KeyedActivity>(draft.items, commitItems);

  const isNew = draft.isNew === true;
  const photoKey = trainingDrafts.key(template.id);
  const coming = usePhotoComing(photoKey);
  const dirty = trainingEditor.isDirty(draft, template) || coming;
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

  const name = draft.name.trim() || template.name || 'Neues Training';

  /** `given`: a name just given in the dialog (the state follows a render later). */
  async function saveNow(given: Partial<TrainingDraft> = {}): Promise<boolean> {
    const d = { ...draft, ...given };
    if (!canSubmit || !d.name.trim()) return false;
    const change = await saveTrainingDraft(db, d);
    if (!change) {
      notify.error('Das Training gibt es nicht mehr');
      return false;
    }
    setDraft((now) => ({ ...now, photo: 'keep' }));
    notifySaved(db, d.name.trim(), change);
    return true;
  }
  const save = useAfterPhoto(photoKey, saveNow, false);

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
  async function saveAndClose(given?: Partial<TrainingDraft>) {
    if (!(await save(given))) return;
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
          if (nameAsk.asking) await run(() => saveAndClose({ name: next }), 'save');
        }}
      />

      {conflict && <ConflictBanner onReload={conflict.reload} onKeep={conflict.keep} />}
      <TrainingParts
        template={template}
        name={name}
        draft={draft}
        drafts={trainingDrafts}
        slot={template.id}
        photo={photo}
        onPhoto={(p) => commit({ photo: p })}
        options={options}
        weightKg={weight}
        openLast={fromDraft}
        onItems={commitItems}
        onRemove={activities.remove}
        onAdd={addActivity}
        onBadMinutes={setBadMinutes}
      />
      <DiscardDialog {...dialog} name={name} canSave={canSave} />
    </Page>
  );
}
