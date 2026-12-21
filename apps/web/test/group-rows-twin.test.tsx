import { dayId, uuidv7, type ExerciseEntry, type FoodEntry, type ISODate } from '@ft/shared';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { getPinMark, markBeforeTitle, pinMark } from './fixtures/pin-mark';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UserDb } from '@/db/dexie';
import { setPinned } from '@/db/pins';
import { deleteRecord, saveRecord } from '@/db/write';
import { ExerciseCard } from '@/features/diary/ExerciseCard';
import { DiaryRows } from '@/features/diary/MealCard';
import { SortableDndContext } from '@/features/diary/DiarySortable';
import { diaryRowClass } from '@/components/tappable';

/**
 * The twin test of the two diary group rows (the owner's rule: the same kind of thing looks and behaves
 * the same). The meal group row (`MealCard`) and the training package row (`ExerciseCard`) render side
 * by side and must show the same anatomy: one link on the title to the group's page, one toggle with
 * `aria-expanded` and `aria-controls` that opens the parts list "<Noun> von <Titel>", no deleting button
 * in the opened list, the same row, toggle and part classes (the one diary row `diaryRowClass`, 48 px parts). Logged from a
 * saved meal or training that exists, both show its picture in the same place (`SavedPicture`, 48 px
 * before the title; which photo comes from the one rule `groupPicture`: own photos, else the saved
 * thing's, an empty list none), `PinMark` before the title once pinned, and pin by the same swipe (head: the saved
 * thing; each part: its food or sport).
 *
 * What differs on purpose (docs/plans/2026-12-trainingspaket-seite.md, "Meals and trainings"): the
 * sign before a meal's title without a picture, the value column (macros against "+N" kcal), the parts text
 * (a package adds its duration), the part bodies and their pages, and the drag (a meal's head moves to
 * another meal, a package's whole `li` sorts the card).
 */

vi.mock('@/app/session', () => ({ useDb: () => sessionDb, useFeatures: () => ({ bolus: false }) }));
vi.mock('@/hooks/data', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks/data')>()),
  useTrainingWeight: () => ({ kg: 80, standard: false }),
  useDayExercises: () => [],
}));
vi.mock('@/lib/steps', () => ({ useStepsRefreshAvailable: () => false }));
vi.mock('@/lib/logFlow', () => ({ useRememberLogStart: () => vi.fn() }));
vi.mock('@/features/exercise/TrainingSuggestions', () => ({ TrainingSuggestions: () => null }));
vi.mock('@/features/diary/TrainingCardMenu', () => ({ TrainingCardMenu: () => null }));

let sessionDb: UserDb;
beforeEach(() => {
  sessionDb = new UserDb(`twin-${uuidv7()}`);
  sessionStorage.clear();
  let n = 0;
  // jsdom has no object URLs.
  URL.createObjectURL = vi.fn(() => `blob:test/${++n}`);
  URL.revokeObjectURL = vi.fn();
});
afterEach(cleanup);

const DATE = '2026-12-20' as ISODate;

const food = (id: string, name: string, mealId: string | null = null): FoodEntry =>
  ({
    id,
    date: DATE,
    meal: 1,
    loggedAt: 1,
    foodId: `bls:${name}`,
    source: 'bls',
    name,
    brand: null,
    grams: 100,
    portionLabel: null,
    portionGrams: null,
    quantity: 1,
    per100: null,
    nutrients: { ENERCC: 100 },
    groupId: 'mg',
    groupName: 'Bowl',
    mealId,
    photoId: null,
    photoIds: null,
    updatedAt: 1,
    deleted: false,
  }) as unknown as FoodEntry;

const training = (
  id: string,
  name: string,
  typeKey: string,
  minutes: number,
  loggedAt: number,
  templateId: string | null = null,
) =>
  ({
    id,
    date: DATE,
    typeKey,
    name,
    minutes,
    intensity: 'moderate',
    met: 5,
    weightKg: 80,
    kcal: 200,
    note: null,
    groupId: 'tg',
    templateId,
    loggedAt,
    updatedAt: loggedAt,
    deleted: false,
  }) as unknown as ExerciseEntry;

/**
 * Both rows; `saved`: the meal group comes from the saved meal "Bowl", the package from the saved
 * training "Krafttraining · Dehnen" (same titles), both exist and are pinned.
 */
async function renderBoth({
  saved = false,
  one,
  photos = false,
  gone = false,
  groupPhotos = null,
}: {
  saved?: boolean;
  /** One part each: `one` as logged today, `legacy` a training without a package id (only its template). */
  one?: 'one' | 'legacy';
  /** The saved meal and training have a photo (`mp`, `tp`, stored on the device). */
  photos?: boolean;
  /** The saved meal and training are deleted after logging. */
  gone?: boolean;
  /** The meal group's own photo list (`photoIds`). */
  groupPhotos?: string[] | null;
} = {}) {
  const mealId = saved ? 'meal-bowl' : null;
  const templateId = saved ? 'tpl-push' : null;
  if (saved) {
    await saveRecord(sessionDb, 'meals', {
      id: 'meal-bowl',
      name: 'Bowl',
      items: [food('a', 'Reis')],
      photoId: photos ? 'mp' : null,
      cookedGrams: null,
    } as never);
    await saveRecord(sessionDb, 'exerciseTemplates', {
      id: 'tpl-push',
      name: 'Krafttraining · Dehnen',
      typeKey: 'strength',
      typeName: 'Krafttraining',
      minutes: 45,
      intensity: 'moderate',
      note: null,
      extraItems: [
        { typeKey: 'stretching', typeName: 'Dehnen', minutes: 15, intensity: 'moderate', note: null },
      ],
      pinned: null,
      photoId: photos ? 'tp' : null,
    } as never);
    for (const id of photos ? ['mp', 'tp'] : [])
      await sessionDb.photos.put({
        id,
        bytes: new ArrayBuffer(3),
        type: 'image/jpeg',
        uploaded: 1,
        createdAt: 1,
      });
    if (gone) {
      await deleteRecord(sessionDb, 'meals', 'meal-bowl');
      await deleteRecord(sessionDb, 'exerciseTemplates', 'tpl-push');
    }
    await setPinned(sessionDb, { kind: 'meal', ref: 'meal-bowl', name: 'Bowl' }, true);
    await setPinned(sessionDb, { kind: 'training', ref: 'tpl-push', name: 'Krafttraining · Dehnen' }, true);
  }
  const root = createRootRoute();
  const leaf = (path: string) => createRoute({ getParentRoute: () => root, path, component: () => path });
  const page = createRoute({
    getParentRoute: () => root,
    path: '/',
    component: () => (
      <>
        <div data-testid="meal">
          <SortableDndContext>
            <DiaryRows
              entries={(one
                ? [food('a', 'Reis', mealId)]
                : [food('a', 'Reis', mealId), food('b', 'Huhn', mealId)]
              ).map((e) => ({ ...e, photoId: groupPhotos?.[0] ?? null, photoIds: groupPhotos }))}
              date={DATE}
              meal={1}
              mealId="m1"
            />
          </SortableDndContext>
        </div>
        <div data-testid="training">
          <ExerciseCard
            date={DATE}
            exercises={
              one === 'legacy'
                ? [{ ...training('x', 'Krafttraining', 'strength', 45, 1, 'tpl-push'), groupId: null }]
                : one
                  ? [training('x', 'Krafttraining', 'strength', 45, 1, templateId)]
                  : [
                      training('x', 'Krafttraining', 'strength', 45, 1, templateId),
                      training('y', 'Dehnen', 'stretching', 15, 2, templateId),
                    ]
            }
            clipboard={null}
          />
        </div>
      </>
    ),
  });
  const router = createRouter({
    routeTree: root.addChildren([
      page,
      leaf('/diary-group/$groupId'),
      leaf('/diary-training/$groupId'),
      leaf('/entry/$entryId'),
      leaf('/exercise-entry/$entryId'),
      leaf('/quick-add'),
      leaf('/exercise'),
    ]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  render(<RouterProvider router={router} />);
  await router.load();
  await screen.findByRole('link', { name: /^Bowl/ });
  return router;
}

interface Twin {
  title: string;
  noun: string;
  page: string;
  partPage: RegExp;
}
const MEAL: Twin = {
  title: 'Bowl',
  noun: 'Zutaten',
  page: `/diary-group/mg?date=${DATE}`,
  partPage: /^\/entry\//,
};
const TRAINING: Twin = {
  title: 'Krafttraining · Dehnen',
  noun: 'Aktivitäten',
  page: `/diary-training/tg?date=${DATE}`,
  partPage: /^\/exercise-entry\//,
};

/** The group row's `li`, its title link, its toggle and its head (the one diary row, 64 px). */
function anatomy(side: 'meal' | 'training', twin: Twin) {
  const box = screen.getByTestId(side);
  // The name is spoken first (", angepinnt" may follow).
  const link = within(box).getByRole('link', { name: new RegExp(`^${twin.title}(, angepinnt)?$`) });
  const li = link.closest('li')!;
  const toggles = within(li)
    .getAllByRole('button')
    .filter((b) => b.hasAttribute('aria-expanded'));
  const head = link.closest('.min-h-16') as HTMLElement;
  return { li, link, toggles, head };
}

const classes = (el: Element) => [...el.classList].sort();

describe('the twin group rows (meal group and training package)', () => {
  it.each([
    ['meal', MEAL],
    ['training', TRAINING],
  ] as const)('%s: one link on the title, one toggle, a labelled parts list', async (side, twin) => {
    const router = await renderBoth();
    const { li, link, toggles } = anatomy(side, twin);
    expect(link.getAttribute('href')).toBe(twin.page);
    expect(link.className).toContain('after:inset-0');
    // Closed: the title is the row's only link, the toggle its only control with a state.
    expect(within(li).getAllByRole('link')).toEqual([link]);
    expect(toggles).toHaveLength(1);
    const toggle = toggles[0]!;
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(toggle.getAttribute('aria-label')).toBe(`${toggle.textContent} von ${twin.title}`);
    expect(li.querySelectorAll('[aria-expanded]')).toHaveLength(1);

    fireEvent.click(toggle);
    expect(router.state.location.pathname).toBe('/');
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    const list = screen.getByRole('list', { name: `${twin.noun} von ${twin.title}` });
    expect(toggle.getAttribute('aria-controls')).toBe(list.id);
    const parts = within(list).getAllByRole('link');
    expect(parts).toHaveLength(2);
    for (const p of parts) expect(p.getAttribute('href')).toMatch(twin.partPage);
    // No deleting button inside the opened list (the swipe and the group's page delete).
    expect(within(list).queryAllByRole('button', { name: /löschen|entfernen/ })).toEqual([]);

    fireEvent.click(link);
    await screen.findByText(twin.page.replace(/\/[^/]+\?.*$/, '/$groupId'));
  });

  it('one part is still a group: both rows keep the parts toggle and open the group or package page', async () => {
    // Plan 2026-12-angleichung, A: logged from a saved meal or training, a group however many parts.
    const router = await renderBoth({ one: 'one' });
    const seen = [];
    for (const [side, twin] of [
      ['meal', MEAL],
      ['training', TRAINING],
    ] as const) {
      const box = screen.getByTestId(side);
      const link = within(box).getByRole('link', { name: twin.title === 'Bowl' ? 'Bowl' : 'Krafttraining' });
      const toggle = within(link.closest('li')!)
        .getAllByRole('button')
        .find((b) => b.hasAttribute('aria-expanded'))!;
      seen.push({ href: link.getAttribute('href'), toggle: toggle.textContent?.replace(/ ·.*$/, '').trim() });
    }
    expect(seen).toEqual([
      { href: MEAL.page, toggle: '1\u00a0Zutat' },
      { href: `/diary-training/tg?date=${DATE}`, toggle: '1\u00a0Aktivität' },
    ]);
    expect(router.state.location.pathname).toBe('/');
  });

  it('a training logged from a saved training before packages had an id opens the package page', async () => {
    await renderBoth({ one: 'legacy', saved: true });
    // Titled by its saved training, as a package logged today.
    const link = await within(screen.getByTestId('training')).findByRole('link', {
      name: /^Krafttraining · Dehnen(, angepinnt)?$/,
    });
    // Its package id is its entry id (`packageIdOf`).
    expect(link.getAttribute('href')).toBe(`/diary-training/x?date=${DATE}`);
  });

  it('both rows have the same head, toggle and part classes (the diary row, 48 px parts)', async () => {
    await renderBoth();
    const meal = anatomy('meal', MEAL);
    const pkg = anatomy('training', TRAINING);
    expect(meal.head).toBeTruthy();
    expect(classes(pkg.head)).toEqual(classes(meal.head));
    // The one diary row (`diaryRowClass`): content centred, never at the top.
    for (const c of diaryRowClass.split(' ')) expect(classes(pkg.head)).toContain(c);
    expect(classes(pkg.head)).not.toContain('items-start');
    expect(classes(pkg.link)).toEqual(classes(meal.link));
    expect(classes(pkg.toggles[0]!)).toEqual(classes(meal.toggles[0]!));

    fireEvent.click(meal.toggles[0]!);
    fireEvent.click(pkg.toggles[0]!);
    const mealList = screen.getByRole('list', { name: 'Zutaten von Bowl' });
    const pkgList = screen.getByRole('list', { name: 'Aktivitäten von Krafttraining · Dehnen' });
    expect(classes(pkgList)).toEqual(classes(mealList));
    const mealPart = within(mealList).getAllByRole('link')[0]!;
    const pkgPart = within(pkgList).getAllByRole('link')[0]!;
    expect(classes(pkgPart)).toEqual(classes(mealPart));
    expect(classes(pkgPart)).toContain('min-h-12');
    expect(classes(pkgPart.closest('li')!)).toEqual(classes(mealPart.closest('li')!));
  });

  it('both swipe the same way: the head deletes and copies the group, each part deletes and copies itself', async () => {
    await renderBoth();
    for (const [side, twin] of [
      ['meal', MEAL],
      ['training', TRAINING],
    ] as const) {
      const { li, toggles } = anatomy(side, twin);
      expect(li.querySelector(`button[aria-label="${twin.title} löschen"]`)).toBeTruthy();
      expect(within(li).getByRole('button', { name: `„${twin.title}“ kopieren` })).toBeTruthy();
      fireEvent.click(toggles[0]!);
      const list = screen.getByRole('list', { name: `${twin.noun} von ${twin.title}` });
      const items = within(list).getAllByRole('listitem');
      for (const item of items) {
        expect(item.querySelector('button[aria-label$=" löschen"]')).toBeTruthy();
        expect(within(item).getByRole('button', { name: /^„.+“ kopieren$/ })).toBeTruthy();
      }
    }
  });

  it('both remember the open state per session', async () => {
    await renderBoth();
    fireEvent.click(anatomy('meal', MEAL).toggles[0]!);
    fireEvent.click(anatomy('training', TRAINING).toggles[0]!);
    cleanup();
    await renderBoth();
    expect(anatomy('meal', MEAL).toggles[0]!.getAttribute('aria-expanded')).toBe('true');
    expect(anatomy('training', TRAINING).toggles[0]!.getAttribute('aria-expanded')).toBe('true');
  });

  it('both show the picture of the saved thing in the same slot and the pin mark before the title', async () => {
    await renderBoth({ saved: true });
    // The pins are read live: wait for both marks.
    await waitFor(() => getPinMark());
    const meal = anatomy('meal', MEAL);
    const pkg = anatomy('training', TRAINING);
    for (const side of [meal, pkg]) {
      // The picture is the head's first child, before the text column.
      const picture = side.head.firstElementChild!;
      expect(picture.contains(side.link)).toBe(false);
      expect(classes(picture)).toEqual(expect.arrayContaining(['size-12', 'shrink-0', 'rounded-md']));
      // The mark stands before the name in the title line, the link holds the name (spoken first).
      const line = side.link.closest('[data-row-title]')!;
      const mark = getPinMark(line);
      expect(side.link.contains(mark)).toBe(false);
      expect(markBeforeTitle(mark, side.link.querySelector('.marquee-track > span')!)).toBe(true);
    }
    expect(classes(pkg.head.firstElementChild!)).toEqual(classes(meal.head.firstElementChild!));
    expect(classes(pkg.link.closest('[data-row-title]')!)).toEqual(
      classes(meal.link.closest('[data-row-title]')!),
    );
    expect(meal.head.querySelector('svg.lucide-utensils')).toBeTruthy();
    expect(pkg.head.querySelector('svg.lucide-dumbbell')).toBeTruthy();
  });

  it('without a saved thing neither row shows a picture or a mark', async () => {
    await renderBoth();
    for (const [side, twin] of [
      ['meal', MEAL],
      ['training', TRAINING],
    ] as const) {
      const { head } = anatomy(side, twin);
      expect(head.querySelector('img, [class*="size-12"]')).toBeNull();
      expect(pinMark(head)).toBeNull();
    }
  });

  it("without a list of their own both take the live saved thing's photo (a package, a group before the rule)", async () => {
    await renderBoth({ saved: true, photos: true });
    for (const [side, twin] of [
      ['meal', MEAL],
      ['training', TRAINING],
    ] as const)
      await waitFor(() => expect(anatomy(side, twin).head.querySelector('img')).toBeTruthy());
  });

  it('without a list of its own a meal group shows the photo of its deleted meal too (a package not yet)', async () => {
    await renderBoth({ saved: true, photos: true, gone: true });
    await waitFor(() => expect(anatomy('meal', MEAL).head.querySelector('img')).toBeTruthy());
    expect(anatomy('training', TRAINING).head.querySelector('img, [class*="size-12"]')).toBeNull();
  });

  it('a deleted saved meal or training without a photo leaves no placeholder', async () => {
    await renderBoth({ saved: true, gone: true });
    for (const [side, twin] of [
      ['meal', MEAL],
      ['training', TRAINING],
    ] as const)
      expect(anatomy(side, twin).head.querySelector('img, [class*="size-12"]')).toBeNull();
  });

  it('a meal group keeps the photo it was logged with after its saved meal is deleted (a package cannot yet)', async () => {
    await renderBoth({ saved: true, photos: true, gone: true, groupPhotos: ['mp'] });
    await waitFor(() => expect(anatomy('meal', MEAL).head.querySelector('img')).toBeTruthy());
    // Open difference: logged trainings have no photo field, the package follows its live saved training.
    expect(anatomy('training', TRAINING).head.querySelector('img')).toBeNull();
  });

  it("a meal group whose photos were all removed shows the saved meal's placeholder, not its photo", async () => {
    await renderBoth({ saved: true, photos: true, groupPhotos: [] });
    const { head } = anatomy('meal', MEAL);
    await waitFor(() => expect(head.querySelector('svg.lucide-utensils')).toBeTruthy());
    expect(head.querySelector('img')).toBeNull();
  });

  it('both pin by the same swipe: the head the saved thing, each part its food or sport', async () => {
    await renderBoth({ saved: true });
    await waitFor(() => getPinMark());
    for (const [side, twin] of [
      ['meal', MEAL],
      ['training', TRAINING],
    ] as const) {
      const { li, toggles } = anatomy(side, twin);
      expect(within(li).getByRole('button', { name: `„${twin.title}“ nicht mehr anpinnen` })).toBeTruthy();
      fireEvent.click(toggles[0]!);
      const list = screen.getByRole('list', { name: `${twin.noun} von ${twin.title}` });
      for (const item of within(list).getAllByRole('listitem'))
        expect(within(item).getByRole('button', { name: /^„.+“ anpinnen$/ })).toBeTruthy();
    }
  });
});

/**
 * The five row kinds of the diary cards (food entry, meal group, single training, training package,
 * steps) are one box: each row carries `diaryRowClass` (64 px, content centred, 8 px above and below)
 * and none puts its content at the top.
 */
describe('the five diary row kinds carry the one diary row class', () => {
  it('food entry, meal group, single training, package and steps', async () => {
    const single = { ...food('s', 'Apfel'), groupId: null, groupName: null };
    const solo = { ...training('z', 'Laufen', 'running', 30, 3), groupId: null };
    const steps = {
      ...training(dayId.steps(DATE), 'Schritte', 'steps', 0, 0),
      groupId: null,
      steps: 8000,
      distanceM: 6000,
    };
    const root = createRootRoute();
    const leaf = (path: string) => createRoute({ getParentRoute: () => root, path, component: () => path });
    const page = createRoute({
      getParentRoute: () => root,
      path: '/',
      component: () => (
        <>
          <div data-testid="meal">
            <SortableDndContext>
              <DiaryRows
                entries={[single, food('a', 'Reis'), food('b', 'Huhn')]}
                date={DATE}
                meal={1}
                mealId="m1"
              />
            </SortableDndContext>
          </div>
          <div data-testid="training">
            <ExerciseCard
              date={DATE}
              exercises={[
                steps as ExerciseEntry,
                solo,
                training('x', 'Krafttraining', 'strength', 45, 1),
                training('y', 'Dehnen', 'stretching', 15, 2),
              ]}
              clipboard={null}
            />
          </div>
        </>
      ),
    });
    const router = createRouter({
      routeTree: root.addChildren([
        page,
        leaf('/diary-group/$groupId'),
        leaf('/diary-training/$groupId'),
        leaf('/entry/$entryId'),
        leaf('/exercise-entry/$entryId'),
        leaf('/steps/$date'),
        leaf('/quick-add'),
        leaf('/exercise'),
      ]),
      history: createMemoryHistory({ initialEntries: ['/'] }),
    });
    render(<RouterProvider router={router} />);
    await router.load();
    const meal = screen.getByTestId('meal');
    const train = screen.getByTestId('training');
    const rowOf = (link: HTMLElement) => {
      // The row is the link itself (a single entry) or the box around its stretched link.
      const row = link.classList.contains('min-h-16') ? link : (link.closest('.min-h-16') as HTMLElement);
      expect(row).toBeTruthy();
      return row;
    };
    const rows = {
      entry: rowOf(await within(meal).findByRole('link', { name: /^Apfel/ })),
      group: rowOf(within(meal).getByRole('link', { name: /^Bowl/ })),
      training: rowOf(await within(train).findByRole('link', { name: /^Laufen/ })),
      package: rowOf(within(train).getByRole('link', { name: /^Krafttraining · Dehnen/ })),
      steps: rowOf(within(train).getByRole('link', { name: /Schritte$/ })),
    };
    for (const [kind, row] of Object.entries(rows)) {
      for (const c of diaryRowClass.split(' ')) expect(classes(row), `${kind}: ${c}`).toContain(c);
      expect(classes(row), kind).not.toContain('items-start');
      expect(row.className, kind).not.toMatch(/\bmin-h-(14|19)\b/);
    }
  });
});
