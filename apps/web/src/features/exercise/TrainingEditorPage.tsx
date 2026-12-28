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
import {
  useBlocker,
  useNavigate,
  useParams,
  useRouter,
  useSearch,
  type ShouldBlockFn,
} from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useEffect, useRef, useState } from 'react';
import { notify } from '@/lib/notify';
import { useDb } from '@/app/session';
import { ConflictBanner } from '@/components/ConflictBanner';
import { ComputedValueField } from '@/components/ComputedValueField';
import { DiscardDialog } from '@/components/DiscardDialog';
import { Page, Section, SectionBody } from '@/components/Page';
import { NotFoundPage } from '@/components/NotFoundPage';
import { HeadMenu } from '@/components/HeadMenu';
import { Button } from '@/components/ui/button';
import { NameTitle } from '@/components/NameTitle';
import {
  clearTrainingDraft,
  draftFromTraining,
  isNewTrainingDirty,
  isTrainingDirty,
  isTrainingDraftStale,
  trainingFormVersion,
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
import { trainingPin } from '@/db/pins';
import { deleteRecord, restoreRecord } from '@/db/write';
import { useToday, useTrainingWeight } from '@/hooks/data';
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

/**
 * Waits for the draft, drops one that is only old, and mounts the form with it (see `MealEditor`). The
 * training, its draft and the draft photo are read in one transaction: a pin in the head writes the
 * record and moves the draft's base in one transaction (`followTrainingDraft`), and two separate live
 * queries could show the new record with the old draft for a moment (a conflict that is none).
 */
function TrainingEditor({
  template: shown,
  fromLog = false,
}: {
  template: ExerciseTemplate;
  fromLog?: boolean;
}) {
  const db = useDb();
  const read = useLiveQuery(
    () =>
      db.transaction('r', [db.exerciseTemplates, db.kv], async () => ({
        stored: await db.exerciseTemplates.get(shown.id),
        draft: await readTrainingDraft(db, shown.id),
        photo: await readTrainingDraftPhoto(db, shown.id),
      })),
    [db, shown.id],
  );
  // A new training has no record yet: the page's placeholder stands in.
  const template = read?.stored && !read.stored.deleted ? read.stored : shown;
  const draft = read?.draft;
  const photo = read?.photo;
  const stale = !!draft && !draft.isNew && isTrainingDraftStale(draft, template);
  const conflict = stale && (isTrainingDirty(draft, template) || photo !== null);
  useEffect(() => {
    if (stale && !conflict) void clearTrainingDraft(db, template.id);
  }, [stale, conflict, db, template.id]);
  // The version a form without a draft was mounted on. A pin changes only `updatedAt` (not what the form
  // shows, `trainingFormVersion`), so the form stays mounted (open activity, focus); its first change
  // starts the draft with that base as `formBase` (see `commit`), so the key holds. A change from
  // elsewhere, or a draft that went (reloaded, dropped), mounts the form again on the current version.
  const version = trainingFormVersion(template);
  const [mounted, setMounted] = useState({ version, base: template.updatedAt, hadDraft: !!draft });
  if (read && draft === null && (mounted.hadDraft || mounted.version !== version))
    setMounted({ version, base: template.updatedAt, hadDraft: false });
  if (read && draft && !mounted.hadDraft) setMounted({ ...mounted, hadDraft: true });
  // Mount only once both answered, or the form would start from the saved training and miss the draft.
  if (!read || draft === undefined || photo === undefined) return null;
  if (stale && !conflict) return null;
  return (
    <TrainingEditorForm
      // A pin moved the draft's base along (`formBase` keeps the old one), or changed only `updatedAt` of a
      // training without a draft (`mounted`): the form stays mounted (open activity, focus).
      key={`${template.id}:${draft ? (draft.formBase ?? draft.baseUpdatedAt ?? 'draft') : mounted.base}`}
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
  // Each activity copies (with today's weight) and pins its sport; the head pin pins the saved training
  // at once (never through the draft, so "Verwerfen" keeps it), only once it is stored (plan G).
  const pinIndex = usePinIndex();
  const swipe = useRowSwipe(pinIndex, { weightKg: weight });
  const [draft, setDraft] = useState(initial);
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
  /**
   * Write-through: local state for smooth typing, the `kv` draft for surviving navigation. Only the
   * changed fields go in, on top of the current state and the stored draft: a handler that finishes
   * late (a photo pick) must not bring back what another change replaced meanwhile (as `MealEditor`).
   */
  const commit = (patch: Partial<Omit<TrainingDraft, 'templateId'>>) => {
    setDraft((d) => ({ ...d, ...patch }));
    // Without a stored draft the first change starts one on the training as it is now: a pin since the
    // form mounted moved its `updatedAt` (the form stayed mounted), and the older base would be a
    // conflict. The form's own base goes into `formBase`, the key it is mounted with.
    const base = draft.baseUpdatedAt;
    void patchTrainingDraft(
      db,
      draft.isNew || base === template.updatedAt
        ? draft
        : { ...draft, baseUpdatedAt: template.updatedAt, formBase: draft.formBase ?? base },
      patch,
    );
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
  const dirty = isNew ? isNewTrainingDirty(draft) : isTrainingDirty(draft, template);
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

  /** Saving closes the editor: back to the page that opened it ("Training eintragen" or the list). */
  const { busy: saving, run, active } = useSubmitting();
  async function saveAndClose(d: TrainingDraft = draft) {
    if (!(await save(d))) return;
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
        draftKey={`trainingDraft:${template.id}`}
        savedPhotoId={template.photoId}
        state={draft.photo}
        pending={photo}
        store={(p) => setTrainingDraftPhoto(db, template.id, p)}
        onChange={(photo) => commit({ photo })}
      />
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
        </ul>
        <div className="px-4 pt-1 pb-4">
          <DashedAddButton onClick={addActivity}>Aktivität hinzufügen</DashedAddButton>
        </div>
      </Section>
      {!isNew && hasItems && (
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
