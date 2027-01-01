import {
  addDays,
  get,
  N,
  planMealName,
  samePlanMeal,
  startOfWeek,
  sumNutrients,
  type ISODate,
} from '@ft/shared';
import { useNavigate } from '@tanstack/react-router';
import { useCallback, useMemo, useState, type PointerEvent } from 'react';
import { useDb } from '@/app/session';
import { WeekNav } from '@/components/desktop/DayNav';
import { DesktopPage } from '@/components/desktop/DesktopPage';
import { useEscape } from '@/components/desktop/escape';
import { usePeriod } from '@/components/desktop/period';
import { pickedOf, usePick } from '@/components/desktop/pick';
import { SelectionMenu } from '@/components/desktop/SelectionMenu';
import { ofAvg } from '@/components/desktop/words';
import { IconShopping } from '@/components/icons';
import { NameDialog } from '@/components/NameDialog';
import { Section, SectionBody } from '@/components/Page';
import { Stat, StatGrid } from '@/components/StatGrid';
import { Button } from '@/components/ui/button';
import { isCopying, planClipboard } from '@/db/clipboard';
import { removeOwnMealName, addOwnMealName } from '@/db/diaryMeals';
import { isPlanDish, isPlanOpen, planMealOfDay, type PlannedEntry, type PlanPlace } from '@/db/plan';
import { DeskGate, useDesk } from '@/features/desktop/data/deskData';
import { useClipboard, useToday } from '@/hooks/data';
import { usePlanWeek, type PlanWeek } from '@/hooks/plan';
import { useSubmitting } from '@/hooks/useSubmitting';
import { fmt0, NO_VALUE } from '@/lib/format';
import { mealNameChoices } from '@/lib/meals';
import { notify } from '@/lib/notify';
import type { FoundDish } from '@/features/foods/foodPick';
import { attempt } from '../diary/actions';
import { entryTarget } from '../diary/entryTarget';
import { useShell } from '../frame/shellContext';
import { entryName } from '../shared/entryName';
import { PlanShoppingDialog } from '../shopping/PlanShoppingDialog';
import {
  clearDays,
  copyChosen,
  copyDays,
  copyFound,
  copyTo,
  copyWeekOn,
  itemsOf,
  logDay,
  logOne,
  movePlan,
  pastePlan,
  planFound,
  planNote,
  removeChosen,
  renameNote,
  saveChosen,
  setGrams,
  stepPortions,
  type PlanBasis,
} from './actions';
import type { CardHandlers } from './cards';
import { dragPlan, type Lifted } from './dragPlan';
import { FoodSearch } from './FoodSearch';
import { PlanAskDialog } from './PlanAskDialog';
import { PlanGrid } from './PlanGrid';
import { cardOf, focusCell, focusDay, useCardFocus } from './useCardFocus';
import { usePlanKeys } from './usePlanKeys';
import { useWeek } from './useWeek';
import {
  amountOf,
  buildWeek,
  cellOf,
  chosenOf,
  daysFrom,
  dishKey,
  energyOf,
  entriesOf,
  placeOfCell,
  planKey,
  usualMeals,
} from './week';

const NONE: ReadonlySet<string> = new Set();
/** How far back "usually" looks. */
const USUAL_DAYS = 90;

/** The week plan: on the left the app's food search, on the right seven days to put things in. Past days show what was eaten. */
export function WeekPlanPage() {
  return (
    <DeskGate>
      <Loaded />
    </DeskGate>
  );
}

function Loaded() {
  const { first } = usePeriod();
  const today = useToday();
  const nav = useWeek(first, today);
  const week = usePlanWeek(nav.monday);
  const [shopping, setShopping] = useState(false);
  return (
    <DesktopPage
      title="Wochenplan"
      controls={
        <WeekNav
          day={nav.monday}
          min={nav.min}
          max={nav.max}
          today={today}
          onChange={nav.go}
          onStep={nav.step}
        />
      }
      actions={
        <Button variant="outline" onClick={() => setShopping(true)}>
          <IconShopping aria-hidden />
          <span className="max-[1180px]:sr-only">Auf die Einkaufsliste</span>
        </Button>
      }
    >
      {week && <Week week={week} go={nav.go} today={today} />}
      <PlanShoppingDialog days={daysFrom(nav.monday)} open={shopping} onOpenChange={setShopping} />
    </DesktopPage>
  );
}

function Week({ week, go, today }: { week: PlanWeek; go: (date: ISODate) => void; today: ISODate }) {
  const db = useDb();
  const desk = useDesk();
  const { openPhone } = useShell();
  const navigate = useNavigate();
  const { run } = useSubmitting();
  const clip = planClipboard(useClipboard());
  const { monday } = week;
  const sunday = addDays(monday, 6);

  const { standard, own } = useMemo(() => {
    const { own: names } = mealNameChoices(desk.settings);
    return { standard: desk.settings.mealNames, own: names };
  }, [desk.settings]);
  const basis: PlanBasis = { db, today, standard };
  const { rows, days } = useMemo(
    () => buildWeek(week, { standard, own, today, nameOf: (e) => entryName(desk, e) }),
    [week, standard, own, today, desk],
  );
  const usual = useMemo(() => {
    let asked: ReturnType<typeof usualMeals> | null = null;
    return (dish: Parameters<ReturnType<typeof usualMeals>>[0]) => {
      asked ??= usualMeals(
        Array.from({ length: USUAL_DAYS }, (_, i) => ({
          meals: desk
            .mealsOf(addDays(desk.today, -i))
            .map((m) => ({ meal: planMealOfDay(m, standard), entries: m.entries })),
        })),
        standard,
      );
      return asked(dish);
    };
  }, [desk, standard]);

  // ------------------------------------------------ the selection

  const [marks, setMarks] = useState<{ monday: ISODate; keys: ReadonlySet<string> }>({ monday, keys: NONE });
  const [single, setSingle] = useState<{ monday: ISODate; key: string } | null>(null);
  const shownKeys = useMemo(
    () =>
      new Set(
        rows.flatMap((r) =>
          r.cells.flatMap((c) => [
            ...c.eaten.map((g) => g.key),
            ...[...c.open, ...c.missed].map((p) => planKey(p.entry.id)),
          ]),
        ),
      ),
    [rows],
  );
  // What is gone, by whomever, is no longer marked.
  const keys = useMemo(
    () => (marks.monday === monday ? new Set([...marks.keys].filter((k) => shownKeys.has(k))) : NONE),
    [marks, monday, shownKeys],
  );
  const one = single?.monday === monday && keys.size === 0 && shownKeys.has(single.key) ? single.key : null;
  /** What was chosen in the search: a click in the week puts it there. */
  const [found, setFound] = useState<FoundDish | null>(null);
  const mark = (next: ReadonlySet<string>) => {
    setMarks({ monday, keys: next });
    if (next.size > 0) setFound(null);
  };
  const pick = usePick({ selected: keys, onChange: mark, chosen: one });
  useEscape(found !== null, () => setFound(null));
  useEscape(one !== null, () => setSingle(null));
  const forget = () => {
    setMarks({ monday, keys: NONE });
    setSingle(null);
  };

  const acting = pickedOf(keys, one);
  const isPast = (date: ISODate) => date < today;
  const readKeys = (list: Iterable<string>) => {
    const chosen = chosenOf(list);
    return { chosen, ...entriesOf(week, chosen) };
  };
  const nameOf = (key: string) => {
    const { planned, eaten } = readKeys([key]);
    if (planned[0]) return planned[0].name;
    return (
      rows.flatMap((r) => r.cells.flatMap((c) => c.eaten)).find((g) => g.key === key)?.name ??
      eaten.map((e) => e.name).join(', ')
    );
  };
  const nameOfAll = (list: ReadonlySet<string>) =>
    list.size === 1 ? nameOf([...list][0]!) : `${fmt0(list.size)} Einträge`;
  /** Of these keys those of days that can be changed. */
  const changeable = (list: Iterable<string>) =>
    new Set(
      [...list].filter((k) => {
        const { planned, eaten } = readKeys([k]);
        return [...planned.map((p) => p.entry.date), ...eaten.map((e) => e.date)].every((d) => !isPast(d));
      }),
    );
  const now = readKeys(acting);

  // ------------------------------------------------ the focus after a key moved or removed its card

  const focus = useCardFocus();

  // ------------------------------------------------ what one does

  const put = (dish: FoundDish, place: PlanPlace) => attempt(() => planFound(basis, dish, place));
  const paste = (date: ISODate, meal: PlanPlace | null) => {
    void attempt(() => pastePlan(basis, date, meal, usual));
  };
  const copy = (list: ReadonlySet<string>) =>
    void run(() => copyChosen(basis, chosenOf(list), nameOfAll(list)));
  const remove = (list: ReadonlySet<string>) => {
    const going = changeable(list);
    if (going.size === 0) return;
    for (const key of going) focus.after(key);
    void run(async () => {
      await removeChosen(basis, chosenOf(going), nameOfAll(going), going.size);
      forget();
    });
  };
  /** Moves or copies one or all marked ones from the card `p` on; the week follows, and the focus. */
  const moveFrom = (p: PlannedEntry, to: PlanPlace, asCopy: boolean) =>
    void run(async () => {
      const key = planKey(p.entry.id);
      const all = keys.has(key) && !asCopy ? readKeys(changeable(keys)).planned : [p];
      const focused = cardOf(key) === document.activeElement;
      const ids = await movePlan(basis, { planned: all, grabbed: p, to, copy: asCopy });
      if (!ids) return;
      const next = ids[all.indexOf(p)] ?? ids[0]!;
      if (focused) focus.card(planKey(next));
      if (startOfWeek(to.date) !== monday) go(to.date);
    });

  const [editing, setEditing] = useState<string | null>(null);
  const [asking, setAsking] = useState<PlanPlace | null>(null);
  const [saving, setSaving] = useState(false);

  const press = (e: PointerEvent<HTMLButtonElement>, key: string) => {
    pick.press(e, key);
    const own = readKeys([key]);
    const [p] = own.planned;
    const copies = !p || !isPlanOpen(p, today);
    const from = p?.entry.date ?? own.eaten[0]?.date;
    if (!from) return;
    // A marked card takes all marked ones along; what is moved only those that can be.
    const all = keys.has(key) ? (copies ? keys : changeable(keys)) : new Set([key]);
    const going = readKeys(all);
    const planned = copies ? going.planned : going.planned.filter((x) => isPlanOpen(x, today));
    const eaten = copies ? going.eaten : [];
    const goingKeys = copies ? [...all] : planned.map((x) => planKey(x.entry.id));
    const lifted: Lifted = {
      name: nameOf(key),
      amount: p && isPlanDish(p) ? amountOf(p) : null,
      count: goingKeys.length,
      from,
      keys: goingKeys,
      copies,
      parts: [
        ...planned.map((x) => ({ date: x.entry.date, ...energyOf(x.nutrients) })),
        ...eaten.map((x) => ({ date: x.date, ...energyOf(x.nutrients) })),
      ],
    };
    dragPlan(e, e.currentTarget, {
      lifted,
      today,
      standard,
      onDrop: ({ place, before }, asCopy) =>
        void attempt(async () => {
          if (copies) await copyTo(basis, chosenOf(all), chosenOf([key]), nameOf(key), place);
          else await movePlan(basis, { planned, grabbed: p, to: place, before, copy: asCopy });
          if (keys.size > 0) forget();
        }),
    });
  };
  const on: CardHandlers = {
    press,
    click: (e, key) => {
      if (pick.click(e, key)) return true;
      pick.from(key);
      setSingle({ monday, key });
      return false;
    },
    toggle: pick.toggle,
    copy: (key) => copy(new Set([key])),
    shift: (p, by, step) => {
      const at = rows.findIndex((r) => samePlanMeal(r.meal, p.entry, standard));
      const meal = rows[at + step]?.meal;
      if (meal) moveFrom(p, { date: addDays(p.entry.date, by), ...meal }, false);
    },
    copyNext: (p) => {
      const { slot, mealName, date } = p.entry;
      moveFrom(p, { date: addDays(date, 1), slot, mealName }, true);
    },
    portions: (p, by) => void attempt(() => stepPortions(basis, p, by)),
    grams: (p, grams) => void attempt(() => setGrams(basis, p, grams)),
    note: (p, text) => void attempt(() => renameNote(basis, p, text)),
    log: (p) => {
      focus.after(planKey(p.entry.id));
      void run(() => logOne(basis, p));
    },
    remove: (key) => remove(new Set([key])),
    edit: (id, byKey) => {
      setEditing(id);
      if (id === null && byKey && editing) focus.card(planKey(editing));
    },
    openMeal: (mealId) => openPhone({ to: '/meals/$mealId', params: { mealId } }),
    openEaten: (e, whole) => openPhone(entryTarget(e, whole)),
    openDiary: ({ date }) =>
      void navigate({ to: '/', search: date === today ? {} : { date }, state: { tab: true } }),
  };

  usePlanKeys({
    copy: (card) => {
      const list = card !== null && !keys.has(card) && keys.size === 0 ? new Set([card]) : acting;
      if (list.size > 0) copy(list);
      return list.size > 0;
    },
    paste: (at) => {
      if (!clip && !isCopying()) return false;
      if (at?.cell) {
        const place = placeOfCell(at.cell);
        paste(place.date, place);
      } else if (at?.day) paste(at.day, null);
      else notify('Zum Einfügen auf einen Tag zeigen');
      return true;
    },
    remove: (card) => {
      const list = card !== null && keys.size === 0 ? new Set([card]) : acting;
      if (changeable(list).size === 0) return false;
      remove(list);
      return true;
    },
    all: () => {
      // What is still planned; in a week without any, what was.
      const open = [...shownKeys].filter((k) => k.startsWith('plan ') && changeable([k]).size > 0);
      const list = open.length > 0 ? open : [...shownKeys];
      if (list.length > 0) mark(new Set(list));
      return list.length > 0;
    },
  });

  const choose = useCallback(
    (dish: FoundDish) => {
      const byKey = !!document.activeElement?.matches(':focus-visible');
      setFound((was) => (was?.key === dish.key ? null : dish));
      setMarks({ monday, keys: NONE });
      setSingle(null);
      if (!byKey) return;
      const day = today < monday ? monday : today;
      focusDay(day);
    },
    [monday, today],
  );
  /** How often a row of the search is planned or eaten this week. */
  const times = useMemo(() => {
    const n = new Map<string, number>();
    for (const p of week.plan) {
      const key = dishKey({
        mealId: p.entry.items ? null : p.entry.mealId,
        items: p.entry.items ? p.items : null,
      });
      if (key) n.set(key, (n.get(key) ?? 0) + 1);
    }
    return (key: string) => n.get(key) ?? 0;
  }, [week]);

  // ------------------------------------------------ the figures of the week

  const filled = days.filter((d) => d.eaten.kcal + d.planned.kcal > 0);
  const mean = (f: (d: (typeof days)[number]) => number) =>
    filled.length > 0 ? fmt0(filled.reduce((s, d) => s + f(d), 0) / filled.length) : NO_VALUE;
  const open = week.plan.filter((p) => isPlanOpen(p, today));
  const met = week.plan.filter((p) => p.entry.date < today && isPlanDish(p));
  const dishes = new Set(open.filter(isPlanDish).map((p) => p.name)).size;
  const nothing = days.every((d) => d.empty);
  const items = itemsOf(now.planned, now.eaten);
  const past = sunday < today;

  return (
    <div className="grid grid-cols-[16rem_minmax(0,1fr)] items-start gap-(--page-gap) xl:grid-cols-[21rem_minmax(0,1fr)] 2xl:grid-cols-[25rem_minmax(0,1fr)]">
      <Section
        aria-label="Meals und Lebensmittel"
        className="sticky top-[calc(var(--topbar-h)+var(--page-gap))] mb-0 flex h-(--page-fill) flex-col"
      >
        <FoodSearch
          className="flex-1"
          chosen={found?.key}
          times={times}
          onPick={choose}
          onCopy={(dish) =>
            void run(() => copyFound(basis, dish, usual({ ...dish, items: dish.items, portions: 1 })))
          }
          onPress={(e, dish) => {
            const grip = (e.target as Element).closest('[data-dish]');
            if (!grip) return;
            const sum = sumNutrients(dish.items.map((i) => i.nutrients));
            dragPlan(e, grip, {
              lifted: {
                name: dish.name,
                count: 1,
                from: null,
                keys: [],
                copies: true,
                parts: [{ date: today, kcal: get(sum, N.kcal), protein: get(sum, N.protein) }],
              },
              today,
              standard,
              onDrop: ({ place }) => {
                setFound(null);
                void put(dish, place);
              },
            });
          }}
        />
      </Section>
      <Section
        title="Woche"
        aria-label="Woche"
        className="mb-0 min-w-0 overflow-clip"
        action={
          <SelectionMenu
            count={keys.size}
            single={one !== null}
            onClear={() => mark(NONE)}
            items={[
              { kind: 'copy', label: 'Auswahl kopieren', onSelect: () => copy(acting) },
              {
                kind: 'save',
                label: 'Auswahl als Meal speichern',
                disabled: items.length === 0,
                onSelect: () => setSaving(true),
              },
              {
                kind: 'destructive',
                label: 'Ausgewählte löschen',
                disabled: changeable(acting).size === 0,
                onSelect: () => remove(acting),
              },
            ]}
            tile={{
              label: 'Aktionen für die Woche',
              items: [
                clip &&
                  !past && {
                    kind: 'paste',
                    label: `„${clip.name}“ einfügen`,
                    onSelect: () => paste(monday < today ? today : monday, null),
                  },
                {
                  kind: 'copy',
                  label: 'Woche kopieren',
                  disabled: nothing,
                  onSelect: () => run(() => copyDays(basis, monday, 7)),
                },
                {
                  kind: 'copy',
                  label: 'In die nächste Woche kopieren',
                  disabled: nothing || addDays(monday, 13) < today,
                  onSelect: () =>
                    run(async () => {
                      if (await copyWeekOn(basis, monday)) go(addDays(monday, 7));
                    }),
                },
                open.length > 0 && {
                  kind: 'destructive',
                  label: 'Woche leeren',
                  onSelect: () => run(() => clearDays(basis, monday, sunday)),
                },
              ],
            }}
          />
        }
      >
        <SectionBody className="border-b border-border/70 py-3">
          <StatGrid columns={4} className="text-left">
            <Stat
              align="start"
              label={ofAvg('Kalorien')}
              value={mean((d) => d.eaten.kcal + d.planned.kcal)}
              unit={filled.length > 0 ? 'kcal' : undefined}
              sub={
                filled.length > 0
                  ? `${ofAvg('Budget')}: ${mean((d) => desk.dayOf(d.date).budgetKcal)}`
                  : undefined
              }
            />
            <Stat
              align="start"
              label={ofAvg('Protein')}
              value={mean((d) => d.eaten.protein + d.planned.protein)}
              unit={filled.length > 0 ? 'g' : undefined}
              sub={
                filled.length > 0 ? `Ziel ${mean((d) => desk.dayOf(d.date).targets.proteinG)} g` : undefined
              }
            />
            <Stat
              align="start"
              label="Noch geplant"
              value={fmt0(open.length)}
              unit={open.length === 1 ? 'Mahlzeit' : 'Mahlzeiten'}
              sub={
                dishes > 0
                  ? dishes === 1
                    ? '1 Gericht'
                    : `${fmt0(dishes)} verschiedene Gerichte`
                  : undefined
              }
            />
            <Stat
              align="start"
              label="Wie geplant gegessen"
              value={met.length > 0 ? fmt0(met.filter((p) => p.logged).length) : NO_VALUE}
              unit={met.length > 0 ? `von ${fmt0(met.length)}` : undefined}
              sub={met.length > 0 ? 'vergangene Tage' : undefined}
            />
          </StatGrid>
        </SectionBody>
        <PlanGrid
          rows={rows}
          days={days}
          today={today}
          marked={keys}
          chosen={one}
          editing={editing}
          placing={found !== null}
          clip={clip?.name ?? null}
          on={on}
          onCell={(place) => (found ? void put(found, place) : setAsking(place))}
          onPaste={paste}
          onDay={{
            log: (date) => run(() => logDay(basis, date)),
            open: (date) => on.openDiary({ date, slot: 0, mealName: null }),
            copy: (date) => run(() => copyDays(basis, date, 1)),
            clear: (date) => run(() => clearDays(basis, date, date)),
          }}
          onName={async (name) => {
            const answer = await addOwnMealName(db, name);
            if (answer === 'known') return 'Diese Mahlzeit gibt es schon';
            if (answer === 'full') return 'Mehr eigene Mahlzeiten sind nicht möglich';
            notify.undo(`„${name}“ angelegt`, () => void removeOwnMealName(db, name));
            return undefined;
          }}
        />
      </Section>
      <PlanAskDialog
        at={asking}
        mealName={asking ? planMealName(asking, standard) : ''}
        times={times}
        clip={clip?.name ?? null}
        onClose={() => {
          const cell = asking && cellOf(asking);
          setAsking(null);
          // The window has no button of its own the focus could go back to.
          if (cell) focusCell(cell);
        }}
        onDish={(place, dish) => {
          setAsking(null);
          focusCell(cellOf(place));
          void put(dish, place);
        }}
        onNote={(place, text) => {
          setAsking(null);
          focusCell(cellOf(place));
          void attempt(() => planNote(basis, text, place));
        }}
        onPaste={(place) => {
          setAsking(null);
          focusCell(cellOf(place));
          paste(place.date, place);
        }}
      />
      <NameDialog
        open={saving}
        onOpenChange={setSaving}
        title="Meal speichern"
        confirmLabel="Meal speichern"
        defaultName={acting.size === 1 ? nameOfAll(acting) : ''}
        onConfirm={(name) => saveChosen(basis, name, items)}
      />
    </div>
  );
}
