import { get, sumNutrients, type FoodEntry, type NutrientMap } from '@ft/shared';
import { useState, type ReactNode } from 'react';
import { useDb } from '@/app/session';
import { InlineName } from '@/components/desktop/InlineName';
import { IconBolus, IconSelect } from '@/components/icons';
import { Button } from '@/components/ui/button';
import type { Clipboard } from '@/db/clipboard';
import type { DiaryDayMeal } from '@/db/diaryMeals';
import type { MealSuggestions } from '@/db/suggestions';
import { useBolusAdvice } from '@/features/diary/bolus/useBolusAdvice';
import { DiaryMealMenu } from '@/features/diary/DiaryMealMenu';
import { renameMealWithUndo } from '@/features/diary/mealActions';
import { MealBadges, mealTimeLabel } from '@/features/diary/MealCard';
import { MealNameMenu } from '@/features/diary/MealNameMenu';
import { MealTime } from '@/features/diary/MealTimeDialog';
import { fmtTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { COLUMNS } from './columns';
import type { ChangeRows, RemoveRows } from './rowWrites';

const TIME = 'tabular shrink-0 text-xs font-normal text-muted-foreground';

/** The head of a meal in the table: time, name, bolus, sums, ⋯. What the phone's card has above its rows. */
export function MealHead({
  meal,
  entries,
  clipboard,
  suggestions,
  bolusOpen,
  onBolus,
  onSelect,
  onLog,
  onChange,
  onRemove,
}: {
  meal: DiaryDayMeal;
  /** What the sums are of: the meal's entries, with an amount being typed. */
  entries: readonly FoodEntry[];
  clipboard: Clipboard | null;
  suggestions: MealSuggestions | undefined;
  bolusOpen: boolean;
  onBolus: (mealId: string | null) => void;
  /** "Auswählen": all rows of the meal. */
  onSelect: () => void;
  onLog: () => void;
  onChange: ChangeRows;
  onRemove: RemoveRows;
}) {
  const db = useDb();
  const [renaming, setRenaming] = useState(false);
  const bolus = useBolusAdvice(meal);
  const { id, name, date, slot } = meal;
  // A meal of waiting analyses only has no record that could take a name or a time (as on the phone).
  const filled = meal.entries.length > 0;
  const rename = async (next: string) => {
    await onChange(meal.entries, () => renameMealWithUndo(db, meal, next));
  };
  return (
    <HeadRow
      values={filled ? sumNutrients(entries.map((e) => e.nutrients)) : null}
      end={
        <DiaryMealMenu
          target={{ date, meal: slot, dm: id }}
          mealName={name}
          entries={meal.entries}
          yesterday={suggestions?.yesterday ?? null}
          clipboard={clipboard}
          desk={{
            onLog,
            onDelete: () => onRemove(meal.entries, name),
            items: [
              filled && { kind: 'view', label: 'Auswählen', icon: IconSelect, onSelect },
              filled && {
                kind: 'edit',
                label: 'Umbenennen',
                toField: true,
                onSelect: () => setRenaming(true),
              },
              !clipboard && { kind: 'paste', label: 'Einfügen', disabled: true },
            ],
          }}
        />
      }
    >
      {filled ? (
        <MealTime
          meal={meal}
          label={mealTimeLabel(meal)}
          className={cn(TIME, 'hover:text-foreground', bolus?.frozen && 'text-bolus')}
        />
      ) : (
        <span className={TIME}>{fmtTime(meal.eatenAt)}</span>
      )}
      <MealBadges meal={meal} marked={!!bolus?.frozen} />
      {renaming ? (
        <span className="max-w-72 min-w-0 flex-1">
          <InlineName
            label="Name der Mahlzeit"
            // The head is only as high as the field: a little flatter, it stays as it is.
            className="mx-0 -my-1 h-8! w-full"
            maxLength={40}
            name={name}
            onSave={(next) => void rename(next)}
            onClose={() => setRenaming(false)}
          />
        </span>
      ) : filled ? (
        <span className="min-w-0">
          <MealNameMenu meal={meal} place="card" desk={{ rename, onOwnName: () => setRenaming(true) }} />
        </span>
      ) : (
        <span className="truncate">{name}</span>
      )}
      {bolus?.syringe && filled && (
        <Button
          variant="ghost"
          size="icon-sm"
          aria-pressed={bolusOpen}
          aria-label={`Bolus-Empfehlung für ${name}`}
          className={cn('text-bolus', bolusOpen && 'bg-accent inset-ring-2 inset-ring-primary')}
          onClick={() => onBolus(bolusOpen ? null : id)}
        >
          <IconBolus aria-hidden />
        </Button>
      )}
    </HeadRow>
  );
}

export function HeadRow({
  children,
  values,
  end,
}: {
  children: ReactNode;
  values: NutrientMap | null;
  end?: ReactNode;
}) {
  return (
    <tr className="[&>*]:h-11 [&>*]:border-b [&>*]:border-border/60 [&>*]:bg-muted/50 [&>*]:font-semibold">
      <th scope="rowgroup" colSpan={2} className="pl-4 text-left">
        <span className="flex min-w-0 items-center gap-3">{children}</span>
      </th>
      {COLUMNS.map((c) => (
        <td key={c.code} className="px-1.5 text-right">
          {values && c.format(get(values, c.code))}
        </td>
      ))}
      <td className="pr-1.5">
        <span className="flex items-center justify-end">{end}</span>
      </td>
    </tr>
  );
}
