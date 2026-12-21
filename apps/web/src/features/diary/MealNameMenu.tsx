import { sameMealName } from '@ft/shared';
import { Link } from '@tanstack/react-router';
import { IconEdit, IconForward } from '@/components/icons';
import { useId, useState } from 'react';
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
import { fmt0 } from '@/lib/format';

/**
 * The name of a diary meal and its picker: the standard names, own ones and "Eigener Name" (plan
 * 2026-12-tagebuch-koepfe, point 5).
 *
 * - In the meal card (`kcal` given): name, kcal and chevron are one link to the meal's page
 *   (`/diary-meal`); a press and hold anywhere on it (`InlineTarget onHold`; also a right click, Shift+F10
 *   or the menu key) opens the picker under the link, and the click of the release is swallowed, so the
 *   page does not open behind it. The link stays a plain link for screen readers; the picker is anchored
 *   on a mark inside it, named by the link, and hands the focus back to it.
 * - On the meal's page (no `kcal`): the name is the picker's button, a tap opens it: the way in for the
 *   keyboard and screen readers, which have no long press.
 */
export function MealNameMenu({ meal, kcal }: { meal: DiaryDayMeal; kcal?: number }) {
  const db = useDb();
  const settings = useSettings() ?? DEFAULT_SETTINGS;
  const { run, busy } = useSubmitting();
  const [open, setOpen] = useState(false);
  const [ownOpen, setOwnOpen] = useState(false);
  const linkId = useId();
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

  const inCard = kcal !== undefined;
  return (
    <>
      <DropdownMenu open={open} onOpenChange={setOpen}>
        {inCard ? (
          <InlineTarget
            asChild
            onHold={() => setOpen(true)}
            // No max-w-full: as a flex item of the title it shrinks by itself (the name runs and is cut).
            className="min-w-0 gap-2 text-left font-semibold"
          >
            <Link
              id={linkId}
              to="/diary-meal"
              search={{ date: meal.date, meal: meal.slot, dm: meal.id }}
              draggable={false}
              aria-label={`${meal.name}, ${fmt0(kcal)} kcal`}
            >
              {/* No replay: a tap opens the meal's page, as a row's name (`RowTitle`). */}
              <MarqueeText text={meal.name} replay={false} />
              {/* The leading space keeps name and kcal two words in the link's text (its label says both). */}
              <span className="tabular ml-1 shrink-0 text-sm font-normal text-muted-foreground">
                {' '}
                {fmt0(kcal)} kcal
              </span>
              <IconForward className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              {/* Where the picker opens: a mark over the link, never a target of its own (the link is). */}
              <DropdownMenuTrigger asChild>
                <span aria-hidden className="pointer-events-none absolute inset-0" />
              </DropdownMenuTrigger>
            </Link>
          </InlineTarget>
        ) : (
          <DropdownMenuTrigger asChild>
            {/* twoLine: the 44 px box of a header row (the title clips an area beyond its box). */}
            <InlineTarget twoLine inTitle aria-label={label} className="min-w-0 text-left font-semibold">
              <MarqueeText text={meal.name} />
            </InlineTarget>
          </DropdownMenuTrigger>
        )}
        <DropdownMenuContent
          align="start"
          // In the card the menu belongs to the link: named by it, and the focus goes back to it on close
          // (`DropdownMenuContent` and `focusReturn` find the menu's button by `aria-labelledby`).
          {...(inCard && { 'aria-labelledby': linkId })}
        >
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
