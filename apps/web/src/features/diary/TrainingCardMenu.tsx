import type { ExerciseEntry, ISODate } from '@ft/shared';
import { notify, notifyCopied } from '@/lib/notify';
import { useDb } from '@/app/session';
import { DiaryCardMenu } from '@/components/DiaryCardMenu';
import { SaveTrainingDialog } from '@/components/SaveTrainingDialog';
import { copyTrainingToClipboard, type TrainingPart } from '@/db/clipboard';
import { MAX_TRAINING_ITEMS, saveTrainingFromEntries, trainingItemsFromEntries } from '@/db/entries';
import { fmtDate } from '@/lib/format';
import { logCopiesWithUndo, removeTrainingsWithUndo } from './ExerciseCard';

/**
 * The ⋯ menu of the training card on the library's `DiaryCardMenu`, the twin of a diary meal's
 * (`DiaryMealMenu`): copy all trainings of the day (steps never) into the clipboard, save them as one
 * saved training (packages taken apart into their activities, no kcal kept, the entries stay as they
 * are), log yesterday's trainings again (computed kcal with the weight of this day) and delete all
 * trainings of the day (with undo). The card shows it only while it has a training that is not steps.
 */
export function TrainingCardMenu({
  date,
  trainings,
  yesterdayParts,
}: {
  date: ISODate;
  /** The day's trainings without the steps. */
  trainings: readonly ExerciseEntry[];
  /** Yesterday's trainings as parts: "Wie gestern eintragen" only when there are some. */
  yesterdayParts: readonly TrainingPart[];
}) {
  const db = useDb();
  const name = `Training ${fmtDate(date)}`;
  const count = trainingItemsFromEntries(trainings).length;
  return (
    <DiaryCardMenu
      label="Aktionen für Training"
      onCopy={async () => {
        const clip = await copyTrainingToClipboard(db, name, trainings);
        notifyCopied(clip.name);
      }}
      save={{
        label: 'Als Training speichern',
        // A saved training holds at most `MAX_TRAINING_ITEMS` activities.
        disabled: count > MAX_TRAINING_ITEMS,
        dialog: (state) => (
          <SaveTrainingDialog
            {...state}
            count={count}
            defaultName={name}
            onConfirm={async (saveAs) => {
              await saveTrainingFromEntries(db, saveAs, trainings);
              notify.success(`„${saveAs}“ gespeichert`);
            }}
          />
        ),
      }}
      yesterday={
        yesterdayParts.length > 0
          ? () => logCopiesWithUndo(db, date, yesterdayParts, 'Trainings von gestern eingetragen')
          : null
      }
      deleteLabel="Alle Trainings löschen"
      onDelete={() => removeTrainingsWithUndo(db, trainings, 'Alle Trainings')}
      empty={trainings.length === 0}
    />
  );
}
