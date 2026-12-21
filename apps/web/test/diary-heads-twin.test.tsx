import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { uuidv7, type ExerciseEntry, type FoodEntry, type ISODate } from '@ft/shared';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Clipboard, TrainingClipboard } from '@/db/clipboard';
import { readDay } from '@/db/diaryMeals';
import { UserDb } from '@/db/dexie';
import { saveRecord } from '@/db/write';
import { DiaryDnd } from '@/features/diary/DiaryDnd';
import { DiaryMealPage } from '@/features/diary/DiaryMealPage';
import { ExerciseCard } from '@/features/diary/ExerciseCard';
import { EmptyMealCard, MealCard } from '@/features/diary/MealCard';
import { today } from '@/lib/day';

/**
 * The twin test of the diary's card heads (plan 2026-12-tagebuch-koepfe, point 1; the owner's rule:
 * the same kind of thing looks and behaves the same, nothing built twice). The meal card, the empty
 * meal card and the training card, each with every head icon shown, render one head of `Section`: one
 * action box (`data-section-action`) whose children are the controls themselves (no box of the page
 * around them), the title in the head's `h2`, the signs (syringe, footprints) before the one ⋯ (plan
 * 2026-12-koepfe-ein-menue, H1: adding and pasting are its items); no card writes a
 * head box of its own (`min-h-11` title spans, a `div` of its own around the icons). ESLint refuses
 * such a box in a page file (`lint-guards.test.ts`); this test holds the rendered result.
 */

const features = { bolus: true };
let sessionDb: UserDb;
vi.mock('@/app/session', () => ({
  useDb: () => sessionDb,
  useFeatures: () => features,
  useSession: () => ({ db: sessionDb, sync: null }),
}));
vi.mock('@/hooks/data', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks/data')>()),
  useTrainingWeight: () => ({ kg: 80, standard: false }),
  useDayExercises: () => [],
}));
// Every head icon shown: the footprints of an iPhone with the steps access.
vi.mock('@/lib/steps', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/steps')>()),
  useStepsRefreshAvailable: () => true,
}));
vi.mock('@/lib/logFlow', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/logFlow')>()),
  useRememberLogStart: () => vi.fn(),
}));
vi.mock('@/features/exercise/TrainingSuggestions', () => ({ TrainingSuggestions: () => null }));
vi.mock('@/features/diary/PendingAnalysisRow', () => ({ PendingAnalysisRow: () => null }));

beforeEach(() => {
  sessionDb = new UserDb(`heads-${uuidv7()}`);
  sessionStorage.clear();
});
afterEach(cleanup);

const DATE = today() as ISODate;
const LONG = 'Kuchen bei Oma nach dem langen Spaziergang';

const foodClip: Clipboard = {
  kind: 'entry',
  name: 'Apfel',
  items: [],
  mealId: null,
  groupName: null,
  aiAnalysisId: null,
  photoIds: [],
  copiedAt: Date.now(),
};
const trainingClip: TrainingClipboard = {
  kind: 'training',
  name: 'Laufen',
  parts: [
    {
      typeKey: 'running',
      name: 'Laufen',
      minutes: 30,
      intensity: 'moderate',
      met: 8,
      note: null,
      kcal: 300,
      auto: true,
      templateId: null,
      group: null,
    },
  ],
  copiedAt: Date.now(),
};

const training = (id: string, name: string): ExerciseEntry =>
  ({
    id,
    date: DATE,
    typeKey: 'running',
    name,
    minutes: 30,
    intensity: 'moderate',
    met: 8,
    weightKg: 80,
    kcal: 255,
    note: null,
    groupId: null,
    templateId: null,
    loggedAt: 1,
    updatedAt: 1,
    deleted: false,
  }) as unknown as ExerciseEntry;

function inRouter(ui: ReactNode) {
  const root = createRootRoute();
  const page = createRoute({ getParentRoute: () => root, path: '/', component: () => ui });
  const router = createRouter({
    routeTree: root.addChildren([page]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  return render(<RouterProvider router={router} />);
}

async function renderCards() {
  await saveRecord(sessionDb, 'foodEntries', {
    id: uuidv7(),
    date: DATE,
    meal: 1,
    loggedAt: Date.now() - 60_000,
    foodId: 'bls:X912033',
    source: 'bls',
    name: 'Pizza Margherita',
    brand: null,
    grams: null,
    portionLabel: null,
    portionGrams: null,
    quantity: 1,
    per100: null,
    nutrients: { ENERCC: 780, PROT625: 27, FAT: 47, CHO: 70 },
    mealId: null,
    aiAnalysisId: null,
    groupId: null,
    groupName: null,
    photoId: null,
    photoIds: null,
    note: null,
    diaryMealId: null,
  } satisfies Omit<FoodEntry, 'updatedAt' | 'deleted'>);
  const meal = { ...(await readDay(sessionDb, DATE))[0]!, name: LONG };
  inRouter(
    <DiaryDnd date={DATE} meals={[meal]}>
      <div data-testid="meal">
        <MealCard meal={meal} clipboard={foodClip} />
      </div>
      <div data-testid="empty">
        <EmptyMealCard date={DATE} next={{ slot: 2, name: 'Abendessen' } as never} clipboard={foodClip} />
      </div>
      <div data-testid="training">
        <ExerciseCard date={DATE} exercises={[training('t1', 'Laufen')]} clipboard={trainingClip} />
      </div>
    </DiaryDnd>,
  );
  await screen.findByRole('button', { name: /^Bolus-Empfehlung für / });
}

const heads = () =>
  (['meal', 'empty', 'training'] as const).map((id) => {
    const card = within(screen.getByTestId(id));
    const section = screen.getByTestId(id).querySelector('section')!;
    return { id, card, section };
  });

/** The names of the head's controls in their order. */
const controlNames = (section: HTMLElement) =>
  [...section.querySelectorAll('[data-section-action] > *')].map(
    (c) => c.getAttribute('aria-label') ?? c.textContent ?? '',
  );

describe('diary card heads', () => {
  it('one action box of Section per card, its children the controls themselves', async () => {
    await renderCards();
    for (const { id, section } of heads()) {
      const actions = section.querySelectorAll('[data-section-action]');
      expect(actions, id).toHaveLength(1);
      const box = actions[0]!;
      // The box is the head's own (`Section`), in its head row.
      expect(box.parentElement?.hasAttribute('data-section-head'), id).toBe(true);
      for (const child of box.children)
        expect(['BUTTON', 'A'], `${id}: ${child.outerHTML.slice(0, 80)}`).toContain(child.tagName);
    }
  });

  it('every head control shown, in one order: the signs, then the one ⋯ last', async () => {
    await renderCards();
    const [meal, empty, training] = heads().map(({ section }) => controlNames(section));
    expect(meal).toEqual([`Bolus-Empfehlung für ${LONG}`, `Aktionen für ${LONG}`]);
    expect(empty).toEqual(['Aktionen für Abendessen']);
    expect(training).toEqual(['Schritte abrufen', 'Aktionen für Training']);
    for (const names of [meal!, empty!, training!]) expect(names.at(-1)).toMatch(/^Aktionen für /);
  });

  it('the title is the head h2 itself: no title box of the card, no badge in the head', async () => {
    await renderCards();
    for (const { id, section } of heads()) {
      const head = section.querySelector('[data-section-head]')!;
      const h2 = head.querySelector('h2')!;
      expect(h2, id).toBeTruthy();
      // No hand-made head height or title column inside the title.
      expect(h2.querySelector('[class*="min-h-"]'), id).toBeNull();
      expect(head.querySelector('[data-slot=badge]'), id).toBeNull();
    }
    expect(heads()[2]!.section.querySelector('h2')!.textContent).toBe('Training');
  });

  it('no page file writes a box of its own around a card head', () => {
    // The same check as ESLint's (`CARD_HEADS` in eslint.config.js), over the source of every page.
    const root = join(__dirname, '../src');
    const walk = (dir: string): string[] =>
      readdirSync(dir).flatMap((n) => {
        const p = join(dir, n);
        return statSync(p).isDirectory() ? walk(p) : n.endsWith('.tsx') ? [p] : [];
      });
    const offenders = walk(join(root, 'features')).filter((f) =>
      /\baction=\{\s*(?:[\w.!&|? ]+&&\s*)?<(?:div|span)\b/.test(readFileSync(f, 'utf8')),
    );
    expect(offenders).toEqual([]);
  });
});

/** The meal card on `/` and the meal's page on `/diary-meal` in one router. */
async function renderWithPage(path = '/') {
  await saveRecord(sessionDb, 'foodEntries', {
    id: uuidv7(),
    date: DATE,
    meal: 0,
    loggedAt: Date.now() - 60_000,
    foodId: 'bls:X912033',
    source: 'bls',
    name: 'Apfel',
    brand: null,
    grams: null,
    portionLabel: null,
    portionGrams: null,
    quantity: 1,
    per100: null,
    nutrients: { ENERCC: 320 },
    mealId: null,
    aiAnalysisId: null,
    groupId: null,
    groupName: null,
    photoId: null,
    photoIds: null,
    note: null,
    diaryMealId: null,
  } satisfies Omit<FoodEntry, 'updatedAt' | 'deleted'>);
  const meal = (await readDay(sessionDb, DATE))[0]!;
  const root = createRootRoute({ component: Outlet });
  const authed = createRoute({ getParentRoute: () => root, id: 'authed', component: Outlet });
  const diary = createRoute({
    getParentRoute: () => authed,
    path: '/',
    component: () => (
      <DiaryDnd date={DATE} meals={[meal]}>
        <MealCard meal={meal} />
      </DiaryDnd>
    ),
  });
  const page = createRoute({
    getParentRoute: () => authed,
    path: 'diary-meal',
    validateSearch: (s: Record<string, unknown>) => ({
      date: String(s.date),
      meal: Number(s.meal),
      dm: s.dm ? String(s.dm) : undefined,
    }),
    component: DiaryMealPage,
  });
  const router = createRouter({
    routeTree: root.addChildren([authed.addChildren([diary, page])]),
    history: createMemoryHistory({
      initialEntries: [
        path === '/' ? '/' : `/diary-meal?date=${DATE}&meal=${meal.slot}&dm=${encodeURIComponent(meal.id)}`,
      ],
    }),
  });
  render(<RouterProvider router={router} />);
  return { router, meal };
}

describe('the meal name (plan point 5)', () => {
  it('card: the name is the picker button, the rest of the head row is the link to the meal page', async () => {
    const { meal } = await renderWithPage();
    const link = await screen.findByRole('link', { name: `${meal.name}, 320 kcal` });
    const href = new URL(link.getAttribute('href')!, 'http://x');
    expect(href.pathname).toBe('/diary-meal');
    expect(Object.fromEntries(href.searchParams)).toEqual({
      date: DATE,
      meal: String(meal.slot),
      dm: meal.id,
    });
    // The link shows kcal and the chevron and covers the head row (`after:` below the head's top space); the name is no part of it.
    expect(link.textContent).toContain('320 kcal');
    expect(link.textContent).not.toContain(meal.name);
    expect(link.querySelector('svg')).toBeTruthy();
    expect(link.className).toContain('after:bottom-0');
    const head = link.closest('[data-section-head]')!;
    expect(head.className).toContain('relative');
    const name = within(head as HTMLElement).getByRole('button', { name: `${meal.name}, Name ändern` });
    // No control inside another: the name button is not in the link, the link not in the button.
    expect(link.contains(name)).toBe(false);
    expect(name.contains(link)).toBe(false);
    // The name and the action stand above the link's area.
    expect(name.closest('h2')!.className).toContain('z-10');
    expect(head.querySelector('[data-section-action]')!.className).toContain('z-10');
    // Only the head row: no row below is inside the link.
    expect(link.closest('section')!.querySelectorAll('a[href^="/diary-meal"]')).toHaveLength(1);
  });

  it('card: a tap on the name opens the name picker and the page stays; a tap on the link opens the page', async () => {
    const { router, meal } = await renderWithPage();
    const name = await screen.findByRole('button', { name: `${meal.name}, Name ändern` });
    fireEvent.pointerDown(name, { button: 0, ctrlKey: false });
    const menu = await screen.findByRole('menu');
    expect(within(menu).getByRole('menuitemcheckbox', { name: 'Frühstück' })).toBeTruthy();
    expect(within(menu).getByRole('menuitem', { name: 'Eigener Name' })).toBeTruthy();
    expect(router.state.location.pathname).toBe('/');
    // A choice renames the meal.
    fireEvent.click(within(menu).getByRole('menuitemcheckbox', { name: 'Mittagessen' }));
    await waitFor(async () => expect((await readDay(sessionDb, DATE))[0]?.name).toBe('Mittagessen'));

    fireEvent.click(screen.getByRole('link', { name: /, 320 kcal$/ }), { button: 0 });
    await waitFor(() => expect(router.state.location.pathname).toBe('/diary-meal'));
  });

  it('card: no long press any more (the name holds nothing special)', async () => {
    const { meal } = await renderWithPage();
    const name = await screen.findByRole('button', { name: `${meal.name}, Name ändern` });
    expect(name.hasAttribute('data-hold')).toBe(false);
    const link = screen.getByRole('link', { name: `${meal.name}, 320 kcal` });
    expect(link.hasAttribute('data-hold')).toBe(false);
  });

  it('page: a plain tap on the name in the content opens the same picker; the head names the kind', async () => {
    const { meal } = await renderWithPage('page');
    const name = await screen.findByRole('button', { name: `${meal.name}, Name ändern` });
    expect(name.closest('[data-record-title]')).toBeTruthy();
    expect(within(screen.getByRole('banner')).getByRole('heading', { level: 1 }).textContent).toBe(
      'Mahlzeit',
    );
    fireEvent.pointerDown(name, { button: 0, ctrlKey: false });
    const menu = await screen.findByRole('menu');
    expect(within(menu).getByRole('menuitemcheckbox', { name: 'Frühstück' })).toBeTruthy();
    expect(within(menu).getByRole('menuitem', { name: 'Eigener Name' })).toBeTruthy();
  });

  it('the training head stays plain: title and kcal, no link (it opens nothing)', async () => {
    await renderCards();
    const section = heads()[2]!.section;
    const head = section.querySelector('[data-section-head]')!;
    expect(head.querySelector('h2 a, h2 button')).toBeNull();
    expect(head.querySelector('[data-section-meta]')?.textContent).toBe('255 kcal');
  });
});
