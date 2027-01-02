import type { ExerciseEntry, ISODate } from '@ft/shared';
import { notifyCopied } from '@/lib/notify';
import { notifyNewSaved } from '@/lib/notifyChanged';
import { useDb } from '@/app/session';
import { HeadMenu } from '@/components/HeadMenu';
import type { PhoneTarget } from '@/features/desktop/frame/shellContext';
import { copyTrainingToClipboard, type TrainingClipboard, type TrainingPart } from '@/db/clipboard';
import { MAX_TRAINING_ITEMS, saveTrainingFromEntries, trainingItemsFromEntries } from '@/db/entries';
import { deleteRecord } from '@/db/write';
import { fmtDate } from '@/lib/format';
import { useRememberLogStart } from '@/lib/logFlow';
import { logCopiesWithUndo, removeTrainingsWithUndo } from './ExerciseCard';

/**
 * The one ⋯ of the training card's head on the library's `HeadMenu`, the twin of a diary meal's
 * (`DiaryMealMenu`; plan 2026-12-koepfe-ein-menue, H1): "Training eintragen" first (the training search for
 * this day, the "+" it replaces), "Wie gestern eintragen" (while the card has trainings; an empty card
 * offers it as its first chip), „„…“ einfügen“ (only while trainings are copied), then what needs the day's
 * trainings: copy them (steps never), save them as one saved training (packages taken apart into their
 * activities, no kcal kept, the entries stay as they are) and the red "Alle Trainings löschen" (with undo).
 * Always shown: the card always holds "Training eintragen". The steps footprints stay a sign beside it.
 */
export function TrainingCardMenu({
  date,
  trainings,
  yesterdayParts,
  clipboard,
  onOpen,
}: {
  date: ISODate;
  /** The day's trainings without the steps. */
  trainings: readonly ExerciseEntry[];
  /** Yesterday's trainings as parts: "Wie gestern eintragen" only when there are some. */
  yesterdayParts: readonly TrainingPart[];
  /** Copied trainings: the paste item only then. */
  clipboard: TrainingClipboard | null;
  /** Where "Training eintragen" goes instead of the app's page (the desktop). */
  onOpen?: (target: PhoneTarget) => void;
}) {
  const db = useDb();
  const rememberStart = useRememberLogStart();
  const name = `Training ${fmtDate(date)}`;
  const count = trainingItemsFromEntries(trainings).length;
  const filled = trainings.length > 0;
  return (
    <HeadMenu
      label="Aktionen für Training"
      items={[
        {
          kind: 'add',
          label: 'Training eintragen',
          link: onOpen ? undefined : { to: '/exercise', search: { date } },
          onSelect: () => {
            rememberStart(date);
            onOpen?.({ to: '/exercise', search: { date } });
          },
        },
        filled &&
          yesterdayParts.length > 0 && {
            kind: 'yesterday',
            label: 'Wie gestern eintragen',
            onSelect: () => logCopiesWithUndo(db, date, yesterdayParts, 'Trainings von gestern'),
          },
        clipboard && {
          kind: 'paste',
          label: `„${clipboard.name}“ einfügen`,
          onSelect: () => logCopiesWithUndo(db, date, clipboard.parts, `„${clipboard.name}“`),
        },
        filled && {
          kind: 'copy',
          label: 'Kopieren',
          onSelect: async () => {
            const clip = await copyTrainingToClipboard(db, name, trainings);
            notifyCopied(clip.name);
          },
        },
        filled && {
          kind: 'save',
          save: {
            thing: 'Training',
            defaultName: name,
            maxLength: 80,
            // A saved training holds at most `MAX_TRAINING_ITEMS` activities.
            disabled: count > MAX_TRAINING_ITEMS,
            onSaveNew: async (saveAs) => {
              const id = await saveTrainingFromEntries(db, saveAs, trainings);
              notifyNewSaved(db, saveAs, () => deleteRecord(db, 'exerciseTemplates', id));
            },
          },
        },
        filled && {
          kind: 'destructive',
          label: 'Alle Trainings löschen',
          onSelect: () => removeTrainingsWithUndo(db, trainings, 'Alle Trainings'),
        },
      ]}
    />
  );
}
