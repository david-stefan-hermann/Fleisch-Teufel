import { get, N, sumNutrients, type DaySummary, type FoodEntry, type ISODate } from '@ft/shared';
import {
  memo,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
} from 'react';
import { useDb } from '@/app/session';
import { usePick } from '@/components/desktop/pick';
import { AddRow, PickTable, SumRow, WideRow } from '@/components/desktop/PickTable';
import { IconPaste } from '@/components/icons';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { Clipboard } from '@/db/clipboard';
import type { DiaryDayMeal, MealChoice } from '@/db/diaryMeals';
import type { PlannedEntry } from '@/db/plan';
import { entryPin, groupPin } from '@/db/pins';
import { NEXT_MEAL_KEY, type MealSuggestions as MealSuggestionsData } from '@/db/suggestions';
import { MealSuggestions } from '@/features/diary/MealSuggestions';
import { PendingAnalysisRow } from '@/features/diary/PendingAnalysisRow';
import { useMealInfo, useToday } from '@/hooks/data';
import { usePinAction, usePinIndex } from '@/hooks/usePins';
import { useSubmitting } from '@/hooks/useSubmitting';
import { readExpanded, setGroupExpanded } from '@/lib/expandedGroups';
import { fmt0, fmtTime } from '@/lib/format';
import { clearLogStart } from '@/lib/logFlow';
import type { PhoneTarget } from '../frame/shellContext';
import type { DiaryPlan } from '@/hooks/plan';
import { logOne, removePlanned, type PlanBasis } from '../plan/actions';
import {
  attempt,
  changeAmount,
  copyRows,
  moveRows,
  moveToNewMeal,
  pasteNew,
  wholeRows,
  withAmount,
} from './actions';
import { COLUMN_COUNT, COLUMNS, shifted } from './columns';
import { dragRow, type RowDrop } from './dragRow';
import { EntryRow, type RowHandlers } from './EntryRow';
import { entryTarget } from './entryTarget';
import { linesOf, type Line } from './lines';
import { HeadRow, MealHead } from './MealHead';
import { diaryBlocks } from './planned';
import { PlannedRow } from './PlannedRow';
import type { ChangeRows, RemoveRows } from './rowWrites';

const HEADS = [
  { label: 'Eintrag' },
  { label: 'Menge', width: 'w-20' },
  ...COLUMNS.map((c) => ({ label: c.label, width: 'w-13' })),
];

/** Something to log into this meal: the offer of an empty one has "Wie gestern" too. */
const suggests = (data: MealSuggestionsData | undefined, empty: boolean) =>
  !!data && (data.suggestions.length > 0 || (empty && !!data.yesterday));

/**
 * A day as one table: a head per meal with time, name and sums, below it its entries with an amount to change in place,
 * waiting analyses, what is planned for it (`planned.ts`) and what the meal usually gets; at the foot sum, budget and rest. A click opens an entry, holding
 * marks (`usePick`), sideways copies, pins or deletes (`SwipeRow`), up and down moves (`dragRow`). Keyboard: the arrows
 * walk, with Shift they mark, Space marks, Enter opens, right and left unfold and fold a group, Delete deletes, Ctrl A marks all.
 */
export const DiaryTable = memo(function DiaryTable({
  date,
  meals,
  summary,
  next,
  clipboard,
  suggestions,
  plan,
  standard,
  selected,
  onSelect,
  shown,
  onOpen,
  onChange,
  onRemove,
  bolusFor,
  onBolus,
}: {
  date: ISODate;
  meals: readonly DiaryDayMeal[];
  summary: DaySummary;
  /** The meal that would begin next. */
  next: MealChoice['next'];
  /** Copied food (`foodClipboard`). */
  clipboard: Clipboard | null;
  suggestions: ReadonlyMap<string, MealSuggestionsData> | undefined;
  /** What the plan still suggests for the day. */
  plan: DiaryPlan | undefined;
  /** `settings.mealNames`. */
  standard: readonly string[];
  /** The marked entries. */
  selected: ReadonlySet<string>;
  onSelect: (ids: Set<string>) => void;
  /** The id of the entry or group that is open beside the table. */
  shown: string | null;
  onOpen: (target: PhoneTarget) => void;
  /** Every change of entries runs in it, every deletion through `onRemove`. */
  onChange: ChangeRows;
  onRemove: RemoveRows;
  /** The meal whose bolus shows beside the table. */
  bolusFor: string | null;
  onBolus: (mealId: string | null) => void;
}) {
  const db = useDb();
  const table = useRef<HTMLTableElement>(null);
  const [open, setOpen] = useState<ReadonlySet<string>>(readExpanded);
  const [typed, setTyped] = useState<{ key: string; grams: number } | null>(null);

  const day = useMemo(() => meals.flatMap((m) => m.entries), [meals]);
  const mealInfo = useMealInfo(day.map((e) => (e.groupId ? e.mealId : null)));
  const blocks = useMemo(
    () =>
      diaryBlocks(date, meals, plan, standard).map((b) => ({
        ...b,
        lines: b.meal ? linesOf(b.meal.entries, open, mealInfo) : [],
      })),
    [date, meals, plan, standard, open, mealInfo],
  );
  const lines = useMemo(() => blocks.flatMap((b) => b.lines), [blocks]);
  const pinAction = usePinAction(usePinIndex());
  const pins = useMemo(
    () =>
      new Map(
        lines.map((l) => {
          const [e] = l.entries;
          if (!l.group) return [l.key, pinAction(entryPin(e!))];
          // Only once the meal is read: a group of a meal still loading must not save a second one.
          const meal = e!.mealId ? mealInfo?.get(e!.mealId) : undefined;
          return [l.key, mealInfo && pinAction(groupPin(l.entries, meal, l.name))];
        }),
      ),
    [lines, mealInfo, pinAction],
  );

  // An amount being typed counts in all sums at once, over the entries as they are now.
  const draft = typed && (lines.find((l) => l.key === typed.key) ?? null);
  const drafted = new Map(draft && withAmount(draft.entries, typed!.grams).map((e) => [e.id, e]));
  const asTyped = (list: readonly FoodEntry[]) => list.map((e) => drafted.get(e.id) ?? e);
  const sum = (list: readonly FoodEntry[]) => sumNutrients(list.map((e) => e.nutrients));
  const food = draft ? shifted(summary.food, sum(asTyped(draft.entries)), sum(draft.entries)) : summary.food;
  const { proteinG, carbsG, fatG } = summary.targets;
  const budget = [summary.budgetKcal, proteinG, carbsG, fatG];
  const eaten = (code: string) => get(food, code);
  const rest = [
    summary.remainingKcal - (eaten(N.kcal) - get(summary.food, N.kcal)),
    proteinG - eaten(N.protein),
    carbsG - eaten(N.carbs),
    fatG - eaten(N.fat),
  ];

  const isOn = (l: Line) => l.entries.every((e) => selected.has(e.id));
  const isShown = (l: Line) => shown !== null && shown === (l.group?.id ?? l.key);
  const pick = usePick({
    selected,
    onChange: onSelect,
    chosen: lines.find(isShown)?.key ?? null,
    ids: (key) => lines.find((l) => l.key === key)?.entries.map((e) => e.id) ?? [],
  });
  const rowsNow = () => [...(table.current?.querySelectorAll<HTMLElement>('tr[data-pick]') ?? [])];
  const openLine = (l: Line) => onOpen(entryTarget(l.entries[0]!, l.group !== null));
  const fold = (id: string, on: boolean) => {
    setGroupExpanded(id, on);
    setOpen((was) => {
      const now = new Set(was);
      if (on) now.add(id);
      else now.delete(id);
      return now;
    });
  };
  const drop = (list: readonly FoodEntry[], to: RowDrop) =>
    void onChange(wholeRows(list, day), async () => {
      if (to !== 'new') return moveRows(db, list, day, to.meal, to.before);
      const made = await moveToNewMeal(db, date, list, day);
      // It stands where its time puts it, perhaps out of sight.
      if (made) setMade(made);
    });
  // A meal just begun by a drop: brought into sight once the table shows it.
  const [made, setMade] = useState<string | null>(null);
  const madeShows = made !== null && meals.some((m) => m.id === made);
  useEffect(() => {
    if (!madeShows) return;
    table.current?.querySelector(`[data-meal="${CSS.escape(made)}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [made, madeShows]);

  const handlers: RowHandlers = {
    press: (e, l) => {
      pick.press(e, l.key);
      // A marked row takes all marked ones along; an ingredient its group.
      const entries = wholeRows(isOn(l) ? day.filter((x) => selected.has(x.id)) : l.entries, day);
      const ids = new Set(entries.map((x) => x.id));
      const going = lines.filter((x) => x.entries.every((y) => ids.has(y.id)));
      const own = l.part ? going.find((x) => x.group?.id === l.entries[0]!.groupId) : l;
      dragRow(e, {
        entries,
        keys: going.map((x) => x.key),
        count: going.filter((x) => !x.part).length,
        name: (own ?? l).name,
        meals,
        next: next.name,
        free: selected.size > 0,
        onDrop: (to) => drop(entries, to),
      });
    },
    click: (e: MouseEvent<HTMLTableRowElement>, l) => {
      if (pick.click(e, l.key) || (e.target as HTMLElement).closest('button,input')) return;
      pick.from(l.key);
      openLine(l);
    },
    key: (e: KeyboardEvent<HTMLTableRowElement>, l) => {
      const i = lines.findIndex((x) => x.key === l.key);
      const to = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: lines.length - 1 }[e.key];
      const mod = e.ctrlKey || e.metaKey;
      if (to !== undefined) {
        const target = lines[to];
        if (e.shiftKey && target && table.current) {
          if (selected.size === 0) pick.from(l.key);
          pick.range(target.key, table.current);
        }
        rowsNow()[to]?.focus();
      } else if (e.key === ' ') pick.toggle(l.key);
      else if (e.key === 'Enter') openLine(l);
      else if (e.key === 'ArrowRight' && l.group) fold(l.group.id, true);
      else if (e.key === 'ArrowLeft' && l.group) fold(l.group.id, false);
      else if (mod && e.key.toLowerCase() === 'a') onSelect(new Set(day.map((x) => x.id)));
      else if (e.key === 'Delete' || e.key === 'Backspace') {
        // Held down it would go on with the row that takes the place, and so on through the day.
        if (!e.repeat) {
          const all = day.filter((x) => selected.has(x.id));
          refocus.current = { at: i, was: day };
          void onRemove(all.length > 0 ? all : l.entries).then((gone) => {
            if (!gone) refocus.current = null;
          });
        }
      } else return;
      e.preventDefault();
    },
    fold: (l) => l.group && fold(l.group.id, !open.has(l.group.id)),
    copy: (l) => void attempt(() => copyRows(db, l.entries, day)),
    remove: (l) => void onRemove(l.entries),
    type: (l, grams) => setTyped(grams === null ? null : { key: l.key, grams }),
    amount: (l, grams) => onChange(l.entries, () => changeAmount(db, l.entries, l.name, grams)),
  };
  // One object for all rows for good: a row is only drawn anew when it shows something else.
  const latest = useRef(handlers);
  useEffect(() => {
    latest.current = handlers;
  });
  const [on] = useState<RowHandlers>(() => ({
    press: (e: PointerEvent<HTMLTableRowElement>, l) => latest.current.press(e, l),
    click: (e, l) => latest.current.click(e, l),
    key: (e, l) => latest.current.key(e, l),
    fold: (l) => latest.current.fold(l),
    copy: (l) => latest.current.copy(l),
    remove: (l) => latest.current.remove(l),
    type: (l, grams) => latest.current.type(l, grams),
    amount: (l, grams) => latest.current.amount(l, grams),
  }));
  // After deleting with the keyboard the focus is on the row that took the place.
  const refocus = useRef<{ at: number; was: readonly FoodEntry[] } | null>(null);
  useEffect(() => {
    const { current } = refocus;
    if (!current || current.was === day) return;
    refocus.current = null;
    if (document.activeElement !== document.body) return;
    const rows = rowsNow();
    (rows[current.at] ?? rows.at(-1))?.focus();
  }, [day]);

  const logInto = (search: { date: ISODate; meal: number; dm?: string }) => {
    // Else "new" would mean the meal the logging before this one began (`lib/logFlow.ts`).
    if (search.dm === 'new') clearLogStart();
    onOpen({ to: '/photo', search });
  };
  const nextTarget = { date, meal: next.slot, dm: 'new' };
  const nextSuggestions = suggestions?.get(NEXT_MEAL_KEY);
  const firstKey = lines[0]?.key;

  const today = useToday();
  const basis: PlanBasis = { db, today, standard };
  const plannedRows = (list: readonly PlannedEntry[], badge: boolean) =>
    list.map((p) => (
      <PlannedRow
        key={p.entry.id}
        planned={p}
        badge={badge}
        // A coming day is not eaten yet.
        onLog={date <= today ? () => attempt(() => logOne(basis, p)) : undefined}
        onRemove={() => attempt(() => removePlanned(basis, p))}
      />
    ));

  return (
    <PickTable ref={table} label="Einträge des Tages" place={`tag ${date}`} columns={HEADS}>
      {blocks.map((block) => {
        const { meal, lines: own, planned } = block;
        if (!meal)
          return (
            <tbody key={`plan ${block.name}`} data-planned-meal={block.name}>
              <HeadRow values={null}>
                <span className="tabular shrink-0 text-xs font-normal text-muted-foreground">
                  {fmtTime(block.eatenAt)}
                </span>
                <span className="truncate text-muted-foreground">{block.name}</span>
                <Badge variant="outline">geplant</Badge>
              </HeadRow>
              {plannedRows(planned, false)}
            </tbody>
          );
        const empty = meal.entries.length === 0 && meal.pending.length === 0;
        const target = { date, meal: meal.slot, dm: meal.id };
        const usual = suggestions?.get(meal.id);
        return (
          <tbody key={meal.id} data-meal={meal.id} className="scroll-mt-11">
            <MealHead
              meal={meal}
              entries={asTyped(meal.entries)}
              clipboard={clipboard}
              suggestions={usual}
              bolusOpen={bolusFor === meal.id}
              onBolus={onBolus}
              onSelect={() => onSelect(new Set(meal.entries.map((e) => e.id)))}
              onLog={() => logInto(target)}
              onChange={onChange}
              onRemove={onRemove}
            />
            {own.map((l) => (
              <EntryRow
                key={l.key}
                line={l}
                preview={draft && l.entries.some((e) => drafted.has(e.id)) ? asTyped(l.entries) : null}
                open={!!l.group && open.has(l.group.id)}
                marked={isOn(l)}
                shown={isShown(l)}
                still={selected.size > 0}
                first={l.key === firstKey}
                pin={pins.get(l.key)}
                on={on}
              />
            ))}
            {meal.pending.map((item) => (
              <WideRow key={item.localId} columns={COLUMN_COUNT} row={`pending:${item.localId}`}>
                <PendingAnalysisRow item={item} onOpen={logInto} />
              </WideRow>
            ))}
            {plannedRows(planned, true)}
            {suggests(usual, empty) && (
              <WideRow columns={COLUMN_COUNT}>
                <MealSuggestions target={target} mealName={meal.name} data={usual} empty={empty} />
              </WideRow>
            )}
          </tbody>
        );
      })}
      {blocks.length === 0 && (
        <tbody>
          <tr>
            <td colSpan={COLUMN_COUNT} className="py-8 text-center text-muted-foreground">
              Noch nichts eingetragen
              {clipboard && (
                <span className="mt-2 flex justify-center">
                  <PasteNew clip={clipboard} date={date} next={next} variant="outline" />
                </span>
              )}
            </td>
          </tr>
        </tbody>
      )}
      <AddRow
        columns={COLUMN_COUNT}
        label="Mahlzeit hinzufügen"
        drop={{ label: 'Neue Mahlzeit', name: next.name }}
        onAdd={() => logInto(nextTarget)}
      >
        {/* An empty day offers it in its middle already. */}
        {clipboard && blocks.length > 0 && (
          <PasteNew clip={clipboard} date={date} next={next} variant="ghost" />
        )}
      </AddRow>
      {suggests(nextSuggestions, true) && (
        <tbody>
          <WideRow columns={COLUMN_COUNT} inset>
            <MealSuggestions
              target={nextTarget}
              mealName={next.name}
              data={nextSuggestions}
              empty
              variant="bare"
            />
          </WideRow>
        </tbody>
      )}
      <tfoot>
        <SumRow label="Summe" strong values={COLUMNS.map((c) => c.format(get(food, c.code)))} />
        <SumRow
          label={
            summary.creditedKcal > 0 ? `Budget, mit ${fmt0(summary.creditedKcal)} kcal Bewegung` : 'Budget'
          }
          values={budget.map(fmt0)}
        />
        <SumRow label="Übrig" values={rest.map(fmt0)} />
      </tfoot>
    </PickTable>
  );
});

/** Logs what was copied as the next meal: with its name on an empty day, else an icon beside "Mahlzeit hinzufügen". */
function PasteNew({
  clip,
  date,
  next,
  variant,
}: {
  clip: Clipboard;
  date: ISODate;
  next: MealChoice['next'];
  variant: 'outline' | 'ghost';
}) {
  const db = useDb();
  // The clipboard stays after pasting: a second click while the first runs would log it twice.
  const { run, busy } = useSubmitting();
  const label = `„${clip.name}“ als neue Mahlzeit einfügen`;
  const icon = variant === 'ghost';
  return (
    <Button
      variant={variant}
      size={icon ? 'icon' : undefined}
      busy={busy}
      aria-label={icon ? label : undefined}
      title={icon ? label : undefined}
      onClick={() => void run(() => pasteNew(db, clip, date, next))}
      // A held key pastes once.
      onKeyDown={(e) => {
        if (e.repeat && (e.key === 'Enter' || e.key === ' ')) e.preventDefault();
      }}
    >
      <IconPaste aria-hidden />
      {!icon && <span className="max-w-64 truncate">„{clip.name}“ einfügen</span>}
    </Button>
  );
}
