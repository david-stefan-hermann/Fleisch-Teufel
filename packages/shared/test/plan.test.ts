import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MEAL_NAMES,
  groupPlanLines,
  isPlanLogged,
  likeShoppingFood,
  MAX_PLAN_ITEMS,
  MAX_SHOPPING_ORIGIN,
  planEntrySchema,
  planLogId,
  planMealOf,
  planPortionsFor,
  planShopGroup,
  planShoppingLines,
  foodEntrySchema,
  portionsOfMeal,
  samePlanMeal,
  sameShoppingFood,
  shoppingOrigin,
  SYNC_TABLES,
  uuidv7,
  type MealItem,
  type PlannedDish,
} from '../src/index.js';

const item = (
  foodId: string | null,
  name: string,
  grams: number | null,
  over: Partial<MealItem> = {},
): MealItem => ({
  foodId,
  source: foodId?.startsWith('bls:') ? 'bls' : foodId ? 'custom' : 'quick',
  name,
  brand: null,
  grams,
  portionLabel: grams === null ? null : '100 g',
  portionGrams: grams === null ? null : 100,
  quantity: grams === null ? 1 : grams / 100,
  per100: null,
  nutrients: { ENERCC: grams ?? 100 },
  ...over,
});
const banana = (grams: number) => item('bls:F503100', 'Banane roh', grams);
const oats = (grams: number) => item('bls:C133000', 'Hafer Flocken', grams);

const entry = {
  id: uuidv7(),
  updatedAt: 1,
  deleted: false,
  date: '2026-12-31',
  slot: 2,
  name: 'Essen bei Freunden',
  position: 1024,
};

describe('the schema', () => {
  it('takes the least a client can send and fills the rest', () => {
    expect(planEntrySchema.parse(entry)).toEqual({
      ...entry,
      mealName: null,
      mealId: null,
      items: null,
      portions: 1,
      loggedAt: null,
    });
  });

  it('has limits', () => {
    const bad = (over: object) => planEntrySchema.safeParse({ ...entry, ...over }).success;
    expect(bad({ slot: 4 })).toBe(false);
    expect(bad({ date: '2026-02-30' })).toBe(false);
    expect(bad({ name: '  ' })).toBe(false);
    expect(bad({ name: 'x'.repeat(201) })).toBe(false);
    expect(bad({ mealName: 'x'.repeat(41) })).toBe(false);
    expect(bad({ portions: 0 })).toBe(false);
    expect(bad({ items: [] })).toBe(false);
    expect(bad({ items: Array(MAX_PLAN_ITEMS + 1).fill(oats(1)) })).toBe(false);
    expect(bad({ items: Array(MAX_PLAN_ITEMS).fill(oats(1)) })).toBe(true);
  });

  it('leaves room for the ids of the diary entries made from it', () => {
    const longest = 'x'.repeat(56);
    expect(planEntrySchema.safeParse({ ...entry, id: longest }).success).toBe(true);
    expect(planEntrySchema.safeParse({ ...entry, id: `${longest}x` }).success).toBe(false);
    expect(foodEntrySchema.shape.id.safeParse(planLogId(longest, MAX_PLAN_ITEMS - 1)).success).toBe(true);
  });

  it('is restored after the saved meals', () => {
    expect(SYNC_TABLES.indexOf('planEntries')).toBeGreaterThan(SYNC_TABLES.indexOf('meals'));
  });
});

describe('meals of the plan', () => {
  it('knows a standard meal by its name in any case, and an own one by its own', () => {
    expect(planMealOf('frühstück ', DEFAULT_MEAL_NAMES)).toEqual({ slot: 0, mealName: null });
    expect(planMealOf(' Pre-Workout', DEFAULT_MEAL_NAMES)).toEqual({ slot: 3, mealName: 'Pre-Workout' });
    const own = { slot: 3, mealName: 'Pre-Workout' };
    expect(samePlanMeal(own, { slot: 3, mealName: null }, DEFAULT_MEAL_NAMES)).toBe(false);
    expect(samePlanMeal(own, { slot: 3, mealName: 'pre-workout' }, DEFAULT_MEAL_NAMES)).toBe(true);
    // The person called the snacks that later on.
    expect(samePlanMeal(own, { slot: 3, mealName: null }, ['A', 'B', 'C', 'Pre-Workout'])).toBe(true);
  });

  it('keeps two standard meals of one name apart', () => {
    const names = ['A', 'Snack', 'Snack', 'D'];
    const at = (slot: number) => ({ slot, mealName: null });
    expect(samePlanMeal(at(1), at(2), names)).toBe(false);
    expect(samePlanMeal(at(2), at(2), names)).toBe(true);
    expect(samePlanMeal({ slot: 3, mealName: 'snack' }, at(1), names)).toBe(true);
  });

  it('counts as eaten while something of it is in the diary', () => {
    expect(isPlanLogged({ loggedAt: null }, [])).toBe(false);
    expect(isPlanLogged({ loggedAt: 5 }, [])).toBe(true);
    expect(isPlanLogged({ loggedAt: 5 }, [{ deleted: true }, { deleted: false }])).toBe(true);
    expect(isPlanLogged({ loggedAt: 5 }, [{ deleted: true }])).toBe(false);
  });

  it('finds the portions of a saved meal in what was eaten', () => {
    const meal = { items: [oats(60), banana(120)] };
    expect(portionsOfMeal(meal, [oats(90), banana(180)])).toBe(1.5);
    expect(portionsOfMeal(meal, [oats(90), banana(120)])).toBeNull();
    expect(portionsOfMeal(meal, [oats(60)])).toBeNull();
    expect(portionsOfMeal(meal, [oats(0), banana(0)])).toBeNull();
    const quick = item(null, 'Kuchen', null);
    expect(portionsOfMeal({ items: [quick] }, [{ ...quick, quantity: 2 }])).toBe(2);
    expect(portionsOfMeal({ items: [quick] }, [{ ...quick, name: 'Torte' }])).toBeNull();
    // A sixteenth of a big pot is not "a few hundredths".
    expect(portionsOfMeal({ items: [oats(1600)] }, [oats(100)])).toBe(0.0625);
    expect(planPortionsFor([oats(60)], 90)).toBe(1.5);
    expect(planPortionsFor([quick], 90)).toBeNull();
  });
});

describe('planShoppingLines', () => {
  const dish = (name: string, date: string, items: MealItem[], portions = 1): PlannedDish => ({
    name,
    date,
    items,
    portions,
  });

  it('adds up the same food over days, dishes and portions, and says what it is for', () => {
    const lines = planShoppingLines([
      dish('Haferbrei', '2027-01-02', [oats(60), banana(120)], 2),
      dish('Haferbrei', '2027-01-01', [oats(60), banana(120)]),
      dish('Shake', '2027-01-02', [banana(100)]),
    ]);
    expect(lines).toMatchObject([
      { key: 'bls:F503100', text: '4 Bananen', group: 'Obst und Gemüse', grams: 460, amount: '4' },
      { key: 'bls:C133000', text: '180 g Haferflocken', group: 'Vorrat', grams: 180 },
    ]);
    expect(lines[0]!.dishes).toEqual([
      { name: 'Haferbrei', days: ['2027-01-01', '2027-01-02'] },
      { name: 'Shake', days: ['2027-01-02'] },
    ]);
    expect(lines[0]!.origin).toBe('Haferbrei, Shake');
  });

  it('writes amounts as a person does', () => {
    const text = (...items: MealItem[]) => planShoppingLines([dish('X', '2027-01-01', items)])[0]!.text;
    expect(text(banana(120))).toBe('1 Banane');
    expect(text(banana(125))).toBe('1 Banane');
    expect(text(banana(150))).toBe('2 Bananen');
    expect(text(item('bls:E111100', 'Hühnerei roh', 180))).toBe('3 Eier');
    expect(text(item('bls:E113100', 'Hühnerei Eiklar, roh', 200))).toBe('200 g Eiklar');
    expect(text(item('bls:C352032', 'Reis poliert, gekocht', 1180))).toBe('1,2 kg Reis poliert, gekocht');
    expect(text(item('bls:M710100', 'Skyr, Frischkäse < 10 % Fett i. Tr.', 451))).toBe('455 g Skyr');
    expect(text(item('bls:M111200', 'Milch fettarm, frisch, 1,5 % Fett, pasteurisiert', 300))).toBe(
      '300 g Milch fettarm, 1,5 % Fett',
    );
    expect(text(item('bls:N110000', 'Mineralwasser', 1500))).toBe('1,5 l Mineralwasser');
    expect(text(item('bls:G568900', 'Tomate geschält, Konserve', 400))).toBe(
      '400 g Tomate geschält, Konserve',
    );
  });

  it('buys no drinking glasses', () => {
    const milk = (ml: number) =>
      item('c4', 'Milch', ml, { portionLabel: `Glas (${ml} ml)`, portionGrams: ml, quantity: 1 });
    const text = (...items: MealItem[]) =>
      planShoppingLines([dish('X', '2027-01-01', items)], new Map([['c4', 'ml']]))[0]!.text;
    expect(text(milk(250), milk(250))).toBe('500 ml Milch');
    expect(text(milk(375))).toBe('375 ml Milch');
  });

  it('counts a product in its own piece while all of them are, else it weighs', () => {
    const bar = (n: number) =>
      item('c1', 'Proteinriegel', 45 * n, { portionLabel: 'Riegel (45 g)', portionGrams: 45, quantity: n });
    const of = (...items: MealItem[]) => planShoppingLines([dish('X', '2027-01-01', items)]);
    expect(of(bar(1), bar(2))[0]!.text).toBe('3 Riegel Proteinriegel');
    expect(of(bar(1), item('c1', 'Proteinriegel', 100))[0]!.text).toBe('145 g Proteinriegel');
    const spoon = item('c2', 'Honig', 45, { portionLabel: 'Esslöffel (EL)', portionGrams: 15, quantity: 3 });
    expect(of(spoon)[0]!.text).toBe('45 g Honig');
  });

  it('takes a drink of another source in millilitres, and an amount nobody knows without one', () => {
    const lines = planShoppingLines(
      [
        dish('X', '2027-01-01', [
          item('c3', 'Haferdrink', 1000),
          item(null, 'Kuchen', null),
          item(null, 'Schnelleingabe', null),
          item(null, ' kuchen', null),
        ]),
      ],
      new Map([['c3', 'ml']]),
    );
    expect(lines.map((l) => l.text)).toEqual(['1 l Haferdrink', 'Kuchen']);
    expect(lines[1]).toMatchObject({ amount: null, grams: null, group: null });
  });

  it('knows the departments, and says so when it does not', () => {
    const at = (id: string | null, name: string) => planShopGroup({ foodId: id, name });
    expect(at('bls:M711100', 'Hüttenkäse')).toBe('Kühlregal');
    expect(at('bls:T410200', 'Lachs tiefgefroren')).toBe('Tiefkühlregal');
    expect(at('bls:G568900', 'Tomate geschält, Konserve')).toBe('Vorrat');
    expect(at('bls:E432032', 'Eierteigwaren gekocht')).toBe('Vorrat');
    expect(at('bls:Q611000', 'Butter')).toBe('Kühlregal');
    expect(at('off:1', 'Bio Vollmilch')).toBe('Kühlregal');
    expect(at('cf', 'Eiweißpulver Vanille')).toBe('Vorrat');
    expect(at('bls:X461913', 'Linsen-Eintopf')).toBeNull();
    expect(at('cf', 'Zauberkram')).toBeNull();
    const lines = planShoppingLines([
      dish('X', '2027-01-01', [item('cf', 'Zauberkram', 5), oats(5), banana(120)]),
    ]);
    expect(groupPlanLines(lines).map((g) => g.group)).toEqual(['Obst und Gemüse', 'Vorrat', null]);
  });

  it('cuts the dishes off where the field ends', () => {
    const names = Array.from({ length: 20 }, (_, i) => `${'Gericht '.repeat(4)}${i}`);
    expect(shoppingOrigin(names).length).toBeLessThanOrEqual(MAX_SHOPPING_ORIGIN);
    expect(shoppingOrigin(names)).toMatch(/ …$/);
    expect(shoppingOrigin(['x'.repeat(400)])).toHaveLength(MAX_SHOPPING_ORIGIN);
    expect(shoppingOrigin(['A', 'A', 'B'])).toBe('A, B');
  });
});

describe('sameShoppingFood', () => {
  it('sees the food behind amount, unit and plural', () => {
    expect(sameShoppingFood('Bananen', '6 Bananen')).toBe(true);
    expect(sameShoppingFood('Banane', 'Bananen')).toBe(true);
    expect(sameShoppingFood('Äpfel', '1 Apfel')).toBe(true);
    expect(sameShoppingFood('Eier', '1 Ei')).toBe(true);
    expect(sameShoppingFood('Magerquark', 'Magerquark 500 g')).toBe(true);
    expect(sameShoppingFood('Reis poliert, gekocht', '1 kg Reis')).toBe(true);
    expect(sameShoppingFood('Skyr', '2x Bio-Skyr')).toBe(true);
  });
  it('keeps different things apart', () => {
    expect(sameShoppingFood('Milch', 'Milchschokolade')).toBe(false);
    expect(sameShoppingFood('Reis poliert, gekocht', 'Kartoffeln gekocht')).toBe(false);
    expect(sameShoppingFood('Süßkartoffeln', 'Kartoffeln')).toBe(false);
    expect(sameShoppingFood('Skyr', '500 g')).toBe(false);
  });
  it('is in doubt, and says no, when a further word may name another thing', () => {
    expect(sameShoppingFood('Butter', 'Butter Kekse')).toBe(false);
    expect(sameShoppingFood('Milch', 'Milch Schokolade')).toBe(false);
    expect(sameShoppingFood('Tomaten', 'Tomaten passiert')).toBe(false);
    expect(sameShoppingFood('Tomaten', '500 g frische Tomaten')).toBe(true);
    // The group the food had is still found by the looser rule.
    expect(likeShoppingFood('Tomaten', 'Tomaten passiert')).toBe(true);
  });
});
