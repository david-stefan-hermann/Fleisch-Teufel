import {
  EXERCISE_TYPE_MAP,
  isAutoTrainingKcal,
  isStepsEntry,
  metFor,
  packageIdOf,
  trainingItemsOf,
  trainingKcal,
  type CustomExerciseType,
  type ExerciseEntry,
  type Intensity,
  type ISODate,
} from '@ft/shared';
import { Navigate, useNavigate, useParams, useRouter, useSearch } from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { MessageError } from '@/lib/api';
import { notify } from '@/lib/notify';
import { notifyChanged, notifySaved } from '@/lib/notifyChanged';
import { notifyLogged } from '@/lib/notifyLogged';
import { useDb } from '@/app/session';
import { ConflictBanner } from '@/components/ConflictBanner';
import { DiscardDialog } from '@/components/DiscardDialog';
import { RecordTitle } from '@/components/RecordTitle';
import { NotFoundPage } from '@/components/NotFoundPage';
import { Page, PageMeta, Section, SectionBody } from '@/components/Page';
import { HeadMenu } from '@/components/HeadMenu';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { changing, undoneHere } from '@/db/change';
import { logTrainings, saveEntryAsTraining, saveExercise, saveTraining, updateTraining } from '@/db/entries';
import { sportPin, trainingEntryPin, trainingPartPin } from '@/db/pins';
import { addActivityToTraining } from '@/db/trainingDraft';
import { addActivityToTrainingLog } from '@/db/trainingLogDraft';
import { activitiesMatchSaved, addActivityToTrainingGroup } from '@/db/trainingGroupDraft';
import type { TrainingHistory } from '@/db/trainingSuggestions';
import { deleteRecord, restoreRecord } from '@/db/write';
import { useTrainingHistory, useTrainingWeight } from '@/hooks/data';
import { usePinAction, usePinIndex } from '@/hooks/usePins';
import { useEntryForm } from '@/hooks/useEntryForm';
import { useStoredEntry } from '@/hooks/useStoredEntry';
import { useSubmitting } from '@/hooks/useSubmitting';
import { fmt0 } from '@/lib/format';
import { goBackOr } from '@/lib/history';
import { formatInto, openTarget, returnFromInto, trainingTarget, type TrainingInto } from '@/lib/into';
import { useReturnToDiary } from '@/lib/logFlow';
import {
  DEFAULT_SPORT_VALUES,
  describeValues,
  entryTypeOption,
  ownTypeOption,
  toLog,
  trainingTitle,
  useTrainingNames,
  type TypeOption,
} from './training';
import {
  CustomTypeDialog,
  deleteSportWithUndo,
  ownKcalChanged,
  TrainingFields,
  TrainingKcal,
  validOwnKcal,
} from './TrainingFields';

/**
 * The page of a sport, like the food page: `/sport/$typeKey?date` logs one training of it (duration
 * wheel, intensity, kcal, note; "Eintragen"), with `into=training:<id>` it adds the activity to a
 * saved training, with `into=tlog:<id>:<visit>` to one being logged (that entry only) and with
 * `into=tgroup:<id>` to a logged package being edited ("Hinzufügen"), and
 * `/exercise-entry/$entryId` edits a logged training ("Änderungen übernehmen"). The head is one ⋯
 * (`HeadMenu`): save makes a saved training of one activity (H2 rule), the pin (the second way beside the
 * swipe) pins the sport, on an entry the thing its diary row pins (its saved training while that exists, a
 * deleted one restored, else the sport; a part of a package its sport), and an entry's red delete. The page of an
 * own sport (not an entry) also changes and deletes the sport ("Bearbeiten", "Sportart löschen").
 */
export function SportPage() {
  const params = useParams({ strict: false }) as { typeKey?: string; entryId?: string };
  const search = useSearch({ strict: false }) as { date?: string; into?: string };
  const db = useDb();
  const entry = useLiveQuery(
    async () => (params.entryId ? ((await db.exerciseEntries.get(params.entryId)) ?? null) : null),
    [db, params.entryId],
  );
  // Own sports read here (not `useTypeOptions`): the page must not say "not found" before they loaded.
  const customTypes = useLiveQuery(() => db.exerciseTypes.filter((t) => !t.deleted).toArray(), [db]);
  const date = entry?.date ?? search.date;
  const history = useTrainingHistory(date ?? '2000-01-01', true);
  // The weight of the day the training counts on (F3), read before the form computes with it.
  const dayWeight = useTrainingWeight(date ?? '2000-01-01');
  if (entry === undefined || customTypes === undefined) return null;
  // Before the date check: an unknown entry has no date and would leave the page blank.
  if (params.entryId && (!entry || entry.deleted))
    return <NotFoundPage title="Eintrag" what="Eintrag nicht gefunden" />;
  if (history === undefined || !date || !dayWeight) return null;
  // The day's steps have their own page.
  if (entry && isStepsEntry(entry))
    return <Navigate to="/steps/$date" params={{ date: entry.date }} replace />;
  const typeKey = params.typeKey;
  // An entry of an own sport keeps its name and MET; a new training needs a sport that exists.
  const own = entry ? null : (customTypes.find((t) => t.id === typeKey) ?? null);
  const type: TypeOption | null = entry
    ? entryTypeOption(entry)
    : own
      ? ownTypeOption(own)
      : typeKey && EXERCISE_TYPE_MAP.has(typeKey)
        ? entryTypeOption({ typeKey, name: '', met: 0 })
        : null;
  if (!type) return <NotFoundPage title="Sportart" what="Sportart nicht gefunden" />;
  return (
    <SportForm
      key={`${type.key}:${entry?.id ?? 'new'}`}
      type={type}
      own={own}
      entry={entry}
      date={date}
      into={entry ? null : trainingTarget(search.into)}
      history={history}
      dayWeight={dayWeight}
      // A part of a logged package (also its only activity) is edited here, saved on the package page.
      inPackage={!!entry && packageIdOf(entry) !== null}
    />
  );
}

function SportForm({
  type,
  own: ownSport,
  entry,
  date,
  into,
  history,
  dayWeight,
  inPackage,
}: {
  type: TypeOption;
  /** The own sport a new training is of (its head changes and deletes it); null for a built-in one or an entry. */
  own: CustomExerciseType | null;
  entry: ExerciseEntry | null;
  date: ISODate;
  into: TrainingInto | null;
  history: TrainingHistory;
  /** `trainingWeight` of the training's day. */
  dayWeight: { kg: number; standard: boolean };
  /** The entry is a part of a package (`packageIdOf`), also its only activity. */
  inPackage: boolean;
}) {
  const db = useDb();
  const navigate = useNavigate();
  const router = useRouter();
  const returnToDiary = useReturnToDiary();
  const names = useTrainingNames();
  // null: no saved training (or not on this device); undefined while it is read (no pin until then).
  const template = useLiveQuery(
    async () => (entry?.templateId ? ((await db.exerciseTemplates.get(entry.templateId)) ?? null) : null),
    [db, entry?.templateId],
  );
  const headPin = usePinAction(usePinIndex())(
    !entry
      ? sportPin(type.key, type.name)
      : inPackage
        ? trainingPartPin(entry)
        : template === undefined
          ? null
          : trainingEntryPin(entry, template ?? undefined, trainingTitle(entry, names).title),
  );
  const last = entry ? null : (history.last.get(type.key) ?? null);
  const stats = entry ? null : history.stats.get(type.key);
  const [first] = useState(last ?? DEFAULT_SPORT_VALUES);
  const from = entry ?? first;
  /** What the form begins with; of an entry as it is stored now. */
  const stored = {
    minutes: from.minutes,
    intensity: (type.custom ? 'moderate' : from.intensity) as Intensity,
    note: from.note ?? '',
    own: entry && !isAutoTrainingKcal(entry) ? entry.kcal : null,
  };
  const [minutes, setMinutes] = useState<number | null>(stored.minutes);
  const [intensity, setIntensity] = useState(stored.intensity);
  const [note, setNote] = useState(stored.note);
  const [own, setOwn] = useState(stored.own);
  // A saved training made from this page ("Als Training speichern"): the entry is logged from it.
  const [saved, setSaved] = useState<{ id: string; name: string } | null>(null);
  /** The saved training this page's thing belongs to: made here, else the entry's own while it lives (H2). */
  const attachedId = saved?.id ?? (template && !template.deleted ? template.id : null);
  const attached = useLiveQuery(
    async () => (attachedId ? ((await db.exerciseTemplates.get(attachedId)) ?? null) : null),
    [db, attachedId],
  );
  const live = attached && !attached.deleted ? attached : null;

  // An entry keeps the MET, weight and kcal it stored while duration and intensity stay (F3); a
  // change computes with the weight of its day, like logging.
  const kept = entry && minutes === entry.minutes && intensity === stored.intensity ? entry : null;
  const weightKg = kept ? kept.weightKg : dayWeight.kg;
  const met = kept ? kept.met : metFor(type, intensity);
  const computed =
    kept && isAutoTrainingKcal(kept) ? kept.kcal : minutes ? trainingKcal(met, weightKg, minutes) : 0;
  const valid = !!minutes && validOwnKcal(own);
  const marks = !kept && dayWeight.standard ? ['Standardgewicht'] : [];

  const row = () => {
    const r = toLog(type, { minutes: minutes!, intensity, note, templateId: saved?.id }, weightKg);
    // Logged after "Als Training speichern" here: a package of that training, as every saved training logs.
    const values = {
      ...(kept ? { ...r, met, kcal: computed } : r),
      ...(saved && !entry && { group: saved.id }),
    };
    return own === null ? values : { ...values, kcal: Math.round(own) };
  };

  // What the form of a logged training changed; a new one is left without a question.
  const { dirty: changed, conflict } = useStoredEntry({
    stored,
    changed: (than) =>
      minutes !== than.minutes ||
      intensity !== than.intensity ||
      note.trim() !== than.note.trim() ||
      ownKcalChanged(own, than.own, computed),
    adopt: (next) => {
      setMinutes(next.minutes);
      setIntensity(next.intensity);
      setNote(next.note);
      setOwn(next.own);
    },
    undone: !!entry && undoneHere(db, 'exerciseEntries', entry),
  });
  const dirty = !!entry && changed;

  const { busy, run, active } = useSubmitting();
  async function saveEntry() {
    if (!entry) return;
    // An entry keeps its saved training, or takes the one saved here (as the group pages attach theirs).
    const { templateId: _t, ...changes } = row();
    const change = await changing(db, [db.exerciseEntries], () =>
      saveExercise(db, { ...changes, templateId: saved?.id, date: entry.date }, entry),
    );
    notifyChanged(db, `„${saved?.name ?? trainingTitle(entry, names).title}“`, change);
  }
  const { leave, discard } = useEntryForm({ dirty, date, save: saveEntry });
  async function submit() {
    if (!valid) return;
    if (into) {
      const [item] = activityItems();
      const ok =
        into.kind === 'trainingGroup'
          ? await addActivityToTrainingGroup(db, into.groupId, date, {
              typeKey: type.key,
              name: type.name,
              minutes: minutes!,
              intensity,
              met: metFor(type, intensity),
              note: note.trim(),
            })
          : into.kind === 'trainingLog'
            ? await addActivityToTrainingLog(db, into.templateId, into.visit, item!)
            : await addActivityToTraining(db, into.templateId, item!);
      if (!ok)
        return void notify.error(
          into.kind === 'trainingGroup'
            ? 'Den Eintrag gibt es nicht mehr'
            : 'Das Training gibt es nicht mehr',
        );
      notify.success(`„${type.name}“ hinzugefügt`);
      returnFromInto(router.history, () => openTarget(navigate, into, date, 0));
      return;
    }
    if (entry) {
      await saveEntry();
      return leave();
    }
    const ids = await logTrainings(db, date, [row()]);
    notifyLogged(db, 'exerciseEntries', ids, `„${saved?.name ?? type.name}“`);
    await returnToDiary({ date, focus: { rows: ids } });
  }

  async function remove() {
    if (!entry) return;
    const title = trainingTitle(entry, names).title;
    await deleteRecord(db, 'exerciseEntries', entry.id);
    notify.undo(`„${title}“ gelöscht`, () => void restoreRecord(db, 'exerciseEntries', entry.id));
    leave();
  }

  /** The sport is gone: back to the search it was opened from. */
  const leaveDeleted = () =>
    goBackOr(
      router.history,
      1,
      () =>
        void navigate({
          to: '/exercise',
          search: { date, ...(into && { into: formatInto(into) }) },
          replace: true,
        }),
    );

  // A part of a logged package stays a part: it is saved on the package page.
  // Equal to its saved training (sport, intensity, note, minutes): nothing to save or update (H2).
  const isSaved =
    !!live &&
    activitiesMatchSaved(
      [{ typeKey: type.key, minutes, intensity, note: note.trim() || null }],
      trainingItemsOf(live),
    );
  const canSave = !into && !inPackage && !isSaved;
  /** The page's values as the one activity of a saved training. */
  const activityItems = () => [
    { typeKey: type.key, typeName: type.name, minutes: minutes!, intensity, note: note.trim() || null },
  ];
  return (
    <Page
      title={into ? 'Hinzufügen' : entry ? 'Eintrag bearbeiten' : 'Eintragen'}
      docTitle={type.name}
      back
      withTabBar={false}
      actions={
        <HeadMenu
          label={`Aktionen für ${type.name}`}
          size="page"
          items={[
            // Changes the sport, not this entry; what the form holds stays (as "Bearbeiten" of an own food).
            ownSport && {
              kind: 'edit',
              label: 'Bearbeiten',
              dialog: (state) => <CustomTypeDialog {...state} sport={ownSport} onDeleted={leaveDeleted} />,
            },
            // The save rule of every page (B): update and save as new, one, or none while it equals its training.
            canSave && {
              kind: 'save',
              save: {
                thing: 'Training',
                saved: live ? { name: live.name } : null,
                defaultName: type.name,
                maxLength: 80,
                disabled: !minutes || busy,
                onUpdate: async () => {
                  const change = await changing(db, [db.exerciseTemplates], async () => {
                    if (!live || !(await updateTraining(db, live.id, { items: activityItems() })))
                      throw new MessageError('Das Training gibt es nicht mehr');
                  });
                  notifySaved(db, live!.name, change);
                },
                onSaveNew: async (name) => {
                  const training = { name, items: activityItems() };
                  // A logged entry now belongs to it, as the group and package pages attach their entries.
                  const id = entry
                    ? await saveEntryAsTraining(db, entry.id, training)
                    : await saveTraining(db, training);
                  // The page says it with the chip "Gespeichert als …" (a toast would cover "Eintragen").
                  setSaved({ id, name });
                },
              },
            },
            headPin && { kind: 'pin', pin: headPin },
            entry && { kind: 'destructive', label: 'Eintrag löschen', disabled: busy, onSelect: remove },
            ownSport && {
              kind: 'destructive',
              label: 'Sportart löschen',
              disabled: busy,
              onSelect: async () => {
                await deleteSportWithUndo(db, ownSport);
                leaveDeleted();
              },
            },
          ]}
        />
      }
      footer={
        <Button
          size="lg"
          disabled={!valid || busy || (!!entry && !dirty)}
          busy={active === 'save'}
          onClick={() => void run(submit, 'save')}
        >
          {into ? 'Hinzufügen' : entry ? 'Änderungen übernehmen' : 'Eintragen'}
        </Button>
      }
    >
      <RecordTitle name={type.name} />
      {(last || saved) && (
        <PageMeta
          badges={
            <>
              {stats && stats.count > 0 && (
                <Badge variant="secondary">{fmt0(stats.count)}× eingetragen</Badge>
              )}
              {saved && <Badge variant="secondary">Gespeichert als „{saved.name}“</Badge>}
            </>
          }
        >
          {last && <span>Zuletzt {describeValues(last)}</span>}
        </PageMeta>
      )}
      {conflict && <ConflictBanner onReload={conflict.reload} onKeep={conflict.keep} />}
      <Section>
        <SectionBody>
          <TrainingFields
            name={type.name}
            intensity={intensity}
            onIntensityChange={setIntensity}
            intensityDisabled={type.custom}
            minutes={minutes}
            onMinutesChange={setMinutes}
            note={note}
            onNoteChange={setNote}
            kcal={
              !into && (
                <TrainingKcal
                  computed={computed}
                  own={own}
                  onOwnChange={setOwn}
                  met={met}
                  weightKg={weightKg}
                  minutes={minutes}
                  marks={marks}
                />
              )
            }
          />
        </SectionBody>
      </Section>
      <DiscardDialog {...discard} name={type.name} canSave={valid} />
    </Page>
  );
}
