import { get, N } from '@ft/shared';
import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { useFeatures } from '@/app/session';
import {
  IconAdd,
  IconDate,
  IconKeyboard,
  IconMeals,
  IconNight,
  IconOwnFood,
  IconTraining,
  IconWeight,
} from '@/components/icons';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { setThemePref, useAppearance } from '@/lib/appearance';
import { fmt0, fmtDayLong } from '@/lib/format';
import { useToday } from '@/hooks/data';
import { useDay } from '@/components/desktop/period';
import { Kbd } from '@/components/desktop/Kbd';
import { PickList, type PickItem } from '@/components/desktop/PickList';
import { dayFrom, useFound } from './finder';
import { addressOf, pagesFor } from './navigation';
import type { ShellApi } from './shellContext';

/** "Suchen oder springen" (Ctrl K): pages, days ("10.12."), meals, foods and actions in one list. */
export function CommandPalette({
  open,
  onOpenChange,
  shell,
  logFood,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  shell: ShellApi;
  /** Opens a food to log it on the day that shows. */
  logFood: (foodId: string) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="h-[min(32rem,76vh)] gap-0 overflow-hidden p-0 sm:max-w-2xl"
        aria-describedby={undefined}
      >
        <DialogHeader className="px-5 pt-4 pb-1">
          <DialogTitle>Suchen oder springen</DialogTitle>
        </DialogHeader>
        {open && <Palette close={() => onOpenChange(false)} shell={shell} logFood={logFood} />}
      </DialogContent>
    </Dialog>
  );
}

function Palette({
  close,
  shell,
  logFood,
}: {
  close: () => void;
  shell: ShellApi;
  logFood: (foodId: string) => void;
}) {
  const [query, setQuery] = useState('');
  const navigate = useNavigate();
  const today = useToday();
  const { day: selected } = useDay();
  const found = useFound(query);
  const { mode } = useAppearance();
  const q = query.trim().toLowerCase();
  const then = (f: () => void) => () => {
    close();
    f();
  };
  const day = dayFrom(q, today);
  const pages = pagesFor(useFeatures());
  const items: PickItem[] = [];
  if (day)
    items.push({
      key: 'day',
      group: 'Tag',
      icon: IconDate,
      label: fmtDayLong(day),
      detail: 'Tagebuch',
      onPick: then(() => void navigate({ to: '/', search: { date: day } })),
    });
  for (const p of pages)
    if (!q || `${p.title} ${p.words}`.toLowerCase().includes(q))
      items.push({
        key: p.path,
        group: 'Seiten',
        icon: p.icon,
        label: p.title,
        end: (
          <>
            <Kbd>G</Kbd>
            <Kbd>{p.key.toUpperCase()}</Kbd>
          </>
        ),
        onPick: then(() => void navigate({ ...addressOf(p.path, selected), state: { tab: true } } as never)),
      });
  const actions: PickItem[] = [
    {
      key: 'log',
      group: 'Aktionen',
      icon: IconAdd,
      label: 'Essen eintragen',
      onPick: then(() => shell.openLog()),
    },
    {
      key: 'weigh',
      group: 'Aktionen',
      icon: IconWeight,
      label: 'Gewicht eintragen',
      onPick: then(shell.openWeight),
    },
    {
      key: 'train',
      group: 'Aktionen',
      icon: IconTraining,
      label: 'Training eintragen',
      onPick: then(shell.openTraining),
    },
    {
      key: 'theme',
      group: 'Aktionen',
      icon: IconNight,
      label: mode === 'dark' ? 'Helle Darstellung' : 'Dunkle Darstellung',
      onPick: then(() => setThemePref(mode === 'dark' ? 'light' : 'dark')),
    },
    {
      key: 'keys',
      group: 'Aktionen',
      icon: IconKeyboard,
      label: 'Tasten',
      end: <Kbd>?</Kbd>,
      onPick: then(shell.openShortcuts),
    },
  ];
  items.push(...actions.filter((a) => !q || a.label.toLowerCase().includes(q)));
  if (q && !day) {
    for (const m of found.meals)
      items.push({
        key: m.id,
        group: 'Meals',
        icon: IconMeals,
        label: m.name,
        onPick: then(() => shell.openPhone({ to: '/meals/$mealId', params: { mealId: m.id } })),
      });
    for (const f of found.foods)
      items.push({
        key: f.id,
        group: 'Lebensmittel eintragen',
        icon: IconOwnFood,
        label: f.name,
        detail: f.brand,
        end: `${fmt0(get(f.nutrients, N.kcal))} kcal je 100 ${f.unit}`,
        onPick: then(() => logFood(f.id)),
      });
  }
  return (
    <PickList
      label="Suchen oder springen"
      placeholder="Seite, Tag, Meal oder Lebensmittel"
      query={query}
      onQuery={setQuery}
      items={items}
      empty="Nichts gefunden"
      className="min-h-0 flex-1"
    />
  );
}
