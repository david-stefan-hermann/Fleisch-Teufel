import { useState, type ReactNode } from 'react';
import { InlineTarget } from '@/components/tappable';
import { useDb } from '@/app/session';
import { MarqueeText } from '@/components/MarqueeText';
import { MealNameItems, useOwnMealName } from '@/components/MealNameItems';
import { RecordTitle } from '@/components/RecordTitle';
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { chooseMealName, type DiaryDayMeal } from '@/db/diaryMeals';
import { useSubmitting } from '@/hooks/useSubmitting';

/**
 * The name of a diary meal and its picker: the standard names, own ones and "Eigener Name" (plan
 * 2026-12-tagebuch-koepfe, point 5; the items are `MealNameItems`, the list of the target picker too). A tap on the name opens the picker, in the meal card and on the
 * meal's page alike; the name is the picker's button („<Name>, Name ändern“).
 *
 * - In the meal card (`place="card"`): the name in the card head, one line (`MarqueeText`, no replay: a
 *   tap opens the picker). The rest of the head row is the link to the meal's page (`Section link`).
 * - On the meal's page (`place="page"`): the page's title in the content (`RecordTitle`), it wraps;
 *   `detail` is the grey line under it (the day).
 */
export function MealNameMenu({
  meal,
  place,
  detail,
}: {
  meal: DiaryDayMeal;
  place: 'card' | 'page';
  detail?: ReactNode;
}) {
  const db = useDb();
  const { run, busy } = useSubmitting();
  const [open, setOpen] = useState(false);
  const own = useOwnMealName((name) => chooseMealName(db, meal, name));
  const label = `${meal.name}, Name ändern`;

  const trigger =
    place === 'card' ? (
      <DropdownMenuTrigger asChild>
        {/* No max-w-full: as a flex item of the title it shrinks by itself (the name runs and is cut);
            at least 44 px wide, so a short name keeps its tap target. */}
        <InlineTarget aria-label={label} className="min-w-11 text-left font-semibold">
          <MarqueeText text={meal.name} replay={false} />
        </InlineTarget>
      </DropdownMenuTrigger>
    ) : (
      <DropdownMenuTrigger asChild>
        <InlineTarget inTitle aria-label={label}>
          {meal.name}
        </InlineTarget>
      </DropdownMenuTrigger>
    );
  return (
    <>
      <DropdownMenu open={open} onOpenChange={setOpen}>
        {place === 'card' ? trigger : <RecordTitle name={trigger} detail={detail} />}
        <DropdownMenuContent align="start">
          <MealNameItems
            checked={meal.name}
            disabled={busy}
            onPick={(name) => void run(() => chooseMealName(db, meal, name))}
            onOwnName={own.ask}
          />
        </DropdownMenuContent>
      </DropdownMenu>
      {own.dialog}
    </>
  );
}
