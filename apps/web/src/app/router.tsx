import { AssistantProvider } from '@/features/assistant/AssistantProvider';
import { isISODate } from '@ft/shared';
import {
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
  Navigate,
  Outlet,
  redirect,
  useRouterState,
  useSearch,
} from '@tanstack/react-router';
import { lazy, Suspense, use, useEffect, type FunctionComponent, type ReactNode } from 'react';
import { AddSheetProvider } from '@/components/AddSheet';
import { TabBar } from '@/components/TabBar';
import { isDesktopNow, useComputer, useDesktop } from '@/hooks/useDesktop';
import { ViewportVars } from '@/hooks/useVisualViewport';
import { isMonth } from '@/lib/calendar';
import { today } from '@/lib/day';
import { recordError } from '@/lib/errorLog';
import { intoParam, searchIntoParam, trainingIntoParam } from '@/lib/into';
import { dmParam } from '@/lib/meals';
import { useInPhoneWindow } from '@/lib/phoneWindow';
import { watchScrollPlaces } from '@/lib/scrollPlaces';
import {
  DeskPageContext,
  leaveDesk,
  PHONE_TWIN,
  useDeskPage,
  useDesktopPlace,
  type DeskPath,
  useStandsIn,
} from './desktopPlace';
import {
  isSettingsTile,
  SETTINGS_TILES,
  settingsPlace,
  type SettingsPlace,
  type SettingsTile,
} from './settingsPlace';
import { useSessionContext } from './session';
import { useResumeList } from './useResumeList';
import { AppBanners } from './AppBanners';
import { LoginPage } from '@/features/auth/LoginPage';
import { CalendarPage } from '@/features/diary/calendar/CalendarPage';
import { YearsPage } from '@/features/diary/calendar/YearsPage';
import { DiaryPage } from '@/features/diary/DiaryPage';
import { AddFoodPage } from '@/features/foods/AddFoodPage';
import { QuickAddPage } from '@/features/foods/QuickAddPage';
import { CustomFoodsPage } from '@/features/foods/CustomFoodsPage';
import { MealsPage } from '@/features/meals/MealsPage';
import { ErrorPage } from '@/components/NotFoundPage';
import { MorePage } from '@/features/more/MorePage';
import { ProfilePage } from '@/features/more/ProfilePage';
import { MealNamesPage } from '@/features/more/MealNamesPage';
import { DayStartPage } from '@/features/more/DayStartPage';
import { AccountPage } from '@/features/more/AccountPage';

// ---------------------------------------------------------------- search param parsing

const dateParam = (v: unknown) => (typeof v === 'string' && isISODate(v) ? v : undefined);
const mealParam = (v: unknown) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 && n <= 3 ? n : 0;
};
const strParam = (v: unknown) => (typeof v === 'string' && v.length > 0 && v.length < 100 ? v : undefined);
/** A meal's name as the name dialogs take it (at most 40 characters). */
const mealNameParam = (v: unknown) =>
  typeof v === 'string' && v.trim().length > 0 && v.trim().length <= 40 ? v.trim() : undefined;
/** `/add`: the tab a typed search is limited to; 'all' searches everything (also from "Eigene"). */
const SEARCH_SCOPES = ['frequent', 'recent', 'mine', 'all'] as const;
export type SearchScope = (typeof SEARCH_SCOPES)[number];
/** A barcode: the router parses `?code=4006040123453` (typed or shared link) as a number. */
const digitsParam = (v: unknown) =>
  (typeof v === 'number' && Number.isSafeInteger(v) && v > 0 ? String(v) : strParam(v))?.replace(/\D/g, '') ||
  undefined;

export interface DateSearch {
  date?: string;
}
/** Food search that adds to a saved meal or an AI analysis instead of the diary (see lib/into.ts). */
export interface IntoSearch {
  into?: string;
}
export interface MealSearch {
  date: string;
  meal: number;
  /** The meal of the day (`new`: the next one). Without it `meal` alone says where entries go. */
  dm?: string;
  /** With `dm: 'new'`: the name picked for the new meal; without it the automatic one. */
  mn?: string;
}

const validateDate = (s: Record<string, unknown>): DateSearch => clean({ date: dateParam(s.date) });
const validateMeal = (s: Record<string, unknown>): MealSearch => ({
  date: dateParam(s.date) ?? today(),
  meal: mealParam(s.meal),
  ...clean({ dm: dmParam(s.dm), mn: s.dm === 'new' ? mealNameParam(s.mn) : undefined }),
});

export const VERLAUF_VIEWS = ['verlauf', 'vergleich', 'zeitraffer', 'galerie'] as const;
export type VerlaufView = (typeof VERLAUF_VIEWS)[number];
export const VERLAUF_RANGES = ['1m', '3m', '6m', '1j', 'alles'] as const;
export type VerlaufRange = (typeof VERLAUF_RANGES)[number];
export interface VerlaufSearch {
  view?: VerlaufView;
  range?: VerlaufRange;
  /** Pose filter of comparison, time lapse and gallery (a pose name; missing = all). */
  pose?: string;
  /** Photo ids of the comparison. */
  a?: string;
  b?: string;
  /** Photo id of the big view. */
  foto?: string;
}
const oneOf = <T extends string>(list: readonly T[], v: unknown): T | undefined =>
  list.includes(v as T) ? (v as T) : undefined;

type Opt<T> = { [K in keyof T]?: T[K] };
/** Drops undefined keys so optional params stay out of the URL. */
function clean<T extends Record<string, unknown>>(o: T): Opt<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Opt<T>;
}

// ---------------------------------------------------------------- layout

/** Files dragged from the computer onto a page of the desktop variant: a file of its own, which a phone never loads. */
const FileDropLayer = lazy(() =>
  import('@/components/desktop/FileDropLayer').then((m) => ({ default: m.FileDropLayer })),
);

function RootLayout() {
  const desktop = useDesktop();
  // A page in a window has a router of its own, the browser window only one layer.
  const inside = useInPhoneWindow();
  return (
    <>
      <Outlet />
      {desktop && !inside && (
        <Suspense>
          <FileDropLayer />
        </Suspense>
      )}
    </>
  );
}

/** The frame of the desktop variant: a file of its own, which a phone never loads. */
const Shell = lazy(() => import('@/features/desktop/frame/Shell').then((m) => ({ default: m.Shell })));

/**
 * Signed-in area. Pages render their own header; the tab bar sits on the main tabs. The add sheet
 * (tab bar "+") belongs to the layout so any page can open it; it uses the assistant's controller.
 *
 * On a computer the frame of the desktop variant stands around the pages, whatever the width of the window: a window that
 * gets too narrow only swaps the navigation for the tab bar, and a form that is open keeps what was typed.
 */
function AppLayout() {
  const { session } = useSessionContext();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const resuming = useResumeList(session?.db ?? null);
  const computer = useComputer();
  const desktop = useDesktop();
  const elsewhere = useDesktopPlace(computer, desktop, session !== null);
  const deskPage = useDeskPage(desktop);
  if (!session) return <Navigate to="/login" />;
  if (resuming) return null;
  const showTabs = !desktop && ['/', '/progress', '/reports', '/more'].includes(path);
  const page = (
    <>
      <AppBanners />
      {elsewhere ? <Navigate to={elsewhere} replace /> : <Outlet />}
    </>
  );
  return (
    <AssistantProvider>
      <AddSheetProvider>
        <ViewportVars />
        {computer ? (
          <DeskPageContext value={deskPage}>
            <Suspense>
              <Shell desktop={desktop}>{page}</Shell>
            </Suspense>
          </DeskPageContext>
        ) : (
          page
        )}
        {showTabs && <TabBar />}
      </AddSheetProvider>
    </AssistantProvider>
  );
}

/** In a window over a desktop page (`PhoneWindow`) a page stands alone, and the diary means that the window is closed. */
function AuthedLayout() {
  return useInPhoneWindow() ? <WindowPage /> : <AppLayout />;
}
function WindowPage() {
  const closed = useRouterState({ select: (s) => s.matches.at(-1)?.fullPath === '/' });
  return closed ? null : <Outlet />;
}

type PageComponent = FunctionComponent & { preload?: () => Promise<void> | undefined };
/**
 * An address with a page for the phone and one for the desktop variant (a file of its own, which a phone never loads); it
 * stands in `SWAPPED_PATHS` too. The router loads the one that will show before it leaves the page before.
 */
function swapped(Phone: PageComponent, Desk: PageComponent): PageComponent {
  function SwappedPage() {
    const window = useInPhoneWindow();
    const desk = use(DeskPageContext) && !window;
    return <Suspense>{desk ? <Desk /> : <Phone />}</Suspense>;
  }
  return Object.assign(SwappedPage, {
    preload: () => (isDesktopNow() ? Desk : Phone).preload?.(),
  });
}

const DeskSettings = lazyRouteComponent(
  () => import('@/features/desktop/settings/DeskSettingsPage'),
  'DeskSettingsPage',
);
/** A settings page of the phone; on a computer its address leads to the card with it ("Einstellungen"). */
function inSettings(tile: SettingsTile, Phone: PageComponent): PageComponent {
  const from = SETTINGS_TILES[tile];
  const ToCard: PageComponent = () => {
    // Shown for a moment longer while the next page loads: then the address is no longer this one.
    const here = useRouterState({ select: (s) => s.location.pathname.startsWith(from) });
    const standsIn = useStandsIn(from);
    return here && !standsIn ? <Navigate to="/more" search={{ at: tile }} replace /> : null;
  };
  return swapped(Phone, Object.assign(ToCard, { preload: () => DeskSettings.preload?.() }));
}
/** The way back: a computer whose window got too narrow for the card shows the page. */
function PhoneMore(): ReactNode {
  const { at } = useSearch({ strict: false }) as { at?: SettingsPlace };
  return isSettingsTile(at) ? <Navigate to={SETTINGS_TILES[at]} replace /> : <MorePage />;
}

const rootRoute = createRootRoute({ component: RootLayout });
const loginRoute = createRoute({ getParentRoute: () => rootRoute, path: '/login', component: LoginPage });
const authed = createRoute({ getParentRoute: () => rootRoute, id: 'authed', component: AuthedLayout });

const r = <P extends string>(path: P) => ({ getParentRoute: () => authed, path }) as const;
/** A page only the desktop variant has: without it its phone page shows. */
const onDesktop = (path: DeskPath) => ({
  beforeLoad: () => {
    if (isDesktopNow()) return;
    leaveDesk(path);
    throw redirect({ to: PHONE_TWIN[path], replace: true });
  },
});

export const routes = {
  overview: createRoute({
    ...r('/overview'),
    ...onDesktop('/overview'),
    component: lazyRouteComponent(() => import('@/features/desktop/overview/OverviewPage'), 'OverviewPage'),
  }),
  trainingPlan: createRoute({
    ...r('/training-plan'),
    ...onDesktop('/training-plan'),
    component: lazyRouteComponent(
      () => import('@/features/desktop/trainingPlan/TrainingPlanPage'),
      'TrainingPlanPage',
    ),
  }),
  plan: createRoute({
    ...r('/plan'),
    // Not `date`: that is the day "Eintragen" logs into.
    validateSearch: (s: Record<string, unknown>) => clean({ week: dateParam(s.week) }),
    ...onDesktop('/plan'),
    component: lazyRouteComponent(() => import('@/features/desktop/plan/WeekPlanPage'), 'WeekPlanPage'),
  }),
  analysis: createRoute({
    ...r('/analysis'),
    ...onDesktop('/analysis'),
    component: lazyRouteComponent(() => import('@/features/desktop/analysis/AnalysisPage'), 'AnalysisPage'),
  }),
  nutrients: createRoute({
    ...r('/nutrients'),
    ...onDesktop('/nutrients'),
    component: lazyRouteComponent(
      () => import('@/features/desktop/nutrients/NutrientsPage'),
      'NutrientsPage',
    ),
  }),
  weight: createRoute({
    ...r('/weight'),
    ...onDesktop('/weight'),
    component: lazyRouteComponent(() => import('@/features/desktop/weight/WeightPage'), 'WeightPage'),
  }),
  photoCompare: createRoute({
    ...r('/photos'),
    ...onDesktop('/photos'),
    component: lazyRouteComponent(
      () => import('@/features/desktop/photos/PhotoComparePage'),
      'PhotoComparePage',
    ),
  }),
  glucose: createRoute({
    ...r('/glucose'),
    ...onDesktop('/glucose'),
    component: lazyRouteComponent(() => import('@/features/desktop/glucose/GlucosePage'), 'GlucosePage'),
  }),
  diary: createRoute({
    ...r('/'),
    validateSearch: validateDate,
    component: swapped(
      DiaryPage,
      lazyRouteComponent(() => import('@/features/desktop/diary/DeskDiaryPage'), 'DeskDiaryPage'),
    ),
  }),
  // The diary's calendar, opened by the date in its head; `date`: the day the diary shows (missing = today).
  calendar: createRoute({ ...r('/calendar'), validateSearch: validateDate, component: CalendarPage }),
  // Its years as pictures; `month`: where the months stood.
  calendarYears: createRoute({
    ...r('/calendar/years'),
    validateSearch: (s: Record<string, unknown>): DateSearch & { month?: string } =>
      clean({
        date: dateParam(s.date),
        month: typeof s.month === 'string' && isMonth(s.month) ? s.month : undefined,
      }),
    component: YearsPage,
  }),
  add: createRoute({
    ...r('/add'),
    validateSearch: (
      s: Record<string, unknown>,
    ): MealSearch & IntoSearch & { tab?: string; q?: string; scope?: SearchScope } => ({
      ...validateMeal(s),
      ...clean({
        tab: strParam(s.tab),
        q: strParam(s.q),
        scope: SEARCH_SCOPES.find((v) => v === s.scope),
        into: searchIntoParam(s.into),
      }),
    }),
    component: AddFoodPage,
  }),
  food: createRoute({
    ...r('/food/$foodId'),
    validateSearch: (
      s: Record<string, unknown>,
    ): MealSearch & IntoSearch & { entryId?: string; look?: true } => ({
      ...validateMeal(s),
      // `look`: only to look at, nothing is logged (beside the foods list of the desktop variant).
      ...clean({
        entryId: strParam(s.entryId),
        into: intoParam(s.into),
        look: s.look === true ? (true as const) : undefined,
      }),
    }),
    component: lazyRouteComponent(() => import('@/features/foods/FoodLogPage'), 'FoodLogPage'),
  }),
  entry: createRoute({
    ...r('/entry/$entryId'),
    component: lazyRouteComponent(() => import('@/features/foods/FoodLogPage'), 'FoodLogPage'),
  }),
  quickAdd: createRoute({
    ...r('/quick-add'),
    validateSearch: (s: Record<string, unknown>): MealSearch & { entryId?: string } => ({
      ...validateMeal(s),
      ...clean({ entryId: strParam(s.entryId) }),
    }),
    component: QuickAddPage,
  }),
  scan: createRoute({
    ...r('/scan'),
    // `code`: a barcode already read elsewhere (photo page), looked up immediately, camera stays idle.
    validateSearch: (s: Record<string, unknown>): MealSearch & IntoSearch & { code?: string } => ({
      ...validateMeal(s),
      ...clean({ into: intoParam(s.into), code: digitsParam(s.code) }),
    }),
    component: lazyRouteComponent(() => import('@/features/foods/ScanPage'), 'ScanPage'),
  }),
  photo: createRoute({
    ...r('/photo'),
    // `review`: the open analysis; `form`: "Eingeben" (text and values instead of the camera).
    validateSearch: (s: Record<string, unknown>): MealSearch & { review?: number; form?: true } => {
      const review = Number(s.review);
      const form = s.form === true || s.form === 'true' || s.form === 1 || s.form === '1';
      return {
        ...validateMeal(s),
        ...clean({
          review: Number.isInteger(review) && review > 0 ? review : undefined,
          form: form ? (true as const) : undefined,
        }),
      };
    },
    component: lazyRouteComponent(() => import('@/features/ai/PhotoPage'), 'PhotoPage'),
  }),
  customFoods: createRoute({
    ...r('/custom-foods'),
    component: swapped(
      CustomFoodsPage,
      lazyRouteComponent(() => import('@/features/desktop/foods/DeskFoodsPage'), 'DeskFoodsPage'),
    ),
  }),
  customFood: createRoute({
    ...r('/custom-food/$id'),
    validateSearch: (
      s: Record<string, unknown>,
    ): {
      barcode?: string;
      name?: string;
      date?: string;
      meal?: number;
      dm?: string;
      mn?: string;
      into?: string;
      from?: 'food';
      /** '1': open the label camera right away (scan page, unknown product). */
      label?: '1';
      /** Food id (Open Food Facts) whose values prefill a new own food ("Werte korrigieren"). */
      copy?: string;
    } =>
      clean({
        from: s.from === 'food' ? ('food' as const) : undefined,
        label: s.label === '1' || s.label === 1 ? ('1' as const) : undefined,
        copy: strParam(s.copy),
        into: intoParam(s.into),
        barcode: digitsParam(s.barcode),
        name: strParam(s.name),
        date: dateParam(s.date),
        meal: s.meal === undefined ? undefined : mealParam(s.meal),
        dm: dmParam(s.dm),
        mn: s.dm === 'new' ? mealNameParam(s.mn) : undefined,
      }),
    component: lazyRouteComponent(() => import('@/features/foods/CustomFoodPage'), 'CustomFoodPage'),
  }),
  customSports: createRoute({
    ...r('/custom-sports'),
    component: lazyRouteComponent(() => import('@/features/exercise/CustomSportsPage'), 'CustomSportsPage'),
  }),
  meals: createRoute({
    ...r('/meals'),
    component: swapped(
      MealsPage,
      lazyRouteComponent(() => import('@/features/desktop/meals/DeskMealsPage'), 'DeskMealsPage'),
    ),
  }),
  trainings: createRoute({
    ...r('/trainings'),
    component: swapped(
      lazyRouteComponent(() => import('@/features/exercise/TrainingsPage'), 'TrainingsPage'),
      lazyRouteComponent(() => import('@/features/desktop/training/TrainingPage'), 'TrainingPage'),
    ),
  }),
  training: createRoute({
    ...r('/trainings/$templateId'),
    // With `date` the saved training is logged on that day, without it edited; `from: 'log'`: the editor
    // was opened from "Training eintragen" (deleting returns past that page).
    validateSearch: (s: Record<string, unknown>): { date?: string; from?: 'log' } =>
      clean({ date: dateParam(s.date), from: s.from === 'log' ? ('log' as const) : undefined }),
    component: lazyRouteComponent(
      () => import('@/features/exercise/TrainingEditorPage'),
      'TrainingEditorPage',
    ),
  }),
  shoppingLists: createRoute({
    ...r('/shopping'),
    component: swapped(
      lazyRouteComponent(() => import('@/features/shopping/ShoppingListsPage'), 'ShoppingListsPage'),
      lazyRouteComponent(() => import('@/features/desktop/shopping/DeskShoppingPage'), 'DeskShoppingPage'),
    ),
  }),
  // Before the lists by id: the accesses of other programs.
  shoppingAccess: createRoute({
    ...r('/shopping/access'),
    component: inSettings(
      'access',
      lazyRouteComponent(() => import('@/features/shopping/AccessPage'), 'AccessPage'),
    ),
  }),
  shoppingList: createRoute({
    ...r('/shopping/$listId'),
    component: swapped(
      lazyRouteComponent(() => import('@/features/shopping/ShoppingListPage'), 'ShoppingListPage'),
      lazyRouteComponent(() => import('@/features/desktop/shopping/DeskShoppingPage'), 'DeskShoppingPage'),
    ),
  }),
  meal: createRoute({
    ...r('/meals/$mealId'),
    // `from: 'log'`: the editor was opened from "Meal eintragen" (deleting returns past that page).
    // `into`: the food search adds the meal's ingredients to that target instead of logging it.
    validateSearch: (
      s: Record<string, unknown>,
    ): { date?: string; meal?: number; dm?: string; mn?: string; from?: 'log'; into?: string } =>
      clean({
        date: dateParam(s.date),
        meal: s.meal === undefined ? undefined : mealParam(s.meal),
        dm: dmParam(s.dm),
        mn: s.dm === 'new' ? mealNameParam(s.mn) : undefined,
        from: s.from === 'log' ? ('log' as const) : undefined,
        into: intoParam(s.into),
      }),
    component: lazyRouteComponent(() => import('@/features/meals/MealPage'), 'MealPage'),
  }),
  diaryMeal: createRoute({
    ...r('/diary-meal'),
    validateSearch: validateMeal,
    component: lazyRouteComponent(() => import('@/features/diary/DiaryMealPage'), 'DiaryMealPage'),
  }),
  // One diary group (saved meal or AI analysis logged together) on its day: edits only these entries.
  diaryGroup: createRoute({
    ...r('/diary-group/$groupId'),
    validateSearch: (s: Record<string, unknown>): { date: string } => ({
      date: dateParam(s.date) ?? today(),
    }),
    component: lazyRouteComponent(() => import('@/features/diary/DiaryGroupPage'), 'DiaryGroupPage'),
  }),
  // One logged training package (activities logged together from a saved training) on its day.
  diaryTraining: createRoute({
    ...r('/diary-training/$groupId'),
    validateSearch: (s: Record<string, unknown>): { date: string } => ({
      date: dateParam(s.date) ?? today(),
    }),
    component: lazyRouteComponent(() => import('@/features/diary/DiaryTrainingPage'), 'DiaryTrainingPage'),
  }),
  onboarding: createRoute({
    ...r('/onboarding'),
    component: lazyRouteComponent(() => import('@/features/goals/OnboardingPage'), 'OnboardingPage'),
  }),
  goals: createRoute({
    ...r('/goals'),
    component: swapped(
      lazyRouteComponent(() => import('@/features/goals/GoalsPage'), 'GoalsPage'),
      lazyRouteComponent(() => import('@/features/desktop/goals/DeskGoalsPage'), 'DeskGoalsPage'),
    ),
  }),
  progress: createRoute({
    ...r('/progress'),
    validateSearch: (s: Record<string, unknown>): { log?: boolean; range?: string } =>
      clean({ log: s.log === true || s.log === 'true' ? true : undefined, range: strParam(s.range) }),
    component: lazyRouteComponent(() => import('@/features/progress/ProgressPage'), 'ProgressPage'),
  }),
  progressPhotos: createRoute({
    ...r('/progress/photos'),
    component: swapped(
      lazyRouteComponent(() => import('@/features/progress/photos/PhotosPage'), 'PhotosPage'),
      lazyRouteComponent(() => import('@/features/desktop/photos/DeskPhotosPage'), 'DeskPhotosPage'),
    ),
  }),
  // The upload page merged into "Fotos"; the old address (bookmarks, open tabs) leads there.
  progressPhotosUpload: createRoute({
    ...r('/progress/photos/upload'),
    beforeLoad: () => {
      throw redirect({ to: '/progress/photos', replace: true });
    },
  }),
  progressPhoto: createRoute({
    ...r('/progress/photos/$photoId'),
    component: lazyRouteComponent(() => import('@/features/progress/photos/PhotoPage'), 'PhotoPage'),
  }),
  verlauf: createRoute({
    ...r('/progress/verlauf'),
    // The history view on a wide screen. View and range switch with `replace`, `foto` (big view) is pushed.
    validateSearch: (s: Record<string, unknown>): VerlaufSearch =>
      clean({
        view: oneOf(VERLAUF_VIEWS, s.view),
        range: oneOf(VERLAUF_RANGES, s.range),
        pose: strParam(s.pose),
        a: strParam(s.a),
        b: strParam(s.b),
        foto: strParam(s.foto),
      }),
    component: lazyRouteComponent(() => import('@/features/progress/verlauf/VerlaufPage'), 'VerlaufPage'),
  }),
  exercise: createRoute({
    ...r('/exercise'),
    // The training search; `into=training:<id>` adds a sport to a saved training instead.
    validateSearch: (
      s: Record<string, unknown>,
    ): { date: string; q?: string; tab?: string; scope?: SearchScope; into?: string } => ({
      date: dateParam(s.date) ?? today(),
      ...clean({
        q: strParam(s.q),
        tab: strParam(s.tab),
        scope: SEARCH_SCOPES.find((v) => v === s.scope),
        into: trainingIntoParam(s.into),
      }),
    }),
    component: lazyRouteComponent(
      () => import('@/features/exercise/TrainingSearchPage'),
      'TrainingSearchPage',
    ),
  }),
  sport: createRoute({
    ...r('/sport/$typeKey'),
    validateSearch: (s: Record<string, unknown>): { date: string; into?: string } => ({
      date: dateParam(s.date) ?? today(),
      ...clean({ into: trainingIntoParam(s.into) }),
    }),
    component: lazyRouteComponent(() => import('@/features/exercise/SportPage'), 'SportPage'),
  }),
  steps: createRoute({
    ...r('/steps/$date'),
    // A malformed date in the URL would crash the date formatter: back to today instead.
    params: { parse: (p) => ({ date: isISODate(p.date) ? p.date : today() }), stringify: (p) => p },
    component: lazyRouteComponent(() => import('@/features/steps/StepsPage'), 'StepsPage'),
  }),
  exerciseEntry: createRoute({
    ...r('/exercise-entry/$entryId'),
    component: lazyRouteComponent(() => import('@/features/exercise/SportPage'), 'SportPage'),
  }),
  completeDay: createRoute({
    ...r('/day/$date/complete'),
    // A malformed date in the URL would crash the date formatter: back to today instead.
    params: { parse: (p) => ({ date: isISODate(p.date) ? p.date : today() }), stringify: (p) => p },
    component: lazyRouteComponent(() => import('@/features/day/CompleteDayPage'), 'CompleteDayPage'),
  }),
  reports: createRoute({
    ...r('/reports'),
    validateSearch: (s: Record<string, unknown>): { range?: string; end?: string; metric?: string } =>
      clean({ range: strParam(s.range), end: dateParam(s.end), metric: strParam(s.metric) }),
    component: lazyRouteComponent(() => import('@/features/reports/ReportsPage'), 'ReportsPage'),
  }),
  more: createRoute({
    ...r('/more'),
    // `at`: the card or the area the desktop variant shows.
    validateSearch: (s: Record<string, unknown>): { at?: SettingsPlace } =>
      clean({ at: settingsPlace(s.at) }),
    component: swapped(PhoneMore, DeskSettings),
  }),
  profile: createRoute({ ...r('/settings/profile'), component: inSettings('profile', ProfilePage) }),
  mealNames: createRoute({ ...r('/settings/meals'), component: inSettings('names', MealNamesPage) }),
  poses: createRoute({
    ...r('/settings/poses'),
    component: inSettings(
      'poses',
      lazyRouteComponent(() => import('@/features/more/PosesPage'), 'PosesPage'),
    ),
  }),
  dayStart: createRoute({ ...r('/settings/day-start'), component: inSettings('day', DayStartPage) }),
  creatine: createRoute({
    ...r('/settings/creatine'),
    component: inSettings(
      'creatine',
      lazyRouteComponent(() => import('@/features/more/CreatinePage'), 'CreatinePage'),
    ),
  }),
  account: createRoute({ ...r('/settings/account'), component: inSettings('account', AccountPage) }),
  data: createRoute({
    ...r('/settings/data'),
    component: inSettings(
      'data',
      lazyRouteComponent(() => import('@/features/more/DataPage'), 'DataPage'),
    ),
  }),
  stepsSettings: createRoute({
    ...r('/settings/steps'),
    component: inSettings(
      'steps',
      lazyRouteComponent(() => import('@/features/steps/StepsSettingsPage'), 'StepsSettingsPage'),
    ),
  }),
  glucoseSettings: createRoute({
    ...r('/settings/glucose'),
    component: inSettings(
      'glucose',
      lazyRouteComponent(() => import('@/features/glucose/GlucoseSettingsPage'), 'GlucoseSettingsPage'),
    ),
  }),
  reminder: createRoute({
    ...r('/settings/reminder'),
    component: inSettings(
      'reminder',
      lazyRouteComponent(() => import('@/features/more/ReminderPage'), 'ReminderPage'),
    ),
  }),
  appearance: createRoute({
    ...r('/settings/appearance'),
    component: inSettings(
      'look',
      lazyRouteComponent(() => import('@/features/more/AppearancePage'), 'AppearancePage'),
    ),
  }),
  assistant: createRoute({
    ...r('/settings/assistant'),
    component: inSettings(
      'assistant',
      lazyRouteComponent(() => import('@/features/assistant/HistoryPage'), 'AssistantHistoryPage'),
    ),
  }),
  trash: createRoute({
    ...r('/settings/trash'),
    component: inSettings(
      'trash',
      lazyRouteComponent(() => import('@/features/more/TrashPage'), 'TrashPage'),
    ),
  }),
  about: createRoute({
    ...r('/about'),
    component: inSettings(
      'about',
      lazyRouteComponent(() => import('@/features/more/AboutPage'), 'AboutPage'),
    ),
  }),
  // The design gallery and its page with the entry field: not linked from the app, opened by their address.
  design: createRoute({
    ...r('/design'),
    component: lazyRouteComponent(() => import('@/features/design/DesignPage'), 'DesignPage'),
  }),
  designComposer: createRoute({
    ...r('/design/composer'),
    component: lazyRouteComponent(() => import('@/features/design/ComposerPage'), 'ComposerPage'),
  }),
};

const routeTree = rootRoute.addChildren([loginRoute, authed.addChildren(Object.values(routes))]);

export const router = createRouter({
  routeTree,
  defaultPreload: false,
  // The positions of the pages are kept by `lib/scrollPlaces.ts`; the router takes a new page to its top.
  scrollRestoration: false,
  defaultNotFoundComponent: () => <Navigate to="/" />,
  defaultErrorComponent: RouteError,
});
watchScrollPlaces(router);

/**
 * A page failed to render or load (typically a chunk of an older build after an update): `ErrorPage`
 * with "Neu laden" and "Zum Tagebuch" instead of the router's raw error page. The error itself goes into the
 * device error log ("Daten & Sync").
 */
function RouteError({ error }: { error: unknown }) {
  useEffect(() => {
    recordError(error, 'route');
  }, [error]);
  return <ErrorPage />;
}

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
