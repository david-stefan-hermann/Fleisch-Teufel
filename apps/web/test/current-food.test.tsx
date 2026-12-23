import { uuidv7, type Food, type FoodEntry, type MealItem } from '@ft/shared';
import { cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { currentFoods, currentMeals } from '@/db/currentFood';
import { UserDb } from '@/db/dexie';
import { draftFromMeal, isDirty } from '@/db/mealDraft';
import { mealSuggestions, NEXT_MEAL_KEY } from '@/db/suggestions';
import { deleteRecord, patchRecord, saveRecord } from '@/db/write';
import { MealsPage } from '@/features/meals/MealsPage';
import {
  filterTabRows,
  frequentRows,
  pinnedFoods,
  recentAndFrequent,
  recentRows,
  searchLocal,
} from '@/foods/foodService';

/**
 * A food that was renamed or corrected after it was logged or put into a saved meal: every list that offers it
 * again shows and logs it as it is now (`db/currentFood.ts`); the diary keeps what was logged.
 */

vi.mock('@/app/session', () => ({ useDb: () => db }));
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children?: ReactNode }) => <a href="/">{children}</a>,
  useNavigate: () => vi.fn(),
  useRouter: () => ({ history: { length: 1, back: vi.fn(), go: vi.fn() } }),
}));

const TODAY = '2026-12-20';
const OLD = 'Ultrapure Creatine Neutral Flavour';
let db: UserDb;
let own: string;

beforeEach(async () => {
  db = new UserDb(`cf-${uuidv7()}`);
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      throw new TypeError('offline');
    }),
  );
  own = uuidv7();
  await saveRecord(db, 'customFoods', {
    id: own,
    name: OLD,
    brand: 'ESN',
    barcode: null,
    unit: 'g',
    nutrients: { ENERCC: 100, PROT625: 10 },
    portions: [{ label: 'Portion', grams: 3.5 }],
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const item = (foodId: string, name = OLD): MealItem => ({
  foodId,
  source: foodId.startsWith('off:') ? 'off' : 'custom',
  name,
  brand: 'ESN',
  grams: 50,
  portionLabel: '1 g',
  portionGrams: 1,
  quantity: 50,
  per100: { ENERCC: 100, PROT625: 10 },
  nutrients: { ENERCC: 50, PROT625: 5 },
});

async function log(foodId: string, date: string, loggedAt: number, name = OLD) {
  const id = uuidv7();
  await saveRecord(db, 'foodEntries', {
    ...item(foodId, name),
    id,
    date,
    loggedAt,
    meal: 0,
    mealId: null,
    aiAnalysisId: null,
    groupId: null,
    groupName: null,
    photoId: null,
    photoIds: null,
    note: null,
    diaryMealId: null,
  } as Omit<FoodEntry, 'updatedAt' | 'deleted'>);
  return id;
}

const edit = (patch = {}) =>
  patchRecord(db, 'customFoods', own, {
    name: 'Kreatin',
    brand: 'Eigenmarke',
    nutrients: { ENERCC: 200, PROT625: 10 },
    ...patch,
  });

async function tabs(pinned: string[] = []) {
  const h = await recentAndFrequent(db, TODAY);
  const pins = pinned.map((ref) => ({ kind: 'food' as const, ref, name: OLD }));
  return {
    h,
    recent: recentRows(h.recent),
    frequent: frequentRows({ ...h, pins, foods: await pinnedFoods(db, pinned), meals: [] }),
  };
}

const NOW = { name: 'Kreatin', brand: 'Eigenmarke' };

describe('"Häufig" and "Kürzlich" after a change of the food', () => {
  it('show its name, brand and values of now at the last amount, pinned or not', async () => {
    await log(own, '2026-12-18', 1);
    await log(own, '2026-12-19', 2);
    await edit();
    const row = {
      kind: 'recent',
      recent: {
        ...NOW,
        count: 2,
        // What "+" logs and the right swipe copies.
        last: { ...NOW, grams: 50, per100: { ENERCC: 200, PROT625: 10 }, nutrients: { ENERCC: 100 } },
      },
    };
    expect((await tabs()).frequent).toMatchObject([row]);
    const { recent, frequent } = await tabs([own]);
    expect(frequent).toMatchObject([row]);
    expect(recent).toMatchObject([row]);
    // The text filter of a tab finds the name shown, not the old one.
    expect(filterTabRows('kreatin', frequent)).toHaveLength(1);
    expect(filterTabRows('ultrapure', frequent)).toHaveLength(0);
  });

  it('leave the logged entries as they are', async () => {
    const id = await log(own, '2026-12-19', 1);
    await edit();
    await tabs();
    expect(await db.foodEntries.get(id)).toMatchObject({
      name: OLD,
      brand: 'ESN',
      nutrients: { ENERCC: 50 },
    });
  });

  it('follow a product this device got anew; a deleted food keeps the name it was logged with last', async () => {
    await db.foodCache.put({
      ...({ id: 'off:1', source: 'off', sourceId: '1', name: 'Milch neu', nameEn: null } as Food),
      brand: null,
      group: null,
      unit: 'ml',
      nutrients: { ENERCC: 47 },
      portions: [],
      lastUsedAt: 0,
    });
    await log('off:1', '2026-12-18', 1, 'Milch alt');
    await log(own, '2026-12-17', 2);
    await log(own, '2026-12-18', 3, 'Zuletzt');
    await deleteRecord(db, 'customFoods', own);
    const { recent } = await tabs();
    expect(recent.map((r) => r.kind === 'recent' && r.recent.name)).toEqual(['Zuletzt', 'Milch neu']);
  });
});

describe('saved meals with a changed food', () => {
  const saveMeal = async () => {
    const id = uuidv7();
    await saveRecord(db, 'meals', {
      id,
      name: 'Shake',
      items: [item(own)],
      photoId: null,
      cookedGrams: null,
    });
    return (await db.meals.get(id))!;
  };

  it('take its name, brand and values at the amount of the ingredient; the record stays', async () => {
    const stored = await saveMeal();
    await edit();
    const [meal] = await currentMeals(db, [stored]);
    expect(meal!.items[0]).toMatchObject({ ...NOW, grams: 50, quantity: 50, nutrients: { ENERCC: 100 } });
    expect(await db.meals.get(stored.id)).toEqual(stored);
    // An open draft with the old copy is no unsaved change, another amount is one.
    const draft = draftFromMeal(stored);
    expect(isDirty(draft, meal!)).toBe(false);
    expect(isDirty({ ...draft, items: [{ ...draft.items[0]!, quantity: 60, grams: 60 }] }, meal!)).toBe(true);
  });

  it('stay the same objects while nothing changed (also with the keys in another order)', async () => {
    const stored = await saveMeal();
    await patchRecord(db, 'customFoods', own, { nutrients: { PROT625: 10, ENERCC: 100 } });
    expect((await currentMeals(db, [stored]))[0]).toBe(stored);
  });

  it('are found in the search by the name of now', async () => {
    await saveMeal();
    await searchLocal(db, 'ultrapure', 40, undefined, { meals: true });
    await edit();
    const kinds = async (q: string) =>
      (await searchLocal(db, q, 40, undefined, { meals: true })).rows.map((r) => r.kind).sort();
    expect(await kinds('kreatin')).toEqual(['food', 'meal']);
    expect(await kinds('ultrapure')).toEqual([]);
  });

  it('show it on /meals, also when the change arrives while the page is open', async () => {
    await saveMeal();
    render(<MealsPage />);
    await screen.findByText(new RegExp(OLD));
    await edit();
    await screen.findByText(/Kreatin/);
    expect(screen.queryByText(new RegExp(OLD))).toBeNull();
  });
});

it('"Zuletzt" in the diary offers the food as it is now', async () => {
  await log(own, '2026-12-19', new Date('2026-12-19T08:00').getTime());
  await edit();
  const [s] = await mealSuggestions(db, TODAY, NEXT_MEAL_KEY);
  expect(s).toMatchObject({ ...NOW, items: [{ ...NOW, grams: 50, nutrients: { ENERCC: 100 } }] });
});

it('many foods at once (read as a whole table) come as they are now, deleted ones not', async () => {
  const ids = Array.from({ length: 60 }, () => uuidv7());
  const offIds = ids.map((_, i) => `off:${i}`);
  for (const [i, id] of ids.entries()) {
    await saveRecord(db, 'customFoods', {
      id,
      name: `Eigen ${i}`,
      brand: null,
      barcode: null,
      unit: 'g',
      nutrients: { ENERCC: i },
      portions: [],
    });
    await db.foodCache.put({
      ...({ id: offIds[i], source: 'off', sourceId: `${i}`, name: `Produkt ${i}`, nameEn: null } as Food),
      brand: null,
      group: null,
      unit: 'g',
      nutrients: { ENERCC: i },
      portions: [],
      lastUsedAt: 0,
    });
  }
  await deleteRecord(db, 'customFoods', ids[0]!);
  const foods = await currentFoods(db, [...ids, ...offIds, null, 'bls:1', 'off:unknown']);
  expect(foods.has(ids[0]!)).toBe(false);
  expect(foods.get(ids[59]!)?.name).toBe('Eigen 59');
  expect(foods.get('off:0')?.name).toBe('Produkt 0');
  expect(foods.has('off:unknown')).toBe(false);
});
