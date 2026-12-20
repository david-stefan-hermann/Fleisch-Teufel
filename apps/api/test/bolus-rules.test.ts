/**
 * The bolus rules (shared `bolus.ts`) on real BLS 4.0 values. Lives in the API tests because they have
 * the BLS file and Node; the rules are the shared ones the device uses.
 */
import {
  BOLUS_RULES,
  bolusAdvice,
  bolusChanged,
  bolusGlucoseRows,
  bolusShort,
  bolusTriggerText,
  currentBolusRules,
  freezeBolus,
  MAX_BOLUS_LEAD_MIN,
  N,
  scaleNutrients,
  type BolusItem,
} from '@ft/shared';
import { describe, expect, it } from 'vitest';
import { blsToFood, loadBls } from '../src/foods/catalog.js';

const byCode = new Map(loadBls().foods.map((f) => [f.code, f]));

function bls(code: string, grams: number): BolusItem {
  const row = byCode.get(code);
  if (!row) throw new Error(`no BLS row ${code}`);
  const food = blsToFood(row);
  return {
    name: food.name,
    source: 'bls',
    foodId: food.id,
    unit: food.unit,
    portionLabel: null,
    nutrients: scaleNutrients(food.nutrients, grams),
  };
}

function other(
  name: string,
  per100: { carbs: number; fat: number; protein: number },
  amount: number,
  unit: 'g' | 'ml' = 'g',
): BolusItem {
  return {
    name,
    source: 'off',
    foodId: 'off:4000000000000',
    unit,
    portionLabel: `${amount} ${unit}`,
    nutrients: scaleNutrients(
      { [N.carbs]: per100.carbs, [N.fat]: per100.fat, [N.protein]: per100.protein },
      amount,
    ),
  };
}

const v1 = BOLUS_RULES.find((r) => r.version === 1)!;

/** Meal → expected class (null: below the carb threshold) and drink flag. */
const TABLE: [string, BolusItem[], string | null, boolean?][] = [
  ['Brot mit Käse', [bls('B271000', 90), bls('M402500', 40), bls('Q611000', 10)], 'normal'],
  ['Schnitzel mit Pommes', [bls('U952000', 150), bls('X654042', 130)], 'fatty'],
  // BLS has no Pizza Salami; Margherita has the same shape.
  ['Pizza Margherita 350 g', [bls('X912033', 350)], 'pizza'],
  [
    'Energy Drink 500 ml (OFF)',
    [other('Energy Drink', { carbs: 11, fat: 0, protein: 0 }, 500, 'ml')],
    'fast',
    true,
  ],
  ['Cola 330 ml', [bls('N330000', 330)], 'fast', true],
  ['Orangensaft 250 g (BLS F)', [bls('F603600', 250)], 'fast', true],
  ['Linsensuppe', [bls('X462513', 400)], 'slow'],
  ['Apfel', [bls('F110100', 180)], 'slow'],
  ['Toast mit Marmelade', [bls('B314000', 50), bls('S132000', 25)], 'fast'],
  ['Croissant mit Butter', [bls('D771600', 70), bls('Q611000', 15)], 'fatty'],
  ['Steak mit Salat', [bls('U131182', 200), bls('G104100', 80)], null],
  ['Joghurt mit Banane', [bls('M141300', 200), bls('F503100', 120)], 'slow'],
  ['Pasta mit Tomatensoße', [bls('E401032', 250), bls('X321153', 150)], 'slow'],
  ['Vollkorntoast mit Marmelade', [bls('B111200', 60), bls('S132000', 20)], 'slow'],
  ['Milchschokolade 50 g', [bls('S530000', 50)], 'normal'],
  ['Kartoffelpüree mit Ei', [bls('X634012', 250), bls('E111100', 60)], 'fast'],
];

describe('bolus advice v1', () => {
  it.each(TABLE)('%s', (_name, items, kind, drink) => {
    const advice = bolusAdvice(items, v1);
    expect(advice?.kind ?? null).toBe(kind);
    if (advice) {
      expect(advice.drink).toBe(drink ?? false);
      expect(advice.leadMin).toBeLessThanOrEqual(MAX_BOLUS_LEAD_MIN);
      expect(Number.isInteger(advice.carbsG)).toBe(true);
    }
  });

  it('carries the values of its class', () => {
    const pizza = bolusAdvice([bls('X912033', 350)], v1)!;
    expect(pizza).toMatchObject({ rules: 1, leadMin: 0, nowPct: 70, extendedMin: 180 });
    expect(bolusShort(pizza)).toBe(`${pizza.carbsG} g KH · direkt vorher · 70/30 über 3 Std.`);
    const fatty = bolusAdvice([bls('U952000', 150), bls('X654042', 130)], v1)!;
    expect(bolusShort(fatty)).toBe(`${fatty.carbsG} g KH · direkt vorher · 70/30 über 2 Std.`);
    expect(bolusTriggerText(fatty.trigger)).toBe(`Fett ${fatty.fatG} g · Eiweiß ${fatty.proteinG} g`);
    const energy = bolusAdvice([other('Energy Drink', { carbs: 11, fat: 0, protein: 0 }, 500, 'ml')], v1)!;
    expect(bolusShort(energy)).toBe('55 g KH · 15 Min. vorher · sofort');
    expect(bolusTriggerText(energy.trigger)).toBe('Zuckergetränk · Fett 0 g');
    const apple = bolusAdvice([bls('F110100', 180)], v1)!;
    expect(apple.leadMin).toBe(5);
    expect(bolusTriggerText(apple.trigger)).toBe('Apfel roh · Fett 1 g');
  });

  it('never classes by the share of sugar', () => {
    // An apple is almost all sugar and still slow; a food without group or name stays neutral.
    const sugary = other('Irgendwas', { carbs: 50, fat: 1, protein: 1 }, 100);
    expect(bolusAdvice([sugary], v1)?.kind).toBe('normal');
  });

  it('needs 10 g of carbs, also for fat and protein meals', () => {
    expect(bolusAdvice([other('Skyr', { carbs: 4, fat: 0.2, protein: 11 }, 200)], v1)).toBeNull();
    expect(bolusAdvice([other('Reiswaffel', { carbs: 80, fat: 3, protein: 8 }, 12.5)], v1)?.carbsG).toBe(10);
  });

  it('the lead stays at most 15 minutes in every class and every row', () => {
    for (const rules of BOLUS_RULES) {
      for (const c of Object.values(rules.classes)) {
        expect(c.leadMin).toBeLessThanOrEqual(MAX_BOLUS_LEAD_MIN);
        for (const row of bolusGlucoseRows({ ...c, drink: true }, rules))
          expect(row.action).not.toMatch(/(1[6-9]|[2-9]\d) Min/);
      }
    }
  });
});

describe('glucose rows', () => {
  it('shows the highest glucose first: steady, falling, low, then the notes', () => {
    for (const rules of BOLUS_RULES) {
      const rows = bolusGlucoseRows({ leadMin: 10, extendedMin: 60, drink: true }, rules);
      expect(rows.slice(0, 3).map((r) => r.glucose)).toEqual(['steady', 'falling', 'low']);
      expect(rows.slice(3).every((r) => r.glucose === null)).toBe(true);
    }
  });

  it('fatty: direct, plus the cancel row', () => {
    const rows = bolusGlucoseRows({ leadMin: 0, extendedMin: 120, drink: false }, v1);
    expect(rows.map((r) => [r.glucose, r.condition, r.action])).toEqual([
      ['steady', 'über 5,6 und', 'direkt'],
      ['falling', '3,9 bis 5,6 oder', 'direkt'],
      ['low', 'unter 3,9', 'erst essen, dann bolen'],
      [null, 'fällt während der Verzögerung', 'Verzögerung abbrechen'],
    ]);
  });

  it('a drink: at most 5 minutes when low or falling, plus the drinking row', () => {
    const rows = bolusGlucoseRows({ leadMin: 15, extendedMin: 0, drink: true }, v1);
    expect(rows.map((r) => r.action)).toEqual([
      '15 Min.',
      'höchstens 5 Min.',
      'erst essen, dann bolen',
      'über die Trinkdauer verzögern',
    ]);
  });
});

describe('rules version 2', () => {
  const v2 = BOLUS_RULES.find((r) => r.version === 2)!;

  it('keeps the classes of version 1', () => {
    expect(currentBolusRules('2026-12-16').version).toBe(1);
    expect(v2.classes).toEqual(v1.classes);
  });

  it('says when to bolus after eating first, and what to do with a forgotten bolus', () => {
    const rows = bolusGlucoseRows({ leadMin: 0, extendedMin: 120, drink: false }, v2);
    expect(rows.map((r) => [r.glucose, r.condition, r.action])).toEqual([
      ['steady', 'über 5,6 und', 'direkt'],
      ['falling', '3,9 bis 5,6 oder', 'direkt'],
      ['low', 'unter 3,9', 'erst essen, bolen ab 5,6 oder steigend'],
      [null, 'fällt während der Verzögerung', 'Verzögerung abbrechen'],
      [null, 'vergessen, bis 30 Min. nach Essbeginn', 'alle KH'],
      [null, 'vergessen, 30 bis 60 Min.', 'halbe KH'],
      [null, 'vergessen, über 60 Min.', 'nur Korrektur'],
    ]);
  });
});

describe('rules version 3', () => {
  const v2 = BOLUS_RULES.find((r) => r.version === 2)!;
  const v3 = BOLUS_RULES.find((r) => r.version === 3)!;

  it('differs from version 2 only in the protein threshold', () => {
    expect({ ...v3, version: 2, fatty: v2.fatty }).toEqual(v2);
    expect(v3.fatty).toEqual({ fatG: 25, proteinG: 40 });
  });

  it('a lean meal with 26 to 40 g protein is no longer fatty, above 40 g it is', () => {
    const skyr = other('Skyr mit Banane', { carbs: 10, fat: 0.5, protein: 9 }, 400);
    expect(bolusAdvice([skyr], v2)?.kind).toBe('fatty');
    expect(bolusAdvice([skyr], v3)?.kind).toBe('normal');
    const quark = other('Magerquark mit Obst', { carbs: 10, fat: 0.4, protein: 11 }, 550);
    expect(bolusAdvice([quark], v3)?.kind).toBe('fatty');
  });
});

describe('rules version 4', () => {
  const v2 = BOLUS_RULES.find((r) => r.version === 2)!;
  const v4 = BOLUS_RULES.find((r) => r.version === 4)!;

  it('applies from 2026-12-17: fat from 30 g, protein from 40 g, no lead below 4.3', () => {
    expect(currentBolusRules('2026-12-17').version).toBe(4);
    expect(v4.fatty).toEqual({ fatG: 30, proteinG: 40 });
    expect(v4.glucose).toEqual({ ...v2.glucose, lowMmol: 4.3 });
    expect(v4.classes).toEqual(v2.classes);
    expect(v4.pizza).toEqual(v2.pizza);
  });

  it('a meal with 26 to 30 g fat is no longer fatty', () => {
    const meal = other('Brot mit Käse', { carbs: 20, fat: 14, protein: 9 }, 200);
    expect(bolusAdvice([meal], v2)?.kind).toBe('fatty');
    expect(bolusAdvice([meal], v4)?.kind).toBe('normal');
  });

  it('the rows start at 4.3', () => {
    const rows = bolusGlucoseRows({ leadMin: 10, extendedMin: 0, drink: false }, v4);
    expect(rows.slice(1, 3).map((r) => [r.condition, r.action])).toEqual([
      ['4,3 bis 5,6 oder', 'höchstens 5 Min.'],
      ['unter 4,3', 'erst essen, bolen ab 5,6 oder steigend'],
    ]);
  });
});

describe('frozen bolus', () => {
  const lunch = [bls('U952000', 150), bls('X654042', 130)];
  const frozen = freezeBolus(bolusAdvice(lunch, v1)!, 1_000, 'steady');

  it('keeps the glucose row it was marked with, and its lead in the short form', () => {
    const normal = bolusAdvice([other('Brot', { carbs: 50, fat: 2, protein: 8 }, 100)], v1)!;
    expect(normal.leadMin).toBe(10);
    expect(freezeBolus(normal, 1_000, 'falling')).toMatchObject({ glucose: 'falling', leadMin: 10 });
    expect(bolusShort(freezeBolus(normal, 1_000, 'steady'))).toBe('50 g KH · 10 Min. vorher · sofort');
    expect(bolusShort(freezeBolus(normal, 1_000, 'falling'))).toBe('50 g KH · 5 Min. vorher · sofort');
    expect(bolusShort(freezeBolus(normal, 1_000, 'low'))).toBe('50 g KH · erst essen · sofort');
    // A bolus of the first panel (one check, no row) says the class lead.
    expect(bolusShort({ ...freezeBolus(normal, 1_000, 'low'), glucose: null })).toBe(
      '50 g KH · 10 Min. vorher · sofort',
    );
  });

  it('is unchanged by the same entries', () => {
    expect(bolusChanged(frozen, bolusAdvice(lunch, v1))).toBe(false);
  });

  it('changes with 1 g more carbs, another class or no advice', () => {
    expect(
      bolusChanged(
        frozen,
        bolusAdvice([...lunch, other('Ketchup', { carbs: 10, fat: 0, protein: 0 }, 20)], v1),
      ),
    ).toBe(true);
    expect(bolusChanged(frozen, bolusAdvice([bls('X654042', 130)], v1))).toBe(true);
    expect(bolusChanged(frozen, null)).toBe(true);
  });
});

describe('rule versions', () => {
  it('a day picks the newest version valid on it, earlier days the oldest', () => {
    expect(currentBolusRules('2030-01-01').version).toBe(BOLUS_RULES.at(-1)!.version);
    expect(currentBolusRules('2020-01-01').version).toBe(BOLUS_RULES[0]!.version);
  });

  it('versions are unique and ordered by validFrom', () => {
    const versions = BOLUS_RULES.map((r) => r.version);
    expect(new Set(versions).size).toBe(versions.length);
    const from = BOLUS_RULES.map((r) => r.validFrom);
    expect([...from].sort()).toEqual(from);
  });
});
