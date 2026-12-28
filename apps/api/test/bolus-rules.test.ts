/**
 * The bolus rules (shared `bolus.ts`) on real BLS 4.0 values. Lives in the API tests because they have
 * the BLS file and Node; the rules are the shared ones the device uses.
 */
import {
  BOLUS_RULES,
  bolusAdvice,
  bolusChanged,
  bolusGlucoseRows,
  bolusKindLabel,
  bolusRulesVersion,
  bolusShort,
  bolusTriggerText,
  currentBolusRules,
  freezeBolus,
  MAX_BOLUS_LEAD_MIN,
  N,
  scaleNutrients,
  type BolusItem,
  type BolusKind,
  type BolusRules,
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
        for (const row of bolusGlucoseRows({ ...c, carbsG: 50, drink: true }, rules))
          expect(row.action).not.toMatch(/(1[6-9]|[2-9]\d) Min/);
      }
    }
  });
});

describe('glucose rows', () => {
  it('shows the highest glucose first (high only from version 6), then the notes', () => {
    for (const rules of BOLUS_RULES) {
      const bands = rules.version >= 6 ? ['high', 'steady', 'falling', 'low'] : ['steady', 'falling', 'low'];
      const rows = bolusGlucoseRows({ carbsG: 50, leadMin: 10, extendedMin: 60, drink: true }, rules);
      expect(rows.slice(0, bands.length).map((r) => r.glucose)).toEqual(bands);
      expect(rows.slice(bands.length).every((r) => r.glucose === null)).toBe(true);
    }
  });

  it('fatty: direct, plus the cancel row', () => {
    const rows = bolusGlucoseRows({ carbsG: 50, leadMin: 0, extendedMin: 120, drink: false }, v1);
    expect(rows.map((r) => [r.glucose, r.condition, r.action])).toEqual([
      ['steady', 'über 5,6 und', 'direkt'],
      ['falling', '3,9 bis 5,6 oder', 'direkt'],
      ['low', 'unter 3,9', 'erst essen, dann bolen'],
      [null, 'fällt während der Verzögerung', 'Verzögerung abbrechen'],
    ]);
  });

  it('a drink: at most 5 minutes when low or falling, plus the drinking row', () => {
    const rows = bolusGlucoseRows({ carbsG: 50, leadMin: 15, extendedMin: 0, drink: true }, v1);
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
    const rows = bolusGlucoseRows({ carbsG: 50, leadMin: 0, extendedMin: 120, drink: false }, v2);
    expect(rows.map((r) => [r.glucose, r.condition, r.action])).toEqual([
      ['steady', 'über 5,6 und', 'direkt'],
      ['falling', '3,9 bis 5,6 oder', 'direkt'],
      ['low', 'unter 3,9', 'erst essen, bolen ab 5,6 oder steigend'],
      [null, 'fällt während der Verzögerung', 'Verzögerung abbrechen'],
      [null, 'vergessen, bis 30 Min.', 'alle KH'],
      [null, 'vergessen, 30 bis 60 Min.', 'halbe KH: 25\u00a0g'],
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
    const rows = bolusGlucoseRows({ carbsG: 50, leadMin: 10, extendedMin: 0, drink: false }, v4);
    expect(rows.slice(1, 3).map((r) => [r.condition, r.action])).toEqual([
      ['4,3 bis 5,6 oder', 'höchstens 5 Min.'],
      ['unter 4,3', 'erst essen, bolen ab 5,6 oder steigend'],
    ]);
  });
});

describe('rules version 5', () => {
  const v4 = BOLUS_RULES.find((r) => r.version === 4)!;
  const v5 = BOLUS_RULES.find((r) => r.version === 5)!;
  const meal = (fat: number, protein: number) => other('Gericht', { carbs: 50, fat, protein }, 100);
  const quark = other('Magerquark mit Obst', { carbs: 10, fat: 0.4, protein: 11 }, 550);

  it('a lean protein meal is given at once, no longer split', () => {
    expect(bolusAdvice([quark], v4)).toMatchObject({ kind: 'fatty', nowPct: 70, extendedMin: 120 });
    const advice = bolusAdvice([quark], v5)!;
    expect(advice).toMatchObject({ rules: 5, kind: 'protein', leadMin: 0, nowPct: 100, extendedMin: 0 });
    expect(bolusShort(advice)).toBe('55 g KH · direkt vorher · sofort');
    expect(bolusTriggerText(advice.trigger)).toBe('Fett 2 g · Eiweiß 61 g');
    const skyr = other('Skyr mit Banane', { carbs: 10, fat: 0.5, protein: 10.5 }, 400);
    expect(bolusAdvice([skyr], v5)?.kind).toBe('protein');
  });

  it('fat goes before protein, pizza before both', () => {
    const fatty = { kind: 'fatty', leadMin: 0, nowPct: 70, extendedMin: 120 };
    expect(bolusAdvice([meal(31, 25)], v5)).toMatchObject(fatty);
    expect(bolusAdvice([meal(35, 10)], v5)).toMatchObject(fatty);
    expect(bolusAdvice([meal(35, 50)], v5)).toMatchObject(fatty);
    expect(bolusAdvice([meal(41, 26)], v5)).toMatchObject({ kind: 'pizza', nowPct: 70, extendedMin: 180 });
    expect(bolusAdvice([meal(30, 41)], v5)?.kind).toBe('protein');
  });

  it('up to 30 g fat and 40 g protein nothing changes against version 4', () => {
    const meals = [
      [meal(30, 40)],
      [bls('F110100', 180)],
      [bls('N330000', 330)],
      [bls('B314000', 50), bls('S132000', 25)],
    ];
    const kinds = meals.map((items) => bolusAdvice(items, v5)!.kind);
    expect(kinds).toEqual(['normal', 'slow', 'fast', 'fast']);
    expect(meals.map((items) => bolusAdvice(items, v4)!.kind)).toEqual(kinds);
  });

  it('the rows end with the note on sport; nothing to cancel without an extended part', () => {
    const conditions = (rules: typeof v5) =>
      bolusGlucoseRows({ ...v5.classes.protein, carbsG: 50, drink: false }, rules).map((r) => r.condition);
    expect(bolusGlucoseRows({ ...v5.classes.protein, carbsG: 50, drink: false }, v5).at(-1)).toEqual({
      glucose: null,
      condition: 'Sport bis 2 Std. danach',
      arrows: null,
      action: '25 % kleiner: 38\u00a0g KH',
    });
    expect(conditions(v4).some((c) => c.startsWith('Sport'))).toBe(false);
    expect(conditions(v5)).not.toContain('fällt während der Verzögerung');
  });

  it('the forgotten bolus reads the same in versions 2 to 6', () => {
    for (const rules of BOLUS_RULES.filter((r) => r.lateBolus && r.version < 7))
      expect(
        bolusGlucoseRows({ carbsG: 50, leadMin: 0, extendedMin: 0, drink: false }, rules).map(
          (r) => r.condition,
        ),
      ).toContain('vergessen, bis 30 Min.');
  });

  it('a bolus frozen under version 4 keeps its values and its class name', () => {
    const frozen = freezeBolus(bolusAdvice([quark], v4)!, 1_000, 'steady');
    expect(frozen.rules).toBe(4);
    expect(bolusShort(frozen)).toBe('55 g KH · direkt vorher · 70/30 über 2 Std.');
    expect(bolusKindLabel(frozen)).toBe('Fettig oder eiweißreich');
    expect(bolusKindLabel(bolusAdvice([meal(35, 50)], v5)!)).toBe('Fettig');
    expect(bolusKindLabel(bolusAdvice([quark], v5)!)).toBe('Eiweißreich');
  });
});

describe('rules version 6', () => {
  const v5 = BOLUS_RULES.find((r) => r.version === 5)!;
  const v6 = BOLUS_RULES.find((r) => r.version === 6)!;
  const meal = (fat: number, protein: number) => other('Gericht', { carbs: 50, fat, protein }, 100);
  const rowsOf = (kind: BolusKind, rules: BolusRules) =>
    bolusGlucoseRows({ ...rules.classes[kind], carbsG: 50, drink: false }, rules);

  it('applies from 2026-12-22, version 4 until the day before', () => {
    expect(v5.validFrom).toBe('2026-12-22');
    expect(v6.validFrom).toBe('2026-12-22');
    expect(currentBolusRules('2026-12-21').version).toBe(4);
  });

  it('protein rich meals get the normal lead, still all at once; every other class stays', () => {
    const protein = { kind: 'protein', nowPct: 100, extendedMin: 0 };
    expect(bolusAdvice([meal(10, 41)], v5)).toMatchObject({ ...protein, rules: 5, leadMin: 0 });
    const advice = bolusAdvice([meal(10, 41)], v6)!;
    expect(advice).toMatchObject({ ...protein, rules: 6, leadMin: 10 });
    expect(bolusShort(advice)).toBe('50 g KH · 10 Min. vorher · sofort');
    expect({ ...v6.classes, protein: null }).toEqual({ ...v5.classes, protein: null });
    expect(bolusKindLabel(bolusAdvice([meal(35, 50)], v6)!)).toBe('Fettig');
  });

  it('has four glucose rows, version 5 three', () => {
    const bands = (rules: BolusRules) =>
      rowsOf('normal', rules)
        .filter((r) => r.glucose)
        .map((r) => [r.glucose, r.condition, r.arrows, r.action]);
    expect(bands(v6)).toEqual([
      ['high', 'über 8,0 und', 'steady', '15 Min.'],
      ['steady', '5,6 bis 8,0 und', 'steady', '10 Min.'],
      ['falling', '4,3 bis 5,6 oder', 'falling', 'höchstens 5 Min.'],
      ['low', 'unter 4,3', null, 'erst essen, bolen ab 5,6 oder steigend'],
    ]);
    expect(bands(v5)).toEqual([
      ['steady', 'über 5,6 und', 'steady', '10 Min.'],
      ['falling', '4,3 bis 5,6 oder', 'falling', 'höchstens 5 Min.'],
      ['low', 'unter 4,3', null, 'erst essen, bolen ab 5,6 oder steigend'],
    ]);
  });

  it('a high start waits 15 minutes, a split bolus stays direct', () => {
    const high = (kind: BolusKind) => rowsOf(kind, v6)[0]!;
    for (const kind of ['normal', 'fast', 'slow', 'protein'] as const)
      expect(high(kind)).toMatchObject({ glucose: 'high', action: '15 Min.' });
    for (const kind of ['fatty', 'pizza'] as const)
      expect(high(kind)).toMatchObject({ glucose: 'high', action: 'direkt' });
  });

  it('ends with the note on sport (33 % in version 6, 25 % in version 5)', () => {
    const sport = (rules: BolusRules) =>
      rowsOf('normal', rules)
        .filter((r) => r.condition.startsWith('Sport'))
        .map((r) => [r.condition, r.action]);
    expect(sport(v6)).toEqual([['Sport bis 2 Std. danach', '33 % kleiner: 34\u00a0g KH']]);
    expect(rowsOf('normal', v6).at(-1)).toMatchObject({
      condition: 'Sport bis 2 Std. danach',
      action: '33 % kleiner: 34\u00a0g KH',
    });
    expect(rowsOf('normal', v6).map((r) => r.condition)).not.toContain('Sport später');
    expect(sport(v5)).toEqual([['Sport bis 2 Std. danach', '25 % kleiner: 38\u00a0g KH']]);
  });

  it('the sport note names the reduced carbs of the meal in whole grams', () => {
    const action = (carbsG: number, rules: BolusRules) =>
      bolusGlucoseRows({ ...rules.classes.normal, carbsG, drink: false }, rules).at(-1)!.action;
    expect(action(50, v6)).toBe('33 % kleiner: 34\u00a0g KH');
    expect(action(95, v6)).toBe('33 % kleiner: 64\u00a0g KH');
    expect(action(10, v6)).toBe('33 % kleiner: 7\u00a0g KH');
    expect(action(50, v5)).toBe('25 % kleiner: 38\u00a0g KH');
    const v4 = BOLUS_RULES.find((r) => r.version === 4)!;
    expect(
      bolusGlucoseRows({ ...v4.classes.normal, carbsG: 50, drink: false }, v4).map((r) => r.action),
    ).not.toContain(expect.stringContaining('KH'));
  });

  it('a frozen bolus names the reduced carbs of its own carbs', () => {
    const frozen = freezeBolus(bolusAdvice([meal(10, 41)], v6)!, 1_000, 'steady');
    expect(bolusGlucoseRows({ ...frozen, carbsG: 95 }, v6).at(-1)!.action).toBe('33 % kleiner: 64\u00a0g KH');
    expect(bolusGlucoseRows(frozen, v6).at(-1)!.action).toBe('33 % kleiner: 34\u00a0g KH');
  });

  it('a bolus frozen with the high row says its lead', () => {
    const short = (items: BolusItem[]) => bolusShort(freezeBolus(bolusAdvice(items, v6)!, 1_000, 'high'));
    expect(short([meal(10, 41)])).toBe('50 g KH · 15 Min. vorher · sofort');
    expect(short([meal(35, 10)])).toBe('50 g KH · direkt vorher · 70/30 über 2 Std.');
  });

  it('a bolus frozen under version 5 keeps its values', () => {
    const frozen = freezeBolus(bolusAdvice([meal(10, 41)], v5)!, 1_000, 'steady');
    expect(frozen).toMatchObject({ rules: 5, leadMin: 0 });
    expect(bolusShort(frozen)).toBe('50 g KH · direkt vorher · sofort');
    expect(bolusGlucoseRows(frozen, bolusRulesVersion(frozen.rules)!)[0]).toMatchObject({
      condition: 'über 5,6 und',
      action: 'direkt',
    });
  });

  it('a high row under rules without it falls back to the class lead', () => {
    for (const rules of BOLUS_RULES.filter((r) => r.version < 6)) {
      const frozen = freezeBolus(bolusAdvice([meal(10, 10)], rules)!, 1_000, 'high');
      expect(bolusShort(frozen)).toBe('50 g KH · 10 Min. vorher · sofort');
      expect(bolusGlucoseRows(frozen, rules).some((r) => r.glucose === 'high')).toBe(false);
    }
  });
});

describe('rules version 7', () => {
  const v6 = BOLUS_RULES.find((r) => r.version === 6)!;
  const v7 = BOLUS_RULES.find((r) => r.version === 7)!;
  const lateRows = (rules: BolusRules) =>
    bolusGlucoseRows({ carbsG: 50, leadMin: 10, extendedMin: 0, drink: false }, rules)
      .filter((r) => r.condition.startsWith('vergessen'))
      .map((r) => [r.condition, r.action]);

  it('applies from 2026-12-22, version 4 until the day before', () => {
    expect(v7.validFrom).toBe('2026-12-22');
    expect(currentBolusRules('2026-12-22').version).toBe(7);
    expect(currentBolusRules('2026-12-21').version).toBe(4);
  });

  it('equals version 6 apart from the version and the forgotten bolus', () => {
    expect(v7.lateBolus).toEqual({ allMaxMin: 15, halfMaxMin: 40 });
    expect({ ...v7, version: 6, lateBolus: v6.lateBolus }).toEqual(v6);
  });

  it('has the three forgotten bolus rows with 15 and 40 minutes', () => {
    expect(lateRows(v7)).toEqual([
      ['vergessen, bis 15 Min.', 'alle KH'],
      ['vergessen, 15 bis 40 Min.', 'halbe KH: 25\u00a0g'],
      ['vergessen, über 40 Min.', 'nur Korrektur'],
    ]);
  });

  it('versions 2 to 6 keep 30 and 60 minutes', () => {
    for (const rules of BOLUS_RULES.filter((r) => r.version >= 2 && r.version <= 6)) {
      expect(rules.lateBolus).toEqual({ allMaxMin: 30, halfMaxMin: 60 });
      expect(lateRows(rules)[0]).toEqual(['vergessen, bis 30 Min.', 'alle KH']);
    }
  });

  it('the half names whole grams of the carbs shown, a frozen bolus its own', () => {
    const half = (carbsG: number) =>
      bolusGlucoseRows({ ...v7.classes.normal, carbsG, drink: false }, v7).find((r) =>
        r.action.startsWith('halbe'),
      )!.action;
    expect([half(50), half(95), half(10)]).toEqual([
      'halbe KH: 25\u00a0g',
      'halbe KH: 48\u00a0g',
      'halbe KH: 5\u00a0g',
    ]);
  });

  it('a bolus frozen under version 6 keeps the version 6 rows', () => {
    const frozen = freezeBolus(
      bolusAdvice([other('Gericht', { carbs: 50, fat: 10, protein: 10 }, 100)], v6)!,
      1_000,
      'steady',
    );
    expect(frozen.rules).toBe(6);
    expect(lateRows(bolusRulesVersion(frozen.rules)!)[1]).toEqual([
      'vergessen, 30 bis 60 Min.',
      'halbe KH: 25\u00a0g',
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

describe('rules version 8', () => {
  const v7 = BOLUS_RULES.find((r) => r.version === 7)!;
  const v8 = BOLUS_RULES.find((r) => r.version === 8)!;

  it('applies from 2026-12-28 and changes only the suggested row and "Baguette"', () => {
    expect(currentBolusRules('2026-12-27')).toBe(v7);
    expect(currentBolusRules('2026-12-28')).toBe(v8);
    const { vorwahl, ...rest } = v8;
    expect(vorwahl).toBeDefined();
    expect({ ...rest, version: 7, validFrom: v7.validFrom, fastNames: v7.fastNames }).toEqual(v7);
    expect(BOLUS_RULES.filter((r) => r.vorwahl)).toEqual([v8]);
  });

  it('a baguette is fast, as its rules always said', () => {
    const bread = other('Baguette', { carbs: 55, fat: 1, protein: 9 }, 100);
    expect(bolusAdvice([bread], v7)).toMatchObject({ kind: 'normal', leadMin: 10 });
    expect(bolusAdvice([bread], v8)).toMatchObject({ kind: 'fast', leadMin: 15 });
  });

  it('only the low row reads differently', () => {
    const rows = (rules: BolusRules) =>
      bolusGlucoseRows({ carbsG: 50, leadMin: 10, extendedMin: 0, drink: false }, rules);
    const low = rows(v8).find((r) => r.glucose === 'low')!;
    expect([low.condition, low.action]).toEqual([
      'unter 4,3 oder bald unter 3,9',
      'sofort essen, Bolus ab 5,6 oder steigend',
    ]);
    expect(rows(v8).filter((r) => r !== low && r.glucose !== 'low')).toEqual(
      rows(v7).filter((r) => r.glucose !== 'low'),
    );
  });
});
