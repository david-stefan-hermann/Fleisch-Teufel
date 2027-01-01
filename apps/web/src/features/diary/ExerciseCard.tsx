import {
  addDays,
  DEFAULT_WEIGHT_KG,
  formatDuration,
  groupPicture,
  groupTrainingEntries,
  INTENSITY_LABELS_DE,
  isStepsEntry,
  stepsEntryOf,
} from '@ft/shared';
import type { ExerciseEntry, ISODate } from '@ft/shared';
import { Link, type LinkProps } from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { IconTraining } from '@/components/icons';
import type { ReactNode } from 'react';
import { notify, notifyCopied } from '@/lib/notify';
import { notifyLogged } from '@/lib/notifyLogged';
import { GroupPart, GroupRow } from '@/components/GroupRow';
import { DashedAddButton, diaryRowClass } from '@/components/tappable';
import { useDb } from '@/app/session';
import { Section } from '@/components/Page';
import { RowTitle } from '@/components/RowTitle';
import { SavedPicture } from '@/components/SavedPicture';
import { SwipeRow } from '@/components/SwipeRow';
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
import { packageName } from '@/db/trainingGroupDraft';
import { deleteRecord, restoreRecord } from '@/db/write';
import type { PhoneTarget } from '@/features/desktop/frame/shellContext';
import { trainingTitle } from '@/features/exercise/training';
import { TrainingChip } from '@/features/exercise/TrainingChips';
import { TrainingSuggestions } from '@/features/exercise/TrainingSuggestions';
import { StepsRefreshButton } from '@/features/steps/StepsRefreshButton';
import { StepsRow } from '@/features/steps/StepsRow';
import { useDayExercises, useTrainingWeight } from '@/hooks/data';
import { usePinAction, usePinIndex } from '@/hooks/usePins';
import { useSubmitting } from '@/hooks/useSubmitting';
import { fmt0, fmtActivities } from '@/lib/format';
import { useRememberLogStart } from '@/lib/logFlow';
import { useStepsRefreshAvailable } from '@/lib/steps';
import { cn } from '@/lib/utils';
import { TrainingCardMenu } from './TrainingCardMenu';
import { SortableDndContext, SortableRow, SortableRows, useRowDrag } from '@/components/Sortable';

/**
 * The diary's training card, like a diary meal: header with the total, [footprints: fetch steps] and the
 * one ⋯ (`TrainingCardMenu`: add, yesterday, paste, copy, save, delete), the day's steps first (from Apple
 * Health, own row, never copied),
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
  /** Copied trainings: the paste item of the head menu. */
  clipboard: TrainingClipboard | null;
  /** Takes the pages a tap opens instead of navigating there (the desktop opens them beside the diary). */
  onOpen?: (target: PhoneTarget) => void;
  /** Another head and box around the same rows (the desktop's side); without it the card. */
  frame?: (card: { total: number; action: ReactNode; children: ReactNode }) => ReactNode;
}

function ExerciseCardContent({
  date,
  exercises,
  clipboard,
  onOpen,
  frame = trainingCard,
}: ExerciseCardProps) {
  const db = useDb();
  const rememberStart = useRememberLogStart();
  // Saved trainings (also deleted ones: a row keeps their name): titles, pictures and what a row pins.
  const templates = useLiveQuery(
    async () => new Map((await db.exerciseTemplates.toArray()).map((t) => [t.id, t])),
    [db],
  );
  const names = templates && new Map([...templates].map(([id, t]) => [id, t.name]));
  // One pin query for the whole card; each row resolves what it pins (`db/pins.ts`), only once the
  // saved trainings are read (a row of one still loading must not save a second one).
  const pinAction = usePinAction(usePinIndex());
  const pinOf: typeof pinAction = (resolved) => (templates ? pinAction(resolved) : undefined);
  // Display of "Wie gestern" only; logging reads the day's weight itself (`logCopiesWithUndo`).
  const weightKg = useTrainingWeight(date)?.kg ?? DEFAULT_WEIGHT_KG;
  const yesterday = useDayExercises(addDays(date, -1));
  const { busy, run } = useSubmitting();
  const { dragging } = useRowDrag();
  // Fetching steps only where the shortcut runs (an iPhone with the access set up).
  const canFetchSteps = useStepsRefreshAvailable();
  /** Swipe right: copies a row (a training or a package). */
  const onCopy = (title: string, list: ExerciseEntry[]) =>
    void copyTrainingToClipboard(db, title, list).then(() => notifyCopied(title));
  /** Logs copied trainings on this day (kcal with its weight), with undo. */
  const logCopies = (parts: readonly TrainingPart[], what: string) =>
    run(() => logCopiesWithUndo(db, date, parts, what));
  const steps = stepsEntryOf(exercises, date);
  const trainings = exercises.filter((e) => !isStepsEntry(e));
  const yesterdayTrainings = yesterday?.filter((e) => !isStepsEntry(e)) ?? [];
  const yesterdayRows = groupTrainingEntries(yesterdayTrainings).length;
  const yesterdayParts = yesterdayRows > 0 ? trainingParts(yesterdayTrainings) : [];
  const yesterdayDetail = `${fmt0(yesterdayRows)} ${yesterdayRows === 1 ? 'Training' : 'Trainings'} · ${fmt0(
    trainingPartsKcal(yesterdayParts, weightKg),
  )} kcal`;
  const leadingChips = yesterdayRows > 0 && trainings.length === 0 && (
    <li className="shrink-0">
      <TrainingChip
        title="Wie gestern"
        detail={yesterdayDetail}
        history
        disabled={busy}
        ariaLabel={`Wie gestern, ${yesterdayDetail}, eintragen`}
        onClick={() => void logCopies(yesterdayParts, 'Trainings von gestern')}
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
  /** A tap on a link: with `onOpen` it hands the page over and the link stays where it is. */
  const taken = (target: PhoneTarget) =>
    onOpen &&
    ((e: { preventDefault: () => void }) => {
      e.preventDefault();
      onOpen(target);
    });
  const linkTo = (target: PhoneTarget) => ({ ...target, onClick: taken(target) }) as LinkProps;
  // [footprints] [⋯]: fetching steps stays a visible sign (H1-b declined); the menu is always there, its first
  // item "Training eintragen".
  const action = (
    <>
      {canFetchSteps && <StepsRefreshButton icon="footprints" />}
      <TrainingCardMenu
        date={date}
        trainings={trainings}
        yesterdayParts={yesterdayParts}
        clipboard={clipboard}
        onOpen={onOpen}
      />
    </>
  );
  const body = (
    <>
      {steps && (
        <ul>
          <li data-row={steps.id}>
            <SwipeRow
              deleteLabel="Schritte löschen"
              onDelete={() => void removeTrainingsWithUndo(db, [steps], 'Schritte')}
            >
              <StepsRow entry={steps} onClick={taken({ to: '/steps/$date', params: { date } })} />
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
            <Link
              to="/exercise"
              search={{ date }}
              onClick={(e) => {
                rememberStart(date);
                taken({ to: '/exercise', search: { date } })?.(e);
              }}
            >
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
                      <EntryLink entry={e} onClick={taken(entryTarget(e.id))}>
                        <ExerciseRowBody
                          entry={e}
                          title={title}
                          sport={trainingTitle(e, names).sport}
                          pinned={pin?.pinned}
                        />
                      </EntryLink>
                    </SwipeRow>
                  </SortableRow>
                );
              }
              const template = templates?.get(row.templateId ?? '');
              // What the package shows (`groupPicture`): its own photo, else its saved training's.
              const picture = groupPicture(row.entries[0], template);
              const pin = pinOf(trainingGroupPin(row.entries, template, title));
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
                    to={linkTo({
                      to: '/diary-training/$groupId',
                      params: { groupId: row.groupId },
                      search: { date },
                    })}
                    title={title}
                    // As a meal group: the photo, or the placeholder of a saved training that still exists.
                    leading={
                      (picture.ids.length > 0 || (template && !template.deleted)) && (
                        <SavedPicture
                          kind="training"
                          photoId={picture.ids[0] ?? null}
                          alt=""
                          count={picture.ids.length}
                        />
                      )
                    }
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
                          to={linkTo(entryTarget(e.id))}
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
    </>
  );
  return frame({ total, action, children: body });
}

/** The training card: its head is `Section`'s (title, kcal, icons; no badge: the calorie card shows what counts). */
function trainingCard({
  total,
  action,
  children,
}: {
  total: number;
  action: ReactNode;
  children: ReactNode;
}) {
  return (
    <Section title="Training" meta={total > 0 && <span>{fmt0(total)} kcal</span>} action={action}>
      {children}
    </Section>
  );
}

const entryTarget = (entryId: string): PhoneTarget => ({
  to: '/exercise-entry/$entryId',
  params: { entryId },
});

/** The title of a logged package: its own name, else the saved training's current name, else its sports. */
export function trainingGroupTitle(
  templateId: string | null,
  entries: readonly Pick<ExerciseEntry, 'name' | 'groupName'>[],
  names: ReadonlyMap<string, string> | undefined,
): string {
  return packageName(templateId ? names?.get(templateId) : null, entries);
}

/** "2 Aktivitäten · 1 Std. 15 Min.". */
export const activitiesLabel = (entries: readonly Pick<ExerciseEntry, 'minutes'>[]) =>
  `${fmtActivities(entries.length)} · ${formatDuration(entries.reduce((s, e) => s + e.minutes, 0))}`;

/** A single training row: the link to its entry page. */
function EntryLink({
  entry,
  onClick,
  children,
}: {
  entry: ExerciseEntry;
  onClick?: (e: { preventDefault: () => void }) => void;
  children: ReactNode;
}) {
  return (
    <Link
      to="/exercise-entry/$entryId"
      params={{ entryId: entry.id }}
      onClick={onClick}
      draggable={false}
      className={cn(diaryRowClass, 'select-none')}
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
  /** What the toast says was logged (`notifyLogged`). */
  what: string,
): Promise<void> {
  const { kg } = await readTrainingWeight(db, date);
  const ids = await logTrainings(db, date, copiesOf(parts, kg));
  notifyLogged(db, 'exerciseEntries', ids, what);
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
 * Content of a single training row or a part of a package (also in the shared day image, never pinned
 * there; no picture: whatever was logged from a saved training is a package, `GroupRow`): the title
 * (`trainingTitle`: the saved training's name, else the sport) as a `RowTitle` (`PinMark` before it when
 * `pinned`; `still` in the day image), then sport (only under a saved training's name) · duration ·
 * intensity · note, and the kcal.
 */
export function ExerciseRowBody({
  entry: e,
  title,
  sport,
  pinned = false,
  still = false,
}: {
  entry: ExerciseEntry;
  title: string;
  sport: string | null;
  pinned?: boolean;
  /** The title never runs (the shared day image). */
  still?: boolean;
}) {
  return (
    <>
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
