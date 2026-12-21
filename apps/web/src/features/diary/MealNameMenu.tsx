import { sameMealName } from '@ft/shared';
import { IconEdit } from '@/components/icons';
import { useState, type ReactNode } from 'react';
import { notify } from '@/lib/notify';
import { InlineTarget } from '@/components/tappable';
import { useDb } from '@/app/session';
import { MarqueeText } from '@/components/MarqueeText';
import { NameDialog } from '@/components/NameDialog';
import { RecordTitle } from '@/components/RecordTitle';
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

/**
 * The name of a diary meal and its picker: the standard names, own ones and "Eigener Name" (plan
 * 2026-12-tagebuch-koepfe, point 5). A tap on the name opens the picker, in the meal card and on the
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
  const settings = useSettings() ?? DEFAULT_SETTINGS;
  const { run, busy } = useSubmitting();
  const [open, setOpen] = useState(false);
  const [ownOpen, setOwnOpen] = useState(false);
  const standard = settings.mealNames.filter(
    (name, i, all) => all.findIndex((n) => sameMealName(n, name)) === i,
  );
  const own = ownMealNames(settings);
  const label = `${meal.name}, Name ändern`;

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
