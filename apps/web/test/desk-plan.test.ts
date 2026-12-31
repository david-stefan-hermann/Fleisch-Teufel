/** The page "Wochenplan" (`features/desktop/plan`): rows, sums, usual meals, the target of a drag. */
import type { FoodEntry, PlanEntry } from '@ft/shared';
import { afterEach, describe, expect, it } from 'vitest';
import type { DiaryDayMeal } from '@/db/diaryMeals';
import type { PlannedEntry } from '@/db/plan';
import { aimAt } from '@/features/desktop/plan/dragPlan';
import { shifted } from '@/features/desktop/plan/preview';
import {
  buildWeek,
  cellOf,
  chosenOf,
  daysFrom,
  dishKey,
  entriesOf,
  gramsOf,
  placeOfCell,
  portionText,
  usualMeals,
} from '@/features/desktop/plan/week';

const STANDARD = ['Frühstück', 'Mittagessen', 'Abendessen', 'Snacks'];
const MONDAY = '2026-12-14';
const TODAY = '2026-12-16';
const nutrients = (kcal: number, protein = 0) => ({ ENERCC: kcal, PROT625: protein });
const entry = (id: string, over: Partial<FoodEntry> = {}) =>
  ({
    id,
    name: id,
    foodId: id,
    groupId: null,
    mealId: null,
    nutrients: nutrients(100, 10),
    ...over,
  }) as FoodEntry;
const meal = (date: string, slot: number, name: string, entries: FoodEntry[]) =>
  ({ id: `${date}-${slot}`, date, slot, name, entries, virtual: false }) as unknown as DiaryDayMeal;
const planned = (
  id: string,
  date: string,
  over: Partial<PlannedEntry> = {},
  place: Partial<PlanEntry> = {},
) =>
  ({
    entry: { id, date, slot: 1, mealName: null, mealId: null, items: null, portions: 1, ...place },
    kind: 'meal',
    name: id,
    mealName: place.mealName ?? STANDARD[place.slot ?? 1]!,
    items: [{ name: id, foodId: id, grams: 100, nutrients: nutrients(200, 20) }],
    nutrients: nutrients(200, 20),
    mealDeleted: false,
    logged: false,
    ...over,
  }) as PlannedEntry;
const weekOf = (plan: PlannedEntry[], meals: DiaryDayMeal[] = []) => ({
  monday: MONDAY,
  plan,
  days: daysFrom(MONDAY).map((date) => ({ date, meals: meals.filter((m) => m.date === date) })),
});
const build = (week: ReturnType<typeof weekOf>, own: string[] = []) =>
  buildWeek(week, { standard: STANDARD, own, today: TODAY, nameOf: (e) => e.groupName || 'Meal' });

describe('the grid', () => {
  it('has the standard meals, the own ones and those only this week has', () => {
    const week = weekOf(
      [planned('a', TODAY, {}, { mealName: 'Pre-Workout', slot: 3 })],
      [
        meal(MONDAY, 1, 'Brunch', [entry('e')]),
        meal(MONDAY, 2, 'Leer', []),
        meal(MONDAY, 0, 'frühstück', [entry('f')]),
      ],
    );
    expect(build(week, ['Nachts', 'pre-workout']).rows.map((r) => r.name)).toEqual([
      ...STANDARD,
      'Nachts',
      'pre-workout',
      'Brunch',
    ]);
  });
  it('shows a card once where two standard meals have one name', () => {
    const names = ['Frühstück', 'Snacks', 'Abendessen', 'Snacks'];
    const week = weekOf(
      [
        planned('a', TODAY, { mealName: 'Snacks' }, { slot: 1 }),
        planned('b', TODAY, { mealName: 'Snacks' }, { slot: 3 }),
        planned('c', TODAY, { mealName: 'Snacks' }, { slot: 3, mealName: 'snacks' }),
      ],
      [meal(MONDAY, 3, 'Snacks', [entry('e')])],
    );
    const { rows } = buildWeek(week, { standard: names, own: [], today: TODAY, nameOf: () => 'Meal' });
    const ids = rows.map((r) => r.cells.flatMap((c) => c.open.map((p) => p.entry.id)));
    expect(ids).toEqual([[], ['a', 'c'], [], ['b']]);
    expect(rows.flatMap((r) => r.cells.flatMap((c) => c.eaten))).toHaveLength(1);
  });

  it('writes a small share of a meal with two places', () => {
    expect(portionText(0.125)).toBe('0,13 Portionen');
    expect(portionText(0.0625)).toBe('0,06 Portionen');
    expect(portionText(0.5)).toBe('0,5 Portionen');
    expect(portionText(1.5)).toBe('1,5 Portionen');
  });

  it('shows logged dishes only as what was eaten, and past ones as missed', () => {
    const week = weekOf(
      [
        planned('eaten', MONDAY, { logged: true }),
        planned('missed', MONDAY),
        planned('open', TODAY),
        planned('done', TODAY, { logged: true }),
      ],
      [
        meal(MONDAY, 1, 'Mittagessen', [
          entry('x', { groupId: 'g', groupName: 'Chili' }),
          entry('y'),
          entry('z'),
        ]),
      ],
    );
    const { rows, days } = build(week);
    const [mo, , we] = rows[1]!.cells;
    expect(mo!.eaten.map((g) => [g.name, g.whole])).toEqual([
      ['Chili', true],
      ['y, z', false],
    ]);
    expect(mo!.missed.map((p) => p.entry.id)).toEqual(['missed']);
    expect(mo!.open).toEqual([]);
    expect(we!.open.map((p) => p.entry.id)).toEqual(['open']);
    expect(days[0]).toMatchObject({
      past: true,
      eaten: { kcal: 300 },
      planned: { kcal: 0 },
      wanted: { kcal: 400 },
    });
    expect(days[2]).toMatchObject({
      past: false,
      planned: { kcal: 200, protein: 20 },
      open: 1,
      loggable: true,
    });
    expect(days[3]!.empty).toBe(true);
  });
  it('finds the entries of the selection again', () => {
    const week = weekOf([planned('a', TODAY)], [meal(TODAY, 1, 'Mittagessen', [entry('x'), entry('y')])]);
    const chosen = chosenOf(['plan a', 'eaten x y', 'plan gone']);
    expect(chosen).toEqual({ planned: ['a', 'gone'], eaten: ['x', 'y'] });
    const found = entriesOf(week, chosen);
    expect([found.planned.length, found.eaten.length]).toEqual([1, 2]);
  });
  it('names a cell so that it is found again', () => {
    for (const place of [
      { date: TODAY, slot: 2, mealName: null },
      { date: TODAY, slot: 3, mealName: 'Um 10:30' },
    ])
      expect(placeOfCell(cellOf(place))).toEqual(place);
  });
});

describe('amounts and meals', () => {
  it('counts one food in grams, everything else in portions', () => {
    const p = planned('a', TODAY, { kind: 'items' }, { portions: 1.5 });
    expect(gramsOf(p)).toEqual({ grams: 150, unit: 'g' });
    expect(gramsOf(planned('a', TODAY))).toBeNull();
  });
  it('takes the meal something is eaten in most often', () => {
    const at = (slot: number, ...entries: FoodEntry[]) => ({
      meals: [{ meal: { slot, mealName: null }, entries }],
    });
    const usual = usualMeals([at(0, entry('oat')), at(0, entry('oat')), at(1, entry('oat'))], STANDARD);
    const dish = (foodId: string) => ({ name: '', mealId: null, items: [{ foodId } as never], portions: 1 });
    expect(usual(dish('oat')).slot).toBe(0);
    expect(usual(dish('new')).slot).toBe(3);
    expect(dishKey({ mealId: 'm', items: null })).toBe('meal:m');
  });
});

describe('dragging', () => {
  afterEach(() => document.body.replaceChildren());
  it('changes the sums of both days, those of a copy only where it goes', () => {
    const parts = [{ date: 'a', to: 'b', kcal: 100, protein: 5 }];
    expect([...shifted(parts, false)]).toEqual([
      ['b', { kcal: 100, protein: 5 }],
      ['a', { kcal: -100, protein: -5 }],
    ]);
    expect([...shifted(parts, true).keys()]).toEqual(['b']);
  });
  it('aims at a meal of a coming day, before the next card that stays', () => {
    document.body.innerHTML = `
      <div data-cell="${MONDAY}:1:"></div>
      <div data-cell="${TODAY}:1:"><i data-plan="one" data-drag-source=""></i><i data-plan="two"></i></div>`;
    const [past, cell] = [...document.querySelectorAll('[data-cell]')];
    const opts = { today: TODAY, standard: STANDARD, among: true };
    expect(aimAt(past!, 0, opts)).toBeNull();
    expect(aimAt(document.body, 0, opts)).toBeNull();
    // Every box is at 0 here: a point above it is before the first card.
    expect(aimAt(cell!, -1, opts)).toMatchObject({
      name: 'Mittagessen, Mittwoch',
      target: { place: { date: TODAY, slot: 1, mealName: null }, before: 'two' },
    });
    expect(aimAt(cell!, 1, opts)!.target.before).toBeNull();
    expect(aimAt(cell!, -1, { ...opts, among: false })!.target.before).toBeNull();
  });
});
