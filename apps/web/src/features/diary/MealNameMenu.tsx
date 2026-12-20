import { sameMealName } from '@ft/shared';
import { IconEdit } from '@/components/icons';
import { useState } from 'react';
import { notify } from '@/lib/notify';
import { InlineTarget } from '@/components/tappable';
import { useDb } from '@/app/session';
import { MarqueeText } from '@/components/MarqueeText';
import { NameDialog } from '@/components/NameDialog';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { chooseMealName, ownMealNames, type DiaryDayMeal } from '@/db/diaryMeals';
import { DEFAULT_SETTINGS } from '@/db/settings';
import { useSettings } from '@/hooks/data';
import { useSubmitting } from '@/hooks/useSubmitting';

/** The name of a diary meal in its card header: a tap offers the standard names, own ones and a new one. */
export function MealNameMenu({ meal }: { meal: DiaryDayMeal }) {
  const db = useDb();
  const settings = useSettings() ?? DEFAULT_SETTINGS;
  const { run, busy } = useSubmitting();
  const [ownOpen, setOwnOpen] = useState(false);
  const standard = settings.mealNames.filter(
    (name, i, all) => all.findIndex((n) => sameMealName(n, name)) === i,
  );
  const own = ownMealNames(settings);

  async function choose(name: string) {
    const { listed } = await chooseMealName(db, meal, name);
    if (!listed) notify('Die Auswahl ist voll. Der Name gilt nur für diese Mahlzeit');
  }

  const option = (name: string) => (
    <DropdownMenuCheckboxItem
      key={name}
      checked={sameMealName(name, meal.name)}
      disabled={busy}
      onSelect={() => void run(() => choose(name))}
    >
      <span className="min-w-0 flex-1 truncate">{name}</span>
    </DropdownMenuCheckboxItem>
  );

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <InlineTarget
            aria-label={`${meal.name}, Name ändern`}
            // No max-w-full: as a flex item of the title it shrinks by itself; a percentage of the
            // shrink-wrapped title (its -mx-2 counted off) made the name overflow and the marquee flicker.
            className="min-w-0 text-left font-semibold"
          >
            <MarqueeText text={meal.name} />
          </InlineTarget>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          {standard.map(option)}
          <DropdownMenuSeparator />
          {own.length > 0 && (
            <>
              {own.map(option)}
              <DropdownMenuSeparator />
            </>
          )}
          <DropdownMenuItem onSelect={() => setOwnOpen(true)}>
            <IconEdit aria-hidden /> Eigener Name
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <NameDialog
        open={ownOpen}
        onOpenChange={setOwnOpen}
        title="Eigener Name"
        confirmLabel="Speichern"
        defaultName=""
        maxLength={40}
        onConfirm={choose}
      />
    </>
  );
}
