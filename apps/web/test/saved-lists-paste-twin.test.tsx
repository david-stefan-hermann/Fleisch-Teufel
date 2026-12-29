import { uuidv7, type CustomFood, type Food } from '@ft/shared';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  copyFoodToClipboard,
  copySavedMealToClipboard,
  copySavedTrainingToClipboard,
  copySportToClipboard,
  readClipboard,
} from '@/db/clipboard';
import { UserDb } from '@/db/dexie';
import { saveTraining } from '@/db/entries';
import { foodDrafts } from '@/db/foodDraft';
import { readMealDraft } from '@/db/mealDraft';
import { readTrainingDraft } from '@/db/trainingDraft';
import { deleteRecord, restoreRecord, saveRecord } from '@/db/write';
import { CustomSportsPage } from '@/features/exercise/CustomSportsPage';
import { TrainingEditorPage } from '@/features/exercise/TrainingEditorPage';
import { TrainingsPage } from '@/features/exercise/TrainingsPage';
import { CustomFoodPage } from '@/features/foods/CustomFoodPage';
import { CustomFoodsPage } from '@/features/foods/CustomFoodsPage';
import { MealPage } from '@/features/meals/MealPage';
import { MealsPage } from '@/features/meals/MealsPage';
import { customToFood } from '@/foods/foodService';
import { IconPaste } from '@/components/icons';
import { anatomy, lucideOf, openMenu } from './headMenu';
import { renameTo, shownName } from './rename';

/**
 * Twins (plan `2026-12-zwischenablage-pins-zielmahlzeit.md`, A; plan `2026-12-koepfe-ein-menue.md`, H1
 * "Paste"): the paste of the lists under "Mehr" (Meals, Eigene Lebensmittel, Trainings, Eigene
 * Sportarten) is one piece (`ListPasteMenu`). Each list shows a ⋯ in its page head only while the clipboard holds what that list
 * takes (a meal never a training, a training never food, a single ingredient never a meal), with the one
 * item „„<Name>“ als neues … einfügen“ (`IconPaste`). The item opens the list's "new" editor prefilled with the copy under the
 * same name; nothing is stored until "Speichern" (which is ready at once), and leaving the untouched copy
 * leaves nothing behind and asks nothing.
 *
 * Left different, with the reason: the own food's paste goes through `/custom-food/new?copy=<id>` (the way of
 * "Werte korrigieren"), which starts the draft and goes on to it; the other two start theirs on the list.
 * A sport has no editor page: its paste opens the dialog of its list (`custom-sports.test.tsx`), and a copied
 * sport is taken by Trainings too, as any single training.
 */

vi.mock('@/app/session', () => ({ useDb: () => sessionDb }));
const route = vi.hoisted(() => ({
  params: {} as Record<string, string>,
  search: {} as Record<string, unknown>,
  navigate: [] as unknown[],
}));
type BlockArgs = { current: { pathname: string }; next: { pathname: string; search: unknown } };
const blocker = vi.hoisted(() => ({
  status: 'idle' as const,
  reset: () => {},
  proceed: () => {},
  shouldBlock: null as null | ((a: BlockArgs) => boolean),
}));
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, 'aria-label': label }: { children?: ReactNode; 'aria-label'?: string }) => (
    <a href="#" aria-label={label}>
      {children}
    </a>
  ),
  useNavigate: () => (to: unknown) => {
    route.navigate.push(to);
    return Promise.resolve();
  },
  useParams: () => route.params,
  useSearch: () => route.search,
  useBlocker: (opts: { shouldBlockFn: (a: BlockArgs) => boolean }) => {
    blocker.shouldBlock = opts.shouldBlockFn;
    return blocker;
  },
  useRouter: () => ({ history: { length: 1, back: vi.fn(), go: vi.fn() } }),
}));
vi.mock('@/hooks/useAiStatus', () => ({ useAiStatus: () => 'off' }));
vi.mock('@/components/DayNote', () => ({ DayNote: () => null }));
// Leaving an untouched new meal drops its draft: the page behind would then say "nicht gefunden".
vi.mock('@/components/NotFoundPage', () => ({ NotFoundPage: () => <p>nicht gefunden</p> }));

let sessionDb: UserDb;
const ids = { meal: '', training: '', food: '' };
const LIVE = { timeout: 5_000 };

const own: Omit<CustomFood, 'updatedAt' | 'deleted'> = {
  id: '',
  name: 'Magerquark',
  brand: 'Hof',
  barcode: '4000000000017',
  unit: 'g',
  nutrients: { ENERCC: 67, PROT625: 12, CHO: 4, FAT: 0.2 },
  portions: [{ label: 'Becher', grams: 250 }],
};

beforeEach(async () => {
  sessionDb = new UserDb(`paste-twin-${uuidv7()}`);
  route.params = {};
  route.search = {};
  route.navigate.length = 0;
  blocker.shouldBlock = null;
  ids.meal = uuidv7();
  await saveRecord(sessionDb, 'meals', {
    id: ids.meal,
    name: 'Overnight Oats',
    photoId: 'photo-1',
    cookedGrams: null,
    items: [
      {
        foodId: 'bls:H',
        source: 'bls',
        name: 'Haferflocken',
        brand: null,
        grams: 60,
        portionLabel: '1 g',
        portionGrams: 1,
        quantity: 60,
        per100: { ENERCC: 370 },
        nutrients: { ENERCC: 222 },
      },
    ],
  });
  ids.training = await saveTraining(sessionDb, {
    name: 'Beintag',
    items: [
      { typeKey: 'strength', typeName: 'Krafttraining', minutes: 30, intensity: 'moderate', note: null },
    ],
  });
  ids.food = uuidv7();
  await saveRecord(sessionDb, 'customFoods', { ...own, id: ids.food } as CustomFood);
});
afterEach(() => cleanup());

const copy = {
  meal: async () => copySavedMealToClipboard(sessionDb, (await sessionDb.meals.get(ids.meal))!),
  food: async () =>
    copyFoodToClipboard(sessionDb, customToFood((await sessionDb.customFoods.get(ids.food))!), {
      portionLabel: 'Becher',
      portionGrams: 250,
      quantity: 1,
    }),
  training: async () =>
    copySavedTrainingToClipboard(
      sessionDb,
      (await sessionDb.exerciseTemplates.get(ids.training))!,
      () => ({ met: { moderate: 5 } }),
      80,
    ),
};
const NAMES = { meal: 'Overnight Oats', food: 'Magerquark', training: 'Beintag' };
const LISTS = {
  meal: { page: MealsPage, title: 'Meals', noun: 'neues Meal' },
  food: { page: CustomFoodsPage, title: 'Eigene Lebensmittel', noun: 'neues Lebensmittel' },
  training: { page: TrainingsPage, title: 'Trainings', noun: 'neues Training' },
} as const;
type Kind = keyof typeof LISTS;
const KINDS = Object.keys(LISTS) as Kind[];

/**
 * The paste of a list page as the person sees it: the head's ⋯ (null when there is none) and, opened, its
 * items; `expected` waits for the ⋯. `button` is the paste item of the open menu.
 */
async function pasteOf(kind: Kind, expected = false) {
  const Page = LISTS[kind].page;
  const view = render(<Page />);
  // The list has loaded once its rows are there (every list has one row).
  await screen.findByText(NAMES[kind], {}, LIVE);
  const header = view.container.querySelector('header')!;
  const label = `Aktionen für ${LISTS[kind].title}`;
  if (expected) await within(header).findByRole('button', { name: label }, LIVE);
  // The clipboard is a live query of its own: give it the time the rows had.
  else await new Promise((r) => setTimeout(r, 100));
  const trigger = within(header).queryByRole('button', { name: label });
  if (!trigger) return { view, button: null, head: null };
  // The ⋯ is the only control of the head after the back arrow.
  const alone =
    within(header)
      .queryAllByRole('button')
      .filter((b) => b.getAttribute('aria-label') !== 'Zurück').length === 1;
  const menu = await openMenu(header, label);
  const items = anatomy(menu);
  const button = within(menu).getByRole('menuitem');
  return { view, button, head: { items, alone } };
}

describe('the paste of the lists under "Mehr"', () => {
  it('nothing copied: no list shows it', async () => {
    for (const kind of KINDS) {
      const { view, button } = await pasteOf(kind);
      expect(button, kind).toBeNull();
      view.unmount();
    }
  });

  it.each(KINDS)(
    'a copied %s shows a ⋯ only on its own list, its one item, one name pattern',
    async (copied) => {
      await copy[copied]();
      const shown: Record<string, unknown> = {};
      for (const kind of KINDS) {
        const { view, head } = await pasteOf(kind, kind === copied);
        shown[kind] = head && { items: head.items, alone: head.alone };
        view.unmount();
      }
      const item = (text: string) => ({
        alone: true,
        items: [{ kind: 'menuitem', text, icon: lucideOf(<IconPaste />), red: false, disabled: false }],
      });
      expect(shown).toEqual({
        meal: copied === 'meal' ? item(`„${NAMES.meal}“ als neues Meal einfügen`) : null,
        food: copied === 'food' ? item(`„${NAMES.food}“ als neues Lebensmittel einfügen`) : null,
        training: copied === 'training' ? item(`„${NAMES.training}“ als neues Training einfügen`) : null,
      });
    },
  );

  it('a copied sport shows it on Eigene Sportarten and Trainings, nothing else shows it on the sports', async () => {
    const id = uuidv7();
    await saveRecord(sessionDb, 'exerciseTypes', { id, name: 'Paddeln', met: 6 });
    const itemOfSports = async () => {
      const view = render(<CustomSportsPage />);
      await screen.findByText('Paddeln', {}, LIVE);
      await new Promise((r) => setTimeout(r, 100));
      const header = view.container.querySelector('header')!;
      const label = 'Aktionen für Eigene Sportarten';
      const items = within(header).queryByRole('button', { name: label })
        ? anatomy(await openMenu(header, label))
        : null;
      view.unmount();
      return items;
    };
    for (const kind of KINDS) {
      await copy[kind]();
      expect(await itemOfSports(), kind).toBeNull();
    }
    await copySportToClipboard(
      sessionDb,
      { typeKey: id, name: 'Paddeln', type: { met: { moderate: 6 } }, minutes: 30, intensity: 'moderate' },
      80,
    );
    const item = (text: string) => [
      { kind: 'menuitem', text, icon: lucideOf(<IconPaste />), red: false, disabled: false },
    ];
    expect(await itemOfSports()).toEqual(item('„Paddeln“ als neue Sportart einfügen'));
    for (const kind of KINDS) {
      const { view, head } = await pasteOf(kind, kind === 'training');
      expect(head?.items, kind).toEqual(
        kind === 'training' ? item('„Paddeln“ als neues Training einfügen') : undefined,
      );
      view.unmount();
    }
  });

  it('a copied own food deleted before pasting: no paste (as a copy whose source is gone), back with it', async () => {
    await copy.food();
    await deleteRecord(sessionDb, 'customFoods', ids.food);
    const view = render(<CustomFoodsPage />);
    const header = view.container.querySelector('header')!;
    await new Promise((r) => setTimeout(r, 300));
    expect(within(header).queryByRole('button', { name: 'Aktionen für Eigene Lebensmittel' })).toBeNull();
    await restoreRecord(sessionDb, 'customFoods', ids.food);
    await within(header).findByRole('button', { name: 'Aktionen für Eigene Lebensmittel' }, LIVE);
    const menu = await openMenu(header, 'Aktionen für Eigene Lebensmittel');
    expect(within(menu).getByRole('menuitem').textContent?.trim()).toBe(
      '„Magerquark“ als neues Lebensmittel einfügen',
    );
  });

  it('a BLS or Open Food Facts food is taken by the own foods list (as "Werte korrigieren")', async () => {
    const off: Food = {
      id: 'off:4001',
      source: 'off',
      sourceId: '4001234567890',
      name: 'Skyr Natur',
      nameEn: null,
      brand: 'Molkerei',
      group: null,
      unit: 'g',
      nutrients: { ENERCC: 63 },
      portions: [],
      imageUrl: null,
    };
    await sessionDb.foodCache.put({ ...off, lastUsedAt: Date.now() });
    await copyFoodToClipboard(sessionDb, off, { portionLabel: '100 g', portionGrams: 100, quantity: 1 });
    const { button } = await pasteOf('food', true);
    expect(button?.textContent?.trim()).toBe('„Skyr Natur“ als neues Lebensmittel einfügen');
    fireEvent.click(button!);
    await waitFor(() =>
      expect(route.navigate).toEqual([
        { to: '/custom-food/$id', params: { id: 'new' }, search: { copy: off.id } },
      ]),
    );
    cleanup();
    route.params = { id: 'new' };
    route.search = { copy: off.id };
    await openStarted();
    expect(await shownName(LIVE)).toBe('Skyr Natur');
    // A product's barcode comes along, as with "Werte korrigieren".
    expect((screen.getByLabelText('Barcode (optional)') as HTMLInputElement).value).toBe('4001234567890');
    expect(screen.getByText('Kopie von „Skyr Natur“')).toBeTruthy();
  });
});

/** `/custom-food/new` starts the draft and goes on to it in place: opens it, as the router would. */
async function openStarted(): Promise<string> {
  route.navigate.length = 0;
  render(<CustomFoodPage />);
  await waitFor(() => expect(route.navigate).toHaveLength(1), LIVE);
  const to = route.navigate[0] as { params: { id: string }; search: object; replace: boolean };
  expect(to.replace).toBe(true);
  cleanup();
  route.params = to.params;
  route.search = { ...to.search };
  render(<CustomFoodPage />);
  return to.params.id;
}

describe('a tap opens the "new" editor prefilled; nothing is stored until "Speichern"', () => {
  /** Taps the list's paste icon and opens the page it navigated to, as the router would. */
  async function pasteAndOpen(kind: Kind) {
    await copy[kind]();
    const { button } = await pasteOf(kind, true);
    fireEvent.click(button!);
    await waitFor(() => expect(route.navigate).toHaveLength(1));
    const to = route.navigate[0] as {
      to: string;
      params: Record<string, string>;
      search?: Record<string, unknown>;
    };
    cleanup();
    route.params = to.params;
    route.search = to.search ?? {};
    const Editor = {
      '/meals/$mealId': MealPage,
      '/trainings/$templateId': TrainingEditorPage,
      '/custom-food/$id': CustomFoodPage,
    }[to.to]!;
    if (kind === 'food') to.params = { id: await openStarted() };
    else render(<Editor />);
    return to;
  }
  const counts = async () => ({
    meals: await sessionDb.meals.count(),
    trainings: await sessionDb.exerciseTemplates.count(),
    foods: await sessionDb.customFoods.count(),
    outbox: await sessionDb.outbox.count(),
  });

  it.each(KINDS)(
    '%s: same name, its parts, "Speichern" ready, leaving untouched leaves nothing',
    async (kind) => {
      const before = await counts();
      const to = await pasteAndOpen(kind);
      expect(to.to).toBe(
        { meal: '/meals/$mealId', training: '/trainings/$templateId', food: '/custom-food/$id' }[kind],
      );
      // The same name, never "(Kopie)".
      expect(await shownName(LIVE)).toBe(NAMES[kind]);
      // Its parts (an ingredient, an activity, the own food's portion).
      expect(
        screen.getAllByText({ meal: 'Haferflocken', training: 'Krafttraining', food: 'Becher' }[kind]).length,
      ).toBeGreaterThan(0);
      expect(screen.getByRole('button', { name: 'Speichern' }).hasAttribute('disabled')).toBe(false);
      expect(await counts()).toEqual(before);
      // The copied clipboard stays (pasting never empties it).
      expect(await readClipboard(sessionDb)).not.toBeNull();

      // Leaving the untouched copy: no question, and no draft left behind.
      expect(
        blocker.shouldBlock!({ current: { pathname: to.to }, next: { pathname: '/more', search: {} } }),
      ).toBe(false);
      if (kind === 'meal')
        await waitFor(() => expect(readMealDraft(sessionDb, to.params.mealId!)).resolves.toBeNull());
      if (kind === 'training')
        await waitFor(() => expect(readTrainingDraft(sessionDb, to.params.templateId!)).resolves.toBeNull());
      if (kind === 'food')
        await waitFor(() => expect(foodDrafts.read(sessionDb, to.params.id!)).resolves.toBeNull());
      expect(await counts()).toEqual(before);
    },
  );

  it.each(KINDS)('%s: a changed name asks before leaving, "Speichern" stores a second one', async (kind) => {
    const before = await counts();
    const to = await pasteAndOpen(kind);
    await renameTo(`${NAMES[kind]} 2`, LIVE);
    await waitFor(() =>
      expect(
        blocker.shouldBlock!({ current: { pathname: to.to }, next: { pathname: '/more', search: {} } }),
      ).toBe(true),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }));
    const table = {
      meal: sessionDb.meals,
      training: sessionDb.exerciseTemplates,
      food: sessionDb.customFoods,
    }[kind];
    await waitFor(
      async () => expect((await table.toArray()).map((r) => r.name).sort()).toContain(`${NAMES[kind]} 2`),
      LIVE,
    );
    const names = (await table.toArray()).map((r) => r.name);
    expect(names).toContain(NAMES[kind]);
    const after = await counts();
    expect(after[{ meal: 'meals', training: 'trainings', food: 'foods' }[kind] as 'meals']).toBe(
      before[{ meal: 'meals', training: 'trainings', food: 'foods' }[kind] as 'meals'] + 1,
    );
    if (kind === 'meal') {
      // The meal's photo went along (shared by id).
      const copyRec = (await sessionDb.meals.toArray()).find((m) => m.name === `${NAMES.meal} 2`);
      expect(copyRec?.photoId).toBe('photo-1');
    }
    if (kind === 'food') {
      // A copy of an own food takes no barcode, the rest of its values.
      const copyRec = (await sessionDb.customFoods.toArray()).find((f) => f.name === `${NAMES.food} 2`);
      expect(copyRec).toMatchObject({ barcode: null, brand: 'Hof', portions: own.portions });
    }
  });
});
