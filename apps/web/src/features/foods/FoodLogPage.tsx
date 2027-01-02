import {
  computeItem,
  currentPortion,
  defaultPortion,
  type Food,
  type FoodEntry,
  type Portion,
  portionsFor,
  samePortion,
} from '@ft/shared';
import { useNavigate, useParams, useRouter, useRouterState, useSearch } from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useState } from 'react';
import { notify } from '@/lib/notify';
import { notifyChanged } from '@/lib/notifyChanged';
import { notifyLogged } from '@/lib/notifyLogged';
import { useDb } from '@/app/session';
import { AmountEditor, type Amount } from '@/components/AmountEditor';
import { ConflictBanner } from '@/components/ConflictBanner';
import { DiscardDialog } from '@/components/DiscardDialog';
import { Footnote } from '@/components/Footnote';
import { RecordTitle } from '@/components/RecordTitle';
import { NotFoundPage } from '@/components/NotFoundPage';
import { NutrientBreakdown } from '@/components/NutrientBreakdown';
import { HeadMenu } from '@/components/HeadMenu';
import { HeaderMealPicker } from '@/components/HeaderMealPicker';
import { Page, Section, SectionBody } from '@/components/Page';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PageSkeleton } from '@/components/PageSkeleton';
import { useDelayed } from '@/hooks/useDelayed';
import { addFoodToDraft } from '@/db/aiDraft';
import { mealIdOf, type MealPick } from '@/db/diaryMeals';
import { undoneHere } from '@/db/change';
import { logFoodEntry, updateFoodEntry } from '@/db/entries';
import { entryPin, foodPin } from '@/db/pins';
import { deleteUserPortion, saveUserPortion } from '@/db/portions';
import { deleteRecord, restoreRecord } from '@/db/write';
import { findFood, rememberFood, userPortions, type FoodMiss } from '@/foods/foodService';
import { useDayTargets, useToday } from '@/hooks/data';
import { usePinAction, usePinIndex } from '@/hooks/usePins';
import { useEntryForm } from '@/hooks/useEntryForm';
import type { LeaveTarget } from '@/hooks/useLeaveGuard';
import { useStoredEntry } from '@/hooks/useStoredEntry';
import { useSubmitting } from '@/hooks/useSubmitting';
import { basePortion, editorPortions, isBasePortion, normalizeAmount } from '@/lib/amounts';
import { addItemsToTarget, targetGoneText } from '@/features/meals/addToTarget';
import { formatInto, openTarget, parseFoodInto, returnFromInto, type FoodInto } from '@/lib/into';
import { prepareFlowTarget, useMealPickInUrl, useReturnToDiary } from '@/lib/logFlow';
import { dropFoodLogDraft, peekFoodLogDraft, stashFoodLogDraft, type EntryAmount } from './foodLogDraft';
import { renamedForWeight } from './customFoodForm';
import { PortionDialog } from './PortionDialog';

/** Handles both `/food/$foodId` (new entry) and `/entry/$entryId` (edit). */
export function FoodLogPage() {
  const params = useParams({ strict: false }) as { foodId?: string; entryId?: string };
  const search = useSearch({ strict: false }) as {
    date?: string;
    meal?: number;
    dm?: string;
    mn?: string;
    into?: string;
    look?: true;
  };
  const db = useDb();
  // A deleted entry counts as not found: never edit (and so revive) it, e.g. back from the diary.
  const entry = useLiveQuery(async () => {
    if (!params.entryId) return null;
    const e = await db.foodEntries.get(params.entryId);
    return e && !e.deleted ? e : null;
  }, [db, params.entryId]);
  const foodId = params.foodId ?? entry?.foodId ?? null;
  const [loaded, setLoaded] = useState<{ id: string; food: Food | null; miss: FoodMiss | null } | null>(null);
  const waitingForEntry = !!params.entryId && entry === undefined;
  const found: Food | null | undefined = waitingForEntry
    ? undefined
    : !foodId
      ? null
      : loaded?.id === foodId
        ? loaded.food
        : undefined;
  // What the open entry's form shows stays while another food of it loads (a pin gives an AI estimate its
  // own food): the form must not be mounted anew, it holds what was not taken over yet.
  const [shown, setShown] = useState<{ entryId: string; food: Food | null } | null>(null);
  if (entry && found !== undefined && (shown?.entryId !== entry.id || shown.food !== found))
    setShown({ entryId: entry.id, food: found });
  const food = found === undefined && entry && shown?.entryId === entry.id ? shown.food : found;

  const slow = useDelayed(!waitingForEntry && food === undefined);
  useEffect(() => {
    if (waitingForEntry || !foodId) return;
    let cancelled = false;
    void findFood(db, foodId).then((r) => !cancelled && setLoaded({ id: foodId, ...r }));
    return () => {
      cancelled = true;
    };
  }, [db, foodId, waitingForEntry]);

  // The entry comes from the device (nothing while it reads); the food may need the server
  // (Open Food Facts): a skeleton only when that takes longer than 300 ms.
  if (waitingForEntry) return null;
  if (food === undefined) return slow ? <PageSkeleton title="Lebensmittel" /> : null;
  if (params.entryId && entry === null) return <NotFoundPage title="Eintrag" what="Eintrag nicht gefunden" />;
  // Edit of an entry whose food is gone (deleted custom food, AI estimate): fall back to its stored
  // values. `id: ''` marks this stub: no own portions, no editor link, the entry keeps its `foodId`.
  const effective: Food | null =
    food ??
    (entry?.per100
      ? {
          id: entry.foodId ?? '',
          source: entry.source === 'off' ? 'off' : entry.source === 'bls' ? 'bls' : 'custom',
          sourceId: null,
          name: entry.name,
          nameEn: null,
          brand: entry.brand,
          group: null,
          unit: 'g',
          nutrients: entry.per100,
          portions:
            entry.portionLabel && entry.portionGrams
              ? [{ label: entry.portionLabel, grams: entry.portionGrams }]
              : [],
        }
      : null);
  if (!effective) {
    // The server's 404 is "nicht gefunden" also while the sync is offline; an own food the device
    // lacks follows the sync state (it may not have arrived yet).
    const miss = loaded?.id === foodId ? loaded.miss : null;
    return (
      <NotFoundPage
        title="Lebensmittel"
        what="Lebensmittel nicht gefunden"
        offline={miss === 'offline' ? true : miss === 'not_on_device' ? undefined : false}
      />
    );
  }
  return (
    <FoodLogForm
      key={entry?.id ?? effective.id}
      food={effective}
      entry={entry ?? null}
      defaultDate={search.date}
      defaultMeal={search.meal}
      defaultDm={search.dm}
      defaultName={search.mn}
      into={entry ? null : parseFoodInto(search.into)}
      look={!entry && !!search.look}
    />
  );
}

interface FormProps {
  food: Food;
  entry: FoodEntry | null;
  defaultDate?: string;
  defaultMeal?: number;
  defaultDm?: string;
  /** With `defaultDm` "new": the name picked for the new meal (`mn`). */
  defaultName?: string;
  /** Add to a saved meal / AI analysis instead of the diary. */
  into: FoodInto | null;
  /** Only to look at the food and an amount of it: nothing is logged. */
  look: boolean;
}

interface Initial {
  portion: Portion;
  quantity: number | null;
}

/** "Bearbeiten" of the entry's own food: the form is stashed (`foodLogDraft`) and comes back. */
const toFoodEditor = (next: LeaveTarget) => next.pathname.startsWith('/custom-food/');

/** Loads the data the form needs for its initial values, then mounts the editor. */
function FoodLogForm(props: FormProps) {
  const { food, entry } = props;
  const db = useDb();
  // Back from the custom food editor (pencil): the unsaved form state of this history entry.
  const location = useRouterState({ select: (s) => s.location });
  const [draft] = useState(() => peekFoodLogDraft(location.pathname, location.state.__TSR_key));
  useEffect(() => dropFoodLogDraft(location.pathname), [location.pathname]);
  const custom = useLiveQuery(() => userPortions(db, food.id), [db, food.id]);
  const stored = !!entry;
  const lastUsed = useLiveQuery(
    async () =>
      stored
        ? null
        : ((
            await db.foodEntries
              .where('foodId')
              .equals(food.id)
              .filter((e) => !e.deleted)
              .reverse()
              .sortBy('loggedAt')
          )[0] ?? null),
    [db, food.id, stored],
  );
  // Read from the device: nothing while it reads.
  if (custom === undefined || lastUsed === undefined) return null;
  const portions = portionsFor(food, custom);
  // Where the form starts without a stash: the entry's portion, else the last one used for this food, else
  // the food's own serving / 100 g. An entry keeps the weight its portion had; a new one starts with the
  // portion as it is now (its weight may have been changed since, also just now in the food's editor).
  const start: Initial =
    entry?.portionLabel && entry.portionGrams
      ? { portion: { label: entry.portionLabel, grams: entry.portionGrams }, quantity: entry.quantity }
      : lastUsed?.portionLabel && lastUsed.portionGrams
        ? {
            portion: currentPortion(portions, {
              label: lastUsed.portionLabel,
              grams: lastUsed.portionGrams,
            }),
            quantity: lastUsed.quantity,
          }
        : {
            // Own portion, the product's serving or the piece it is counted in; else 100 g.
            portion: defaultPortion(portions) ?? { label: '100 g', grams: 100 },
            quantity: 1,
          };
  // "1,5 × 100 g" is shown as 150 g: the editor counts grams with a 1 g raster instead.
  const from = normalizeAmount(start, food.unit);
  const stashed = draft && {
    portion: entry ? draft.portion : currentPortion(portions, draft.portion),
    quantity: draft.quantity,
  };
  return (
    <FoodLogEditor
      {...props}
      customPortions={custom}
      start={from}
      initial={stashed ? normalizeAmount(stashed, food.unit) : from}
      initialMove={(entry && draft?.move) || null}
      initialBase={(entry && draft?.base) || undefined}
    />
  );
}

function FoodLogEditor({
  food,
  entry,
  defaultDate,
  defaultMeal,
  defaultDm,
  defaultName,
  into,
  look,
  customPortions,
  start,
  initial,
  initialMove,
  initialBase,
}: FormProps & {
  customPortions: (Portion & { id: string })[];
  /** The amount a new entry begins with; of a stored one as it is now. */
  start: Initial;
  /** The amount the form opens with: the stashed one, else `start`. */
  initial: Initial;
  initialMove: MealPick | null;
  /** The stored state the stashed form was begun on. */
  initialBase: EntryAmount | undefined;
}) {
  const db = useDb();
  const todayNow = useToday();
  const navigate = useNavigate();
  const router = useRouter();
  const returnToDiary = useReturnToDiary();
  const portions = useMemo(() => portionsFor(food, customPortions), [food, customPortions]);
  const date = entry?.date ?? defaultDate ?? todayNow;
  const targets = useDayTargets(date);
  // A new entry goes into the diary meal of the URL (chosen before on `/photo`, `/add`, `/scan`, or here in
  // the head: the pick goes into the URL). An edited entry stays in its meal unless the head's picker
  // chose another one: "Änderungen übernehmen" then moves it there (as a drag in the diary would).
  const meal = defaultMeal ?? 0;
  const dm = defaultDm;
  const mn = dm === 'new' ? defaultName : undefined;
  const pickMeal = useMealPickInUrl();
  const entryMeal: MealPick | null = entry ? { meal: entry.meal, dm: mealIdOf(entry) } : null;
  const [move, setMove] = useState(initialMove);
  const pickMove = (pick: MealPick) =>
    setMove(entryMeal && pick.dm === entryMeal.dm && pick.meal === entryMeal.meal ? null : pick);
  const [amount, setAmount] = useState<Amount>({ portion: initial.portion, quantity: initial.quantity });
  const [first] = useState(start);
  const [portionDialog, setPortionDialog] = useState(false);
  // The chosen portion when it is one the person added here: the menu changes or deletes it.
  const chosenOwn = customPortions.find((p) => samePortion(p, amount.portion));

  const { portion: effectivePortion, quantity } = amount;
  const q = quantity ?? 0;
  // A logged entry keeps the values it was logged with, whatever its food says by now.
  const per100 = entry?.per100 ?? food.nutrients;
  const { grams, nutrients } = computeItem({
    per100,
    portionLabel: effectivePortion.label,
    portionGrams: effectivePortion.grams,
    quantity: q,
  });
  const valid = q > 0;
  const unit = food.unit;

  async function addToTarget(target: FoodInto) {
    const item = {
      foodId: food.id,
      source: food.source,
      name: food.name,
      brand: food.brand,
      grams,
      portionLabel: effectivePortion.label,
      portionGrams: effectivePortion.grams,
      quantity: q,
      per100,
      nutrients,
    };
    const ok =
      target.kind === 'ai'
        ? await addFoodToDraft(
            db,
            target.localId,
            food,
            grams,
            isBasePortion(effectivePortion) ? null : effectivePortion,
          )
        : await addItemsToTarget(db, target, [item], date);
    if (!ok) return void notify.error(targetGoneText(target));
    if (food.id) await rememberFood(db, food);
    notify.success(`„${food.name}“ hinzugefügt`);
    returnFromInto(router.history, () => openTarget(navigate, target, date, meal, dm));
  }

  // The header pin pins the food; an entry without one (an AI estimate) saves an own food first.
  const headPin = usePinAction(usePinIndex())(
    entry ? entryPin(entry) : food.id ? foodPin(food) : null,
    food.id ? food : undefined,
  );

  /** The form as the fields of a diary entry. */
  const entryFields = () => ({
    foodId: food.id || null,
    source: (entry?.source === 'ai' ? 'ai' : food.source) as FoodEntry['source'],
    name: food.name,
    brand: food.brand,
    grams,
    portionLabel: effectivePortion.label,
    portionGrams: effectivePortion.grams,
    quantity: q,
    per100,
    nutrients,
  });

  const { busy: saving, run, active } = useSubmitting();
  async function saveEntry() {
    if (!entry) return;
    const change = await updateFoodEntry(db, entry, entryFields(), move && { date: entry.date, ...move });
    notifyChanged(db, `„${food.name}“`, change);
    if (food.id) await rememberFood(db, food);
  }
  // What the form of a logged entry changed; a new one is left without a question.
  const {
    dirty: changed,
    conflict,
    base,
  } = useStoredEntry<EntryAmount>({
    stored: entry
      ? { portion: start.portion, quantity: start.quantity, dm: entryMeal?.dm }
      : { portion: first.portion, quantity: first.quantity },
    changed: (than) =>
      (move !== null && move.dm !== than.dm) ||
      quantity !== than.quantity ||
      !samePortion(effectivePortion, than.portion),
    adopt: (next) => {
      setAmount({ portion: next.portion, quantity: next.quantity });
      setMove(null);
    },
    undone: !!entry && undoneHere(db, 'foodEntries', entry),
    base: initialBase,
  });
  const dirty = !!entry && changed;
  const { leave, discard } = useEntryForm({
    dirty,
    date,
    save: saveEntry,
    keeps: toFoodEditor,
  });
  async function save() {
    if (!valid) return;
    if (into) return addToTarget(into);
    if (entry) {
      await saveEntry();
      return leave();
    }
    const target = await prepareFlowTarget(db, { date, meal, dm, name: mn });
    const base = { ...entryFields(), meal: target.meal, mealId: null, aiAnalysisId: null };
    const id = await logFoodEntry(db, base, date, target);
    notifyLogged(db, 'foodEntries', [id], `„${food.name}“`);
    if (food.id) await rememberFood(db, food);
    // "Back" from the diary must not reopen the search or the filled food page (an invitation to log twice).
    await returnToDiary({ date, focus: { rows: [id], mealId: mealIdOf(target) } });
  }

  async function remove() {
    if (!entry) return;
    await deleteRecord(db, 'foodEntries', entry.id);
    notify.undo(`„${entry.name}“ gelöscht`, () => void restoreRecord(db, 'foodEntries', entry.id));
    leave();
  }

  return (
    <Page
      // The kind of page, as its footer words it; the name stands in the content (`RecordTitle`).
      title={look ? 'Lebensmittel' : entry ? 'Eintrag bearbeiten' : into ? 'Hinzufügen' : 'Eintragen'}
      docTitle={food.name}
      back={!look}
      withTabBar={false}
      footer={
        !look && (
          <Button
            size="lg"
            disabled={!valid || saving || (!!entry && !dirty)}
            busy={active === 'save'}
            onClick={() => void run(save, 'save')}
          >
            {entry ? 'Änderungen übernehmen' : into ? 'Hinzufügen' : 'Eintragen'}
          </Button>
        )
      }
      actions={
        <>
          {/* The diary meal this logs into, or the entry's meal (a pick moves it on "Änderungen
              übernehmen"); adding to a meal, a review or a group involves none (H7), and a part of a
              group has none either: a group moves only as a whole, by dragging its row. */}
          {!look && !into && !entry?.groupId && (
            <HeaderMealPicker
              date={date}
              meal={entry ? (move ?? entryMeal!).meal : meal}
              dm={entry ? (move ?? entryMeal!).dm : dm}
              name={entry ? move?.name : mn}
              disabled={saving}
              onChange={entry ? pickMove : pickMeal}
            />
          )}
          <HeadMenu
            label={`Aktionen für ${food.name}`}
            size="page"
            items={[
              // A database product with wrong values: an own copy takes its place (scan and search prefer it).
              food.source === 'off' &&
                !!food.id &&
                !entry && {
                  kind: 'edit',
                  label: 'Werte korrigieren',
                  link: {
                    to: '/custom-food/$id',
                    params: { id: 'new' },
                    // Looked at, the new own food is only saved, not logged.
                    search: look
                      ? { copy: food.id }
                      : { copy: food.id, date, meal, dm, mn, ...(into ? { into: formatInto(into) } : {}) },
                  },
                },
              // Edits the food, not the entry; the unsaved form state survives the way there and back.
              food.source === 'custom' &&
                !!food.id && {
                  kind: 'edit',
                  label: 'Bearbeiten',
                  link: { to: '/custom-food/$id', params: { id: food.id }, search: { from: 'food' } },
                  onSelect: () => {
                    const { pathname, state } = router.state.location;
                    stashFoodLogDraft(pathname, state.__TSR_key, {
                      portion: effectivePortion,
                      quantity,
                      move,
                      ...(entry && { base }),
                    });
                  },
                },
              chosenOwn && {
                kind: 'edit',
                label: `„${chosenOwn.label}“ bearbeiten`,
                dialog: (state) => (
                  <PortionDialog
                    {...state}
                    unit={unit}
                    portion={chosenOwn}
                    confirm="Portion speichern"
                    onSave={async (next) => {
                      const portion = renamedForWeight(chosenOwn, next);
                      await saveUserPortion(db, food.id, portion, chosenOwn.id);
                      setAmount({ portion, quantity });
                    }}
                    onDelete={async () => {
                      await deleteUserPortion(db, chosenOwn.id);
                      notify.undo(
                        `„${chosenOwn.label}“ gelöscht`,
                        () => void restoreRecord(db, 'foodPortions', chosenOwn.id),
                      );
                      // The amount stays, in grams.
                      setAmount({
                        portion: basePortion(unit),
                        quantity: quantity && Math.max(1, Math.round(grams)),
                      });
                    }}
                  />
                ),
              },
              headPin && { kind: 'pin', pin: headPin },
              entry && { kind: 'destructive', label: 'Eintrag löschen', disabled: saving, onSelect: remove },
            ]}
          />
        </>
      }
    >
      <RecordTitle
        name={food.name}
        detail={food.brand}
        source={
          <Badge variant="secondary">
            {food.source === 'bls' ? 'BLS 4.0' : food.source === 'off' ? 'Open Food Facts' : 'Eigenes'}
          </Badge>
        }
        group={food.source === 'bls' ? food.group : undefined}
      />
      {conflict && <ConflictBanner onReload={conflict.reload} onKeep={conflict.keep} />}

      <Section>
        <SectionBody>
          <AmountEditor
            name={food.name}
            unit={unit}
            portions={editorPortions(unit, portions, effectivePortion)}
            value={amount}
            onChange={setAmount}
            onCommit={setAmount}
            onNewPortion={food.id ? () => setPortionDialog(true) : undefined}
          />
        </SectionBody>
      </Section>

      <Section title="Nährwerte">
        <SectionBody>
          <NutrientBreakdown nutrients={nutrients} targets={targets} />
        </SectionBody>
      </Section>

      {food.source === 'bls' && (
        <Footnote className="mb-4">
          Quelle: Max Rubner-Institut (2025): Bundeslebensmittelschlüssel (BLS), Version 4.0
        </Footnote>
      )}
      {food.source === 'off' && (
        <Footnote className="mb-4">
          Quelle: Open Food Facts (ODbL). Angaben der Community, ohne Gewähr
        </Footnote>
      )}

      <PortionDialog
        open={portionDialog}
        onOpenChange={setPortionDialog}
        unit={unit}
        confirm="Portion speichern"
        onSave={async (portion) => {
          await saveUserPortion(db, food.id, portion);
          setAmount({ portion, quantity: 1 });
        }}
      />
      <DiscardDialog {...discard} name={food.name} canSave={valid} />
    </Page>
  );
}
