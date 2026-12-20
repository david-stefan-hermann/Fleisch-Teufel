import { DashedAddButton, SwitchRow } from '@/components/tappable';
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
  readTrainingDraft,
  saveTrainingDraft,
  writeTrainingDraft,
  type TrainingDraft,
} from '@/db/trainingDraft';
import { deleteRecord, restoreRecord } from '@/db/write';
import { useCurrentWeight, useToday } from '@/hooks/data';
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
  const stale = !!draft && !draft.isNew && isTrainingDraftStale(draft, template);
  const conflict = stale && isTrainingDirty(draft, template);
  useEffect(() => {
    if (stale && !conflict) void clearTrainingDraft(db, template.id);
  }, [stale, conflict, db, template.id]);
  if (draft === undefined) return null;
  if (stale && !conflict) return null;
  return (
    <TrainingEditorForm
      key={`${template.id}:${draft ? (draft.baseUpdatedAt ?? 'draft') : template.updatedAt}`}
      template={template}
      initial={draft ?? draftFromTraining(template)}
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
  fromDraft,
  fromLog,
  conflict,
}: {
  template: ExerciseTemplate;
  initial: TrainingDraft;
  fromDraft: boolean;
  fromLog: boolean;
  conflict: { reload: () => void; keep: () => void } | null;
}) {
  const db = useDb();
  const navigate = useNavigate();
  const router = useRouter();
  const today = useToday();
  const options = useTypeOptions();
  const weight = useCurrentWeight(today) ?? DEFAULT_WEIGHT_KG;
  const [draft, setDraft] = useState(initial);
  // The newest draft for an undo that comes after further edits.
  const latest = useRef(initial);
  // Back from "Aktivität hinzufügen" the new activity is open, else the first.
  const [open, setOpen] = useState<number | null>(fromDraft ? initial.items.length - 1 : 0);
  // The open row's duration field holds no valid duration: saving waits (like the sport page). A
  // closed row shows its saved duration again, so this belongs to the open row only.
  const [badMinutes, setBadMinutes] = useState(false);
  const toggle = (i: number | null) => {
    setOpen(i);
    setBadMinutes(false);
  };
  // An undo toast that outlives the form (saved, deleted, left) must not write a draft again.
  const mounted = useRef(true);
  const undoToast = useRef<string | number | null>(null);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (undoToast.current !== null) notify.dismiss(undoToast.current);
    };
  }, []);
  /** Write-through: local state for smooth typing, the `kv` draft for surviving navigation. */
  const commit = (next: TrainingDraft) => {
    if (!mounted.current) return;
    latest.current = next;
    setDraft(next);
    void writeTrainingDraft(db, next);
  };
  const updateItem = (i: number, patch: Partial<TrainingItem>, persist = true) => {
    const next = { ...draft, items: draft.items.map((it, j) => (j === i ? { ...it, ...patch } : it)) };
    if (persist) commit(next);
    else {
      latest.current = next;
      setDraft(next);
    }
  };

  const isNew = draft.isNew === true;
  const dirty = isNew
    ? draft.name.trim().length > 0 || draft.items.length > 0 || draft.pinned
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
    notify.success(`„${name}“ gespeichert`);
    return true;
  }

  /** Saving closes the editor: back to the page that opened it ("Training eintragen" or the list). */
  const { busy: saving, run } = useSubmitting();
  async function saveAndClose() {
    if (!(await save())) return;
    leaving.current = true;
    if (undoToast.current !== null) notify.dismiss(undoToast.current);
    goBackOr(router.history, 1, () => void navigate({ to: '/trainings', ignoreBlocker: true }));
  }

  async function remove() {
    await deleteRecord(db, 'exerciseTemplates', template.id);
    await clearTrainingDraft(db, template.id);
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
            onClick={() => void run(remove)}
          >
            <IconDelete className="text-destructive" aria-hidden />
          </Button>
        )
      }
      footer={
        <Button size="lg" disabled={!canSave || saving} onClick={() => void run(saveAndClose)}>
          Speichern
        </Button>
      }
    >
      {conflict && <ConflictBanner onReload={conflict.reload} onKeep={conflict.keep} />}
      <Section>
        <SectionBody>
          <TextField
            label="Name"
            maxLength={80}
            value={draft.name}
            placeholder={isNew ? 'z. B. Gym-Besuch' : undefined}
            onChange={(name) => commit({ ...draft, name })}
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
                    commit({ ...draft, items: draft.items.filter((_, j) => j !== i) });
                    toggle(null);
                    undoToast.current = notify.undo(`„${type?.name ?? item.typeName}“ entfernt`, () => {
                      const items = [...latest.current.items];
                      items.splice(Math.min(i, items.length), 0, item);
                      commit({ ...latest.current, items });
                    });
                  }}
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
      <Section>
        <SwitchRow
          label="Anpinnen"
          checked={draft.pinned}
          onCheckedChange={(pinned) => commit({ ...draft, pinned })}
        />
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
          blocker.proceed?.();
        }}
        onSave={async () => {
          if (await save()) {
            leaving.current = true;
            blocker.proceed?.();
          } else blocker.reset?.();
        }}
      />
    </Page>
  );
}
