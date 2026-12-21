import type { FoodEntry } from '@ft/shared';
import { notify } from '@/lib/notify';
import { useDb } from '@/app/session';
import { DiaryCardMenu } from '@/components/DiaryCardMenu';
import { SaveMealDialog } from '@/components/SaveMealDialog';
import type { MealRef } from '@/db/diaryMeals';
import { saveMealFromEntries } from '@/db/entries';
import type { YesterdayMeal } from '@/db/suggestions';
import { fmtDate } from '@/lib/format';
import { copyMealWithToast, removeEntriesWithUndo } from './MealCard';
import { copyYesterdayWithToast } from './MealSuggestions';

/**
 * The ⋯ menu of a diary meal (card header in the diary and `/diary-meal`) on the library's
 * `DiaryCardMenu`: copy the whole meal into the clipboard, save it as a reusable meal (every ingredient
 * on its own), log yesterday's meal again and delete the meal, which means its entries (with undo).
 * Waiting analyses are not entries and stay out of all of it. The twin of `TrainingCardMenu`.
 */
export function DiaryMealMenu({
  target,
  mealName,
  entries,
  yesterday,
  iconClassName = 'size-5',
  onDeleted,
}: {
  /** This meal: "Wie gestern eintragen" logs into it. */
  target: MealRef;
  mealName: string;
  entries: readonly FoodEntry[];
  /** The meal of the day before that fits this one: "Wie gestern eintragen" only when there is one. */
  yesterday: YesterdayMeal | null;
  /** Icon size: 20 px in a card header; page headers pass '' and get their 24 px. */
  iconClassName?: string;
  /** After "Mahlzeit löschen", for a page that shows only this meal. */
  onDeleted?: () => void;
}) {
  const db = useDb();
  return (
    <DiaryCardMenu
      label={`Aktionen für ${mealName}`}
      onCopy={() => copyMealWithToast(db, mealName, entries)}
      save={{
        label: 'Als Meal speichern',
        dialog: (state) => (
          <SaveMealDialog
            {...state}
            count={entries.length}
            defaultName={`${mealName} ${fmtDate(target.date)}`}
            onConfirm={async (name) => {
              await saveMealFromEntries(db, name, entries);
              notify.success(`„${name}“ gespeichert`);
            }}
          />
        ),
      }}
      yesterday={yesterday && (() => copyYesterdayWithToast(db, yesterday, target, mealName))}
      deleteLabel="Mahlzeit löschen"
      onDelete={async () => {
        await removeEntriesWithUndo(db, [...entries], `„${mealName}“ gelöscht`);
        onDeleted?.();
      }}
      empty={entries.length === 0}
      iconClassName={iconClassName}
    />
  );
}
