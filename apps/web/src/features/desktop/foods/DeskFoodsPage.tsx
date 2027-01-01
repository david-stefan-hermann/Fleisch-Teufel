import { N, type Food } from '@ft/shared';
import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useDb } from '@/app/session';
import { DesktopPage } from '@/components/desktop/DesktopPage';
import { numberColumn, type ListColumn } from '@/components/desktop/listColumns';
import { ListTile } from '@/components/desktop/ListTile';
import { pickedOf } from '@/components/desktop/pick';
import { IconCompare, IconEdit, IconPinned, IconUnpin } from '@/components/icons';
import { NameDialog } from '@/components/NameDialog';
import { RangeSwitch } from '@/components/RangeSwitch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { isCopying } from '@/db/clipboard';
import { foodDrafts } from '@/db/foodDraft';
import { foodPin } from '@/db/pins';
import { deleteRecord } from '@/db/write';
import { readListPaste, useListPaste } from '@/features/more/useListPaste';
import { ownBarcodes, rememberFood, rowFoodAmount } from '@/foods/foodService';
import { useToday } from '@/hooks/data';
import { usePinIndex } from '@/hooks/usePins';
import { useRowSwipe } from '@/hooks/useRowSwipe';
import { useStored } from '@/lib/deskStore';
import { fmt0, fmt1, fmt2, NO_VALUE } from '@/lib/format';
import { notify } from '@/lib/notify';
import { attempt } from '../diary/actions';
import { useShell, type PhoneTarget } from '../frame/shellContext';
import { BASES } from '../meals/rows';
import { useLeaveDeleted } from '../shared/useLeaveDeleted';
import { useSideEditor } from '../shared/useSideEditor';
import { copyFoods, deleteFoods, itemOf, pinFoods } from './actions';
import { FoodCompare } from './FoodCompare';
import { MAX_ITEMS, type PickUndo } from './pick';
import {
  ALL,
  basisGrams,
  foodOf,
  groupWord,
  inGroup,
  OWN,
  targetOf,
  valueOf,
  type Basis,
  type FoodRow,
} from './rows';
import { useFoodRows } from './useFoodRows';
import { offerPick, usePickPanel } from './usePickPanel';

/** Two to this many foods are compared. */
const MAX_COMPARED = 4;

const keyOf = (r: FoodRow) => r.food.id;
const nameOf = (r: FoodRow) => r.food.name;
const useOf = (r: FoodRow) => r;
const brandOf = (r: FoodRow) => r.food.brand;
const NEW_FOOD: PhoneTarget = { to: '/custom-food/$id', params: { id: 'new' } };

function columnsFor(basis: Basis): ListColumn<FoodRow>[] {
  const of = (code: string) => (r: FoodRow) => valueOf(r, code, basis);
  const amount: ListColumn<FoodRow> = {
    key: 'amount',
    label: 'Menge',
    align: 'right',
    rem: 5,
    sort: (r) => basisGrams(r, basis),
    cell: (r) => {
      const g = basisGrams(r, basis);
      return g === null ? NO_VALUE : `${fmt0(g)} ${r.food.unit}`;
    },
  };
  return [
    {
      key: 'group',
      label: 'Gruppe',
      rem: 10.5,
      rank: 6,
      sort: (r) => groupWord(r.food),
      cell: (r) => <span className="text-muted-foreground">{groupWord(r.food)}</span>,
    },
    ...(basis === '100' ? [] : [amount]),
    // For 100 kcal all are equal there: by name then.
    numberColumn('kcal', 'Kalorien', 'kcal', 6.5, of(N.kcal), {
      even: basis === 'kcal' ? nameOf : undefined,
    }),
    numberColumn('protein', 'Protein', 'g', 6, of(N.protein), { format: fmt1 }),
    numberColumn('carbs', 'KH', 'g', 4.5, of(N.carbs), { rank: 1, format: fmt1 }),
    numberColumn('fat', 'Fett', 'g', 5, of(N.fat), { rank: 1, format: fmt1 }),
    numberColumn('sugar', 'Zucker', 'g', 5, of(N.sugar), { rank: 3, format: fmt1 }),
    numberColumn('fiber', 'Ballast.', 'g', 5.5, of(N.fiber), { rank: 4, format: fmt1 }),
    numberColumn('salt', 'Salz', 'g', 5, of(N.salt), { rank: 5, format: fmt2 }),
  ];
}

/**
 * Foods on a computer: every food as a table (own ones, the database, products the device knows and those the search
 * finds), and at the right the chosen one: an own food in its editor, any other to look at. From two marked foods on the
 * meal editor stands there with them as ingredients. Nothing is logged here.
 */
export function DeskFoodsPage() {
  const db = useDb();
  const today = useToday();
  const { openPhone } = useShell();
  const [basis, setBasis] = useStored<Basis>('foods.basis', '100');
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState(ALL);
  const [naming, setNaming] = useState(false);
  const [comparing, setComparing] = useState(false);
  const { all, rows: found, matches, byId, groups, usage, portions } = useFoodRows(query);
  const picking = usePickPanel();
  const { pick, marked, editing, clear } = picking;
  const pinIndex = usePinIndex();
  const swipe = useRowSwipe(pinIndex);

  const rows = useMemo(() => (found ?? []).filter((r) => inGroup(r.food, group)), [found, group]);
  const columns = useMemo(() => columnsFor(basis), [basis]);
  /** The filters of the card compare with what the columns show, as on the meals. */
  const nutrientOf = useCallback((r: FoodRow, code: string) => valueOf(r, code, basis), [basis]);
  const isPinned = useCallback((r: FoodRow) => !!pinIndex?.isPinned(foodPin(r.food)), [pinIndex]);
  const rowsById = useMemo(
    () => (matches ? new Map([...byId, ...matches.map((r) => [keyOf(r), r] as const)]) : byId),
    [byId, matches],
  );

  /** The food the panel shows once nothing is open: the one it showed, else the one at the top. */
  const side = useSideEditor({
    path: '/custom-foods',
    title: 'Lebensmittel',
    ready: all !== null && pinIndex !== undefined,
    fallback: async (last) => {
      const before = foodOf(last);
      const own = before ? await db.customFoods.get(before) : undefined;
      if (own && !own.deleted) return { to: '/custom-food/$id', params: { id: own.id } };
      const kept = before ? rowsById.get(before) : undefined;
      if (kept && kept.food.source !== 'custom') return targetOf(kept.food);
      const rank = (r: FoodRow) => Number(isPinned(r));
      let top: FoodRow | undefined;
      for (const r of all ?? [])
        if (!top || rank(r) - rank(top) > 0 || (rank(r) === rank(top) && r.count > top.count)) top = r;
      return top ? targetOf(top.food) : null;
    },
    resume: async (last) => {
      const id = foodOf(last);
      const draft = id ? await foodDrafts.read(db, id) : null;
      if (!draft) return null;
      const own = await db.customFoods.get(draft.foodId);
      return (own ? !own.deleted : draft.isNew)
        ? { to: '/custom-food/$id', params: { id: draft.foodId } }
        : null;
    },
  });
  const shown = foodOf(side.shown);

  useLeaveDeleted('customFoods', shown, side.close);
  // A product just corrected ("Werte korrigieren") stands as the own food from here on.
  const corrected = useLiveQuery(async () => {
    if (!shown?.startsWith('off:')) return null;
    const code = shown.slice(4);
    const own = await db.customFoods.filter((f) => !f.deleted && ownBarcodes([f]).has(code)).first();
    return own?.id ?? null;
  }, [db, shown]);
  const { show } = side;
  useEffect(() => {
    if (corrected) void show({ to: '/custom-food/$id', params: { id: corrected } });
  }, [corrected, show]);

  const foodsOf = (ids: ReadonlySet<string>) => [...ids].flatMap((id) => rowsById.get(id)?.food ?? []);
  const acting = pickedOf(marked, editing ? null : shown);
  const chosen = foodsOf(acting);
  const allPinned = chosen.every((f) => pinIndex?.isPinned(foodPin(f)));
  const amounts = { usage, portions };

  const items = (ids: readonly string[]) =>
    Promise.all(foodsOf(new Set(ids)).map((f) => itemOf(db, f, amounts)));
  const mark = (keys: ReadonlySet<string>) => {
    if (keys.size === 0) return void clear();
    // A product the server found stays in the list once it is marked, also without the search text.
    for (const food of foodsOf(keys))
      if (food.source === 'off' && !byId.has(food.id)) void rememberFood(db, food);
    void attempt(() => pick.mark(keys, items));
  };
  const copy = (ids: ReadonlySet<string>) => void attempt(() => copyFoods(db, foodsOf(ids), amounts));

  /** Own foods only; deleting what the panel shows asks first about what is unsaved there. */
  const remove = async (ids: ReadonlySet<string>) => {
    const foods = foodsOf(ids);
    if (!foods.length || foods.some((f) => f.source !== 'custom')) return;
    const open = !!shown && ids.has(shown);
    if (open && !(await side.settle())) return;
    // The marks and the meal made of them come back with the foods.
    let remark: PickUndo | null = null;
    if (!(await attempt(() => deleteFoods(db, foods, () => remark?.().then(offerPick))))) return;
    remark = await pick.without(ids);
    if (open) await side.close();
  };
  // Beside the meal editor a new food opens in a window of its own.
  const open = async (target: PhoneTarget) => {
    if (picking.beside) openPhone(target);
    else await side.show(target);
  };
  const paste = useListPaste('foods', open);
  const pasteNow = async () => {
    const take = await readListPaste(db, 'foods', open);
    if (take && (picking.beside || (await side.leave()))) await take();
  };
  const create = async () => {
    if (picking.beside || (await side.leave())) await open(NEW_FOOD);
  };

  /** The marked rows, else the one with the focus. */
  const meant = (row: string | null) => (marked.size ? marked : row ? new Set([row]) : null);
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
    // Never the food beside the list alone: it is always there, and nobody marked it.
    remove: (row: string | null) => {
      const ids = meant(row);
      if (ids) void remove(ids);
      return !!ids;
    },
  };

  if (!all || !found) return null;
  return (
    <DesktopPage
      title="Lebensmittel"
      controls={
        <RangeSwitch label="Werte für" options={BASES} value={basis} onChange={setBasis} className="w-72" />
      }
      panelStays
      panel={
        <>
          {/* Stays in place while the meal editor shows: what is typed there is kept. */}
          <div className={picking.beside ? 'hidden' : 'contents'}>{side.panel}</div>
          {picking.panel}
        </>
      }
    >
      <ListTile
        label="Lebensmittel"
        total={all.length}
        rows={rows}
        rowKey={keyOf}
        rowName={nameOf}
        rowDetail={brandOf}
        pinned={isPinned}
        columns={columns}
        usage={useOf}
        today={today}
        nutrient={nutrientOf}
        search={{
          label: 'Lebensmittel suchen',
          placeholder: 'Name oder Marke',
          value: query,
          onChange: setQuery,
        }}
        group={
          <Select value={group} onValueChange={setGroup}>
            <SelectTrigger aria-label="Gruppe" className="w-60">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={OWN}>Eigene</SelectItem>
              <SelectItem value={ALL}>Alle Gruppen</SelectItem>
              {groups.map((g) => (
                <SelectItem key={g} value={g}>
                  {g}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        }
        resetKey={group}
        maxAll={MAX_ITEMS}
        add={{ label: 'Eigenes Lebensmittel anlegen', onAdd: () => void create() }}
        menu={[paste && { kind: 'paste', label: paste.label, onSelect: pasteNow }]}
        selection={{ keys: marked, onChange: mark }}
        keys={listKeys}
        actions={[
          { kind: 'copy', label: 'Auswahl kopieren', onSelect: () => copy(acting) },
          {
            kind: 'save',
            label: 'Auswahl als Meal speichern',
            disabled: !editing || chosen.length < 2,
            note:
              chosen.length < 2 ? 'ab 2' : chosen.length > MAX_ITEMS ? `höchstens ${MAX_ITEMS}` : undefined,
            onSelect: () => setNaming(true),
          },
          picking.open && { kind: 'edit', icon: IconEdit, label: 'Meal bearbeiten', onSelect: picking.open },
          {
            kind: 'view',
            icon: IconCompare,
            label: 'Auswahl vergleichen',
            disabled: chosen.length < 2 || chosen.length > MAX_COMPARED,
            note:
              chosen.length < 2
                ? 'ab 2'
                : chosen.length > MAX_COMPARED
                  ? `höchstens ${MAX_COMPARED}`
                  : undefined,
            onSelect: () => setComparing(true),
          },
          {
            kind: 'arrange',
            icon: allPinned ? IconUnpin : IconPinned,
            label: allPinned ? 'Auswahl nicht mehr anpinnen' : 'Auswahl anpinnen',
            onSelect: async () => {
              await attempt(() => pinFoods(db, chosen, !allPinned));
              if (marked.size) await clear();
            },
          },
          chosen.length > 0 &&
            chosen.every((f) => f.source === 'custom') && {
              kind: 'destructive',
              label: 'Ausgewählte löschen',
              onSelect: () => void remove(acting),
            },
        ]}
        onOpen={(r) =>
          void (async () => {
            // Only the editor without an ingredient still stands there.
            if (editing && marked.size === 0) await clear();
            if (r.food.source === 'off') await rememberFood(db, r.food);
            await side.show(targetOf(r.food));
          })()
        }
        selected={picking.beside ? null : shown}
        swipe={({ food }: { food: Food }) => ({
          ...swipe.food(food, rowFoodAmount(food, usage, portions.get(food.id))),
          copyLabel: `„${food.name}“ kopieren`,
          ...(food.source === 'custom' && {
            deleteLabel: `„${food.name}“ löschen`,
            onDelete: () => void remove(new Set([food.id])),
          }),
        })}
        empty="Noch keine Lebensmittel"
      />
      {side.layer}
      {picking.layer}
      <FoodCompare
        rows={[...acting].flatMap((id) => rowsById.get(id) ?? []).slice(0, MAX_COMPARED)}
        basis={basis}
        onBasis={setBasis}
        open={comparing && chosen.length > 1}
        onOpenChange={setComparing}
      />
      <NameDialog
        open={naming}
        onOpenChange={setNaming}
        title="Meal speichern"
        confirmLabel="Meal speichern"
        defaultName={
          picking.name ||
          chosen
            .slice(0, 2)
            .map((f) => f.name.split(/[ ,(]/)[0])
            .join(' und ')
        }
        maxLength={120}
        onConfirm={async (name) => {
          const id = await pick.save(name);
          if (id) notify.undo(`„${name.trim()}“ gespeichert`, () => void deleteRecord(db, 'meals', id));
        }}
      />
    </DesktopPage>
  );
}
