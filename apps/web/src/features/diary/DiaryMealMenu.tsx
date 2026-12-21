import type { FoodEntry } from '@ft/shared';
import { notify } from '@/lib/notify';
import { useDb } from '@/app/session';
import { HeadMenu } from '@/components/HeadMenu';
import { SaveMealDialog } from '@/components/SaveMealDialog';
import type { Clipboard } from '@/db/clipboard';
import type { MealRef } from '@/db/diaryMeals';
import { saveMealFromEntries } from '@/db/entries';
import type { YesterdayMeal } from '@/db/suggestions';
import { fmtDate } from '@/lib/format';
import { copyMealWithToast, pasteWithToast, removeEntriesWithUndo, useStartLogging } from './MealCard';
import { copyYesterdayWithToast } from './MealSuggestions';

/**
 * The one ⋯ of a diary meal's head (its card in the diary, the card of a day without meals and
 * `/diary-meal`) on the library's `HeadMenu` (plan 2026-12-koepfe-ein-menue, H1): "Essen eintragen" first
 * (the camera page for this meal, the "+" it replaces), "Wie gestern eintragen" (while the meal has entries;
 * an empty meal offers it as the chip of "Zuletzt"), „„…“ einfügen“ (only while something is copied), then
 * what needs the meal's entries: copy, save as a reusable meal, and the red "Mahlzeit löschen" (with undo).
 * Always shown (H1-a): an empty meal still holds "Essen eintragen". Waiting analyses are not entries and
 * stay out of all of it. The twin of `TrainingCardMenu`.
 */
export function DiaryMealMenu({
  target,
  mealName,
  entries,
  yesterday,
  clipboard,
  size = 'card',
  onDeleted,
}: {
  /** This meal (`dm: 'new'` for the card of a day without meals): adding, pasting and yesterday log into it. */
  target: MealRef;
  mealName: string;
  entries: readonly FoodEntry[];
  /** The meal of the day before that fits this one: "Wie gestern eintragen" only when there is one. */
  yesterday: YesterdayMeal | null;
  /** What was copied (food): the paste item only then. */
  clipboard: Clipboard | null;
  /** 20 px in a card head, 24 px in the page head. */
  size?: 'card' | 'page';
  /** After "Mahlzeit löschen", for a page that shows only this meal. */
  onDeleted?: () => void;
}) {
  const db = useDb();
  const startLogging = useStartLogging(target.date);
  const filled = entries.length > 0;
  return (
    <HeadMenu
      label={`Aktionen für ${mealName}`}
      size={size}
      items={[
        // At a meal only food makes sense: straight to the camera page for this meal.
        {
          kind: 'add',
          label: 'Essen eintragen',
          link: { to: '/photo', search: target },
          onSelect: startLogging,
        },
        filled &&
          yesterday && {
            kind: 'yesterday',
            label: 'Wie gestern eintragen',
            onSelect: () => copyYesterdayWithToast(db, yesterday, target, mealName),
          },
        clipboard && {
          kind: 'paste',
          label: `„${clipboard.name}“ einfügen`,
          onSelect: () => pasteWithToast(db, clipboard, target, mealName),
        },
        filled && {
          kind: 'copy',
          label: 'Kopieren',
          onSelect: () => copyMealWithToast(db, mealName, entries),
        },
        filled && {
          kind: 'save',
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
        },
        filled && {
          kind: 'destructive',
          label: 'Mahlzeit löschen',
          onSelect: async () => {
            await removeEntriesWithUndo(db, [...entries], `„${mealName}“ gelöscht`);
            onDeleted?.();
          },
        },
      ]}
    />
  );
}
