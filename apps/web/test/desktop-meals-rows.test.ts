import type { FoodEntry, Meal } from '@ft/shared';
import { describe, expect, it } from 'vitest';
import { fittingColumns, numberColumn, withinLimits } from '@/components/desktop/listColumns';
import {
  densityOf,
  findRows,
  mealOf,
  mealRows,
  mealUses,
  valueOf,
  valuesFor,
} from '@/features/desktop/meals/rows';

const item = (name: string, grams: number, kcal: number) =>
  ({ name, grams, nutrients: { ENERCC: kcal } }) as unknown as Meal['items'][number];
const meal = (id: string, name: string, cookedGrams: number | null = null) =>
  ({
    id,
    name,
    cookedGrams,
    items: [item('Käsewürfel', 100, 300), item('Brot', 100, 200)],
  }) as Meal;
const entry = (over: Partial<FoodEntry>) =>
  ({ id: 'e', mealId: 'a', groupId: 'g1', date: '2026-10-01', deleted: false, ...over }) as FoodEntry;

describe('the values of a saved meal', () => {
  it('gives the whole portion, 100 g cooked and 100 kcal', () => {
    const cooked = meal('a', 'Auflauf', 400);
    expect(valuesFor(cooked, 'portion')).toEqual({ n: { ENERCC: 500 }, grams: 400 });
    expect(valuesFor(cooked, '100').n?.ENERCC).toBeCloseTo(125);
    expect(valuesFor(cooked, 'kcal').grams).toBeCloseTo(80);
  });

  it('has none without a weight or without kcal', () => {
    const empty = { ...meal('a', 'x'), items: [item('Wasser', 0, 0)] };
    expect(valuesFor(empty, '100')).toEqual({ n: null, grams: null });
    expect(valuesFor(empty, 'kcal')).toEqual({ n: null, grams: null });
  });
});

describe('a value no ingredient says', () => {
  const row = valuesFor(meal('a', 'Auflauf'), 'portion');

  it('is missing, not 0, for the limits and the density', () => {
    expect(valueOf(row, 'ENERCC')).toBe(500);
    expect(valueOf(row, 'SUGAR')).toBeNull();
    expect(densityOf(row)).toBeNull();
    expect(withinLimits({ sugar: 5 }, (code) => valueOf(row, code))).toBe(false);
    expect(withinLimits({ fat: 5 }, (code) => valueOf(row, code))).toBe(false);
  });

  it('leaves exactly 100 kcal for every meal on that basis', () => {
    for (const kcal of [3, 7, 333.3, 611.7])
      expect(valuesFor({ ...meal('a', 'x'), items: [item('x', 90, kcal)] }, 'kcal').n?.ENERCC).toBe(100);
  });
});

describe('the list of meals', () => {
  const uses = mealUses(
    [
      entry({ id: '1' }),
      entry({ id: '2' }),
      entry({ id: '3', groupId: 'g2', date: '2026-10-05', meal: 1 }),
      entry({ id: '4', groupId: 'g3', deleted: true }),
    ],
    (e) => (e.meal === 1 ? 'Abendessen' : 'Frühstück'),
  );
  const rows = mealRows([meal('a', 'Auflauf'), meal('b', 'Bowl')], uses, 'portion');

  it('counts a logging once, per group', () => {
    expect(rows[0]!.use).toEqual({ count: 2, last: '2026-10-05', names: ['Frühstück', 'Abendessen'] });
    expect(rows[1]!.use).toEqual({ count: 0, last: null, names: [] });
  });

  it('names the diary meal it is mostly logged into first', () => {
    const uses = mealUses(
      [
        entry({ id: '1', groupId: 'a' }),
        entry({ id: '2', groupId: 'a' }),
        entry({ id: '3', groupId: 'a' }),
        entry({ id: '4', groupId: 'b', meal: 1 }),
        entry({ id: '5', groupId: 'c', meal: 1 }),
      ],
      (e) => (e.meal === 1 ? 'Abendessen' : 'Frühstück'),
    );
    expect([...uses.values()][0]!.names).toEqual(['Abendessen', 'Frühstück']);
  });

  it('finds names and ingredients, umlauts typed any way, and the diary meal', () => {
    const names = (q: string, slot: string | null = null) => findRows(rows, q, slot).map((r) => r.meal.name);
    expect(names('kaese')).toEqual(['Auflauf', 'Bowl']);
    expect(names('brot bowl')).toEqual(['Bowl']);
    expect(names('', 'abendessen')).toEqual(['Auflauf']);
  });

  it('reads the meal of an address of the editor', () => {
    expect(mealOf('/meals/abc?from=log')).toBe('abc');
    expect(mealOf('/add?into=meal%3Aabc')).toBeNull();
    expect(mealOf(null)).toBeNull();
  });
});

describe('the columns and limits of a list', () => {
  const column = (key: string, rem: number, rank?: number) =>
    numberColumn(key, key, undefined, rem, () => null, { rank });

  it('drops the columns of the highest rank first', () => {
    const columns = [column('a', 6), column('b', 5, 2), column('c', 5, 1), column('d', 4)];
    expect(fittingColumns(columns, 16).map((c) => c.key)).toEqual(['a', 'c', 'd']);
    expect(fittingColumns(columns, 0).map((c) => c.key)).toEqual(['a', 'd']);
  });

  it('keeps what every set limit allows, never a missing value', () => {
    const values: Record<string, number> = { ENERCC: 500, PROT625: 30 };
    const of = (code: string) => values[code] ?? null;
    expect(withinLimits({ kcal: 500, protein: 30, fat: null }, of)).toBe(true);
    expect(withinLimits({ kcal: 499 }, of)).toBe(false);
    expect(withinLimits({ fiber: 1 }, of)).toBe(false);
  });
});
