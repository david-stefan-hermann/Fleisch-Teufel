import { useHasCamera } from '@/hooks/useHasCamera';
import {
  get,
  isBaseUnit,
  N,
  pinnedFirst,
  uuidv7,
  type Food,
  type Meal,
  type MealItem,
  type Portion,
} from '@ft/shared';
import { Link, useNavigate, useRouter, useSearch } from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  IconAdd,
  IconBarcode,
  IconCamera,
  IconCheck,
  IconLibrary,
  IconOffline,
  IconOnline,
} from '@/components/icons';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { notify } from '@/lib/notify';
import { notifyLogged } from '@/lib/notifyLogged';
import { SavedSection } from '@/components/SavedSection';
import { DashedAddButton, TextLink } from '@/components/tappable';
import { Footnote } from '@/components/Footnote';
import { HeaderMealPicker } from '@/components/HeaderMealPicker';
import { ItemList, ItemRow } from '@/components/ItemRow';
import { useDb } from '@/app/session';
import { SavedPicture } from '@/components/SavedPicture';
import { EmptyState, ListHeading, Page } from '@/components/Page';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/Spinner';
import { FileDrop } from '@/components/FileDrop';
import { warmUpCamera } from '@/components/cameraWarmup';
import { SearchScopeTabs } from '@/components/SearchScopeTabs';
import { addFoodsToDraft, addFoodToDraft } from '@/db/aiDraft';
import { foodItem } from '@/db/clipboard';
import { currentMeals } from '@/db/currentFood';
import type { UserDb } from '@/db/dexie';
import { applyLogTarget, mealIdOf } from '@/db/diaryMeals';
import { logFoodEntry, logItems } from '@/db/entries';
import { mealItem, startNewMeal } from '@/db/mealDraft';
import { pinFetches, pinKey, type PinIndex } from '@/db/pins';
import { saveRecord } from '@/db/write';
import {
  filterOwn,
  filterTabRows,
  foodPinUsage,
  frequentRows,
  getFood,
  mealPinUsage,
  mergeOnline,
  ownBarcodes,
  pinnedFoods,
  recentAndFrequent,
  recentRows,
  rememberFood,
  rowAmount,
  rowFoodAmount,
  searchLocal,
  searchOnline,
  customToFood,
  type FoodTabRow,
  type FoodUsage,
  type MealUsage,
  type RecentFood,
  type SearchRow,
} from '@/foods/foodService';
import { useAiStatus } from '@/hooks/useAiStatus';
import { useDebounced } from '@/hooks/useDebounced';
import { useToday, useUserPortions } from '@/hooks/data';
import { usePinIndex, usePinSnapshot } from '@/hooks/usePins';
import { useRowSwipe, type RowSwipe } from '@/hooks/useRowSwipe';
import { useSubmitting } from '@/hooks/useSubmitting';
import { ApiError, OfflineError } from '@/lib/api';
import { compareByName, fmt0, fmtIngredients, NO_VALUE } from '@/lib/format';
import { openTarget, parseFoodInto, parseShoppingInto, returnFromInto, type FoodInto } from '@/lib/into';
import { prepareFlowTarget, useMealPickInUrl } from '@/lib/logFlow';
import { IngredientPhotoSheet } from '@/features/ai/IngredientPhotoSheet';
import { entryAmountLabel } from '@/features/diary/MealCard';
import { addItemsToTarget, targetGoneText } from '@/features/meals/addToTarget';
import { aiItemOf } from '@/features/meals/MealAddView';
import { useLeaveShoppingList } from '@/features/shopping/useShoppingList';
import { useShoppingPick, type ShoppingPick } from '@/features/shopping/useShoppingPick';
import { DishRow, useFoodPick } from './foodPick';
import { SearchField } from '@/components/SearchField';
import { UsageSubtitle } from '@/components/UsageSubtitle';

type Tab = 'frequent' | 'recent' | 'mine';
const TABS: { id: Tab; label: string }[] = [
  { id: 'frequent', label: 'Häufig' },
  { id: 'recent', label: 'Kürzlich' },
  { id: 'mine', label: 'Eigene' },
];
const DEFAULT_TAB: Tab = 'frequent';
/** The `useSubmitting` key of "Neues Meal", beside the ids of the rows. */
const NEW_MEAL = 'new-meal';

/** Remembers whether the "Meals" section under "Eigene" is open (per device, default open). */
const MEALS_OPEN_KEY = 'ft:addfood:mealsOpen';

export function AddFoodPage() {
  const hasCamera = useHasCamera();
  const search = useSearch({ from: '/authed/add' });
  const navigate = useNavigate({ from: '/add' });
  const db = useDb();
  const today = useToday();
  const { date, meal, dm, mn } = search;
  const into = parseFoodInto(search.into);
  // A shopping list takes only names: no diary meal, no amounts, no saved meals, and no row leads to another page.
  const shoppingListId = parseShoppingInto(search.into)?.listId ?? null;
  const shopping = shoppingListId !== null;
  const pick = useShoppingPick(shoppingListId);
  /** The week plan chooses from this page instead of logging. */
  const planning = useFoodPick();
  useLeaveShoppingList(shoppingListId);
  /** Search params for links to the food page / scanner: keep the target (diary meal or `into`). */
  const linkSearch: FoodLinkSearch = {
    date,
    meal,
    dm,
    ...(mn ? { mn } : {}),
    ...(search.into ? { into: search.into } : {}),
  };
  const tab = TABS.find((t) => t.id === search.tab)?.id ?? DEFAULT_TAB;
  const [query, setQuery] = useState(search.q ?? '');
  const q = useDebounced(query.trim(), 150);
  // The branded products come from the server's own catalog: asked with the same text as the device search.
  const qOnline = q;
  // The typed text lives in the URL too (debounced, replace): opening a result and coming back keeps it.
  // A filter belongs to the text: below two characters it is gone.
  useEffect(() => {
    if ((search.q ?? '') === q) return;
    void navigate({
      search: (s) => ({ ...s, q: q || undefined, ...(q.length < 2 && { scope: undefined }) }),
      replace: true,
      resetScroll: false,
    });
  }, [q, search.q, navigate]);
  // From 2 characters on the text searches everything and no tab is active. A tap on a tab keeps the
  // text and searches only there (`scope`); a tap on that active tab searches everything again
  // (`scope: 'all'`). Typing on "Eigene" filters the own foods and meals right away (no BLS, no online).
  const typing = q.length >= 2;
  const filter: Tab | null = !typing
    ? null
    : search.scope === 'all'
      ? null
      : (search.scope ?? (tab === 'mine' ? 'mine' : null));
  const searching = typing && filter === null;
  const filteringOwn = filter === 'mine';

  const history = useLiveQuery(() => recentAndFrequent(db, today), [db, today]);
  // Marks and the gesture follow the live pins; the order follows the pins as the list was shown (D5):
  // a new snapshot when the tab, the scope or the debounced text changes, or the page opens again.
  const pinIndex = usePinIndex();
  const swipe = useRowSwipe(pinIndex);
  const atShow = usePinSnapshot(pinIndex, `${tab}|${filter ?? ''}|${q}`);
  // A saved meal goes into a meal, an AI review or a diary group as its ingredients; only not into itself.
  const ownMealId = into?.kind === 'meal' || into?.kind === 'log' ? into.mealId : null;
  // Waits for the history (previously logged foods rank first from the first result on) and the pins.
  const local = useLiveQuery(
    async () =>
      searching && history && atShow
        ? {
            ...(await searchLocal(db, q, 40, history.usage, { meals: !shopping, pins: atShow.keys })),
            q,
          }
        : null,
    [db, q, searching, history, atShow, shopping],
  );
  const userPortions = useUserPortions();
  const [result, setResult] = useState<{
    q: string;
    foods: Food[];
    state: 'done' | 'offline' | 'limited' | 'error';
    /** How many rows were on the screen when the answer came: they keep their place. */
    kept: number;
  } | null>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const wantsOnline = searching;
  // Results belong to the query they were fetched for; anything else is still loading.
  const online: {
    q: string;
    foods: Food[];
    state: 'loading' | 'done' | 'offline' | 'limited' | 'error';
    kept: number;
  } | null = !wantsOnline
    ? null
    : result?.q === qOnline
      ? result
      : { q: qOnline, foods: [], state: 'loading', kept: 0 };
  useEffect(() => {
    if (!wantsOnline) return;
    const ctrl = new AbortController();
    searchOnline(qOnline, ctrl.signal).then(
      (r) =>
        setResult({
          q: qOnline,
          foods: r.foods,
          state: r.limited ? 'limited' : 'done',
          kept: rowsOnScreen(listRef.current, qOnline),
        }),
      (e) => {
        if (ctrl.signal.aborted) return;
        setResult({
          q: qOnline,
          foods: [],
          state: e instanceof OfflineError ? 'offline' : e instanceof ApiError ? 'error' : 'offline',
          kept: 0,
        });
      },
    );
    return () => ctrl.abort();
  }, [qOnline, wantsOnline]);

  const custom = useLiveQuery(
    async () => (await db.customFoods.filter((f) => !f.deleted).toArray()).sort(compareByName),
    [db],
  );
  const meals = useLiveQuery(
    async () =>
      shopping
        ? []
        : (
            await currentMeals(db, await db.meals.filter((m) => !m.deleted && m.id !== ownMealId).toArray())
          ).sort(compareByName),
    [db, ownMealId, shopping],
  );

  // "Eigene": the own pinned foods and pinned meals first (`comparePinned`), then the rest by name;
  // nothing else pinned joins (BLS, catalog products).
  const own = useMemo(() => {
    if (!custom || !meals) return null;
    const found = filterOwn(filteringOwn ? q : '', custom, meals);
    const shown = atShow?.keys;
    return {
      meals: pinnedFirst(found.meals, (m) =>
        shown?.has(pinKey({ kind: 'meal', ref: m.id })) ? mealPinUsage(history?.mealUsage, m) : null,
      ),
      custom: pinnedFirst(found.custom, (c) =>
        shown?.has(pinKey({ kind: 'food', ref: c.id })) ? foodPinUsage(history?.usage, c.id, c.name) : null,
      ),
    };
  }, [custom, meals, q, filteringOwn, atShow, history]);

  // The foods of the pins as shown (catalog products the device lacks are fetched after the sync).
  const pinFoodIds = (atShow?.pins ?? [])
    .filter((p) => p.kind === 'food')
    .map((p) => p.ref)
    .join(' ');
  const foodsOfPins = useLiveQuery(
    () => pinnedFoods(db, pinFoodIds ? pinFoodIds.split(' ') : []),
    [db, pinFoodIds],
  );
  // "Häufig": every pinned food and meal first, then the frequent foods; "Kürzlich" purely by recency.
  const frequent = useMemo(
    () =>
      history && atShow && foodsOfPins && meals
        ? frequentRows({
            frequent: history.frequent,
            pins: atShow.pins,
            usage: history.usage,
            mealUsage: history.mealUsage,
            foods: foodsOfPins,
            meals,
          })
        : undefined,
    [history, atShow, foodsOfPins, meals],
  );
  const recent = useMemo(() => (history ? recentRows(history.recent) : undefined), [history]);

  // Online products join the list once they belong to the query the local results are for.
  const onlineFoods = online && online.q === q ? online.foods : null;
  const kept = online && online.q === q ? online.kept : 0;
  const onlineState = online?.q === q ? online.state : null;
  const rows = useMemo(
    () =>
      local
        ? mergeOnline(
            local.rows.filter((r) => r.kind !== 'meal' || r.meal.id !== ownMealId),
            onlineFoods ?? [],
            q,
            history?.usage,
            ownBarcodes(custom ?? []),
            kept,
            atShow?.keys,
          )
        : null,
    [local, onlineFoods, kept, q, history, custom, ownMealId, atShow],
  );
  const filtered = useMemo(
    () =>
      filter === 'recent' && recent
        ? filterTabRows(q, recent)
        : filter === 'frequent' && frequent
          ? filterTabRows(q, frequent)
          : null,
    [filter, recent, frequent, q],
  );

  /** A tap on a tab. The typed text always stays. */
  const pickTab = (t: Tab) => {
    const tabParam = t === DEFAULT_TAB ? undefined : t;
    // Not the debounced text: a tap right after typing already means the search.
    const scope = query.trim().length < 2 ? undefined : t === filter ? ('all' as const) : t;
    void navigate({
      search: (s) => ({ ...s, scope, ...(scope !== 'all' && { tab: tabParam }) }),
      replace: true,
      resetScroll: false,
    });
  };
  /** The diary meal picked in the header: into the URL (replace), so every row links on with it. */
  const pickMeal = useMealPickInUrl();
  const searchEverywhere = () =>
    void navigate({ search: (s) => ({ ...s, scope: 'all' as const }), replace: true, resetScroll: false });

  const { busy, run, active } = useSubmitting();
  const newMeal = () =>
    run(async () => {
      const mealId = await startNewMeal(db);
      await navigate({ to: '/meals/$mealId', params: { mealId } });
    }, NEW_MEAL);
  /** After logging into a new meal this page stays open: the next "+" belongs to the meal that has just begun. */
  async function followNewMeal(target: Awaited<ReturnType<typeof prepareFlowTarget>>) {
    if (dm === 'new')
      await navigate({
        search: (s) => ({ ...s, meal: target.meal, dm: mealIdOf(target), mn: undefined }),
        replace: true,
        resetScroll: false,
      });
  }
  // Photos of further ingredients, for every target alike. "Selbst suchen" of a review row looks for the one food of
  // that row: a photo, which only adds, has no place there.
  const router = useRouter();
  const ai = useAiStatus();
  const [photoOpen, setPhotoOpen] = useState(false);
  const reviewId = into?.kind === 'ai' ? into.localId : null;
  const forRow = useLiveQuery(
    async () => reviewId !== null && !!(await db.aiQueue.get(reviewId))?.draft?.searchRowKey,
    [db, reviewId],
    reviewId !== null,
  );
  const targetGone = () => notify.error(targetGoneText(into));

  /** "+" on a recent food: logs the last amount again, with undo like every diary action. */
  async function quickRelog(r: RecentFood) {
    if (into) {
      if (await addRecentToTarget(db, into, r, date)) notify.success(`„${r.name}“ hinzugefügt`);
      else targetGone();
      return;
    }
    const { id: _id, updatedAt: _u, deleted: _d, ...rest } = r.last;
    const id = uuidv7();
    const target = await prepareFlowTarget(db, { date, meal, dm, name: mn });
    await db.transaction('rw', [db.foodEntries, db.diaryMeals, db.outbox], async () => {
      await saveRecord(db, 'foodEntries', {
        ...rest,
        ...(await applyLogTarget(db, target)),
        id,
        date,
        loggedAt: Date.now(),
        mealId: null,
        aiAnalysisId: null,
        groupId: null,
        groupName: null,
        photoId: null,
        photoIds: null,
      });
    });
    notifyLogged(db, 'foodEntries', [id], `„${r.name}“`);
    await followNewMeal(target);
  }

  /** "+" on a pinned food never logged in the period: logs the row's amount (`rowFoodAmount`). */
  async function quickLogFood(food: Food) {
    // A BLS food with its full nutrients when the server answers in time (the food page does the same).
    const full = (await getFood(db, food.id)) ?? food;
    const item = foodItem(full, rowFoodAmount(full, history?.usage, userPortions.get(full.id)));
    if (into) {
      const ok =
        into.kind === 'ai'
          ? await addFoodToDraft(db, into.localId, full, item.grams ?? 100, itemUnit(item))
          : await addItemsToTarget(db, into, [item], date);
      if (!ok) return targetGone();
      await rememberFood(db, full);
      notify.success(`„${full.name}“ hinzugefügt`);
      return;
    }
    const target = await prepareFlowTarget(db, { date, meal, dm, name: mn });
    const id = await logFoodEntry(
      db,
      { ...item, meal: target.meal, mealId: null, aiAnalysisId: null },
      date,
      target,
    );
    await rememberFood(db, full);
    notifyLogged(db, 'foodEntries', [id], `„${full.name}“`);
    await followNewMeal(target);
  }

  /** "+" on a pinned saved meal: logs it at 1× as one group (or adds its ingredients to the target). */
  async function quickLogMeal(saved: Meal) {
    if (into) {
      const ok =
        into.kind === 'ai'
          ? await addFoodsToDraft(
              db,
              into.localId,
              await Promise.all(saved.items.map((i) => aiItemOf(db, i))),
            )
          : await addItemsToTarget(db, into, saved.items, date);
      if (!ok) return targetGone();
      notify.success(`„${saved.name}“: ${fmtIngredients(saved.items.length)} hinzugefügt`);
      return;
    }
    const target = await prepareFlowTarget(db, { date, meal, dm, name: mn });
    const ids = await logItems(db, saved.items, target, {
      factor: 1,
      mealId: saved.id,
    });
    notifyLogged(db, 'foodEntries', ids, `„${saved.name}“`);
    await followNewMeal(target);
  }

  const tabActions: TabActions = {
    pick,
    search: linkSearch,
    swipe,
    pins: pinIndex,
    usage: history?.usage,
    mealUsage: history?.mealUsage,
    userPortions,
    quick: (row) => ({ busy: active === row.id, disabled: busy }),
    onRecent: (r, key) => void run(() => quickRelog(r), key),
    onFood: (f, key) => void run(() => quickLogFood(f), key),
    onMeal: (m, key) => void run(() => quickLogMeal(m), key),
  };

  return (
    <Page
      title={shopping ? 'Eintrag hinzufügen' : into ? 'Zutat hinzufügen' : 'Suchen'}
      back
      withTabBar={false}
      // The diary meal every row logs into, as on the camera page; adding to a meal, a review or a
      // group (`into`) or to a shopping list involves no diary meal.
      actions={
        !into &&
        !shopping &&
        !planning && <HeaderMealPicker date={date} meal={meal} dm={dm} name={mn} onChange={pickMeal} />
      }
      headerExtra={
        <div className="grid gap-3">
          <SearchField
            label="Lebensmittel suchen"
            placeholder={
              tab === 'mine'
                ? shopping
                  ? 'Eigene Lebensmittel suchen…'
                  : 'Eigene Lebensmittel und Meals suchen…'
                : 'Lebensmittel suchen, z. B. Haferflocken…'
            }
            value={query}
            onChange={setQuery}
          />
          <SearchScopeTabs
            tabs={TABS}
            value={filter ?? (typing ? '' : tab)}
            filter={filter}
            onPick={pickTab}
            controls="food-search-results"
          />
        </div>
      }
    >
      {/* The other ways to add to the target, beside the search (as under the camera of `/photo`): side by side
          where both words fit, one below the other on a narrower phone; one alone takes the whole line. */}
      {into && (
        <div className="mb-4 grid grid-cols-[repeat(auto-fit,minmax(10.4rem,1fr))] gap-2" data-add-ways="">
          <Button variant="outline" size="lg" asChild>
            <Link to="/scan" search={linkSearch}>
              <IconBarcode aria-hidden /> {hasCamera ? 'Barcode scannen' : 'Barcode eingeben'}
            </Link>
          </Button>
          {ai !== 'off' && !forRow && (
            <>
              <FileDrop multiple disabled={ai !== 'on'} opens={() => setPhotoOpen(true)} />
              <Button
                variant="outline"
                size="lg"
                disabled={ai !== 'on'}
                aria-label={
                  ai === 'offline'
                    ? `${hasCamera ? 'Foto aufnehmen' : 'Aus Mediathek'} (nur online)`
                    : undefined
                }
                onClick={() => {
                  warmUpCamera();
                  setPhotoOpen(true);
                }}
              >
                {hasCamera ? <IconCamera aria-hidden /> : <IconLibrary aria-hidden />}
                {hasCamera ? 'Foto aufnehmen' : 'Aus Mediathek'}
              </Button>
            </>
          )}
        </div>
      )}
      {into && photoOpen && (
        <IngredientPhotoSheet
          into={into}
          date={date}
          onAdded={() => returnFromInto(router.history, () => openTarget(navigate, into, date, meal, dm))}
          onClose={() => setPhotoOpen(false)}
        />
      )}
      <div
        id="food-search-results"
        data-flush-host=""
        // The text the rows below were found for: they lag behind the field.
        data-query={searching ? local?.q : q}
        role="tabpanel"
        aria-label="Ergebnisse"
      >
        {planning?.top?.(query)}
        {searching && (
          <>
            {local?.suggestion && (
              <p className="mb-2 text-sm text-muted-foreground">
                Meintest du{' '}
                <TextLink inline onClick={() => setQuery(local.suggestion!)}>
                  „{local.suggestion}“
                </TextLink>
                ?
              </p>
            )}
            {rows && rows.length > 0 && (
              <ItemList onPage listRef={listRef} data-q={q} data-online={onlineState ?? 'none'}>
                {rows.map((r) => (
                  <SearchResultRow
                    key={r.id}
                    row={r}
                    usage={history?.usage}
                    mealUsage={history?.mealUsage}
                    userPortions={userPortions}
                    search={linkSearch}
                    swipe={swipe}
                    pick={pick}
                  />
                ))}
              </ItemList>
            )}
            {rows && rows.length === 0 && onlineState !== 'loading' && (
              <EmptyState compact title={`Nichts gefunden für „${q}“`}>
                {!shopping && (
                  <TextLink asChild>
                    <Link to="/custom-food/$id" params={{ id: 'new' }} search={{ name: q, ...linkSearch }}>
                      Eigenes Lebensmittel anlegen
                    </Link>
                  </TextLink>
                )}
              </EmptyState>
            )}
            <OnlineStatus state={onlineState} />
          </>
        )}

        {!typing && tab === 'recent' && <TabList rows={recent} actions={tabActions} />}
        {!typing && tab === 'frequent' && (
          <TabList rows={frequent} actions={tabActions} showCount empty="Noch nichts mehrfach eingetragen" />
        )}

        {filtered &&
          (filtered.length > 0 ? (
            <TabList rows={filtered} actions={tabActions} showCount={filter === 'frequent'} />
          ) : (
            <EmptyState compact title={`Nichts in „${TABS.find((t) => t.id === filter)?.label}“ für „${q}“`}>
              <TextLink onClick={searchEverywhere}>Überall suchen</TextLink>
            </EmptyState>
          ))}

        {own && filteringOwn && (
          <>
            {own.meals.length > 0 && (
              <>
                <ListHeading>Meals ({own.meals.length})</ListHeading>
                <div className="mb-4">
                  <MealList meals={own.meals} usage={history?.mealUsage} search={linkSearch} swipe={swipe} />
                </div>
              </>
            )}
            {own.custom.length > 0 && (
              <>
                <ListHeading>Eigene Lebensmittel</ListHeading>
                <ItemList onPage label="Eigene Lebensmittel">
                  {own.custom.map((c) => (
                    <FoodRow
                      key={c.id}
                      food={customToFood(c)}
                      search={linkSearch}
                      usage={history?.usage}
                      userPortions={userPortions.get(c.id)}
                      swipe={swipe}
                      pick={pick}
                    />
                  ))}
                </ItemList>
              </>
            )}
            {own.meals.length === 0 && own.custom.length === 0 && (
              <EmptyState compact title="Nichts Eigenes gefunden">
                {!shopping && (
                  <TextLink asChild>
                    <Link to="/custom-food/$id" params={{ id: 'new' }} search={{ name: q, ...linkSearch }}>
                      Eigenes Lebensmittel anlegen
                    </Link>
                  </TextLink>
                )}
              </EmptyState>
            )}
          </>
        )}

        {!typing && tab === 'mine' && (
          <>
            {!shopping && (
              <>
                <SavedSection
                  title="Meals"
                  count={meals?.length}
                  storageKey={MEALS_OPEN_KEY}
                  add={
                    !into && (
                      <DashedAddButton
                        busy={active === NEW_MEAL}
                        disabled={busy}
                        onClick={() => void newMeal()}
                      >
                        Neues Meal
                      </DashedAddButton>
                    )
                  }
                >
                  <MealList meals={own?.meals} usage={history?.mealUsage} search={linkSearch} swipe={swipe} />
                </SavedSection>
                <ListHeading>Eigene Lebensmittel</ListHeading>
                <DashedAddButton asChild className="mb-2">
                  <Link to="/custom-food/$id" params={{ id: 'new' }} search={linkSearch}>
                    Eigenes Lebensmittel anlegen
                  </Link>
                </DashedAddButton>
              </>
            )}
            {own && (
              <ItemList onPage label="Eigene Lebensmittel" empty="Noch keine eigenen Lebensmittel">
                {own.custom.map((c) => (
                  <FoodRow
                    key={c.id}
                    food={customToFood(c)}
                    search={linkSearch}
                    usage={history?.usage}
                    userPortions={userPortions.get(c.id)}
                    swipe={swipe}
                    pick={pick}
                  />
                ))}
              </ItemList>
            )}
          </>
        )}
      </div>
    </Page>
  );
}

type FoodLinkSearch = { date: string; meal: number; dm?: string; mn?: string; into?: string };

/** The row makers of `useRowSwipe` (one per page). */
type Swipe = ReturnType<typeof useRowSwipe>;

/**
 * How many result rows of the query `q` have their upper edge on the screen (above the keyboard):
 * the rows the person may be about to tap when the online products arrive.
 */
function rowsOnScreen(list: HTMLUListElement | null, q: string): number {
  if (!list || list.dataset.q !== q) return 0;
  const vv = window.visualViewport;
  const bottom = vv ? vv.offsetTop + vv.height : window.innerHeight;
  let n = 0;
  for (const row of list.children) if (row.getBoundingClientRect().top < bottom) n++;
  return n;
}

/** The portion an item counts in, for a row of the AI review; null for grams. */
const itemUnit = (i: MealItem): Portion | null =>
  i.portionLabel && i.portionGrams && !isBaseUnit({ label: i.portionLabel })
    ? { label: i.portionLabel, grams: i.portionGrams }
    : null;

/**
 * "+" on a recent food in `into` mode: same amount as last time, into the meal / analysis / diary
 * group (`date` is the group's day). Returns false when the target is gone.
 */
async function addRecentToTarget(db: UserDb, into: FoodInto, r: RecentFood, date: string): Promise<boolean> {
  const item = mealItem(r.last);
  if (into.kind !== 'ai') return addItemsToTarget(db, into, [item], date);
  const food = await getFood(db, r.foodId);
  if (food) await addFoodToDraft(db, into.localId, food, item.grams ?? 100, itemUnit(item));
  return true;
}

/** Below the results: what the online search for branded products (Open Food Facts) is doing. */
function OnlineStatus({ state }: { state: 'loading' | 'done' | 'offline' | 'limited' | 'error' | null }) {
  // While the answer is on its way nothing is said: it arrives while the person types.
  if (state === 'loading' || state === null) return null;
  const text =
    state === 'offline'
      ? 'Offline: nur lokale Ergebnisse. Markenprodukte und Barcode-Scan wieder, sobald du verbunden bist'
      : state === 'limited'
        ? 'Open Food Facts ist ausgelastet, zeige zwischengespeicherte Produkte'
        : state === 'error'
          ? 'Open Food Facts antwortet gerade nicht'
          : 'Markenprodukte: Open Food Facts';
  return (
    <Footnote
      role="status"
      className="mt-3"
      icon={state === 'offline' ? <IconOffline aria-hidden /> : <IconOnline aria-hidden />}
    >
      {text}
    </Footnote>
  );
}

function mealRowKcal(m: Meal): number {
  return m.items.reduce((s, i) => s + get(i.nutrients, N.kcal), 0);
}

/** The "+" of a tab row while one of them runs: the pressed one shows the spinner, the others wait. */
interface QuickState {
  busy: boolean;
  disabled: boolean;
}

/** The "+" of a tab row: logs it again at once (with undo), or adds it to the target. */
function QuickAddButton({ label, onClick, ...state }: { label: string; onClick: () => void } & QuickState) {
  return (
    <Button
      variant="ghost"
      size="icon-lg"
      className="text-primary"
      onClick={onClick}
      aria-label={label}
      {...state}
    >
      <IconAdd aria-hidden />
    </Button>
  );
}

/**
 * A saved meal as a row of the food search: its photo or the placeholder at the start says it is a meal (no
 * badge for that); the picture is named "Meal" for screen readers, like the mark of a saved training. `swipe`
 * copies it at 1× and pins it (`useRowSwipe().meal`); `quick` is the "+" of the tab "Häufig"; `count` how
 * often it was logged (`UsageSubtitle`, as every row of both searches).
 */
export function MealRow({
  meal: m,
  count = 0,
  search,
  swipe,
  quick,
}: {
  meal: Meal;
  count?: number;
  search: FoodLinkSearch;
  swipe?: RowSwipe;
  quick?: QuickState & { onClick: () => void };
}) {
  return (
    <DishRow
      dish={{ meal: m }}
      to={{ to: '/meals/$mealId', params: { mealId: m.id }, search }}
      leading={<SavedPicture kind="meal" photoId={m.photoId} alt="Meal" />}
      title={m.name}
      subtitle={<UsageSubtitle count={count} parts={[m.items.map((i) => i.name).join(', ')]} />}
      value={{ value: fmt0(mealRowKcal(m)), unit: 'kcal' }}
      trailing={quick && <QuickAddButton label={`${m.name} eintragen`} {...quick} />}
      onPage
      {...swipe}
    />
  );
}

function SearchResultRow({
  row,
  usage,
  mealUsage,
  userPortions,
  search,
  swipe,
  pick,
}: {
  row: SearchRow;
  usage: FoodUsage | undefined;
  mealUsage: MealUsage | undefined;
  userPortions: Map<string, Portion[]>;
  search: FoodLinkSearch;
  swipe: Swipe;
  pick: ShoppingPick | null;
}) {
  if (row.kind === 'meal')
    return (
      <MealRow
        meal={row.meal}
        count={mealUsage?.get(row.meal.id)?.count}
        search={search}
        swipe={swipe.meal(row.meal)}
      />
    );
  return (
    <FoodRow
      food={row.food}
      search={search}
      usage={usage}
      userPortions={userPortions.get(row.food.id)}
      swipe={swipe}
      pick={pick}
    />
  );
}

/** A food as a name for a shopping list (`useShoppingPick`): a tap puts it there, the check says it is, a tap takes it back. */
function PickRow({
  id,
  name,
  origin,
  pick,
}: {
  id: string;
  name: string;
  origin?: string | null;
  pick: ShoppingPick;
}) {
  const on = pick.on.has(id);
  return (
    <ItemRow
      onPage
      title={name}
      subtitle={origin}
      onOpen={() => pick.toggle(id, name)}
      openLabel={on ? `${name}, auf der Liste` : name}
      openIcon={on && <IconCheck className="size-5 text-primary" aria-hidden />}
    />
  );
}

/** A food of the search (or a pinned one in "Häufig", then with its "+"): copies and pins by swiping. */
function FoodRow({
  food,
  search,
  usage,
  userPortions,
  swipe,
  quick,
  pick,
}: {
  food: Food;
  search: FoodLinkSearch;
  usage?: FoodUsage;
  userPortions?: Portion[];
  swipe: Swipe;
  quick?: QuickState & { onClick: () => void };
  pick: ShoppingPick | null;
}) {
  const unit = food.unit === 'ml' ? 'ml' : 'g';
  const count = usage?.get(food.id)?.count ?? 0;
  const amount = rowAmount(food, usage, userPortions);
  const origin = food.brand ?? (food.source === 'bls' ? 'BLS' : food.source === 'custom' ? 'Eigenes' : null);
  if (pick) return <PickRow id={food.id} name={food.name} origin={origin} pick={pick} />;
  const rowed = rowFoodAmount(food, usage, userPortions);
  return (
    <DishRow
      dish={{ food, amount: rowed }}
      to={{ to: '/food/$foodId', params: { foodId: food.id }, search }}
      title={food.name}
      subtitle={<UsageSubtitle count={count} parts={[origin, amount?.label]} />}
      value={{
        value: fmt0(amount ? amount.kcal : get(food.nutrients, N.kcal)),
        unit: 'kcal',
        // "/100 g" small under the figure: one line "219 kcal/100 g" took the name's room.
        sub: amount ? undefined : `/100\u00a0${unit}`,
      }}
      trailing={quick && <QuickAddButton label={`${food.name} eintragen`} {...quick} />}
      onPage
      {...swipe.food(food, rowed)}
    />
  );
}

function MealList({
  meals,
  usage,
  search,
  swipe,
}: {
  meals: Meal[] | undefined;
  usage: MealUsage | undefined;
  search: FoodLinkSearch;
  swipe: Swipe;
}) {
  if (!meals) return null;
  return (
    <ItemList onPage label="Meals" empty="Noch keine Meals">
      {meals.map((m) => (
        <MealRow key={m.id} meal={m} count={usage?.get(m.id)?.count} search={search} swipe={swipe.meal(m)} />
      ))}
    </ItemList>
  );
}

/** What the rows of "Häufig" and "Kürzlich" need from the page. */
interface TabActions {
  /** A shopping list takes the rows' names: nothing else on them works. */
  pick: ShoppingPick | null;
  search: FoodLinkSearch;
  swipe: Swipe;
  pins: PinIndex | undefined;
  usage: FoodUsage | undefined;
  mealUsage: MealUsage | undefined;
  userPortions: Map<string, Portion[]>;
  /** The state of a row's "+"; the handlers take the row's id as the key of the running one. */
  quick: (row: FoodTabRow) => QuickState;
  onRecent: (r: RecentFood, key: string) => void;
  onFood: (food: Food, key: string) => void;
  onMeal: (meal: Meal, key: string) => void;
}

/**
 * The rows of "Häufig" and "Kürzlich" (`frequentRows`, `recentRows`): each with its "+", the swipe and the
 * pin mark. A pinned catalog product not on this device yet shows its pin's name and, while it is being
 * fetched, the `Spinner` in the value's place (else `NO_VALUE`).
 */
function TabList({
  rows,
  actions,
  showCount,
  empty = 'Noch keine Einträge',
}: {
  rows: FoodTabRow[] | undefined;
  actions: TabActions;
  showCount?: boolean;
  empty?: string;
}) {
  const fetching = useSyncExternalStore(pinFetches.subscribe, pinFetches.snapshot);
  if (!rows) return null;
  if (rows.length === 0) return <EmptyState compact title={empty} />;
  const { search, swipe, pick } = actions;
  return (
    <ItemList onPage>
      {rows.map((row) => {
        if (row.kind === 'meal')
          return (
            <MealRow
              key={row.id}
              meal={row.meal}
              count={actions.mealUsage?.get(row.meal.id)?.count}
              search={search}
              swipe={swipe.meal(row.meal)}
              quick={{ ...actions.quick(row), onClick: () => actions.onMeal(row.meal, row.id) }}
            />
          );
        if (row.kind === 'food')
          return (
            <FoodRow
              key={row.id}
              food={row.food}
              search={search}
              usage={actions.usage}
              userPortions={actions.userPortions.get(row.food.id)}
              swipe={swipe}
              quick={{ ...actions.quick(row), onClick: () => actions.onFood(row.food, row.id) }}
              pick={pick}
            />
          );
        if (pick) {
          const [id, name, brand] =
            row.kind === 'missing'
              ? [row.foodId, row.name, null]
              : [row.recent.foodId, row.recent.name, row.recent.brand];
          return <PickRow key={row.id} id={id} name={name} origin={brand} pick={pick} />;
        }
        if (row.kind === 'missing')
          return (
            <DishRow
              key={row.id}
              to={{ to: '/food/$foodId', params: { foodId: row.foodId }, search }}
              title={row.name}
              pinned={actions.pins?.isPinned({ kind: 'food', ref: row.foodId }) ?? false}
              value={{ value: fetching.has(row.foodId) ? <Spinner size={5} /> : NO_VALUE }}
              onPage
            />
          );
        const r = row.recent;
        return (
          <DishRow
            key={row.id}
            dish={{ entry: r.last }}
            to={{ to: '/food/$foodId', params: { foodId: r.foodId }, search }}
            title={r.name}
            subtitle={
              <UsageSubtitle count={showCount ? r.count : 0} parts={[r.brand, entryAmountLabel(r.last)]} />
            }
            value={{ value: fmt0(get(r.last.nutrients, N.kcal)), unit: 'kcal' }}
            trailing={
              <QuickAddButton
                label={`${r.name} mit gleicher Menge eintragen`}
                onClick={() => actions.onRecent(r, row.id)}
                {...actions.quick(row)}
              />
            }
            onPage
            {...swipe.recent(r)}
          />
        );
      })}
    </ItemList>
  );
}
