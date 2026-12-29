import { targetsForDate, uuidv7, type Meal, type MealItem } from '@ft/shared';
import { headItems } from './headMenu';
import { takeBack } from './shoppingUndo';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { markBeforeTitle, pinMark, rowName } from './fixtures/pin-mark';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ItemList } from '@/components/ItemRow';
import { UserDb } from '@/db/dexie';
import { saveTraining } from '@/db/entries';
import { readMealDraft } from '@/db/mealDraft';
import { readTrainingDraft } from '@/db/trainingDraft';
import { MealEditor } from '@/features/meals/MealEditor';
import { setPinned } from '@/db/pins';
import { patchRecord, saveRecord } from '@/db/write';
import { TrainingEditorPage } from '@/features/exercise/TrainingEditorPage';
import { TrainingLogView } from '@/features/exercise/TrainingLogView';
import { TrainingSearchPage } from '@/features/exercise/TrainingSearchPage';
import { TrainingsPage } from '@/features/exercise/TrainingsPage';
import { MealRow } from '@/features/foods/AddFoodPage';
import { MealItemCard } from '@/features/meals/IngredientCard';
import { MealAddView } from '@/features/meals/MealAddView';
import { MealLogEditor } from '@/features/meals/MealLogEditor';
import { MealsPage } from '@/features/meals/MealsPage';
import { CustomFoodsPage } from '@/features/foods/CustomFoodsPage';
import { CustomSportsPage } from '@/features/exercise/CustomSportsPage';
import { ALL_LISTS } from '@/features/shopping/actions';
import { ShoppingListsPage } from '@/features/shopping/ShoppingListsPage';
import { usePinIndex } from '@/hooks/usePins';
import { useRowSwipe } from '@/hooks/useRowSwipe';

/** The pin index is a live query: under the full parallel suite it answers later than the default 1 s. */
const LIVE = { timeout: 5_000 };

/**
 * Twins (owner: "the same kind of thing looks and behaves the same"): a row of Mehr → Meals and a row of
 * Mehr → Trainings have one anatomy. Each is a link with the saved thing's picture first (named "Meal" /
 * "Training"), the pin mark fixed before the title, the left swipe that deletes, and the right swipe that
 * copies and pins (its keyboard buttons). Both lists put the pinned first and settle that order only when
 * the page opens again (plan D5, `usePinSnapshot`).
 *
 * The training side is plan block 4 (`docs/plans/2026-12-anpinnen-wischen-suche.md`). The same test holds
 * three more pairs to the same anatomy (pin, mark, copy, swipe):
 *
 * - a saved meal in the food search (`MealRow`) and a saved training in the training search; a sport row
 *   is the food row's twin without a picture;
 * - "Meal eintragen" (`MealLogEditor`) and "Training eintragen" (`TrainingLogView`): one ⋯ with "Bearbeiten"
 *   and the pin; an ingredient row of a saved meal taken apart (`MealAddView`) and an activity row copy, pin
 *   their food / sport, show the mark before the title and leave out to the left;
 * - an ingredient card of the meal editor (`MealItemCard`, as `MealEditor` renders it) and an activity row
 *   of the training editor: the head line copies and pins, the mark before the title, no left swipe (D16),
 *   the visible red trash.
 *
 * Removing the last part behaves the same in both pairs (owner, 2026-12-20): the trash or X and the swipe
 * stay, the part goes with the undo toast of `useRemoveWithUndo`, the list is empty and nothing else
 * happens (no message, the page stays, the add button stays, no empty state); the sums of the parts go,
 * and only the actions that need a part are disabled; "Rückgängig" brings it back.
 *
 * Remaining differences, each with its reason (asserted below, so a change shows up here):
 *
 * 1. The training search has no "+" at the end of a row: a sport or a saved training is logged on its
 *    page (duration, intensity), a food row's "+" logs the last amount at once. Older than the pins.
 * 2. An activity row is a button that opens its fields (`TrainingRow`, `RowButton`), an ingredient row of
 *    `MealAddView` an `ItemRow onOpen` that opens its nutrients: the same row anatomy (title, subline,
 *    kcal, arrow, X), built by two components.
 * 3. In the editors an ingredient is a card of its own (`IngredientCard`, with the amount editor always
 *    open below), an activity a row in one card that opens its fields: the swipe, the mark and the trash
 *    are the same, the frame differs because an ingredient's amount editor needs a card.
 * 4. For now: "Meal eintragen" is the meal editor (cards with the red trash, "Zutat hinzufügen"), "Training
 *    eintragen" still its own page (rows with the X and the left swipe, no "Aktivität hinzufügen"). It goes when
 *    the training editor gets the same second mode.
 */

vi.mock('@/app/session', () => ({ useDb: () => sessionDb }));
const route = vi.hoisted(() => ({
  params: {} as Record<string, string>,
  search: {} as Record<string, unknown>,
}));
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, 'aria-label': label }: { children?: ReactNode; 'aria-label'?: string }) => (
    <a href="#" aria-label={label}>
      {children}
    </a>
  ),
  useNavigate: () => vi.fn(),
  useParams: () => route.params,
  useSearch: () => route.search,
  useBlocker: () => ({ status: 'idle' }),
  useRouter: () => ({ history: { length: 1, back: vi.fn(), go: vi.fn() } }),
  useRouterState: ({ select }: { select: (s: unknown) => unknown }) =>
    select({ location: { pathname: '/x', search: {}, state: {} } }),
}));
vi.mock('@/components/DayNote', () => ({ DayNote: () => null }));
// The undo toasts and error toasts, newest last (copy and pin keep the real notify).
const toasts = vi.hoisted(() => ({
  undo: [] as { message: string; onUndo: () => void }[],
  error: [] as string[],
}));
vi.mock('@/lib/notify', async (orig) => {
  const real = await orig<typeof import('@/lib/notify')>();
  const notify = Object.assign((...a: Parameters<typeof real.notify>) => real.notify(...a), real.notify, {
    undo: (message: string, onUndo: () => void) => {
      toasts.undo.push({ message, onUndo });
      return `undo-${toasts.undo.length}`;
    },
    error: (message: string) => {
      toasts.error.push(message);
      return 0;
    },
  });
  return { ...real, notify };
});
const DAY = '2026-12-20';

let sessionDb: UserDb;
const ids = { meal: '', training: '', otherMeal: '', otherTraining: '' };
const activity = {
  typeKey: 'strength',
  typeName: 'Krafttraining',
  minutes: 30,
  intensity: 'moderate',
  note: null,
} as const;

async function saveMeal(name: string) {
  const id = uuidv7();
  await saveRecord(sessionDb, 'meals', {
    id,
    name,
    photoId: null,
    cookedGrams: null,
    items: [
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
      },
    ],
  });
  return id;
}

beforeEach(async () => {
  sessionDb = new UserDb(`twin-${uuidv7()}`);
  toasts.undo.length = 0;
  toasts.error.length = 0;
  route.params = {};
  route.search = {};
  ids.meal = await saveMeal('Beintag-Bowl');
  ids.otherMeal = await saveMeal('Apfelmus');
  ids.training = await saveTraining(sessionDb, { name: 'Beintag', items: [activity] });
  ids.otherTraining = await saveTraining(sessionDb, { name: 'Armtag', items: [activity] });
  await setPinned(sessionDb, { kind: 'meal', ref: ids.meal, name: 'Beintag-Bowl' }, true);
  await patchRecord(sessionDb, 'exerciseTemplates', ids.training, { pinned: true });
});
afterEach(() => cleanup());

/** What a row is made of, read from the screen. */
function anatomy(title: string) {
  const titleEl = screen.getByText(title);
  const link = titleEl.closest('a');
  const li = titleEl.closest('li')!;
  const pictures = link ? within(link).queryAllByRole('img') : [];
  const mark = link ? pinMark(link) : null;
  return {
    link: !!link,
    /** The first picture of the link (the saved thing's), before the title. */
    picture:
      pictures[0] && pictures[0] !== mark && pictures[0].compareDocumentPosition(titleEl) & 4
        ? pictures[0].getAttribute('aria-label')
        : null,
    /** The pin mark stands fixed before the name in its `RowTitle`, spoken after it (no end sign). */
    markBeforeTitle: markBeforeTitle(mark, titleEl),
    // Hidden while closed (it opens after a left swipe): found by its name, not by role.
    delete: !!li.querySelector(`button[aria-label="${title} löschen"]`),
    copy: !!within(li).queryByRole('button', { name: `„${title}“ kopieren` }),
    pin: !!within(li).queryByRole('button', { name: `„${title}“ nicht mehr anpinnen` }),
  };
}

const listTitles = (name: string) =>
  within(screen.getByRole('list', { name }))
    .getAllByRole('listitem')
    .map((li) => rowName(li.querySelector('a')!));

describe('/meals and /trainings rows are twins', () => {
  it('a meal row: link, picture first, mark before the title, delete, copy, pin', async () => {
    render(<MealsPage />);
    await screen.findByRole('button', { name: '„Beintag-Bowl“ nicht mehr anpinnen' });
    expect(anatomy('Beintag-Bowl')).toEqual({
      link: true,
      picture: 'Meal',
      markBeforeTitle: true,
      delete: true,
      copy: true,
      pin: true,
    });
  });

  it('a training row today: link, picture first, mark before the title, delete', async () => {
    render(<TrainingsPage />);
    await screen.findByText('Beintag');
    const a = anatomy('Beintag');
    expect({
      link: a.link,
      picture: a.picture,
      markBeforeTitle: a.markBeforeTitle,
      delete: a.delete,
    }).toEqual({
      link: true,
      picture: 'Training',
      markBeforeTitle: true,
      delete: true,
    });
  });

  it('a training row copies and pins like a meal row', async () => {
    render(<TrainingsPage />);
    await screen.findByText('Beintag');
    const a = anatomy('Beintag');
    expect({ copy: a.copy, pin: a.pin }).toEqual({ copy: true, pin: true });
  });

  it('both lists put the pinned first, then by name', async () => {
    const meals = render(<MealsPage />);
    await waitFor(() => expect(listTitles('Meals')).toEqual(['Beintag-Bowl', 'Apfelmus']));
    meals.unmount();
    render(<TrainingsPage />);
    await waitFor(() => expect(listTitles('Trainings')).toEqual(['Beintag', 'Armtag']));
  });

  it('meals: a pin changed while the list shows moves the row only the next time', async () => {
    render(<MealsPage />);
    await waitFor(() => expect(listTitles('Meals')).toEqual(['Beintag-Bowl', 'Apfelmus']));
    await act(() => setPinned(sessionDb, { kind: 'meal', ref: ids.meal, name: 'Beintag-Bowl' }, false));
    await waitFor(() => expect(anatomy('Beintag-Bowl').markBeforeTitle).toBe(false));
    expect(listTitles('Meals')).toEqual(['Beintag-Bowl', 'Apfelmus']);
  });

  it('trainings: a pin changed while the list shows moves the row only the next time', async () => {
    render(<TrainingsPage />);
    await waitFor(() => expect(listTitles('Trainings')).toEqual(['Beintag', 'Armtag']));
    await act(() => patchRecord(sessionDb, 'exerciseTemplates', ids.training, { pinned: null }));
    await waitFor(() => expect(anatomy('Beintag').markBeforeTitle).toBe(false));
    expect(listTitles('Trainings')).toEqual(['Beintag', 'Armtag']);
  });
});

/** What a row of any list is made of: the same questions for a food row and a training row. */
function rowAnatomy(scope: HTMLElement, title: string) {
  const titleEl = within(scope).getByText(title, { selector: 'span, div' });
  const swipeRoot = titleEl.closest('[data-slot=swipe-row]') as HTMLElement | null;
  const target = titleEl.closest('a, button');
  const mark = pinMark(swipeRoot ?? scope);
  const pictures = target ? within(target as HTMLElement).queryAllByRole('img') : [];
  const left = swipeRoot?.querySelector('button[aria-hidden]');
  const hidden = (name: string) =>
    !!swipeRoot &&
    [...swipeRoot.querySelectorAll('button.sr-only')].some((b) => b.getAttribute('aria-label') === name);
  return {
    /** The row's target: a link to a page or a button that opens the row. */
    target: target?.tagName === 'A' ? 'link' : target ? 'button' : null,
    picture:
      pictures[0] && pictures[0] !== mark && pictures[0].compareDocumentPosition(titleEl) & 4
        ? pictures[0].getAttribute('aria-label')
        : null,
    // Fixed before the name in the one row title (`RowTitle`), spoken after it, in every row kind.
    markBeforeTitle: markBeforeTitle(mark, titleEl),
    swipes: !!swipeRoot,
    /** The kind of the left side by its icon: the trash deletes, the X leaves out. */
    left: left ? (left.getAttribute('aria-label') ?? '') : null,
    copy: hidden(`„${title}“ kopieren`),
    pin: hidden(`„${title}“ nicht mehr anpinnen`)
      ? 'pinned'
      : hidden(`„${title}“ anpinnen`)
        ? 'unpinned'
        : null,
    onPage: !!swipeRoot?.querySelector('[data-slot=swipe-content].bg-transparent'),
    /** A "+", an X or a trash at the end of the swiping head line (a visible button of its own). */
    trailing: [...(swipeRoot ?? scope).querySelectorAll('button:not(.sr-only):not([aria-hidden])')]
      .filter((b) => b !== target)
      .map((b) => b.getAttribute('aria-label')),
  };
}

const ei = (name: string, foodId = `bls:${name}`): MealItem => ({
  foodId,
  source: 'bls',
  name,
  brand: null,
  grams: 60,
  portionLabel: '1 g',
  portionGrams: 1,
  quantity: 60,
  per100: { ENERCC: 150 },
  nutrients: { ENERCC: 90 },
});

/** The food search's row of a saved meal, with the page's swipe makers (as `AddFoodPage` wires it). */
function FoodSearchMeal({ meal }: { meal: Meal }) {
  const swipe = useRowSwipe(usePinIndex());
  return (
    <ItemList onPage label="Suche">
      <MealRow meal={meal} search={{ date: DAY, meal: 0 }} swipe={swipe.meal(meal)} />
    </ItemList>
  );
}

describe('the lists under "Mehr" delete alike', () => {
  it('Meals, Trainings, own foods, own sports and shopping lists: the left swipe deletes with „„…“ gelöscht“ and "Rückgängig"', async () => {
    // Plan 2026-12-angleichung, D1: the own foods list deletes like the two lists of saved things.
    await saveRecord(sessionDb, 'customFoods', {
      id: 'cf1',
      name: 'Magerquark',
      brand: null,
      barcode: null,
      unit: 'g',
      nutrients: { ENERCC: 67 },
      portions: [],
    } as never);
    await saveRecord(sessionDb, 'exerciseTypes', { id: 'cs1', name: 'Paddeln', met: 6 });
    await saveRecord(sessionDb, 'shoppingLists', { id: 'sl1', name: 'Wocheneinkauf', position: 1 });
    const lists = [
      { page: <MealsPage />, title: 'Apfelmus', table: 'meals' as const, id: ids.otherMeal },
      {
        page: <TrainingsPage />,
        title: 'Armtag',
        table: 'exerciseTemplates' as const,
        id: ids.otherTraining,
      },
      { page: <CustomFoodsPage />, title: 'Magerquark', table: 'customFoods' as const, id: 'cf1' },
      { page: <CustomSportsPage />, title: 'Paddeln', table: 'exerciseTypes' as const, id: 'cs1' },
      { page: <ShoppingListsPage />, title: 'Wocheneinkauf', table: 'shoppingLists' as const, id: 'sl1' },
    ];
    const seen = [];
    for (const l of lists) {
      toasts.undo.length = 0;
      const view = render(l.page);
      const li = (await screen.findByText(l.title)).closest('li')!;
      // The row binds its swipe listeners in an effect that may not have run when the text first shows.
      await act(async () => {});
      // A left swipe (pointer) opens the red button, a tap on it deletes.
      const content = li.querySelector<HTMLElement>('[data-slot=swipe-content]')!;
      const m = (type: 'pointerDown' | 'pointerMove' | 'pointerUp', x: number) =>
        fireEvent[type](content, { pointerId: 1, pointerType: 'mouse', button: 0, clientX: x, clientY: 300 });
      m('pointerDown', 300);
      m('pointerMove', 270);
      m('pointerMove', 180);
      m('pointerUp', 180);
      const del = li.querySelector<HTMLButtonElement>(`button[aria-label$="löschen"]`)!;
      await waitFor(() => expect(del.tabIndex).toBe(0));
      await act(async () => fireEvent.click(del));
      await waitFor(async () => expect((await sessionDb[l.table].get(l.id))?.deleted).toBe(true));
      const said = toasts.undo.map((t) => t.message);
      // The shopping lists show no toast: the same words stand in the ⋯ (`ShakeUndo`).
      if (l.table === 'shoppingLists') await takeBack(sessionDb, ALL_LISTS, '„Wocheneinkauf“ gelöscht');
      else await act(async () => toasts.undo[0]!.onUndo());
      await waitFor(async () => expect((await sessionDb[l.table].get(l.id))?.deleted).toBe(false));
      seen.push(said);
      view.unmount();
    }
    expect(seen).toEqual([
      ['„Apfelmus“ gelöscht'],
      ['„Armtag“ gelöscht'],
      ['„Magerquark“ gelöscht'],
      ['„Paddeln“ gelöscht'],
      [],
    ]);
  });
});

describe('the food search and the training search: one row anatomy', () => {
  it('a saved meal and a saved training (pinned): link, picture, mark, copy, pin, no left side', async () => {
    const meal = (await sessionDb.meals.get(ids.meal))!;
    const food = render(<FoodSearchMeal meal={meal} />);
    await screen.findByRole('button', { name: '„Beintag-Bowl“ nicht mehr anpinnen' });
    const mealRow = rowAnatomy(food.container, 'Beintag-Bowl');
    food.unmount();

    route.search = { date: DAY, tab: 'mine' };
    const training = render(<TrainingSearchPage />);
    await screen.findByRole('button', { name: '„Beintag“ nicht mehr anpinnen' });
    const trainingRow = rowAnatomy(training.container, 'Beintag');

    const expected = {
      target: 'link',
      markBeforeTitle: true,
      swipes: true,
      left: null,
      copy: true,
      pin: 'pinned',
      onPage: true,
      trailing: [],
    };
    expect(mealRow).toEqual({ ...expected, picture: 'Meal' });
    expect(trainingRow).toEqual({ ...expected, picture: 'Training' });
  });

  it('a sport row copies and pins like a food row, without a picture', async () => {
    route.search = { date: DAY, tab: 'frequent' };
    render(<TrainingSearchPage />);
    await screen.findByRole('button', { name: '„Krafttraining“ anpinnen' });
    const list = screen.getByRole('list', { name: 'Alle Sportarten' });
    expect(rowAnatomy(list, 'Krafttraining')).toEqual({
      target: 'link',
      picture: null,
      markBeforeTitle: false,
      swipes: true,
      left: null,
      copy: true,
      pin: 'unpinned',
      onPage: true,
      trailing: [],
    });
  });
});

describe('"Meal eintragen" and "Training eintragen": one head, one row anatomy', () => {
  it('the head is one ⋯: "Bearbeiten", then the pin ("Lösen" for a pinned thing)', async () => {
    const meal = (await sessionDb.meals.get(ids.meal))!;
    const m = render(<MealLogEditor meal={meal} date={DAY} mealIndex={0} />);
    await within(await screen.findByRole('banner')).findByRole('button', { name: /^Aktionen für / });
    await waitFor(async () => expect((await headItems()).map((i) => i.text)).toContain('Lösen'));
    const mealHead = (await headItems()).map((i) => i.text);
    m.unmount();

    const template = (await sessionDb.exerciseTemplates.get(ids.training))!;
    render(<TrainingLogView template={template} date={DAY} />);
    await within(await screen.findByRole('banner')).findByRole('button', { name: /^Aktionen für / });
    await waitFor(async () => expect((await headItems()).map((i) => i.text)).toContain('Lösen'));
    const trainingHead = (await headItems()).map((i) => i.text);

    // Plan D1: no save item on either log page, "Bearbeiten" changes the saved record.
    expect(mealHead).toEqual(['Bearbeiten', 'Lösen']);
    expect(trainingHead).toEqual(['Bearbeiten', 'Lösen']);
  });

  it('an ingredient row and an activity row: copy, pin its food / sport, mark, leave out', async () => {
    await saveRecord(sessionDb, 'meals', {
      ...(await sessionDb.meals.get(ids.meal))!,
      items: [ei('Ei'), ei('Speck')],
    });
    await setPinned(sessionDb, { kind: 'food', ref: 'bls:Ei', name: 'Ei' }, true);
    const meal = (await sessionDb.meals.get(ids.meal))!;
    const m = render(
      <MealAddView meal={meal} date={DAY} mealIndex={0} into={{ kind: 'meal', mealId: 'other' }} />,
    );
    await screen.findByRole('button', { name: '„Ei“ nicht mehr anpinnen' }, LIVE);
    const mealRow = rowAnatomy(screen.getByRole('list', { name: 'Zutaten' }), 'Ei');
    m.unmount();

    const two = await saveTraining(sessionDb, {
      name: 'Zirkel',
      items: [activity, { ...activity, typeKey: 'stretching', typeName: 'Dehnen' }],
    });
    await setPinned(sessionDb, { kind: 'sport', ref: 'strength', name: 'Krafttraining' }, true);
    render(<TrainingLogView template={(await sessionDb.exerciseTemplates.get(two))!} date={DAY} />);
    await screen.findByRole('button', { name: '„Krafttraining“ nicht mehr anpinnen' }, LIVE);
    const trainingRow = rowAnatomy(screen.getByText('Aktivitäten').closest('section')!, 'Krafttraining');

    const same = {
      picture: null,
      markBeforeTitle: true,
      swipes: true,
      copy: true,
      pin: 'pinned',
      onPage: false,
    };
    expect(mealRow).toEqual({
      ...same,
      target: 'button',
      left: 'Ei für diesen Eintrag entfernen',
      trailing: ['„Ei“ weglassen'],
    });
    expect(trainingRow).toEqual({
      ...same,
      // Difference 2: the same row, built by `TrainingRow`.
      target: 'button',
      left: 'Krafttraining für diesen Eintrag entfernen',
      trailing: ['„Krafttraining“ weglassen'],
    });
  });
});

/** The meal editor's ingredient card, wired as `MealEditor` wires it. */
function MealEditorCard({ item }: { item: MealItem }) {
  const swipe = useRowSwipe(usePinIndex());
  return (
    <MealItemCard
      item={item}
      targets={targetsForDate([], DAY)}
      onChange={() => {}}
      onCommit={() => {}}
      onRemove={() => {}}
      swipe={swipe.item(item)}
    />
  );
}

describe('the meal editor and the training editor: one head-line anatomy', () => {
  it('an ingredient card and an activity row: copy, pin, mark before the title, no left side, red trash', async () => {
    await setPinned(sessionDb, { kind: 'food', ref: 'bls:Ei', name: 'Ei' }, true);
    const card = render(<MealEditorCard item={ei('Ei')} />);
    await screen.findByRole('button', { name: '„Ei“ nicht mehr anpinnen' }, LIVE);
    const ingredient = rowAnatomy(card.container, 'Ei');
    card.unmount();

    await setPinned(sessionDb, { kind: 'sport', ref: 'strength', name: 'Krafttraining' }, true);
    route.params = { templateId: ids.training };
    render(<TrainingEditorPage />);
    await screen.findByRole('button', { name: '„Krafttraining“ nicht mehr anpinnen' }, LIVE);
    const activityRow = rowAnatomy(screen.getByText('Aktivitäten').closest('section')!, 'Krafttraining');

    const same = {
      picture: null,
      markBeforeTitle: true,
      swipes: true,
      left: null,
      copy: true,
      pin: 'pinned',
      onPage: false,
    };
    // Difference 3: the card's head is no button (its amount editor is always open), the row opens its fields.
    expect(ingredient).toEqual({ ...same, target: null, trailing: ['Ei entfernen'] });
    expect(activityRow).toEqual({ ...same, target: 'button', trailing: ['Krafttraining entfernen'] });
  });
});

const settle = () => act(async () => new Promise((r) => setTimeout(r, 50)));
const footerButton = () => document.querySelector<HTMLButtonElement>('[data-page-footer] button')!;
/** The enabled head actions that keep the page as something ("Als … speichern"). */
const headSaves = () =>
  [...screen.getByRole('banner').querySelectorAll<HTMLButtonElement>('button')]
    .filter((b) => (b.getAttribute('aria-label') ?? '').startsWith('Als '))
    .map((b) => !b.disabled);

/**
 * Removes the one part of an editor or log view through its visible button and reads what each step
 * shows: the same questions for both twins.
 */
async function removeLast(opts: {
  /** The visible remove button of the part. */
  remove: string;
  /** The hidden left swipe button of the part (null: no left swipe here). */
  swipe: string | null;
  /** The add button under the list (null: none on this page). */
  add: string | null;
  /** A text that only shows while the sums of the parts are there. */
  sums: string;
}) {
  const button = (await screen.findByRole('button', { name: opts.remove })) as HTMLButtonElement;
  const before = {
    enabled: !button.disabled,
    swipe: opts.swipe ? !!document.querySelector(`button[aria-label="${opts.swipe}"]`) : null,
    sums: screen.queryAllByText(opts.sums).length > 0,
  };
  fireEvent.click(button);
  await settle();
  const after = {
    gone: !screen.queryByRole('button', { name: opts.remove }),
    toasts: toasts.undo.map((t) => t.message),
    errors: [...toasts.error],
    add: opts.add ? !!screen.queryByRole('button', { name: opts.add }) : null,
    sums: screen.queryAllByText(opts.sums).length > 0,
    footer: !footerButton().disabled,
    headSaves: headSaves(),
    page: !!screen.getByRole('banner'),
  };
  act(() => toasts.undo.at(-1)!.onUndo());
  await settle();
  const undone = { back: !!screen.queryByRole('button', { name: opts.remove }) };
  return { before, after, undone };
}

describe('removing the last part: the editors are twins', () => {
  it('the last ingredient and the last activity go with undo; Speichern waits; the stored draft keeps the empty list', async () => {
    const m = render(<MealEditor meal={(await sessionDb.meals.get(ids.meal))!} />);
    const meal = await removeLast({
      remove: 'Ei entfernen',
      swipe: null,
      add: 'Zutat hinzufügen',
      sums: 'Summe',
    });
    // Remove again and look at the stored draft and a fresh mount (the page opened again).
    fireEvent.click(screen.getByRole('button', { name: 'Ei entfernen' }));
    await settle();
    const mealDraft = (await readMealDraft(sessionDb, ids.meal))!.items.length;
    m.unmount();
    const m2 = render(<MealEditor meal={(await sessionDb.meals.get(ids.meal))!} />);
    await screen.findByRole('button', { name: 'Zutat hinzufügen' });
    const mealReload = {
      parts: !!screen.queryByRole('button', { name: 'Ei entfernen' }),
      save: !footerButton().disabled,
    };
    m2.unmount();
    toasts.undo.length = 0;

    route.params = { templateId: ids.training };
    const t = render(<TrainingEditorPage />);
    const training = await removeLast({
      remove: 'Krafttraining entfernen',
      swipe: null,
      add: 'Aktivität hinzufügen',
      sums: 'Verbrauch beim aktuellen Gewicht',
    });
    fireEvent.click(screen.getByRole('button', { name: 'Krafttraining entfernen' }));
    await settle();
    const trainingDraft = (await readTrainingDraft(sessionDb, ids.training))!.items.length;
    t.unmount();
    render(<TrainingEditorPage />);
    await screen.findByRole('button', { name: 'Aktivität hinzufügen' });
    const trainingReload = {
      parts: !!screen.queryByRole('button', { name: 'Krafttraining entfernen' }),
      save: !footerButton().disabled,
    };

    const common = {
      before: { enabled: true, swipe: null, sums: true },
      after: { gone: true, errors: [], add: true, sums: false, footer: false, page: true },
      undone: { back: true },
    };
    // Neither editor has a "save as" in its head (plan D2: "Als Lebensmittel speichern" is in "Rezept").
    expect(meal).toEqual({
      ...common,
      after: { ...common.after, toasts: ['„Ei“ entfernt'], headSaves: [] },
    });
    expect(training).toEqual({
      ...common,
      after: { ...common.after, toasts: ['„Krafttraining“ entfernt'], headSaves: [] },
    });
    expect([mealDraft, trainingDraft]).toEqual([0, 0]);
    expect(mealReload).toEqual({ parts: false, save: false });
    expect(trainingReload).toEqual({ parts: false, save: false });
  }, 20_000);
});

describe('removing the last part: "Meal eintragen" and "Training eintragen" are twins', () => {
  it('the last part goes with undo; logging waits', async () => {
    const m = render(
      <MealLogEditor meal={(await sessionDb.meals.get(ids.meal))!} date={DAY} mealIndex={0} />,
    );
    const meal = await removeLast({
      remove: 'Ei entfernen',
      swipe: null,
      add: 'Zutat hinzufügen',
      sums: 'Summe',
    });
    const mealFooter = !footerButton().disabled;
    m.unmount();
    toasts.undo.length = 0;

    render(<TrainingLogView template={(await sessionDb.exerciseTemplates.get(ids.training))!} date={DAY} />);
    const training = await removeLast({
      remove: '„Krafttraining“ weglassen',
      swipe: 'Krafttraining für diesen Eintrag entfernen',
      add: null,
      // The duration behind "Aktivitäten" is the sum of the activities.
      sums: '30 Min.',
    });
    const trainingFooter = !footerButton().disabled;

    const common = {
      before: { enabled: true, swipe: true, sums: true },
      after: { gone: true, errors: [], add: null, sums: false, footer: false, page: true },
      undone: { back: true },
    };
    // Difference 4: the editor's trash without a swipe, and its add button, which stays.
    expect(meal).toEqual({
      ...common,
      before: { ...common.before, swipe: null },
      after: { ...common.after, add: true, toasts: ['„Ei“ entfernt'], headSaves: [] },
    });
    // Plan D1: neither log page has a save icon.
    expect(training).toEqual({
      ...common,
      after: { ...common.after, toasts: ['„Krafttraining“ entfernt'], headSaves: [] },
    });
    expect([mealFooter, trainingFooter]).toEqual([true, true]);
  });
});

describe('removing the last ingredient of a recipe', () => {
  it('"Als Lebensmittel speichern" and the per 100 g line wait for an ingredient, also with a cooked weight', async () => {
    await patchRecord(sessionDb, 'meals', ids.meal, { cookedGrams: 400 });
    render(<MealEditor meal={(await sessionDb.meals.get(ids.meal))!} />);
    const asFood = () =>
      screen.getByRole('button', { name: 'Als Lebensmittel speichern' }) as HTMLButtonElement;
    await screen.findByRole('button', { name: 'Ei entfernen' });
    expect(asFood().disabled).toBe(false);
    expect(screen.queryByText(/^Pro 100 g gekocht/)).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Ei entfernen' }));
    await settle();
    expect(asFood().disabled).toBe(true);
    expect(screen.queryByText(/^Pro 100 g gekocht/)).toBeNull();
  });
});
