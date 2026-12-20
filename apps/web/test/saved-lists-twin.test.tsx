import { targetsForDate, uuidv7, type Meal, type MealItem } from '@ft/shared';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ItemList } from '@/components/ItemRow';
import { UserDb } from '@/db/dexie';
import { saveTraining } from '@/db/entries';
import { setPinned } from '@/db/pins';
import { patchRecord, saveRecord } from '@/db/write';
import { TrainingEditorPage } from '@/features/exercise/TrainingEditorPage';
import { TrainingLogView } from '@/features/exercise/TrainingLogView';
import { TrainingSearchPage } from '@/features/exercise/TrainingSearchPage';
import { TrainingsPage } from '@/features/exercise/TrainingsPage';
import { MealRow } from '@/features/foods/AddFoodPage';
import { MealItemCard } from '@/features/meals/IngredientCard';
import { MealLogView } from '@/features/meals/MealLogView';
import { MealsPage } from '@/features/meals/MealsPage';
import { usePinIndex } from '@/hooks/usePins';
import { useRowSwipe } from '@/hooks/useRowSwipe';

/** The pin index is a live query: under the full parallel suite it answers later than the default 1 s. */
const LIVE = { timeout: 5_000 };

/**
 * Twins (owner: "the same kind of thing looks and behaves the same"): a row of Mehr → Meals and a row of
 * Mehr → Trainings have one anatomy. Each is a link with the saved thing's picture first (named "Meal" /
 * "Training"), the pin mark right after the title, the left swipe that deletes, and the right swipe that
 * copies and pins (its keyboard buttons). Both lists put the pinned first and settle that order only when
 * the page opens again (plan D5, `usePinSnapshot`).
 *
 * The training side is plan block 4 (`docs/plans/2026-12-anpinnen-wischen-suche.md`). The same test holds
 * three more pairs to the same anatomy (pin, mark, copy, swipe):
 *
 * - a saved meal in the food search (`MealRow`) and a saved training in the training search; a sport row
 *   is the food row's twin without a picture;
 * - "Meal eintragen" (`MealLogView`) and "Training eintragen" (`TrainingLogView`): the head starts with
 *   the pin and ends with the pencil; every ingredient / activity row copies, pins its food / sport, shows
 *   the mark after its title and leaves out to the left;
 * - an ingredient card of the meal editor (`MealItemCard`, as `MealEditor` renders it) and an activity row
 *   of the training editor: the head line copies and pins, the mark after the title, no left swipe (D16),
 *   the visible red trash.
 *
 * Remaining differences, each with its reason (asserted below, so a change shows up here):
 *
 * 1. The training search has no "+" at the end of a row: a sport or a saved training is logged on its
 *    page (duration, intensity), a food row's "+" logs the last amount at once. Older than the pins.
 * 2. "Training eintragen" has a save icon between the pin and the pencil ("Als Training speichern"
 *    keeps changed values of the activities); "Meal eintragen" changes only the amount and what is left
 *    out, which it does not save.
 * 3. An activity row is a button that opens its fields (`TrainingRow`, `RowButton`), an ingredient row of
 *    "Meal eintragen" an `ItemRow onOpen` that opens its nutrients: the same row anatomy (title, subline,
 *    kcal, arrow, X), built by two components. The left swipe of the last activity is gone and its X
 *    disabled (one activity stays); the last ingredient keeps both and says „Mindestens eine Zutat bleibt“.
 * 4. In the editors an ingredient is a card of its own (`IngredientCard`, with the amount editor always
 *    open below), an activity a row in one card that opens its fields: the swipe, the mark and the trash
 *    are the same, the frame differs because an ingredient's amount editor needs a card.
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
}));
vi.mock('@/components/DayNote', () => ({ DayNote: () => null }));
vi.mock('@/features/diary/MealTargetSelect', () => ({ MealTargetSelect: () => null }));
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
  const mark = link ? within(link).queryByRole('img', { name: 'angepinnt' }) : null;
  return {
    link: !!link,
    /** The first picture of the link (the saved thing's), before the title. */
    picture:
      pictures[0] && pictures[0] !== mark && pictures[0].compareDocumentPosition(titleEl) & 4
        ? pictures[0].getAttribute('aria-label')
        : null,
    /** The pin mark is the title's next sibling (inside the text, no end sign). */
    markAfterTitle: !!mark && titleEl.nextElementSibling === mark,
    // Hidden while closed (it opens after a left swipe): found by its name, not by role.
    delete: !!li.querySelector(`button[aria-label="${title} löschen"]`),
    copy: !!within(li).queryByRole('button', { name: `„${title}“ kopieren` }),
    pin: !!within(li).queryByRole('button', { name: `„${title}“ nicht mehr anpinnen` }),
  };
}

const listTitles = (name: string) =>
  within(screen.getByRole('list', { name }))
    .getAllByRole('listitem')
    .map((li) => li.querySelector('a .font-medium')?.textContent);

describe('/meals and /trainings rows are twins', () => {
  it('a meal row: link, picture first, mark after the title, delete, copy, pin', async () => {
    render(<MealsPage />);
    await screen.findByRole('button', { name: '„Beintag-Bowl“ nicht mehr anpinnen' });
    expect(anatomy('Beintag-Bowl')).toEqual({
      link: true,
      picture: 'Meal',
      markAfterTitle: true,
      delete: true,
      copy: true,
      pin: true,
    });
  });

  it('a training row today: link, picture first, mark after the title, delete', async () => {
    render(<TrainingsPage />);
    await screen.findByText('Beintag');
    const a = anatomy('Beintag');
    expect({ link: a.link, picture: a.picture, markAfterTitle: a.markAfterTitle, delete: a.delete }).toEqual({
      link: true,
      picture: 'Training',
      markAfterTitle: true,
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
    await waitFor(() => expect(anatomy('Beintag-Bowl').markAfterTitle).toBe(false));
    expect(listTitles('Meals')).toEqual(['Beintag-Bowl', 'Apfelmus']);
  });

  it('trainings: a pin changed while the list shows moves the row only the next time', async () => {
    render(<TrainingsPage />);
    await waitFor(() => expect(listTitles('Trainings')).toEqual(['Beintag', 'Armtag']));
    await act(() => patchRecord(sessionDb, 'exerciseTemplates', ids.training, { pinned: null }));
    await waitFor(() => expect(anatomy('Beintag').markAfterTitle).toBe(false));
    expect(listTitles('Trainings')).toEqual(['Beintag', 'Armtag']);
  });
});

/** What a row of any list is made of: the same questions for a food row and a training row. */
function rowAnatomy(scope: HTMLElement, title: string) {
  const titleEl = within(scope).getByText(title, { selector: 'span, div' });
  const swipeRoot = titleEl.closest('[data-slot=swipe-row]') as HTMLElement | null;
  const target = titleEl.closest('a, button');
  const mark = within(swipeRoot ?? scope).queryByRole('img', { name: 'angepinnt' });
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
    // Right after the title's text: its next sibling (`ItemRow`, `TrainingRow`), or the last child of a title
    // that wraps (`IngredientCard`: the mark goes along to a second line of a long name).
    markAfterTitle: !!mark && (titleEl.nextElementSibling === mark || titleEl.lastElementChild === mark),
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
      markAfterTitle: true,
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
      markAfterTitle: false,
      swipes: true,
      left: null,
      copy: true,
      pin: 'unpinned',
      onPage: true,
      trailing: [],
    });
  });
});

/** The head's actions after the back arrow, as kinds. */
function headKinds() {
  const header = screen.getByRole('banner');
  return [...header.querySelectorAll('button, a')]
    .map((b) => b.getAttribute('aria-label') ?? '')
    .filter((l) => l !== 'Zurück')
    .map((l) =>
      l === 'Anpinnen' ? 'pin' : l.startsWith('Als ') ? 'save' : l.endsWith('bearbeiten') ? 'edit' : l,
    );
}

describe('"Meal eintragen" and "Training eintragen": one head, one row anatomy', () => {
  it('the head starts with the pin (pressed for a pinned thing) and ends with the pencil', async () => {
    const meal = (await sessionDb.meals.get(ids.meal))!;
    const m = render(<MealLogView meal={meal} date={DAY} mealIndex={0} />);
    await screen.findByRole('button', { name: 'Anpinnen', pressed: true });
    const mealHead = headKinds();
    m.unmount();

    const template = (await sessionDb.exerciseTemplates.get(ids.training))!;
    render(<TrainingLogView template={template} date={DAY} />);
    await screen.findByRole('button', { name: 'Anpinnen', pressed: true });
    const trainingHead = headKinds();

    expect(mealHead).toEqual(['pin', 'edit']);
    // Difference 2: the save icon of the changed activities.
    expect(trainingHead).toEqual(['pin', 'save', 'edit']);
  });

  it('an ingredient row and an activity row: copy, pin its food / sport, mark, leave out', async () => {
    await saveRecord(sessionDb, 'meals', {
      ...(await sessionDb.meals.get(ids.meal))!,
      items: [ei('Ei'), ei('Speck')],
    });
    await setPinned(sessionDb, { kind: 'food', ref: 'bls:Ei', name: 'Ei' }, true);
    const meal = (await sessionDb.meals.get(ids.meal))!;
    const m = render(<MealLogView meal={meal} date={DAY} mealIndex={0} />);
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
      markAfterTitle: true,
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
      // Difference 3: the same row, built by `TrainingRow`.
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
      removable
      targets={targetsForDate([], DAY)}
      onChange={() => {}}
      onCommit={() => {}}
      onRemove={() => {}}
      swipe={swipe.item(item)}
    />
  );
}

describe('the meal editor and the training editor: one head-line anatomy', () => {
  it('an ingredient card and an activity row: copy, pin, mark after the title, no left side, red trash', async () => {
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
      markAfterTitle: true,
      swipes: true,
      left: null,
      copy: true,
      pin: 'pinned',
      onPage: false,
    };
    // Difference 4: the card's head is no button (its amount editor is always open), the row opens its fields.
    expect(ingredient).toEqual({ ...same, target: null, trailing: ['Ei entfernen'] });
    expect(activityRow).toEqual({ ...same, target: 'button', trailing: ['Krafttraining entfernen'] });
  });
});
