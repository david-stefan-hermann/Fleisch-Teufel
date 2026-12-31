import { type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react';
import { InlineName } from '@/components/desktop/InlineName';
import { WeekGridAmount, WeekGridCard, type CardAction } from '@/components/desktop/WeekGrid';
import {
  IconAdd,
  IconCopy,
  IconDate,
  IconDelete,
  IconDiary,
  IconEdit,
  IconFood,
  IconForward,
  IconLess,
  IconMeals,
} from '@/components/icons';
import { MIN_PLAN_PORTIONS, isPlanDish, type PlannedEntry, type PlanPlace } from '@/db/plan';
import { fmt0, fmtDayDot, fmtKcal, fmtWeekdayShort } from '@/lib/format';
import { amountOf, energyOf, gramsOf, planKey, type EatenGroup } from './week';
import { get, N, sumNutrients, type FoodEntry } from '@ft/shared';

/** What happens on a card. */
export interface CardHandlers {
  press: (e: PointerEvent<HTMLButtonElement>, key: string) => void;
  /** True when the click belongs to the selection. */
  click: (e: MouseEvent<HTMLButtonElement>, key: string) => boolean;
  toggle: (key: string) => void;
  copy: (key: string) => void;
  /** By days and by rows; false when there is nowhere to go. */
  shift: (p: PlannedEntry, days: number, rows: number) => void;
  copyNext: (p: PlannedEntry) => void;
  portions: (p: PlannedEntry, by: number) => void;
  grams: (p: PlannedEntry, grams: number) => void;
  note: (p: PlannedEntry, text: string) => void;
  log: (p: PlannedEntry) => void;
  remove: (key: string) => void;
  /** The field in a card is open or closes. */
  edit: (id: string | null, byKey?: boolean) => void;
  openMeal: (mealId: string) => void;
  openEaten: (e: FoodEntry, whole: boolean) => void;
  openDiary: (place: PlanPlace) => void;
}
interface CardState {
  chosen: boolean;
  marked: boolean;
}

const placed = (place: PlanPlace, mealName: string) =>
  `${fmtWeekdayShort(place.date)} ${fmtDayDot(place.date)} ${mealName}`;
const protein = (g: number) => `${fmt0(g)} g P`;
const STEPS: Record<string, [days: number, rows: number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

/** Something still to be eaten, or a note. */
export function PlannedCard({
  planned: p,
  mealName,
  today,
  state,
  editing,
  on,
}: {
  planned: PlannedEntry;
  mealName: string;
  /** Its day is today: it can be logged. */
  today: boolean;
  state: CardState;
  /** Its amount, or its text as a note, is being changed. */
  editing: boolean;
  on: CardHandlers;
}) {
  const { id, date } = p.entry;
  const key = planKey(id);
  const dish = isPlanDish(p);
  const note = p.kind === 'note';
  const grams = gramsOf(p);
  const { kcal, protein: g } = energyOf(p.nutrients);
  const amount = amountOf(p);
  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    const step = STEPS[e.key];
    const plain = !e.ctrlKey && !e.metaKey && !e.altKey;
    const run =
      e.altKey && !e.ctrlKey && !e.metaKey && step
        ? () => on.shift(p, ...step)
        : plain && dish && e.key === '+'
          ? () => on.portions(p, 0.5)
          : plain && dish && e.key === '-'
            ? () => on.portions(p, -0.5)
            : plain && e.key === ' '
              ? () => on.toggle(key)
              : null;
    if (!run) return;
    e.preventDefault();
    if (!e.repeat) run();
  };
  const actions: (CardAction | false)[] = [
    today && dish && { label: 'Eintragen', icon: IconFood, onSelect: () => on.log(p) },
    !!grams && { label: 'Menge ändern', icon: IconEdit, toField: true, onSelect: () => on.edit(id) },
    dish &&
      !grams && {
        label: 'Eine halbe Portion mehr',
        icon: IconAdd,
        keys: '+',
        stays: true,
        onSelect: () => on.portions(p, 0.5),
      },
    dish &&
      !grams && {
        label: 'Eine halbe Portion weniger',
        icon: IconLess,
        keys: '-',
        stays: true,
        disabled: p.entry.portions <= MIN_PLAN_PORTIONS,
        onSelect: () => on.portions(p, -0.5),
      },
    note && { label: 'Notiz ändern', icon: IconEdit, toField: true, onSelect: () => on.edit(id) },
    { label: 'Kopieren', icon: IconCopy, keys: 'Strg C', onSelect: () => on.copy(key) },
    {
      label: 'Auf den nächsten Tag',
      icon: IconForward,
      keys: 'Alt →',
      onSelect: () => on.shift(p, 1, 0),
    },
    { label: 'Auch am nächsten Tag', icon: IconDate, onSelect: () => on.copyNext(p) },
    p.kind === 'meal' &&
      !p.mealDeleted && {
        label: 'Meal bearbeiten',
        icon: IconMeals,
        onSelect: () => on.openMeal(p.entry.mealId!),
      },
    {
      label: 'Entfernen',
      icon: IconDelete,
      keys: 'Entf',
      destructive: true,
      onSelect: () => on.remove(key),
    },
  ];
  return (
    <WeekGridCard
      id={key}
      kind={note ? 'note' : 'planned'}
      name={p.name}
      label={
        dish ? `${p.name}, geplant, ${amount}, ${fmtKcal(kcal)}` : `${p.name}, ${note ? 'Notiz' : 'geplant'}`
      }
      figures={dish ? [fmtKcal(kcal), protein(g)] : undefined}
      amount={dish && (grams || p.entry.portions !== 1) && !editing ? amount : null}
      head={{
        overline: placed(p.entry, mealName),
        subtitle: dish ? `${amount}, ${fmtKcal(kcal)}, ${fmt0(g)} g Protein` : undefined,
      }}
      actions={actions}
      chosen={state.chosen}
      marked={state.marked}
      data={{ 'data-plan': id, 'data-date': date }}
      field={
        editing &&
        (grams ? (
          <WeekGridAmount
            label={`Menge, ${p.name}`}
            value={grams.grams}
            unit={grams.unit}
            onSave={(v) => on.grams(p, v)}
            onClose={(byKey) => on.edit(null, byKey)}
          />
        ) : (
          <InlineName
            label="Notiz"
            name={p.name}
            wrap
            onSave={(text) => on.note(p, text)}
            onClose={() => on.edit(null, true)}
            className="mx-0 my-0 w-full"
            fieldClassName="pl-1.5 text-xs"
          />
        ))
      }
      onPress={(e) => on.press(e, key)}
      onClick={(e) => on.click(e, key)}
      onKeyDown={onKeyDown}
    />
  );
}

/** Only looking and copying: something of a day that is over. */
const onSpace =
  (key: string, on: CardHandlers) =>
  (e: KeyboardEvent<HTMLButtonElement>): void => {
    if (e.key !== ' ' || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    if (!e.repeat) on.toggle(key);
  };

/** What was eaten. Of a day that is over it is only looked at and copied. */
export function EatenCard({
  group: { key, name, entries, whole },
  place,
  mealName,
  past,
  state,
  on,
}: {
  group: EatenGroup;
  place: PlanPlace;
  mealName: string;
  past: boolean;
  state: CardState;
  on: CardHandlers;
}) {
  const sum = sumNutrients(entries.map((e) => e.nutrients));
  const kcal = fmtKcal(get(sum, N.kcal));
  const change: CardAction[] = past
    ? []
    : (whole ? entries.slice(0, 1) : entries).map((e) => ({
        label: whole || entries.length === 1 ? 'Ändern' : `„${e.name}“ ändern`,
        icon: IconEdit,
        onSelect: () => on.openEaten(e, whole),
      }));
  return (
    <WeekGridCard
      id={key}
      kind="eaten"
      name={name}
      label={`${name}, gegessen, ${kcal}`}
      figures={[kcal]}
      head={{
        overline: placed(place, mealName),
        subtitle: `gegessen, ${kcal}, ${fmt0(get(sum, N.protein))} g Protein`,
      }}
      actions={[
        ...change,
        { label: 'Kopieren', icon: IconCopy, keys: 'Strg C', onSelect: () => on.copy(key) },
        { label: 'Im Tagebuch öffnen', icon: IconDiary, onSelect: () => on.openDiary(place) },
      ]}
      chosen={state.chosen}
      marked={state.marked}
      onPress={(e) => on.press(e, key)}
      onClick={(e) => on.click(e, key)}
      onKeyDown={onSpace(key, on)}
    />
  );
}

/** Planned for a day that is over and not eaten: to copy it, nothing else. */
export function MissedCard({
  planned: p,
  mealName,
  state,
  on,
}: {
  planned: PlannedEntry;
  mealName: string;
  state: CardState;
  on: CardHandlers;
}) {
  const key = planKey(p.entry.id);
  return (
    <WeekGridCard
      id={key}
      kind="missed"
      name={p.name}
      label={`${p.name}, geplant, nicht gegessen`}
      head={{
        overline: placed(p.entry, mealName),
        subtitle: isPlanDish(p) ? `${amountOf(p)}, ${fmtKcal(energyOf(p.nutrients).kcal)}` : undefined,
      }}
      actions={[{ label: 'Kopieren', icon: IconCopy, keys: 'Strg C', onSelect: () => on.copy(key) }]}
      chosen={state.chosen}
      marked={state.marked}
      onPress={(e) => on.press(e, key)}
      onClick={(e) => on.click(e, key)}
      onKeyDown={onSpace(key, on)}
    />
  );
}
