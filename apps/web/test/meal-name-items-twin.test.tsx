import { uuidv7 } from '@ft/shared';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HeaderMealPicker } from '@/components/HeaderMealPicker';
import { UserDb } from '@/db/dexie';
import { applyLogTarget, prepareMealTarget, readDay, readMealChoice, type MealPick } from '@/db/diaryMeals';
import { saveSettings } from '@/db/settings';
import { logFoodEntry } from '@/db/entries';
import { MealNameMenu } from '@/features/diary/MealNameMenu';
import { mealNameChoices } from '@/lib/meals';

/*
 * One list of names (owner 2026-12-21, A to C): the name picker of a diary meal (`MealNameMenu`) and the new
 * meals of the target picker (`HeaderMealPicker`) are both `MealNameItems`, so they list the same names in the
 * same order; the target picker leaves out the names the day has. A new meal picked there by its name is
 * written with that name; without one the automatic name still holds.
 */

vi.mock('@/app/session', () => ({ useDb: () => db }));
vi.mock('@/lib/notify', () => {
  const fn = Object.assign(() => 0, { success: () => 0, error: () => 0, undo: () => 0, dismiss: () => {} });
  return { notify: fn, notifyCopied: () => 0, ACTION_MS: 10_000 };
});

const DAY = '2026-12-21';
const EMPTY_DAY = '2026-12-22';
let db: UserDb;
beforeEach(async () => {
  db = new UserDb(`meal-names-${uuidv7()}`);
  await saveSettings(db, { customMealNames: ['Kuchen bei Oma', 'Brunch'] });
});
afterEach(() => cleanup());

/** One entry in the morning: the day has "Frühstück". */
async function breakfast() {
  const target = await prepareMealTarget(
    db,
    { date: DAY, meal: 0, dm: 'new' },
    Date.parse(`${DAY}T08:00:00`),
  );
  await logFoodEntry(
    db,
    {
      foodId: 'bls:E',
      source: 'bls',
      name: 'Ei',
      brand: null,
      grams: 60,
      portionLabel: '1 g',
      portionGrams: 1,
      quantity: 60,
      per100: { ENERCC: 150 },
      nutrients: { ENERCC: 90 },
      meal: target.meal,
      mealId: null,
      aiAnalysisId: null,
    },
    DAY,
    target,
  );
}

/** The texts of the open menu's items, separators as "|". */
function items(): string[] {
  const menu = screen.getByRole('menu');
  return [...menu.querySelectorAll('[role=menuitem], [role=menuitemcheckbox], [role=separator]')].map((el) =>
    el.getAttribute('role') === 'separator' ? '|' : el.textContent!.trim(),
  );
}

async function nameMenuItems(): Promise<string[]> {
  const meal = (await readDay(db, DAY))[0]!;
  const view = render(<MealNameMenu meal={meal} place="card" />);
  fireEvent.pointerDown(await screen.findByRole('button', { name: `${meal.name}, Name ändern` }), {
    button: 0,
    ctrlKey: false,
  });
  await screen.findByRole('menu');
  await waitFor(() => expect(items()).toContain('Brunch'));
  const list = items();
  view.unmount();
  return list;
}

/** The target picker's items after the day's meals (and their separator), and what a tap picks. */
async function pickerItems(date: string, onChange: (pick: MealPick) => void = () => {}) {
  const day = await readDay(db, date);
  render(<HeaderMealPicker date={date} meal={0} dm="new" onChange={onChange} />);
  fireEvent.pointerDown(await screen.findByRole('button', { name: /^Mahlzeit: / }), {
    button: 0,
    ctrlKey: false,
  });
  await screen.findByRole('menu');
  await waitFor(() => expect(items()).toContain('Brunch'));
  return items().slice(day.length === 0 ? 0 : day.length + 1);
}

describe('the name picker and the target picker list the same names', () => {
  it('in the same order; the target picker leaves out the names the day has', async () => {
    await breakfast();
    const names = await nameMenuItems();
    expect(names).toEqual([
      'Frühstück',
      'Mittagessen',
      'Abendessen',
      'Snacks',
      '|',
      'Kuchen bei Oma',
      'Brunch',
      '|',
      'Eigener Name',
    ]);
    // A day without meals: exactly the same list.
    expect(await pickerItems(EMPTY_DAY)).toEqual(names);
    cleanup();
    // The day has "Frühstück": every other name, the automatic one ("Mittagessen") first and chosen.
    expect(await pickerItems(DAY)).toEqual(names.filter((n) => n !== 'Frühstück'));
    const chosen = within(screen.getByRole('menu')).getAllByRole('menuitemcheckbox', { checked: true });
    expect(chosen.map((el) => el.textContent!.trim())).toEqual(['Mittagessen']);
  });

  it('a tap on a name picks a new meal with it; the automatic name picks none of its own', async () => {
    await breakfast();
    const picks: MealPick[] = [];
    await pickerItems(DAY, (p) => picks.push(p));
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Kuchen bei Oma' }));
    fireEvent.pointerDown(screen.getByRole('button', { name: /^Mahlzeit: / }), { button: 0, ctrlKey: false });
    fireEvent.click(await screen.findByRole('menuitemcheckbox', { name: 'Mittagessen' }));
    expect(picks).toEqual([
      { meal: 1, dm: 'new', name: 'Kuchen bei Oma' },
      { meal: 1, dm: 'new' },
    ]);
  });

  it('once the day has every standard name, the automatic "Weitere Mahlzeit" comes first', () => {
    const settings = {
      mealNames: ['Frühstück', 'Mittagessen', 'Abendessen', 'Snacks'],
      customMealNames: ['Brunch'],
    };
    expect(
      mealNameChoices(settings, {
        hide: ['Frühstück', 'Mittagessen', 'Abendessen', 'Snacks'],
        first: 'Weitere Mahlzeit',
      }),
    ).toEqual({ standard: ['Weitere Mahlzeit'], own: ['Brunch'] });
  });
});

describe('a new meal picked by its name', () => {
  it('is written with that name and shown with it; without a name the automatic one holds', async () => {
    await breakfast();
    const choice = await readMealChoice(db, { date: DAY, meal: 0, dm: 'new', name: 'Snacks' });
    expect(choice.current).toMatchObject({ id: 'new', name: 'Snacks', slot: 3, eatenAt: null });

    const named = await prepareMealTarget(db, { date: DAY, meal: 0, dm: 'new', name: 'Snacks' });
    await applyLogTarget(db, named);
    expect(named.create?.name).toBe('Snacks');
    expect((await db.diaryMeals.get(named.diaryMealId!))?.name).toBe('Snacks');

    const automatic = await prepareMealTarget(db, { date: DAY, meal: 0, dm: 'new' });
    expect(automatic.create?.name).toBe('Mittagessen');
    expect((await readMealChoice(db, { date: DAY, meal: 0, dm: 'new' })).current.name).toBe('Mittagessen');
  });
});
