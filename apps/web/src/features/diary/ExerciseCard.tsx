import {
  addDays,
  DEFAULT_WEIGHT_KG,
  formatDuration,
  groupTrainingEntries,
  INTENSITY_LABELS_DE,
  isStepsEntry,
  stepsEntryOf,
  shortSportName,
} from '@ft/shared';
import type { ExerciseEntry, ExerciseTemplate, ISODate } from '@ft/shared';
import { Link } from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { IconAdd, IconPaste, IconTraining } from '@/components/icons';
import type { ReactNode } from 'react';
import { notify, notifyCopied } from '@/lib/notify';
import { GroupPart, GroupRow } from '@/components/GroupRow';
import { DashedAddButton, rowClass } from '@/components/tappable';
import { useDb } from '@/app/session';
import { Section } from '@/components/Page';
import { RowTitle } from '@/components/RowTitle';
import { SavedPicture } from '@/components/SavedPicture';
import { SwipeRow } from '@/components/SwipeRow';
import { Button } from '@/components/ui/button';
import {
  copiesOf,
  copyTrainingToClipboard,
  trainingParts,
  trainingPartsKcal,
  type TrainingClipboard,
  type TrainingPart,
} from '@/db/clipboard';
import type { UserDb } from '@/db/dexie';
import { logTrainings, readTrainingWeight, reorderTrainings, trainingRowKey } from '@/db/entries';
import { trainingEntryPin, trainingGroupPin, trainingPartPin } from '@/db/pins';
import { deleteRecord, restoreRecord } from '@/db/write';
import { trainingTitle } from '@/features/exercise/training';
import { TrainingChip } from '@/features/exercise/TrainingChips';
import { TrainingSuggestions } from '@/features/exercise/TrainingSuggestions';
import { StepsRefreshButton } from '@/features/steps/StepsRefreshButton';
import { StepsRow } from '@/features/steps/StepsRow';
import { useDayExercises, useTrainingWeight } from '@/hooks/data';
import { usePinAction, usePinIndex } from '@/hooks/usePins';
import { useSubmitting } from '@/hooks/useSubmitting';
import { fmt0 } from '@/lib/format';
import { useRememberLogStart } from '@/lib/logFlow';
import { useStepsRefreshAvailable } from '@/lib/steps';
import { cn } from '@/lib/utils';
import { useDiaryDrag } from './DiaryDnd';
import { TrainingCardMenu } from './TrainingCardMenu';
import { SortableDndContext, SortableRow, SortableRows } from './DiarySortable';

/**
 * The diary's training card, like a diary meal: header with the total and [footprints: fetch steps]
 * [paste] [⋯ `TrainingCardMenu`, only while there is a training] [+], the day's steps first (from Apple Health, own row, never copied),
 * then rows (a single training, or the activities of a saved training logged together as one
 * `GroupRow`) that a long press drags into another order, swipe left deletes (a package as a whole),
 * "Zuletzt" below. A tap on a training opens it on its sport page, a tap on a package its page
 * (`/diary-training`); "N Aktivitäten ⌄" opens its activities. For the empty state and the chips only
 * the trainings count, not the steps.
 */
export function ExerciseCard(props: ExerciseCardProps) {
  // The card's own drag context: its rows read the drag state (a running drag disables their swipe).
  return (
    <SortableDndContext>
      <ExerciseCardContent {...props} />
    </SortableDndContext>
  );
}

interface ExerciseCardProps {
  date: ISODate;
  exercises: ExerciseEntry[];
  /** Copied trainings: the paste icon stands before the "+". */
  clipboard: TrainingClipboard | null;
}

function ExerciseCardContent({ date, exercises, clipboard }: ExerciseCardProps) {
  const db = useDb();
  const rememberStart = useRememberLogStart();
  // Saved trainings (also deleted ones: a row keeps their name): titles, pictures and what a row pins.
  const templates = useLiveQuery(
    async () => new Map((await db.exerciseTemplates.toArray()).map((t) => [t.id, t])),
    [db],
  );
  const names = templates && new Map([...templates].map(([id, t]) => [id, t.name]));
  /** The saved training a row was logged from while it exists (its picture shows). */
  const liveTemplate = (id: string | null | undefined): ExerciseTemplate | undefined => {
    const t = id ? templates?.get(id) : undefined;
    return t && !t.deleted ? t : undefined;
  };
  // One pin query for the whole card; each row resolves what it pins (`db/pins.ts`), only once the
  // saved trainings are read (a row of one still loading must not save a second one).
  const pinAction = usePinAction(usePinIndex());
  const pinOf: typeof pinAction = (resolved) => (templates ? pinAction(resolved) : undefined);
  // Display of "Wie gestern" only; logging reads the day's weight itself (`logCopiesWithUndo`).
  const weightKg = useTrainingWeight(date)?.kg ?? DEFAULT_WEIGHT_KG;
  const yesterday = useDayExercises(addDays(date, -1));
  const { busy, run, active } = useSubmitting();
  const { dragging } = useDiaryDrag();
  // Fetching steps only where the shortcut runs (an iPhone with the access set up).
  const canFetchSteps = useStepsRefreshAvailable();
  /** Swipe right: copies a row (a training or a package). */
  const onCopy = (title: string, list: ExerciseEntry[]) =>
    void copyTrainingToClipboard(db, title, list).then(() => notifyCopied(title));
  /** Logs copied trainings on this day (kcal with its weight), with undo. */
  const logCopies = (parts: readonly TrainingPart[], message: string, key?: string) =>
    run(() => logCopiesWithUndo(db, date, parts, message), key);
  const steps = stepsEntryOf(exercises, date);
  const trainings = exercises.filter((e) => !isStepsEntry(e));
  const yesterdayTrainings = yesterday?.filter((e) => !isStepsEntry(e)) ?? [];
  const yesterdayRows = groupTrainingEntries(yesterdayTrainings).length;
  const yesterdayParts = yesterdayRows > 0 ? trainingParts(yesterdayTrainings) : [];
  const yesterdayDetail = `${fmt0(yesterdayRows)} ${yesterdayRows === 1 ? 'Training' : 'Trainings'} · ${fmt0(
    trainingPartsKcal(yesterdayParts, weightKg),
  )} kcal`;
  const headerAction = clipboard && (
    <Button
      variant="ghost"
      size="icon"
      aria-label={`„${clipboard.name}“ ins Training eintragen`}
      disabled={busy}
      busy={active === 'paste'}
      onClick={() => void logCopies(clipboard.parts, `„${clipboard.name}“ eingetragen`, 'paste')}
    >
      <IconPaste className="size-5 text-primary" aria-hidden />
    </Button>
  );
  const leadingChips = yesterdayRows > 0 && trainings.length === 0 && (
    <li className="shrink-0">
      <TrainingChip
        title="Wie gestern"
        detail={yesterdayDetail}
        disabled={busy}
        ariaLabel={`Wie gestern, ${yesterdayDetail}, eintragen`}
        onClick={() => void logCopies(yesterdayParts, 'Trainings von gestern eingetragen')}
      />
    </li>
  );
  const total = exercises.reduce((s, e) => s + e.kcal, 0);
  const rows = groupTrainingEntries(trainings);
  const rowTitle = (row: (typeof rows)[number]) =>
    row.kind === 'entry'
      ? trainingTitle(row.entry, names).title
      : trainingGroupTitle(row.templateId, row.entries, names);
  const keys = rows.map(trainingRowKey);
  return (
    <Section
      // The card head is `Section`'s (title, kcal, icons; no badge: the calorie card shows what counts).
      title="Training"
      meta={total > 0 && <span>{fmt0(total)} kcal</span>}
      action={
        <>
          {canFetchSteps && <StepsRefreshButton icon="footprints" />}
          {headerAction}
          {/* Like a meal: the menu only while the card has a training of its own (steps alone have none). */}
          {trainings.length > 0 && (
            <TrainingCardMenu date={date} trainings={trainings} yesterdayParts={yesterdayParts} />
          )}
          <Button variant="ghost" size="icon" asChild>
            <Link
              to="/exercise"
              search={{ date }}
              onClick={() => rememberStart(date)}
              aria-label="Training eintragen"
            >
              <IconAdd className="size-5 text-primary" aria-hidden />
            </Link>
          </Button>
        </>
      }
    >
      {steps && (
        <ul>
          <li data-row={steps.id}>
            <SwipeRow
              deleteLabel="Schritte löschen"
              onDelete={() => void removeTrainingsWithUndo(db, [steps], 'Schritte')}
            >
              <StepsRow entry={steps} />
            </SwipeRow>
          </li>
        </ul>
      )}
      {trainings.length === 0 ? (
        <div className={cn(steps && 'border-t border-border/70 pt-3')}>
          <DashedAddButton
            asChild
            icon={<IconTraining className="size-4 shrink-0" aria-hidden />}
            className="mx-4 mb-4 w-auto"
          >
            <Link to="/exercise" search={{ date }} onClick={() => rememberStart(date)}>
              Training eintragen
            </Link>
          </DashedAddButton>
          <TrainingSuggestions date={date} leading={leadingChips} />
        </div>
      ) : (
        <SortableRows keys={keys} reorder={(next) => reorderTrainings(db, date, next)}>
          <ul className={cn('relative divide-y divide-border/70', steps && 'border-t border-border/70')}>
            {rows.map((row, i) => {
              const key = keys[i]!;
              const title = rowTitle(row);
              if (row.kind === 'entry') {
                const e = row.entry;
                const saved = liveTemplate(e.templateId);
                const pin = pinOf(trainingEntryPin(e, templates?.get(e.templateId ?? ''), title));
                return (
                  <SortableRow key={key} id={key} data={{ name: title }} data-row={e.id}>
                    <SwipeRow
                      deleteLabel={`${title} löschen`}
                      onDelete={() => void removeTrainingsWithUndo(db, [e], `„${title}“`)}
                      onCopy={() => onCopy(title, [e])}
                      copyLabel={`„${title}“ kopieren`}
                      pin={pin}
                      disabled={dragging}
                    >
                      <EntryLink entry={e}>
                        <ExerciseRowBody
                          entry={e}
                          title={title}
                          sport={trainingTitle(e, names).sport}
                          leading={saved && <SavedPicture kind="training" photoId={saved.photoId} alt="" />}
                          pinned={pin?.pinned}
                        />
                      </EntryLink>
                    </SwipeRow>
                  </SortableRow>
                );
              }
              const saved = liveTemplate(row.templateId);
              const pin = pinOf(trainingGroupPin(row.entries, templates?.get(row.templateId ?? ''), title));
              return (
                <SortableRow
                  key={key}
                  id={key}
                  data={{ name: title }}
                  data-row={key}
                  data-rows={row.entries.map((e) => e.id).join(' ')}
                >
                  <GroupRow
                    id={row.groupId}
                    to={{
                      to: '/diary-training/$groupId',
                      params: { groupId: row.groupId },
                      search: { date },
                    }}
                    title={title}
                    leading={saved && <SavedPicture kind="training" photoId={saved.photoId} alt="" />}
                    pinned={pin?.pinned}
                    partsText={activitiesLabel(row.entries)}
                    partsNoun="Aktivitäten"
                    value={<TrainingGroupKcal entries={row.entries} />}
                    swipe={{
                      deleteLabel: `${title} löschen`,
                      onDelete: () => void removeTrainingsWithUndo(db, row.entries, `„${title}“`),
                      onCopy: () => onCopy(title, row.entries),
                      copyLabel: `„${title}“ kopieren`,
                      pin,
                      disabled: dragging,
                    }}
                  >
                    {row.entries.map((e) => {
                      const partPin = pinOf(trainingPartPin(e));
                      return (
                        <GroupPart
                          key={e.id}
                          to={{ to: '/exercise-entry/$entryId', params: { entryId: e.id } }}
                          swipe={{
                            deleteLabel: `${e.name} löschen`,
                            onDelete: () => void removeTrainingsWithUndo(db, [e], `„${e.name}“`),
                            // A part copies as a single training of its sport (not as a piece of the package).
                            onCopy: () => onCopy(e.name, [{ ...e, groupId: null, templateId: null }]),
                            copyLabel: `„${e.name}“ kopieren`,
                            pin: partPin,
                            disabled: dragging,
                          }}
                        >
                          <ExerciseRowBody entry={e} title={e.name} sport={null} pinned={partPin?.pinned} />
                        </GroupPart>
                      );
                    })}
                  </GroupRow>
                </SortableRow>
              );
            })}
          </ul>
        </SortableRows>
      )}
      {trainings.length > 0 && <TrainingSuggestions date={date} className="border-t border-border/70 pt-3" />}
    </Section>
  );
}

/** The title of a logged package: the saved training's current name, else its sports. */
export function trainingGroupTitle(
  templateId: string | null,
  entries: readonly Pick<ExerciseEntry, 'name'>[],
  names: ReadonlyMap<string, string> | undefined,
): string {
  return (templateId && names?.get(templateId)) || entries.map((e) => shortSportName(e.name)).join(' · ');
}

/** "2 Aktivitäten · 1 Std. 15 Min.". */
export const activitiesLabel = (entries: readonly Pick<ExerciseEntry, 'minutes'>[]) =>
  `${fmt0(entries.length)} ${entries.length === 1 ? 'Aktivität' : 'Aktivitäten'} · ${formatDuration(
    entries.reduce((s, e) => s + e.minutes, 0),
  )}`;

/** A single training row: the link to its entry page. */
function EntryLink({ entry, children }: { entry: ExerciseEntry; children: ReactNode }) {
  return (
    <Link
      to="/exercise-entry/$entryId"
      params={{ entryId: entry.id }}
      draggable={false}
      className={cn(rowClass, 'select-none')}
    >
      {children}
    </Link>
  );
}

/** The right column of a package row (diary and day image): its kcal, "+420". */
export function TrainingGroupKcal({ entries }: { entries: readonly Pick<ExerciseEntry, 'kcal'>[] }) {
  return (
    <div className="tabular font-semibold text-exercise">
      +{fmt0(entries.reduce((s, e) => s + e.kcal, 0))}
    </div>
  );
}

/**
 * Logs copied trainings on a day, with undo for exactly these. Computed kcal follow the weight of
 * that day (`readTrainingWeight`, read when logging); typed kcal stay.
 */
export async function logCopiesWithUndo(
  db: UserDb,
  date: ISODate,
  parts: readonly TrainingPart[],
  message: string,
): Promise<void> {
  const { kg } = await readTrainingWeight(db, date);
  const ids = await logTrainings(db, date, copiesOf(parts, kg));
  notify.undo(message, () => void Promise.all(ids.map((id) => deleteRecord(db, 'exerciseEntries', id))));
}

/** Deletes trainings in one transaction, with undo for exactly these. `title` is what the toast names (a name in „…“). */
export async function removeTrainingsWithUndo(db: UserDb, list: readonly ExerciseEntry[], title: string) {
  const ids = list.map((e) => e.id);
  await db.transaction('rw', [db.exerciseEntries, db.outbox], async () => {
    for (const id of ids) await deleteRecord(db, 'exerciseEntries', id);
  });
  notify.undo(
    `${title} gelöscht`,
    () => void Promise.all(ids.map((id) => restoreRecord(db, 'exerciseEntries', id))),
  );
}

/**
 * Content of a training row (also in the shared day image, never pinned there): the picture of the
 * saved training it was logged from (`leading`, `SavedPicture`, like a meal group's), the title
 * (`trainingTitle`: the saved training's name, else the sport) as a `RowTitle` (`PinMark` before it when
 * `pinned`; `still` in the day image), then sport (only under a saved training's name) · duration ·
 * intensity · note, and the kcal.
 */
export function ExerciseRowBody({
  entry: e,
  title,
  sport,
  leading,
  pinned = false,
  still = false,
}: {
  entry: ExerciseEntry;
  title: string;
  sport: string | null;
  leading?: ReactNode;
  pinned?: boolean;
  /** The title never runs (the shared day image). */
  still?: boolean;
}) {
  return (
    <>
      {leading}
      <div className="min-w-0 flex-1">
        <RowTitle text={title} pinned={pinned} still={still} className="font-medium" />
        <div className="truncate text-xs text-muted-foreground">
          {[sport, formatDuration(e.minutes), INTENSITY_LABELS_DE[e.intensity], e.note]
            .filter(Boolean)
            .join(' · ')}
        </div>
      </div>
      <div className="tabular font-semibold text-exercise">+{fmt0(e.kcal)}</div>
    </>
  );
}
