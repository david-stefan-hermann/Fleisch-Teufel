import {
  formatDuration,
  MAX_ANALYSIS_PHOTOS,
  metFor,
  trainingItemsOf,
  type CustomExerciseType,
  type ExerciseEntry,
  type TrainingItem,
} from '@ft/shared';
import { useNavigate, useParams, useRouter, useSearch } from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useEffect, useState } from 'react';
import { notify } from '@/lib/notify';
import { notifyChanged, notifyNewSaved, notifySaved } from '@/lib/notifyChanged';
import { useDb } from '@/app/session';
import { ConflictBanner } from '@/components/ConflictBanner';
import { DashedAddButton } from '@/components/tappable';
import { DiscardDialog } from '@/components/DiscardDialog';
import { NotFoundPage } from '@/components/NotFoundPage';
import { HeadMenu } from '@/components/HeadMenu';
import { ItemList } from '@/components/ItemRow';
import { NameTitle } from '@/components/NameTitle';
import { Page, Section } from '@/components/Page';
import { Button } from '@/components/ui/button';
import { addedPhotoId, readDraftPhotos } from '@/db/draftPhotos';
import { groupVersion } from '@/db/groupDraft';
import { trainingGroupPin } from '@/db/pins';
import {
  activitiesMatchSaved,
  clearTrainingGroupDraft,
  draftFromTrainingEntries,
  isTrainingGroupDirty,
  isTrainingGroupDraftStale,
  itemKcal,
  packagePhotoIds,
  readTrainingGroupDraft,
  saveTrainingGroupAsTraining,
  saveTrainingGroupDraft,
  trainingGroupDraftPhotosKey,
  trainingGroupEntries,
  writeTrainingGroupDraft,
  type TrainingGroupDraft,
  type TrainingGroupDraftItem,
} from '@/db/trainingGroupDraft';
import { describe, entryTypeOption } from '@/features/exercise/training';
import { TrainingFields, TrainingKcal, validOwnKcal } from '@/features/exercise/TrainingFields';
import { TrainingRow } from '@/features/exercise/TrainingRow';
import { useTrainingWeight } from '@/hooks/data';
import { useLeaveBlocker, type LeaveTarget } from '@/hooks/useLeaveGuard';
import { useAfterPhoto } from '@/hooks/useAfterPhoto';
import { usePhotoUndo } from '@/hooks/usePhotoUndo';
import { usePinAction, usePinIndex } from '@/hooks/usePins';
import { useRowSwipe } from '@/hooks/useRowSwipe';
import { restoreInto, useRemoveWithUndo } from '@/hooks/useRemoveWithUndo';
import { useSubmitting } from '@/hooks/useSubmitting';
import { fmt0 } from '@/lib/format';
import { goBackOr } from '@/lib/history';
import { formatInto, rememberIntoStart } from '@/lib/into';
import { removeTrainingsWithUndo, trainingGroupTitle } from './ExerciseCard';
import { GroupPhotos } from './GroupPhotos';
import { useGroupPhotos } from './useGroupPhotos';

interface TrainingGroupData {
  entries: ExerciseEntry[];
  /** What the diary row is called: its own name, else the saved training's current name, else the sports. */
  title: string;
  /**
   * Saved training the package was logged from (also a deleted one): its photo, "Als Training speichern" and
   * its activities (H2: equal to it, nothing to save).
   */
  template: { name: string; photoId: string | null; deleted: boolean; items: TrainingItem[] } | null;
}

/**
 * Editor of one logged training package (the activities logged together from a saved training, one
 * `groupId`), the training counterpart of `DiaryGroupPage`: duration, intensity, kcal and note per
 * activity, remove activities, add one through the training search (`into=tgroup:<id>`); the photo area is
 * the group page's (`GroupPhotos`: saved with the draft, then on every entry; no analysis). It changes
 * only these diary entries, never the saved training. Nothing is written until "Änderungen
 * übernehmen"; the draft lives in `kv` (see `db/trainingGroupDraft.ts`) and leaving with changes asks
 * first. The save items (`saveItems`) keep what the editor shows as a saved training (updating the one
 * the package came from at once, also when only a photo was added, or a new one with a name) and attach the entries to it.
 * "Wiederherstellen" brings back the logged activities removed in the draft.
 */
export function DiaryTrainingPage() {
  const { groupId } = useParams({ from: '/authed/diary-training/$groupId' });
  const { date } = useSearch({ from: '/authed/diary-training/$groupId' });
  const db = useDb();
  const data = useLiveQuery(async (): Promise<TrainingGroupData> => {
    const entries = await trainingGroupEntries(db, groupId, date);
    const templateId = entries.find((e) => e.templateId)?.templateId ?? null;
    const template = templateId ? await db.exerciseTemplates.get(templateId) : undefined;
    return {
      entries,
      title: trainingGroupTitle(
        templateId,
        entries,
        template ? new Map([[template.id, template.name]]) : undefined,
      ),
      template: template
        ? {
            name: template.name,
            photoId: template.photoId ?? null,
            deleted: template.deleted,
            items: trainingItemsOf(template),
          }
        : null,
    };
  }, [db, groupId, date]);
  const draft = useLiveQuery(() => readTrainingGroupDraft(db, groupId), [db, groupId]);
  const draftPhotoCount = useLiveQuery(
    async () => (await readDraftPhotos(db, trainingGroupDraftPhotosKey(groupId))).length,
    [db, groupId],
  );
  // Own sports read here: whether an activity's own sport still exists (copy, pin).
  const customTypes = useLiveQuery(() => db.exerciseTypes.filter((t) => !t.deleted).toArray(), [db]);
  // The weight of the package's day (F3), read before the rows compute with it.
  const dayWeight = useTrainingWeight(date);
  // The entries changed since the draft started (another device). A draft without own changes is just
  // old and dropped; one with changes gets the conflict banner in the form.
  const entries = data?.entries ?? [];
  const stale = !!draft && entries.length > 0 && isTrainingGroupDraftStale(draft, entries);
  const conflict =
    stale &&
    (isTrainingGroupDirty(draft, entries, data!.title, data!.template) || (draftPhotoCount ?? 0) > 0);
  useEffect(() => {
    if (stale && !conflict && draftPhotoCount !== undefined) void clearTrainingGroupDraft(db, groupId);
  }, [stale, conflict, draftPhotoCount, db, groupId]);

  // Mount only once everything answered, or the form would start from the entries and miss the draft.
  // Read from the device: nothing while it reads.
  if (data === undefined || draft === undefined || draftPhotoCount === undefined) return null;
  if (customTypes === undefined || !dayWeight) return null;
  if (data.entries.length === 0) return <NotFoundPage title="Eintrag" what="Eintrag nicht gefunden" />;
  if (stale && !conflict) return null;
  return (
    <DiaryTrainingForm
      // Without a draft the form follows the entries; with one it keeps its base until the person decides.
      key={`${groupId}:${draft ? (draft.baseUpdatedAt ?? 'draft') : groupVersion(data.entries)}`}
      data={data}
      customTypes={customTypes}
      dayWeight={dayWeight}
      initial={draft ?? draftFromTrainingEntries(data.entries, data.title)}
      conflict={
        conflict
          ? {
              reload: () => void clearTrainingGroupDraft(db, groupId),
              keep: () =>
                void writeTrainingGroupDraft(db, { ...draft, baseUpdatedAt: groupVersion(data.entries) }),
            }
          : null
      }
    />
  );
}

/** Whether an activity still has the duration and intensity it was logged with (its stored values count). */
const keepsStored = (item: TrainingGroupDraftItem) =>
  !!item.stored && item.minutes === item.stored.minutes && item.intensity === item.stored.intensity;

function DiaryTrainingForm({
  data,
  customTypes,
  dayWeight,
  initial,
  conflict,
}: {
  data: TrainingGroupData;
  customTypes: readonly CustomExerciseType[];
  /** `trainingWeight` of the package's day. */
  dayWeight: { kg: number; standard: boolean };
  initial: TrainingGroupDraft;
  conflict: { reload: () => void; keep: () => void } | null;
}) {
  const { entries, template, title } = data;
  const db = useDb();
  const navigate = useNavigate();
  const router = useRouter();
  const [draft, setDraft] = useState(initial);
  /** Write-through: local state for smooth typing, the `kv` draft for surviving navigation. */
  const commit = (next: TrainingGroupDraft) => {
    setDraft(next);
    void writeTrainingGroupDraft(db, next);
  };
  const commitItems = (items: TrainingGroupDraftItem[]) => commit({ ...draft, items });
  const updateItem = (i: number, patch: Partial<TrainingGroupDraftItem>) =>
    commitItems(draft.items.map((it, j) => (j === i ? { ...it, ...patch } : it)));
  // The trash of an activity: gone at once, "Rückgängig" puts it back at its place.
  const activities = useRemoveWithUndo<TrainingGroupDraftItem>(draft.items, commitItems);
  // One activity open at a time: back from "Aktivität hinzufügen" the new one (the last, without an
  // entry yet), else the first.
  const [open, setOpen] = useState<number | null>(
    initial.items.at(-1)?.entryId === null ? initial.items.length - 1 : 0,
  );
  // What the package shows (`packagePhotoIds`), without the photos removed in the draft, then the new ones.
  const photos = useGroupPhotos(
    trainingGroupDraftPhotosKey(draft.groupId),
    packagePhotoIds(entries, template),
    draft,
  );
  const photoUndo = usePhotoUndo(photos.count >= MAX_ANALYSIS_PHOTOS);
  const dirty =
    isTrainingGroupDirty(draft, entries, title, template) || photos.added.length > 0 || photos.coming;
  /** The name the title shows: the draft's (renamed by a tap on it), else the package's. */
  const name = draft.name?.trim() || title;
  // Every activity needs a duration; typed kcal within the limit. The last activity can be removed: the
  // package is not deleted by that (its trash does it), the actions that need an activity wait.
  const valid = draft.items.length > 0 && draft.items.every((i) => !!i.minutes && validOwnKcal(i.own));
  const into = formatInto({ kind: 'trainingGroup', groupId: draft.groupId });
  // The way through the training search keeps the draft, so it does not count as leaving.
  const { blocker, leave } = useLeaveBlocker(
    useCallback(
      (next: LeaveTarget) =>
        dirty &&
        !(
          (next.pathname === '/exercise' || next.pathname.startsWith('/sport/')) &&
          (next.search as { into?: string }).into === into
        ),
      [dirty, into],
    ),
  );

  const dayKg = dayWeight.kg;
  const totalKcal = draft.items.reduce((s, i) => s + itemKcal(i, dayKg), 0);
  const totalMinutes = draft.items.reduce((s, i) => s + (i.minutes ?? 0), 0);
  const back = () => void navigate({ to: '/', search: { date: draft.date }, ignoreBlocker: true });

  async function saveNow(): Promise<boolean> {
    photoUndo.dismiss();
    const change = await saveTrainingGroupDraft(db, draft);
    if (!change) {
      notify.error('Den Eintrag gibt es nicht mehr');
      return false;
    }
    notifyChanged(db, `„${name}“`, change);
    return true;
  }
  const save = useAfterPhoto(photos.draftKey, saveNow, false);

  const { busy: saving, run, active } = useSubmitting();
  // The header pin (D11), as on the meal group page: the package's saved training, or restoring it.
  const templateId = entries.find((e) => e.templateId)?.templateId;
  const pinIndex = usePinIndex();
  // The activity rows copy and pin their sport, as the training editor's (the copy says the day's kcal).
  const swipe = useRowSwipe(pinIndex, { weightKg: dayWeight.kg });
  const pin = usePinAction(pinIndex)(
    trainingGroupPin(entries, template && templateId ? { id: templateId, ...template } : undefined, title),
  );
  /** Taking over the changes closes the editor (back to the diary). */
  async function saveAndClose() {
    if (!(await save())) return;
    leave();
    activities.dismiss();
    goBackOr(router.history, 1, back);
  }

  /** The live saved training the package is attached to (its save icon updates it), else null. */
  const savedTraining = template && !template.deleted ? { name: template.name } : null;
  /** The package is its saved training (same activities and minutes, no photo added): nothing to save (H2). */
  const isSaved =
    !!savedTraining &&
    activitiesMatchSaved(draft.items, template!.items) &&
    photos.added.length === 0 &&
    !photos.coming &&
    addedPhotoId(photos.stored, draft.groupId, { id: templateId!, photoId: template!.photoId }) === null;
  /** The save items: the draft becomes a saved training, the entries take it over; then the editor closes. */
  async function saveAsTrainingNow(name: string, mode: 'new' | 'update') {
    photoUndo.dismiss();
    const saved = await saveTrainingGroupAsTraining(db, draft, { mode, name });
    if (!saved) {
      notify.error('Den Eintrag gibt es nicht mehr');
      return;
    }
    // An update of a training deleted meanwhile made a new one: said like "Als neues Training speichern".
    if (saved.templateId === templateId) notifySaved(db, name, saved.change);
    else notifyNewSaved(db, name, saved.change);
    leave();
    activities.dismiss();
    goBackOr(router.history, 1, back);
  }
  const saveAsTraining = useAfterPhoto(photos.draftKey, saveAsTrainingNow, undefined);

  /**
   * "Wiederherstellen": every logged activity removed in the draft since the last "Änderungen übernehmen"
   * comes back as it was logged, at its place; the kept ones stay as they are (the twin of the group page).
   */
  const logged = draftFromTrainingEntries(entries).items;
  const removedCount = logged.filter((l) => !draft.items.some((i) => i.entryId === l.entryId)).length;
  function restoreRemoved() {
    activities.restore(
      restoreInto(draft.items, logged, (i) => i.entryId),
      'Aktivitäten wiederhergestellt',
      (i) => i.entryId ?? i,
    );
  }

  async function remove() {
    photoUndo.dismiss();
    await clearTrainingGroupDraft(db, draft.groupId);
    activities.dismiss();
    await removeTrainingsWithUndo(db, entries, `„${title}“`);
    leave();
    goBackOr(router.history, 1, back);
  }

  function addActivity() {
    rememberIntoStart(router.history);
    void navigate({ to: '/exercise', search: { date: draft.date, into } });
  }

  const marks = (item: TrainingGroupDraftItem) =>
    !keepsStored(item) && dayWeight.standard ? ['Standardgewicht'] : [];

  return (
    <Page
      title="Eintrag bearbeiten"
      docTitle={name}
      back="/"
      withTabBar={false}
      actions={
        <HeadMenu
          label={`Aktionen für ${name}`}
          size="page"
          items={[
            removedCount > 0 && {
              kind: 'restore',
              label: 'Wiederherstellen',
              disabled: saving,
              onSelect: restoreRemoved,
            },
            // The save rule of every page (B): update and save as new, one, or none while it equals its training.
            {
              kind: 'save',
              save: {
                thing: 'Training',
                saved: savedTraining,
                equal: isSaved,
                defaultName: name,
                maxLength: 80,
                disabled: !valid || saving,
                onUpdate: () => saveAsTraining(savedTraining!.name, 'update'),
                onSaveNew: (newName) => saveAsTraining(newName, 'new'),
              },
            },
            pin && { kind: 'pin', pin },
            { kind: 'destructive', label: 'Eintrag löschen', disabled: saving, onSelect: remove },
          ]}
        />
      }
      footer={
        <Button
          size="lg"
          disabled={!dirty || !valid || saving}
          busy={active === 'save'}
          onClick={() => void run(saveAndClose, 'save')}
        >
          Änderungen übernehmen
        </Button>
      }
    >
      {/* The package's own name (H4-b): a tap renames the draft, written with "Änderungen übernehmen",
          as the group page. */}
      <NameTitle
        name={name}
        empty={title}
        maxLength={80}
        onRename={(next) => commit({ ...draft, name: next })}
      />
      {conflict && <ConflictBanner onReload={conflict.reload} onKeep={conflict.keep} />}
      <GroupPhotos
        photos={photos}
        name={name}
        onRemoveStored={(id) => commit({ ...draft, removedPhotoIds: [...(draft.removedPhotoIds ?? []), id] })}
        onRestoreStored={(id) =>
          commit({ ...draft, removedPhotoIds: draft.removedPhotoIds?.filter((x) => x !== id) })
        }
        undo={photoUndo}
      />
      <Section
        title="Aktivitäten"
        subtitle={totalMinutes > 0 && formatDuration(totalMinutes)}
        meta={draft.items.length > 0 && <span>{fmt0(totalKcal)} kcal</span>}
      >
        <ItemList label="Aktivitäten">
          {draft.items.map((item, i) => {
            // The sport as the entry knows it (an own sport keeps the logged name and MET, intensity locked).
            const type = entryTypeOption(item);
            const kept = keepsStored(item) ? item.stored : null;
            // A deleted own sport neither copies nor pins (as in the training editor).
            const live = !type.custom || customTypes.some((t) => t.id === type.key);
            return (
              <li key={item.entryId ?? `new-${i}`}>
                <TrainingRow
                  title={type.name}
                  detail={describe(null, item.minutes ?? 0, item.intensity, item.note.trim() || null)}
                  kcal={itemKcal(item, dayKg)}
                  open={open === i}
                  onToggle={() => setOpen(open === i ? null : i)}
                  onRemove={() => {
                    setOpen(null);
                    activities.remove(i, type.name);
                  }}
                  {...(live &&
                    item.minutes &&
                    swipe.activity(type, {
                      minutes: item.minutes,
                      intensity: item.intensity,
                      note: item.note,
                    }))}
                >
                  <TrainingFields
                    name={type.name}
                    intensity={item.intensity}
                    onIntensityChange={(intensity) =>
                      updateItem(i, { intensity, met: metFor(type, intensity) })
                    }
                    intensityDisabled={type.custom}
                    minutes={item.minutes}
                    onMinutesChange={(minutes) => updateItem(i, { minutes })}
                    note={item.note}
                    onNoteChange={(note) => updateItem(i, { note })}
                    kcal={
                      <TrainingKcal
                        computed={itemKcal({ ...item, own: null }, dayKg)}
                        own={item.own}
                        onOwnChange={(own) => updateItem(i, { own })}
                        met={kept ? kept.met : item.met}
                        weightKg={kept ? kept.weightKg : dayKg}
                        minutes={item.minutes}
                        marks={marks(item)}
                      />
                    }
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
      <DiscardDialog
        open={blocker.status === 'blocked'}
        name={name}
        apply
        canSave={valid}
        onKeepEditing={() => blocker.reset?.()}
        onDiscard={async () => {
          photoUndo.dismiss();
          await clearTrainingGroupDraft(db, draft.groupId);
          activities.dismiss();
          blocker.proceed?.();
        }}
        onSave={async () => {
          if (await save()) {
            activities.dismiss();
            blocker.proceed?.();
          } else blocker.reset?.();
        }}
      />
    </Page>
  );
}
