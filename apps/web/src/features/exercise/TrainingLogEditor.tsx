import { trainingItemsOf, type ExerciseTemplate, type ISODate } from '@ft/shared';
import { useNavigate, useRouter } from '@tanstack/react-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useDb } from '@/app/session';
import { ConflictBanner } from '@/components/ConflictBanner';
import { DiscardDialog } from '@/components/DiscardDialog';
import { HeadMenu } from '@/components/HeadMenu';
import { NameTitle } from '@/components/NameTitle';
import { Page } from '@/components/Page';
import { Button } from '@/components/ui/button';
import { UsageMeta } from '@/components/UsageSubtitle';
import { savedKeyOf, visitSlot } from '@/db/editorDraft';
import { trainingPin } from '@/db/pins';
import {
  isTrainingLogChanged,
  logTrainingDraft,
  savedActivities,
  trainingLogDrafts,
  trainingLogStart,
  type GoneSports,
  type KeyedActivity,
  type TrainingLogDraft,
} from '@/db/trainingLogDraft';
import { trainingKey } from '@/db/trainingSuggestions';
import { useToday, useTrainingHistory, useTrainingWeight } from '@/hooks/data';
import { useAfterPhoto, usePhotoComing } from '@/hooks/useAfterPhoto';
import { useDraftLeave } from '@/hooks/useDraftLeave';
import { useDraftForm, useEditorDraft, type EditorFormProps, type EditorKind } from '@/hooks/useEditorDraft';
import { useLogVisit } from '@/hooks/useLogVisit';
import { usePinAction, usePinIndex } from '@/hooks/usePins';
import { restoreInto, useRemoveWithUndo } from '@/hooks/useRemoveWithUndo';
import { useSubmitting } from '@/hooks/useSubmitting';
import { missingSportsText } from '@/lib/format';
import { formatInto, rememberIntoStart } from '@/lib/into';
import { useReturnToDiary } from '@/lib/logFlow';
import { notify } from '@/lib/notify';
import { notifyLogged } from '@/lib/notifyLogged';
import { rowsToLog, useLoadedTypeOptions, type TypeOption } from './training';
import { isTrainingSearch, trainingSource, withKeys } from './trainingEditorKind';
import { validOwnKcal } from './TrainingFields';
import { TrainingParts } from './TrainingParts';

/** A page "Training eintragen"; without a day the same address is the editor. */
const isLogPage = ({ pathname, search }: { pathname: string; search: object }) =>
  pathname.startsWith('/trainings/') && (search as { date?: string }).date !== undefined;

const sayMissing = (names: readonly string[]) => {
  if (names.length) notify.error(missingSportsText(names), { id: 'missing-sports' });
};

interface LogContext {
  date: ISODate;
  options: readonly TypeOption[];
  /** `trainingWeight` of the day logged on. */
  dayWeight: { kg: number; standard: boolean };
  submitting: ReturnType<typeof useSubmitting>;
}

/**
 * "Training eintragen": the training editor in its second mode (`TrainingParts`), for this entry only, the twin of
 * "Meal eintragen" (`MealLogEditor`). What is changed here goes into the logged package; the saved training, its
 * record and the draft of its editor are never touched. The draft (`db/trainingLogDraft.ts`) belongs to this visit.
 *
 * Head: a ⋯ with "Wiederherstellen" while an activity of the training is missing, "Bearbeiten" (the saved training)
 * and its pin. No meal picker: trainings have no diary meal. An activity whose sport was deleted is left out and
 * named once when the page opens.
 */
export function TrainingLogEditor({ template, date }: { template: ExerciseTemplate; date: ISODate }) {
  const visit = useLogVisit(trainingLogDrafts, isLogPage);
  // Above the form: logging drops the draft, and after a change of the training elsewhere the form then starts anew
  // while the page is still on its way to the diary. A second tap must find the button busy there too.
  const submitting = useSubmitting();
  const options = useLoadedTypeOptions();
  // Read before the activities compute with it.
  const dayWeight = useTrainingWeight(date);
  const missing =
    options && trainingItemsOf(template).filter((i) => !options.some((o) => o.key === i.typeKey));
  const missingNames = missing?.map((i) => i.typeName).join('\n');
  useEffect(() => {
    if (missingNames) sayMissing(missingNames.split('\n'));
  }, [missingNames]);
  if (!options || !missing || !dayWeight) return null;
  const gone = missing.map((i) => i.typeKey).join('\n');
  // A sport deleted or restored elsewhere meanwhile: the form starts again from its draft.
  return (
    <TrainingLogLoader
      key={gone}
      template={template}
      visit={visit}
      gone={gone}
      {...{ date, options, dayWeight, submitting }}
    />
  );
}

type TrainingLogKind = EditorKind<ExerciseTemplate, TrainingLogDraft>;

function TrainingLogLoader({
  template,
  visit,
  gone: goneKeys,
  ...context
}: { template: ExerciseTemplate; visit: string; gone: string } & LogContext) {
  const gone = useMemo(() => new Set(goneKeys.split('\n')), [goneKeys]);
  const kind = useMemo(
    (): TrainingLogKind => ({
      ...trainingSource,
      drafts: trainingLogDrafts,
      start: trainingLogStart(visit, gone),
      current: async (_db, draft) => ({
        ...draft,
        items: draft.items.filter((i) => !gone.has(i.typeKey)),
      }),
      isDirty: (draft, t) => isTrainingLogChanged(draft, t, gone),
    }),
    [visit, gone],
  );
  const editor = useEditorDraft(kind, visitSlot(template.id, visit), template);
  if (!editor) return null;
  const { key, ...form } = editor;
  return <TrainingLogForm key={key} {...form} {...context} kind={kind} gone={gone} />;
}

function TrainingLogForm({
  record: template,
  initial,
  photo,
  fromDraft,
  conflict,
  kind,
  gone,
  date,
  options,
  dayWeight,
  submitting,
}: EditorFormProps<ExerciseTemplate, TrainingLogDraft> &
  LogContext & { kind: TrainingLogKind; gone: GoneSports }) {
  const db = useDb();
  const navigate = useNavigate();
  const router = useRouter();
  const returnToDiary = useReturnToDiary();
  const today = useToday();
  const stats = useTrainingHistory(date, true)?.stats.get(trainingKey(template.id, template.typeKey));
  const headPin = usePinAction(usePinIndex())(trainingPin(template));
  const { draft, commit } = useDraftForm(
    kind,
    () => ({ ...initial, items: withKeys(initial.items) }),
    template,
  );
  const commitItems = (items: KeyedActivity[]) => commit({ items });
  const items = draft.items;
  const activities = useRemoveWithUndo<KeyedActivity>(items, commitItems);
  const saved = savedActivities(template, gone);
  const here = new Set(items.map(savedKeyOf));
  const isMissing = saved.some((it) => !here.has(savedKeyOf(it)));
  const [badMinutes, setBadMinutes] = useState(false);
  const valid = items.length > 0 && !badMinutes && items.every((i) => validOwnKcal(i.own ?? null));
  const name = draft.name.trim() || template.name;
  const slot = visitSlot(template.id, draft.visit);
  const into = formatInto({ kind: 'trainingLog', templateId: template.id, visit: draft.visit });

  /** Logs and says so; the ids of the entries, or null when nothing could be logged. */
  async function logNow() {
    // Changed while a photo was awaited.
    if (!valid) return null;
    const { rows, missing } = rowsToLog(
      options,
      items.map((i) => ({ ...i, name: i.typeName })),
      dayWeight.kg,
      template.id,
    );
    sayMissing(missing);
    if (rows.length === 0) return null;
    const ids = await logTrainingDraft(db, draft, date, rows);
    if (!ids) notify.error('Das Training gibt es nicht mehr');
    else notifyLogged(db, 'exerciseEntries', ids, `„${name}“`);
    return ids;
  }
  const photoKey = trainingLogDrafts.key(slot);
  const coming = usePhotoComing(photoKey);
  const log = useAfterPhoto(photoKey, logNow, null);

  const clear = useCallback(() => trainingLogDrafts.clear(db, slot), [db, slot]);
  // Without `stays`: nothing here changes only the URL, and the page of another training is another entry.
  const { leave, dialog } = useDraftLeave({
    dirty: isTrainingLogChanged(draft, template, gone) || coming,
    isNew: true,
    into,
    searches: isTrainingSearch,
    clear,
    save: async () => (await log()) !== null,
    onLeave: activities.dismiss,
  });
  const { busy, run } = submitting;
  async function logAndClose() {
    const rows = await log();
    if (!rows) return;
    leave();
    activities.dismiss();
    await returnToDiary({ date, focus: { rows } });
  }

  function addActivity() {
    rememberIntoStart(router.history);
    void navigate({ to: '/exercise', search: { date, into } });
  }

  return (
    <Page
      title="Eintragen"
      docTitle={name}
      back
      withTabBar={false}
      actions={
        <HeadMenu
          label={`Aktionen für ${name}`}
          size="page"
          items={[
            isMissing && {
              kind: 'restore',
              label: 'Wiederherstellen',
              onSelect: () =>
                activities.restore(
                  restoreInto(items, saved, savedKeyOf),
                  'Aktivitäten wiederhergestellt',
                  (it) => it.key,
                ),
            },
            {
              kind: 'edit',
              label: 'Bearbeiten',
              link: {
                to: '/trainings/$templateId',
                params: { templateId: template.id },
                search: { from: 'log' },
              },
            },
            headPin && { kind: 'pin', pin: headPin },
          ]}
        />
      }
      footer={
        <Button size="lg" disabled={!valid} busy={busy} onClick={() => void run(logAndClose)}>
          Eintragen
        </Button>
      }
    >
      <NameTitle
        name={name}
        empty={template.name}
        maxLength={80}
        onRename={(next) => commit({ name: next })}
      />
      <UsageMeta stats={stats} today={today} />
      {conflict && <ConflictBanner logging onReload={conflict.reload} onKeep={conflict.keep} />}
      <TrainingParts
        template={template}
        name={name}
        draft={draft}
        drafts={trainingLogDrafts}
        slot={slot}
        photo={photo}
        onPhoto={(p) => commit({ photo: p })}
        options={options}
        weightKg={dayWeight.kg}
        logging={{ marks: dayWeight.standard ? ['Standardgewicht'] : [] }}
        openLast={fromDraft}
        onItems={commitItems}
        onRemove={activities.remove}
        onAdd={addActivity}
        onBadMinutes={setBadMinutes}
      />
      <DiscardDialog {...dialog} name={name} logging canSave={valid} />
    </Page>
  );
}
