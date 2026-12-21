import { IconExpand } from '@/components/icons';
import { Badge } from '@/components/ui/badge';
import { InlineTarget } from '@/components/tappable';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useDb } from '@/app/session';
import { MealNameItems, useOwnMealName } from '@/components/MealNameItems';
import { listMealName, type MealPick } from '@/db/diaryMeals';
import { useMealChoice } from '@/hooks/data';
import { fmtTime } from '@/lib/format';
import { mealOptions, newMealPick } from '@/lib/meals';

/**
 * The diary meal a page logs into, in its header (`Page actions`, left of the menu or the single icon): the name and
 * below it the time, or "Neu" for a meal that begins with this entry. A tap opens the meals of the day (with
 * their time), a separator and the names a new meal can get that the day does not have yet (`MealNameItems`,
 * the automatic name first and chosen while nothing else is), and "Eigener Name". `name`: the name picked for
 * a new meal (`dm: 'new'`); a name typed under "Eigener Name" is kept for the pickers (`listMealName`).
 */
export function HeaderMealPicker({
  date,
  meal,
  dm,
  name,
  onChange,
  disabled,
}: {
  date: string;
  meal: number;
  dm?: string;
  name?: string;
  onChange: (pick: MealPick) => void;
  disabled?: boolean;
}) {
  const db = useDb();
  const choice = useMealChoice(date, meal, dm, name);
  const own = useOwnMealName(async (typed) => {
    const kept = await listMealName(db, typed);
    if (choice) onChange(newMealPick(choice, typed));
    return kept;
  });
  // Still loading: no meal to name yet.
  if (!choice) return null;
  const { current } = choice;
  const meals = mealOptions(choice);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <InlineTarget
            twoLine
            disabled={disabled}
            // A value beside the head menu, never inside it (plan 2026-12-koepfe-ein-menue H1).
            data-head-indicator=""
            aria-label={`Mahlzeit: ${current.name}, ${current.eatenAt === null ? 'Neu' : fmtTime(current.eatenAt)}`}
            className="max-w-[45vw]"
          >
            <span className="flex min-w-0 flex-col items-end">
              <span className="max-w-full truncate text-sm font-medium">{current.name}</span>
              {current.eatenAt === null ? (
                <Badge variant="secondary">Neu</Badge>
              ) : (
                <span className="tabular text-xs text-muted-foreground">{fmtTime(current.eatenAt)}</span>
              )}
            </span>
            {/* A dropdown: its own arrow (inline targets carry none). */}
            <IconExpand className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          </InlineTarget>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {meals.map((o) => (
            <DropdownMenuCheckboxItem
              key={o.value}
              checked={o.value === current.id}
              onSelect={() => onChange(o.pick)}
            >
              <span className="min-w-0 flex-1 truncate">{o.name}</span>
              <span className="tabular shrink-0 text-xs text-muted-foreground">{o.detail}</span>
            </DropdownMenuCheckboxItem>
          ))}
          {meals.length > 0 && <DropdownMenuSeparator />}
          <MealNameItems
            adds
            checked={current.id === 'new' ? current.name : null}
            hide={choice.meals.map((m) => m.name)}
            first={choice.next.name}
            onPick={(picked) => onChange(newMealPick(choice, picked))}
            onOwnName={own.ask}
          />
        </DropdownMenuContent>
      </DropdownMenu>
      {own.dialog}
    </>
  );
}
