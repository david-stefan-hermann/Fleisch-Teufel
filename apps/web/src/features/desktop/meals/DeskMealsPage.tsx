import { compareByName, fmt1, fmtWeekdayDot } from '@/lib/format';
import { addDays, DEFAULT_MEAL_NAMES, N, SETTINGS_ID } from '@ft/shared';
import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useDeferredValue, useMemo, useState } from 'react';
import { useDb } from '@/app/session';
import { ChoiceChips } from '@/components/ChoiceChips';
import { DesktopPage } from '@/components/desktop/DesktopPage';
import { numberColumn, type ListColumn } from '@/components/desktop/listColumns';
import { ListTile } from '@/components/desktop/ListTile';
import { pickedOf } from '@/components/desktop/pick';
import { IconMeals, IconPinned, IconPlan, IconUnpin } from '@/components/icons';
import { NameDialog } from '@/components/NameDialog';
import { EmptyState } from '@/components/Page';
import { RangeSwitch } from '@/components/RangeSwitch';
import { currentMeals } from '@/db/currentFood';
import { mealNames as readMealNames, ownMealNames } from '@/db/diaryMeals';
import { isCopying } from '@/db/clipboard';
import { readMealDraft, startNewMeal } from '@/db/mealDraft';
import { readListPaste, useListPaste } from '@/features/more/useListPaste';
import { useToday } from '@/hooks/data';
import { usePinIndex } from '@/hooks/usePins';
import { useRowSwipe } from '@/hooks/useRowSwipe';
import { useStored } from '@/lib/deskStore';
import { useLeaveDeleted } from '../shared/useLeaveDeleted';
import { useSideEditor } from '../shared/useSideEditor';
import { attempt } from '../diary/actions';
import { planMeals } from '../plan/actions';
import { copyMeals, deleteMeals, joinMeals, MAX_ITEMS, pinMeals } from './actions';
import {
  BASES,
  densityOf,
  findRows,
  mealOf,
  mealRows,
  mealUses,
  valueOf,
  type Basis,
  type MealRow,
} from './rows';

type Row = MealRow & { text: string };

const of = (code: string) => (r: Row) => valueOf(r, code);
const nameOf = (r: Row) => r.meal.name;
const columnsFor = (basis: Basis): ListColumn<Row>[] => [
  // For 100 kcal all are equal there: by name then.
  numberColumn('kcal', 'Kalorien', 'kcal', 6.5, of(N.kcal), { even: basis === 'kcal' ? nameOf : undefined }),
  numberColumn('protein', 'Protein', 'g', 6, of(N.protein)),
  numberColumn('carbs', 'KH', 'g', 4.5, of(N.carbs), { rank: 1 }),
  numberColumn('fat', 'Fett', 'g', 5, of(N.fat), { rank: 1 }),
  numberColumn('density', 'Protein je 100 kcal', 'g', 12, densityOf, { rank: 5, format: fmt1 }),
  numberColumn('grams', 'Menge', 'g', 6, (r) => r.grams, { rank: 3 }),
  numberColumn('items', 'Zutaten', undefined, 6, (r) => r.meal.items.length, { rank: 4 }),
];
const keyOf = (r: Row) => r.meal.id;
const useOf = (r: Row) => r.use;
const targetOf = (mealId: string) => ({ to: '/meals/$mealId', params: { mealId } });

/**
 * Meals on a computer: the saved meals as a table, the app's meal editor with the chosen one fixed beside it (below
 * 1280 px in a window). Everything the phone's list does is here: pinned first, copy, pin and delete by pulling a row
 * aside, a new meal, pasting one.
 */
export function DeskMealsPage() {
  const db = useDb();
  const today = useToday();
  const [basis, setBasis] = useStored<Basis>('meals.basis', 'portion');
  const [query, setQuery] = useState('');
  const search = useDeferredValue(query);
  const [slot, setSlot] = useState<string | null>(null);
  const [marked, setMarked] = useState<Set<string>>(new Set());
  const [naming, setNaming] = useState(false);

  const meals = useLiveQuery(
    async () =>
      (await currentMeals(db, await db.meals.filter((m) => !m.deleted).toArray())).sort(compareByName),
    [db],
  );
  const logged = useLiveQuery(async () => {
    const [entries, records, names, settings] = await Promise.all([
      db.foodEntries.filter((e) => !e.deleted && !!e.mealId).toArray(),
      db.diaryMeals.toArray(),
      readMealNames(db),
      db.settings.get(SETTINGS_ID),
    ]);
    const named = new Map(records.map((r) => [r.id, r.name]));
    const uses = mealUses(entries, (e) =>
      e.diaryMealId ? named.get(e.diaryMealId) : names.unrecorded[e.meal],
    );
    const own = settings ? ownMealNames(settings) : [];
    const standard = settings?.mealNames ?? DEFAULT_MEAL_NAMES;
    return { uses, standard, slots: [...names.standard, ...own].map((n) => ({ value: n, label: n })) };
  }, [db]);
  const pinIndex = usePinIndex();
  const swipe = useRowSwipe(pinIndex);

  const all = useMemo(
    () => (meals && logged ? mealRows(meals, logged.uses, basis) : []),
    [meals, logged, basis],
  );
  const columns = useMemo(() => columnsFor(basis), [basis]);
  const rows = useMemo(() => findRows(all, search, slot), [all, search, slot]);
  const isPinned = useCallback(
    (r: Row) => !!pinIndex?.isPinned({ kind: 'meal', ref: r.meal.id }),
    [pinIndex],
  );

  /** The meal the editor shows once nothing is open: the one it showed, else the one at the top. */
  const side = useSideEditor({
    path: '/meals',
    title: 'Meal',
    ready: all.length > 0,
    empty: meals?.length === 0 && <EmptyState icon={<IconMeals />} title="Noch keine Meals" />,
    fallback: async (last) => {
      const before = mealOf(last);
      const kept = before ? await db.meals.get(before) : undefined;
      if (kept && !kept.deleted) return targetOf(kept.id);
      const rank = (r: Row) => Number(isPinned(r));
      const [top] = [...all].sort((a, b) => rank(b) - rank(a) || b.use.count - a.use.count);
      const meal = top && (await db.meals.get(top.meal.id));
      return meal && !meal.deleted ? targetOf(meal.id) : null;
    },
    resume: async (last) => {
      const id = mealOf(last);
      const draft = id ? await readMealDraft(db, id) : null;
      if (!draft) return null;
      const meal = await db.meals.get(draft.mealId);
      return (meal ? !meal.deleted : draft.isNew) ? targetOf(draft.mealId) : null;
    },
  });
  const shown = mealOf(side.shown);

  useLeaveDeleted('meals', shown, side.close);

  const keys = useMemo(
    () => new Set((meals ?? []).filter((m) => marked.has(m.id)).map((m) => m.id)),
    [meals, marked],
  );
  const acting = pickedOf(keys, shown);
  const chosen = (meals ?? []).filter((m) => acting.has(m.id));
  const items = chosen.reduce((n, m) => n + m.items.length, 0);
  const allPinned = chosen.every((m) => pinIndex?.isPinned({ kind: 'meal', ref: m.id }));
  const clear = () => setMarked(new Set());

  /** Deleting what the editor shows asks first about what is unsaved there. */
  const remove = async (ids: ReadonlySet<string>) => {
    const list = (meals ?? []).filter((m) => ids.has(m.id));
    const open = !!shown && ids.has(shown);
    if (open && !(await side.settle())) return;
    if (!(await attempt(() => deleteMeals(db, list)))) return;
    clear();
    if (open) await side.close();
  };
  const create = async () => {
    // Asked first: a new meal is only its draft until it is saved.
    if (!(await side.leave())) return;
    await side.show(targetOf(await startNewMeal(db)));
  };
  const paste = useListPaste('meals', side.show);
  const pasteNow = async () => {
    const take = await readListPaste(db, 'meals', side.show);
    if (take && (await side.leave())) await take();
  };
  const copy = (ids: ReadonlySet<string>) =>
    void attempt(() =>
      copyMeals(
        db,
        (meals ?? []).filter((m) => ids.has(m.id)),
      ),
    );
  /** The marked rows, else the one with the focus. */
  const meant = (row: string | null) => (keys.size ? keys : row ? new Set([row]) : null);
  const listKeys = {
    copy: (row: string | null) => {
      const ids = meant(row);
      if (ids) copy(ids);
      return !!ids;
    },
    paste: () => {
      // Right after Ctrl C the page does not know yet what was copied.
      if (!paste && !isCopying()) return false;
      void attempt(pasteNow);
      return true;
    },
    // Never the meal beside the list alone: it is always there, and nobody marked it.
    remove: (row: string | null) => {
      const ids = meant(row);
      if (ids) void remove(ids);
      return !!ids;
    },
  };

  if (!meals || !logged) return null;
  return (
    <DesktopPage
      title="Meals"
      controls={
        <RangeSwitch label="Werte für" options={BASES} value={basis} onChange={setBasis} className="w-72" />
      }
      panelStays
      panel={side.panel}
    >
      <ListTile
        label="Meals"
        one="Meal"
        total={all.length}
        rows={rows}
        rowKey={keyOf}
        rowName={nameOf}
        pinned={isPinned}
        columns={columns}
        usage={useOf}
        today={today}
        nutrient={valueOf}
        search={{ label: 'Meals suchen', placeholder: 'Meal oder Zutat', value: query, onChange: setQuery }}
        chips={
          <ChoiceChips label="Mahlzeit" options={logged.slots} value={slot} onChange={setSlot} allowNone />
        }
        filters={slot === null ? 0 : 1}
        onReset={() => setSlot(null)}
        add={{ label: 'Neues Meal', onAdd: () => void create() }}
        menu={[paste && { kind: 'paste', label: paste.label, onSelect: pasteNow }]}
        selection={{ keys, onChange: setMarked }}
        keys={listKeys}
        actions={[
          { kind: 'copy', label: 'Auswahl kopieren', onSelect: () => copy(acting) },
          {
            kind: 'save',
            label: 'Auswahl als Meal speichern',
            disabled: chosen.length < 2 || items > MAX_ITEMS,
            note:
              chosen.length < 2 ? 'ab 2' : items > MAX_ITEMS ? `höchstens ${MAX_ITEMS} Zutaten` : undefined,
            onSelect: () => setNaming(true),
          },
          {
            kind: 'arrange',
            icon: allPinned ? IconUnpin : IconPinned,
            label: allPinned ? 'Auswahl nicht mehr anpinnen' : 'Auswahl anpinnen',
            onSelect: async () => {
              await attempt(() => pinMeals(db, chosen, !allPinned));
              clear();
            },
          },
          { kind: 'destructive', label: 'Ausgewählte löschen', onSelect: () => void remove(acting) },
        ]}
        actionGroup={{
          overline: 'Wochenplan',
          title: 'Planen für',
          items: Array.from({ length: 7 }, (_, i) => addDays(today, i)).map((date) => ({
            kind: 'arrange',
            icon: IconPlan,
            label: fmtWeekdayDot(date),
            onSelect: async () => {
              const { standard, uses } = logged;
              const list = chosen.map((m) => ({ id: m.id, name: m.name, usual: uses.get(m.id)?.names[0] }));
              if (await attempt(() => planMeals({ db, today, standard }, list, date))) clear();
            },
          })),
        }}
        onOpen={(r) => void side.show(targetOf(r.meal.id))}
        selected={shown}
        swipe={({ meal }) => ({
          ...swipe.meal(meal),
          copyLabel: `„${meal.name}“ kopieren`,
          deleteLabel: `„${meal.name}“ löschen`,
          onDelete: () => void remove(new Set([meal.id])),
        })}
        empty="Noch keine Meals"
      />
      {side.layer}
      <NameDialog
        open={naming}
        onOpenChange={setNaming}
        title="Meal speichern"
        confirmLabel="Meal speichern"
        defaultName={chosen
          .slice(0, 2)
          .map((m) => m.name)
          .join(' und ')}
        maxLength={120}
        onConfirm={async (name) => {
          await joinMeals(db, name, chosen);
          clear();
        }}
      />
    </DesktopPage>
  );
}
