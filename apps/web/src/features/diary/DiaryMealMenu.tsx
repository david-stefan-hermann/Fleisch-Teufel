import type { FoodEntry } from '@ft/shared';
import { IconCopy, IconDelete, IconHistory, IconMore, IconSaveForReuse } from '@/components/icons';
import { useState } from 'react';
import { notify } from '@/lib/notify';
import { useDb } from '@/app/session';
import { SaveMealDialog } from '@/components/SaveMealDialog';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { MealRef } from '@/db/diaryMeals';
import { saveMealFromEntries } from '@/db/entries';
import type { YesterdayMeal } from '@/db/suggestions';
import { useSubmitting } from '@/hooks/useSubmitting';
import { fmtDate } from '@/lib/format';
import { cn } from '@/lib/utils';
import { copyMealWithToast, removeEntriesWithUndo } from './MealCard';
import { copyYesterdayWithToast } from './MealSuggestions';

/**
 * The ⋯ menu of a diary meal (card header in the diary and `/diary-meal`): copy the whole meal into the
 * clipboard, save it as a reusable meal (every ingredient on its own), log yesterday's meal again and
 * delete the meal, which means its entries (with undo). Waiting analyses are not entries and stay out of
 * all of it.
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
  const { busy, run } = useSubmitting();
  const [saveOpen, setSaveOpen] = useState(false);
  const empty = entries.length === 0;
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" aria-label={`Aktionen für ${mealName}`}>
            <IconMore className={cn(iconClassName, 'text-muted-foreground')} aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem
            disabled={empty || busy}
            onSelect={() => void run(() => copyMealWithToast(db, mealName, entries))}
          >
            <IconCopy aria-hidden /> Kopieren
          </DropdownMenuItem>
          <DropdownMenuItem disabled={empty} onSelect={() => setSaveOpen(true)}>
            <IconSaveForReuse aria-hidden /> Als Meal speichern
          </DropdownMenuItem>
          {yesterday && (
            <DropdownMenuItem
              disabled={busy}
              onSelect={() => void run(() => copyYesterdayWithToast(db, yesterday, target, mealName))}
            >
              <IconHistory aria-hidden /> Wie gestern eintragen
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            disabled={empty || busy}
            onSelect={() =>
              void run(async () => {
                await removeEntriesWithUndo(db, [...entries], `„${mealName}“ gelöscht`);
                onDeleted?.();
              })
            }
          >
            <IconDelete aria-hidden /> Mahlzeit löschen
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <SaveMealDialog
        open={saveOpen}
        onOpenChange={setSaveOpen}
        count={entries.length}
        defaultName={`${mealName} ${fmtDate(target.date)}`}
        onConfirm={async (name) => {
          await saveMealFromEntries(db, name, entries);
          notify.success(`„${name}“ gespeichert`);
        }}
      />
    </>
  );
}
