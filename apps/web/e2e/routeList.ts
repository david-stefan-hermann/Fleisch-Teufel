/**
 * Every route of `src/app/router.tsx` the route run (`routes.spec.ts`) and the screenshots
 * (`route-screens.spec.ts`) visit, with real ids of the seeded account (`routeSeed.ts`). A route may
 * appear more than once when it shows different pages (editor and logging view). The vitest
 * `test/route-list.test.ts` checks that no route of the router is missing here. Imports nothing from
 * Playwright, so the unit test can read it.
 */

/** What `seedRoutes` wrote: dates (the app's days) and ids of the seeded records. */
export interface SeedRefs {
  today: string;
  yesterday: string;
  ownFoodId: string;
  ownSportId: string;
  blsFoodId: string;
  mealId: string;
  /** Today's breakfast (a recorded diary meal holding the saved meal's group and a single entry). */
  breakfastId: string;
  /** Group of today's lunch (two entries with a photo). */
  photoGroupId: string;
  /** A single BLS entry (banana) of today's breakfast. */
  entryId: string;
  /** A quick entry with a note in today's lunch. */
  quickEntryId: string;
  templateId: string;
  /** Today's package of two activities logged from the saved training. */
  trainingGroupId: string;
  /** A single training (running) of today. */
  exerciseEntryId: string;
  progressPhotoId: string;
  /** A shopping list with open entries, a group and a ticked one. */
  shoppingListId: string;
}

export interface RouteCase {
  /** File name of the screenshot and title of the test. */
  name: string;
  /** The path pattern as written in the router. */
  pattern: string;
  url: (s: SeedRefs) => string;
  /**
   * A page the app offers only on a computer is checked at the window it is made for: the history view
   * (`/progress/verlauf`) is reached only by the row "Großansicht" of the weight card, which `/progress` shows from
   * 1024 px (`WIDE_QUERY`); on a phone its 900 px chart would be shrunk to 40 %.
   */
  viewport?: { width: number; height: number };
}

/** Router paths that are not visited, each with its reason. */
export const SKIPPED_ROUTES: Record<string, string> = {
  '/login': 'signed out only: its own test in routes.spec.ts',
  '/design': 'the gallery, checked by design-system.spec.ts',
  '/progress/photos/upload': 'redirect to /progress/photos',
  '/overview': 'only on a computer: on a phone a redirect to /',
  '/plan': 'only on a computer: on a phone a redirect to /',
  '/training-plan': 'only on a computer: on a phone a redirect to /trainings',
  '/analysis': 'only on a computer: on a phone a redirect to /reports',
  '/nutrients': 'only on a computer: on a phone a redirect to /reports',
  '/weight': 'only on a computer: on a phone a redirect to /progress',
  '/photos': 'only on a computer: on a phone a redirect to /progress/photos',
  '/glucose': 'only on a computer: on a phone a redirect to /settings/glucose',
};

export const ROUTES: RouteCase[] = [
  { name: 'diary', pattern: '/', url: () => '/' },
  { name: 'diary-yesterday', pattern: '/', url: (s) => `/?date=${s.yesterday}` },
  { name: 'calendar', pattern: '/calendar', url: (s) => `/calendar?date=${s.yesterday}` },
  {
    name: 'calendar-years',
    pattern: '/calendar/years',
    url: (s) => `/calendar/years?month=${s.yesterday.slice(0, 7)}`,
  },
  { name: 'add', pattern: '/add', url: (s) => `/add?date=${s.today}&meal=1` },
  { name: 'add-search', pattern: '/add', url: (s) => `/add?date=${s.today}&meal=1&q=Apfel` },
  {
    name: 'add-shopping',
    pattern: '/add',
    url: (s) => `/add?date=${s.today}&meal=0&into=shopping:${s.shoppingListId}`,
  },
  { name: 'food-own', pattern: '/food/$foodId', url: (s) => `/food/${s.ownFoodId}?date=${s.today}&meal=1` },
  { name: 'food-bls', pattern: '/food/$foodId', url: (s) => `/food/${s.blsFoodId}?date=${s.today}&meal=1` },
  { name: 'entry', pattern: '/entry/$entryId', url: (s) => `/entry/${s.entryId}` },
  { name: 'quick-add', pattern: '/quick-add', url: (s) => `/quick-add?entryId=${s.quickEntryId}` },
  { name: 'scan', pattern: '/scan', url: (s) => `/scan?date=${s.today}&meal=1` },
  { name: 'photo', pattern: '/photo', url: (s) => `/photo?date=${s.today}&meal=1` },
  { name: 'photo-form', pattern: '/photo', url: (s) => `/photo?date=${s.today}&meal=1&form=1` },
  { name: 'custom-foods', pattern: '/custom-foods', url: () => '/custom-foods' },
  { name: 'custom-food', pattern: '/custom-food/$id', url: (s) => `/custom-food/${s.ownFoodId}` },
  { name: 'custom-food-new', pattern: '/custom-food/$id', url: () => '/custom-food/new' },
  { name: 'custom-sports', pattern: '/custom-sports', url: () => '/custom-sports' },
  { name: 'meals', pattern: '/meals', url: () => '/meals' },
  { name: 'meal-editor', pattern: '/meals/$mealId', url: (s) => `/meals/${s.mealId}` },
  { name: 'meal-log', pattern: '/meals/$mealId', url: (s) => `/meals/${s.mealId}?date=${s.today}&meal=2` },
  { name: 'trainings', pattern: '/trainings', url: () => '/trainings' },
  { name: 'training-editor', pattern: '/trainings/$templateId', url: (s) => `/trainings/${s.templateId}` },
  {
    name: 'training-log',
    pattern: '/trainings/$templateId',
    url: (s) => `/trainings/${s.templateId}?date=${s.today}`,
  },
  { name: 'shopping-lists', pattern: '/shopping', url: () => '/shopping' },
  { name: 'shopping-access', pattern: '/shopping/access', url: () => '/shopping/access' },
  { name: 'shopping-list', pattern: '/shopping/$listId', url: (s) => `/shopping/${s.shoppingListId}` },
  {
    name: 'diary-meal',
    pattern: '/diary-meal',
    url: (s) => `/diary-meal?date=${s.today}&meal=0&dm=${s.breakfastId}`,
  },
  {
    name: 'diary-group',
    pattern: '/diary-group/$groupId',
    url: (s) => `/diary-group/${s.photoGroupId}?date=${s.today}`,
  },
  {
    name: 'diary-training',
    pattern: '/diary-training/$groupId',
    url: (s) => `/diary-training/${s.trainingGroupId}?date=${s.today}`,
  },
  { name: 'onboarding', pattern: '/onboarding', url: () => '/onboarding' },
  { name: 'goals', pattern: '/goals', url: () => '/goals' },
  { name: 'progress', pattern: '/progress', url: () => '/progress' },
  { name: 'progress-photos', pattern: '/progress/photos', url: () => '/progress/photos' },
  {
    name: 'progress-photo',
    pattern: '/progress/photos/$photoId',
    url: (s) => `/progress/photos/${s.progressPhotoId}`,
  },
  {
    name: 'verlauf',
    pattern: '/progress/verlauf',
    url: () => '/progress/verlauf',
    viewport: { width: 1440, height: 900 },
  },
  { name: 'exercise', pattern: '/exercise', url: (s) => `/exercise?date=${s.today}` },
  { name: 'sport', pattern: '/sport/$typeKey', url: (s) => `/sport/running?date=${s.today}` },
  { name: 'sport-own', pattern: '/sport/$typeKey', url: (s) => `/sport/${s.ownSportId}?date=${s.today}` },
  { name: 'steps', pattern: '/steps/$date', url: (s) => `/steps/${s.today}` },
  {
    name: 'exercise-entry',
    pattern: '/exercise-entry/$entryId',
    url: (s) => `/exercise-entry/${s.exerciseEntryId}`,
  },
  { name: 'complete-day', pattern: '/day/$date/complete', url: (s) => `/day/${s.today}/complete` },
  { name: 'reports', pattern: '/reports', url: () => '/reports' },
  { name: 'more', pattern: '/more', url: () => '/more' },
  { name: 'settings-profile', pattern: '/settings/profile', url: () => '/settings/profile' },
  { name: 'settings-meals', pattern: '/settings/meals', url: () => '/settings/meals' },
  { name: 'settings-poses', pattern: '/settings/poses', url: () => '/settings/poses' },
  { name: 'settings-day-start', pattern: '/settings/day-start', url: () => '/settings/day-start' },
  { name: 'settings-creatine', pattern: '/settings/creatine', url: () => '/settings/creatine' },
  { name: 'settings-account', pattern: '/settings/account', url: () => '/settings/account' },
  { name: 'settings-data', pattern: '/settings/data', url: () => '/settings/data' },
  { name: 'settings-steps', pattern: '/settings/steps', url: () => '/settings/steps' },
  // The seeded account lacks the feature: here the refusal, the page itself is measured in bolus.spec.ts.
  { name: 'settings-glucose', pattern: '/settings/glucose', url: () => '/settings/glucose' },
  { name: 'settings-reminder', pattern: '/settings/reminder', url: () => '/settings/reminder' },
  { name: 'settings-appearance', pattern: '/settings/appearance', url: () => '/settings/appearance' },
  { name: 'settings-assistant', pattern: '/settings/assistant', url: () => '/settings/assistant' },
  { name: 'settings-trash', pattern: '/settings/trash', url: () => '/settings/trash' },
  { name: 'about', pattern: '/about', url: () => '/about' },
  { name: 'design-composer', pattern: '/design/composer', url: () => '/design/composer' },
];

/** The dialogs, sheets and menus the route run opens (plan section 7), by name. */
export const DIALOGS = [
  'plus-sheet',
  'weight-new',
  'weight-edit',
  'creatine-phase',
  'meal-time',
  'share-day',
  'own-portion',
  'save-as-meal',
  'change-password',
  'rename-own-meal-name',
  'meal-menu',
  'meal-name-menu',
  'training-card-menu',
  'clipboard-menu',
  'header-meal-picker',
  'photo-time',
] as const;
export type DialogName = (typeof DIALOGS)[number];

/** Router paths in `router.tsx` source text: `path: '…'` and the helper `r('…')`. */
export function routerPaths(source: string): string[] {
  const out = new Set<string>();
  for (const m of source.matchAll(/(?:\bpath:\s*|\br\()'([^']+)'/g)) out.add(m[1]!);
  return [...out];
}
