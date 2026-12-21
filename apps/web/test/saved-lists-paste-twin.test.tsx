import { uuidv7, type CustomFood, type Food } from '@ft/shared';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  copyFoodToClipboard,
  copySavedMealToClipboard,
  copySavedTrainingToClipboard,
  readClipboard,
  type Clipboard,
} from '@/db/clipboard';
import { UserDb } from '@/db/dexie';
import { saveTraining } from '@/db/entries';
import { readMealDraft } from '@/db/mealDraft';
import { readTrainingDraft } from '@/db/trainingDraft';
import { deleteRecord, restoreRecord, saveRecord } from '@/db/write';
import { PasteButton } from '@/features/diary/MealCard';
import { TrainingEditorPage } from '@/features/exercise/TrainingEditorPage';
import { TrainingsPage } from '@/features/exercise/TrainingsPage';
import { CustomFoodPage } from '@/features/foods/CustomFoodPage';
import { CustomFoodsPage } from '@/features/foods/CustomFoodsPage';
import { MealPage } from '@/features/meals/MealPage';
import { MealsPage } from '@/features/meals/MealsPage';
import { customToFood } from '@/foods/foodService';

/**
 * Twins (plan `2026-12-zwischenablage-pins-zielmahlzeit.md`, A): the paste icon of the three lists under
 * "Mehr" (Meals, Eigene Lebensmittel, Trainings) is one piece (`ListPasteButton`). Each list shows it in
 * its page head, last, while the clipboard holds what that list takes (a meal never a training, a training
 * never food, a single ingredient never a meal), named „„<Name>“ als neues … einfügen“, with the icon of
 * the diary's paste in a page head. A tap opens the list's "new" editor prefilled with the copy under the
 * same name; nothing is stored until "Speichern" (which is ready at once), and leaving the untouched copy
 * leaves nothing behind and asks nothing.
 *
 * Left different, with the reason: the own food editor is no device draft but a form behind
 * `/custom-food/new?copy=<id>` (the way of "Werte korrigieren"), so a paste there writes no `kv` draft.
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

/** The paste icon of a list page as the person sees it, or null; `expected` waits for it. */
async function pasteOf(kind: Kind, expected = false) {
  const Page = LISTS[kind].page;
  const view = render(<Page />);
  // The list has loaded once its rows are there (every list has one row).
  await screen.findByText(NAMES[kind], {}, LIVE);
  const header = view.container.querySelector('header')!;
  if (expected) await within(header).findByRole('button', { name: /einfügen$/ }, LIVE);
  // The clipboard is a live query of its own: give it the time the rows had.
  else await new Promise((r) => setTimeout(r, 100));
  const button = within(header).queryByRole('button', { name: /einfügen$/ });
  const head = button && {
    name: button.getAttribute('aria-label'),
    /** Last in the page head's actions, after nothing else. */
    last: button.parentElement?.lastElementChild === button,
    icon: button.querySelector('svg')?.getAttribute('class'),
  };
  return { view, button, head };
}

/** The icon of the diary's paste in a page head (`DiaryMealPage`: `PasteButton iconClassName=""`). */
function diaryPasteIcon(clip: Clipboard) {
  const view = render(
    <PasteButton
      db={sessionDb}
      clipboard={clip}
      target={{ date: '2026-12-20', meal: 0, dm: 'new' }}
      mealName="x"
      iconClassName=""
    />,
  );
  const cls = view.container.querySelector('svg')?.getAttribute('class');
  view.unmount();
  return cls;
}

describe('the paste icon of the three lists under "Mehr"', () => {
  it('nothing copied: no list shows it', async () => {
    for (const kind of KINDS) {
      const { view, button } = await pasteOf(kind);
      expect(button, kind).toBeNull();
      view.unmount();
    }
  });

  it.each(KINDS)(
    'a copied %s shows only on its own list, last in the head, one name pattern',
    async (copied) => {
      const clip = await copy[copied]();
      const shown: Record<string, unknown> = {};
      for (const kind of KINDS) {
        const { view, head } = await pasteOf(kind, kind === copied);
        shown[kind] = head && { name: head.name, last: head.last };
        if (head) expect(head.icon).toContain('lucide-clipboard-paste');
        if (head) expect(head.icon).toContain('text-primary');
        view.unmount();
      }
      expect(shown).toEqual({
        meal: copied === 'meal' ? { name: `„${NAMES.meal}“ als neues Meal einfügen`, last: true } : null,
        food:
          copied === 'food' ? { name: `„${NAMES.food}“ als neues Lebensmittel einfügen`, last: true } : null,
        training:
          copied === 'training'
            ? { name: `„${NAMES.training}“ als neues Training einfügen`, last: true }
            : null,
      });
      if (clip && clip.kind !== 'training') {
        // The same look as the diary's paste in a page head (24 px, primary).
        const { view, head } = await pasteOf(copied, true);
        expect(head?.icon).toBe(diaryPasteIcon(clip));
        view.unmount();
      }
    },
  );

  it('a copied own food deleted before pasting: no paste (as a copy whose source is gone), back with it', async () => {
    await copy.food();
    await deleteRecord(sessionDb, 'customFoods', ids.food);
    const view = render(<CustomFoodsPage />);
    const header = view.container.querySelector('header')!;
    await new Promise((r) => setTimeout(r, 300));
    expect(within(header).queryByRole('button', { name: /einfügen$/ })).toBeNull();
    await restoreRecord(sessionDb, 'customFoods', ids.food);
    expect(
      await within(header).findByRole(
        'button',
        { name: '„Magerquark“ als neues Lebensmittel einfügen' },
        LIVE,
      ),
    ).toBeTruthy();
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
    expect(button?.getAttribute('aria-label')).toBe('„Skyr Natur“ als neues Lebensmittel einfügen');
    fireEvent.click(button!);
    await waitFor(() =>
      expect(route.navigate).toEqual([
        { to: '/custom-food/$id', params: { id: 'new' }, search: { copy: off.id } },
      ]),
    );
    cleanup();
    route.params = { id: 'new' };
    route.search = { copy: off.id };
    render(<CustomFoodPage />);
    expect(((await screen.findByLabelText('Name', {}, LIVE)) as HTMLInputElement).value).toBe('Skyr Natur');
    // A product's barcode comes along, as with "Werte korrigieren".
    expect((screen.getByLabelText('Barcode (optional)') as HTMLInputElement).value).toBe('4001234567890');
    expect(screen.getByText('Kopie von „Skyr Natur“')).toBeTruthy();
  });
});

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
    render(<Editor />);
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
      expect(((await screen.findByLabelText('Name', {}, LIVE)) as HTMLInputElement).value).toBe(NAMES[kind]);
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
      expect(await counts()).toEqual(before);
    },
  );

  it.each(KINDS)('%s: a changed name asks before leaving, "Speichern" stores a second one', async (kind) => {
    const before = await counts();
    const to = await pasteAndOpen(kind);
    const field = await screen.findByLabelText('Name', {}, LIVE);
    fireEvent.change(field, { target: { value: `${NAMES[kind]} 2` } });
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
