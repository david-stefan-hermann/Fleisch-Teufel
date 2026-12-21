import { IconAdd, IconExpand } from '@/components/icons';
import { Badge } from '@/components/ui/badge';
import { InlineTarget } from '@/components/tappable';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { MealPick } from '@/db/diaryMeals';
import { useMealChoice } from '@/hooks/data';
import { fmtTime } from '@/lib/format';
import { mealOptions } from '@/lib/meals';

/**
 * The diary meal a page logs into, in its header (`Page actions`, left of the menu or the single icon): the name and
 * below it the time, or "Neu" for a meal that begins with this entry. A tap opens the meals of the
 * day and "Neue Mahlzeit" with the name it would get.
 */
export function HeaderMealPicker({
  date,
  meal,
  dm,
  onChange,
  disabled,
}: {
  date: string;
  meal: number;
  dm?: string;
  onChange: (pick: MealPick) => void;
  disabled?: boolean;
}) {
  const choice = useMealChoice(date, meal, dm);
  // Still loading: no meal to name yet.
  if (!choice) return null;
  const { current } = choice;
  const { meals, next } = mealOptions(choice);
  const pick = (value: string) => {
    const option = [...meals, next].find((o) => o.value === value);
    if (option) onChange(option.pick);
  };
  return (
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
        <DropdownMenuRadioGroup value={current.id} onValueChange={pick}>
          {meals.map((o) => (
            <DropdownMenuRadioItem key={o.value} value={o.value}>
              <span className="min-w-0 flex-1 truncate">{o.name}</span>
              <span className="tabular shrink-0 text-xs text-muted-foreground">{o.detail}</span>
            </DropdownMenuRadioItem>
          ))}
          {meals.length > 0 && <DropdownMenuSeparator />}
          <DropdownMenuRadioItem value={next.value}>
            <IconAdd className="size-4" aria-hidden />
            <span className="min-w-0 flex-1 truncate">{next.name}</span>
            <span className="shrink-0 text-xs text-muted-foreground">{next.detail}</span>
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
