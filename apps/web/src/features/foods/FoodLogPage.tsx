import {
  computeItem,
  defaultPortion,
  entryMealKey,
  type Food,
  type FoodEntry,
  type Portion,
  portionsFor,
  targetsForDate,
  uuidv7,
} from '@ft/shared';
import { Link, useNavigate, useParams, useRouter, useRouterState, useSearch } from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { IconDelete, IconEdit } from '@/components/icons';
import { useEffect, useMemo, useState } from 'react';
import { notify } from '@/lib/notify';
import { useDb } from '@/app/session';
import { AmountEditor, type Amount } from '@/components/AmountEditor';
import { DayNote } from '@/components/DayNote';
import { Footnote } from '@/components/Footnote';
import { RecordTitle } from '@/components/RecordTitle';
import { NotFoundPage } from '@/components/NotFoundPage';
import { NutrientBreakdown } from '@/components/NutrientBreakdown';
import { NumberField } from '@/components/NumberField';
import { PinToggleButton } from '@/components/PinToggleButton';
import { Page, Section, SectionBody } from '@/components/Page';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { TextField } from '@/components/Field';
import { PageSkeleton } from '@/components/PageSkeleton';
import { useDelayed } from '@/hooks/useDelayed';
import { addFoodToDraft } from '@/db/aiDraft';
import { mealIdOf, type MealPick } from '@/db/diaryMeals';
import { addItemToMeal, logFoodEntry, updateFoodEntry } from '@/db/entries';
import { addItemToGroupDraft, groupEntries, groupName, readGroupDraft } from '@/db/groupDraft';
import { entryPin, foodPin } from '@/db/pins';
import { deleteRecord, restoreRecord, saveRecord } from '@/db/write';
import { MealTargetSelect } from '@/features/diary/MealTargetSelect';
import { findFood, rememberFood, userPortions, type FoodMiss } from '@/foods/foodService';
import { useGoals, useMealChoice, useToday } from '@/hooks/data';
import { usePinAction, usePinIndex } from '@/hooks/usePins';
import { useSubmitting } from '@/hooks/useSubmitting';
import { editorPortions, isBasePortion, normalizeAmount } from '@/lib/amounts';
import { today } from '@/lib/day';
import { goBackOr } from '@/lib/history';
import { formatInto, openTarget, parseFoodInto, returnFromInto, type FoodInto } from '@/lib/into';
import { prepareFlowTarget, useReturnToDiary } from '@/lib/logFlow';
import { dropFoodLogDraft, peekFoodLogDraft, stashFoodLogDraft } from './foodLogDraft';

/** Handles both `/food/$foodId` (new entry) and `/entry/$entryId` (edit). */
export function FoodLogPage() {
  const params = useParams({ strict: false }) as { foodId?: string; entryId?: string };
  const search = useSearch({ strict: false }) as {
    date?: string;
    meal?: number;
    dm?: string;
    into?: string;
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
  const food: Food | null | undefined = waitingForEntry
    ? undefined
    : !foodId
      ? null
      : loaded?.id === foodId
        ? loaded.food
        : undefined;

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
      key={effective.id + (entry?.id ?? '')}
      food={effective}
      entry={entry ?? null}
      defaultDate={search.date}
      defaultMeal={search.meal}
      defaultDm={search.dm}
      into={entry ? null : parseFoodInto(search.into)}
    />
  );
}

interface FormProps {
  food: Food;
  entry: FoodEntry | null;
  defaultDate?: string;
  defaultMeal?: number;
  defaultDm?: string;
  /** Add to a saved meal / AI analysis instead of the diary. */
  into: FoodInto | null;
}

interface Initial {
  portion: Portion;
  quantity: number | null;
  meal?: number;
  dm?: string;
}

/** Loads the data the form needs for its initial values, then mounts the editor. */
function FoodLogForm(props: FormProps) {
  const { food, entry } = props;
  const db = useDb();
  // Back from the custom food editor (pencil): the unsaved form state of this history entry.
  const location = useRouterState({ select: (s) => s.location });
  const [draft] = useState(() => peekFoodLogDraft(location.pathname, location.state.__TSR_key));
  useEffect(() => dropFoodLogDraft(location.pathname), [location.pathname]);
  const custom = useLiveQuery(() => userPortions(db, food.id), [db, food.id]);
  const lastUsed = useLiveQuery(
    async () =>
      entry
        ? null
        : ((
            await db.foodEntries
              .where('foodId')
              .equals(food.id)
              .filter((e) => !e.deleted)
              .reverse()
              .sortBy('loggedAt')
          )[0] ?? null),
    [db, food.id, entry],
  );
  // Read from the device: nothing while it reads.
  if (custom === undefined || lastUsed === undefined) return null;
  const portions = portionsFor(food, custom);
  // Initial portion: the stashed one, the entry's, else the last one used for this food, else the
  // food's own serving / 100 g.
  const initial: Initial = draft
    ? draft
    : entry?.portionLabel && entry.portionGrams
      ? { portion: { label: entry.portionLabel, grams: entry.portionGrams }, quantity: entry.quantity }
      : lastUsed?.portionLabel && lastUsed.portionGrams
        ? {
            portion: { label: lastUsed.portionLabel, grams: lastUsed.portionGrams },
            quantity: lastUsed.quantity,
          }
        : {
            // Own portion, the product's serving or the piece it is counted in; else 100 g.
            portion: defaultPortion(portions) ?? { label: '100 g', grams: 100 },
            quantity: 1,
          };
  // "1,5 × 100 g" is shown as 150 g: the editor counts grams with a 1 g raster instead.
  return <FoodLogEditor {...props} customPortions={custom} initial={normalizeAmount(initial, food.unit)} />;
}

function FoodLogEditor({
  food,
  entry,
  defaultDate,
  defaultMeal,
  defaultDm,
  into,
  customPortions,
  initial,
}: FormProps & { customPortions: Portion[]; initial: Initial }) {
  const db = useDb();
  const todayNow = useToday();
  const navigate = useNavigate();
  const router = useRouter();
  const returnToDiary = useReturnToDiary();
  // Name of the target in the title: the saved meal, or the diary group being edited.
  const targetName = useLiveQuery(async () => {
    if (into?.kind === 'meal') return (await db.meals.get(into.mealId))?.name ?? null;
    if (into?.kind === 'group') {
      const draft = await readGroupDraft(db, into.groupId);
      if (draft) return draft.name.trim() || null;
      const entries = await groupEntries(db, into.groupId, defaultDate ?? today());
      return entries.length ? groupName(db, entries) : null;
    }
    return null;
  }, [db, into?.kind, into?.kind === 'meal' ? into.mealId : into?.kind === 'group' ? into.groupId : null]);
  const goals = useGoals();
  const portions = useMemo(() => portionsFor(food, customPortions), [food, customPortions]);
  const date = entry?.date ?? defaultDate ?? todayNow;
  const targets = targetsForDate(goals ?? [], date);
  // Null until the person picks a meal: an edited entry stays where it is, wherever it moves meanwhile.
  const [picked, setPicked] = useState<MealPick | null>(
    initial.meal === undefined ? null : { meal: initial.meal, dm: initial.dm },
  );
  const { meal, dm } =
    picked ??
    (entry ? { meal: entry.meal, dm: entryMealKey(entry) } : { meal: defaultMeal ?? 0, dm: defaultDm });
  const mealName = useMealChoice(date, meal, dm)?.current.name ?? 'Mahlzeit';
  const [amount, setAmount] = useState<Amount>({ portion: initial.portion, quantity: initial.quantity });
  const [portionDialog, setPortionDialog] = useState(false);

  const { portion: effectivePortion, quantity } = amount;
  const q = quantity ?? 0;
  const { grams, nutrients } = computeItem({
    per100: food.nutrients,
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
      per100: food.nutrients,
      nutrients,
    };
    if (target.kind === 'meal') {
      if (!(await addItemToMeal(db, target.mealId, item)))
        return void notify.error('Das Meal gibt es nicht mehr');
    } else if (target.kind === 'group') {
      if (!(await addItemToGroupDraft(db, target.groupId, date, item)))
        return void notify.error('Den Eintrag gibt es nicht mehr');
    } else if (
      !(await addFoodToDraft(
        db,
        target.localId,
        food,
        grams,
        isBasePortion(effectivePortion) ? null : effectivePortion,
      ))
    ) {
      return void notify.error('Die Analyse gibt es nicht mehr');
    }
    if (food.id) await rememberFood(db, food);
    notify.success(`„${food.name}“ hinzugefügt`);
    returnFromInto(router.history, () => openTarget(navigate, target, date, meal, dm));
  }

  // The header pin pins the food; an entry without one (an AI estimate) saves an own food first.
  const headPin = usePinAction(usePinIndex())(
    entry ? entryPin(entry) : food.id ? foodPin(food) : null,
    food.id ? food : undefined,
  );

  const { busy: saving, run, active } = useSubmitting();
  async function save() {
    if (!valid) return;
    if (into) return addToTarget(into);
    const fields = {
      foodId: food.id || null,
      source: (entry?.source === 'ai' ? 'ai' : food.source) as FoodEntry['source'],
      name: food.name,
      brand: food.brand,
      grams,
      portionLabel: effectivePortion.label,
      portionGrams: effectivePortion.grams,
      quantity: q,
      per100: food.nutrients,
      nutrients,
    };
    if (entry) {
      const moved =
        picked !== null &&
        (picked.dm === undefined ? picked.meal !== entry.meal : picked.dm !== entryMealKey(entry));
      await updateFoodEntry(db, entry, fields, moved ? { date: entry.date, meal, dm } : null);
      notify.success('Änderungen übernommen');
      if (food.id) await rememberFood(db, food);
      // Back to where the entry was opened (diary, meal page, expanded group).
      return leaveEntry(entry.date);
    }
    const target = await prepareFlowTarget(db, { date, meal, dm });
    const base = { ...fields, meal: target.meal, mealId: null, aiAnalysisId: null };
    const id = await logFoodEntry(db, base, date, target);
    notify.success(`„${food.name}“ eingetragen`);
    if (food.id) await rememberFood(db, food);
    // "Back" from the diary must not reopen the search or the filled food page (an invitation to log twice).
    await returnToDiary({ date, focus: { rows: [id], mealId: mealIdOf(target) } });
  }

  /** Leaves the page of an entry that was changed or deleted: the page before, never this one again. */
  const leaveEntry = (day: string) =>
    goBackOr(router.history, 1, () => void navigate({ to: '/', search: { date: day }, replace: true }));

  async function remove() {
    if (!entry) return;
    await deleteRecord(db, 'foodEntries', entry.id);
    notify.undo(`„${entry.name}“ gelöscht`, () => void restoreRecord(db, 'foodEntries', entry.id));
    leaveEntry(entry.date);
  }

  return (
    <Page
      title={
        entry
          ? 'Eintrag bearbeiten'
          : into
            ? into.kind === 'ai'
              ? 'Zur Foto-Analyse'
              : `Zu „${targetName ?? 'Meal'}“`
            : 'Eintragen'
      }
      back
      withTabBar={false}
      footer={
        <Button
          size="lg"
          disabled={!valid || saving}
          busy={active === 'save'}
          onClick={() => void run(save, 'save')}
        >
          {entry
            ? 'Änderungen übernehmen'
            : into
              ? into.kind === 'meal'
                ? 'Zum Meal hinzufügen'
                : into.kind === 'group'
                  ? 'Zum Eintrag hinzufügen'
                  : 'Zur Analyse hinzufügen'
              : `Zu ${mealName} eintragen`}
        </Button>
      }
      actions={
        headPin || food.source === 'custom' || food.source === 'off' || entry ? (
          <>
            {headPin && <PinToggleButton pin={headPin} />}
            {/* A database product with wrong values: an own copy takes its place (scan and search prefer it). */}
            {food.source === 'off' && food.id && !entry && (
              <Button variant="ghost" size="icon" asChild>
                <Link
                  to="/custom-food/$id"
                  params={{ id: 'new' }}
                  search={{ copy: food.id, date, meal, dm, ...(into ? { into: formatInto(into) } : {}) }}
                  aria-label="Werte korrigieren"
                >
                  <IconEdit aria-hidden />
                </Link>
              </Button>
            )}
            {food.source === 'custom' && food.id && (
              <Button variant="ghost" size="icon" asChild>
                {/* Edits the food, not the entry; the unsaved form state survives the way there and back. */}
                <Link
                  to="/custom-food/$id"
                  params={{ id: food.id }}
                  search={{ from: 'food' }}
                  aria-label="Lebensmittel bearbeiten"
                  onClick={() => {
                    const { pathname, state } = router.state.location;
                    stashFoodLogDraft(pathname, state.__TSR_key, {
                      portion: effectivePortion,
                      quantity,
                      meal,
                      dm,
                    });
                  }}
                >
                  <IconEdit aria-hidden />
                </Link>
              </Button>
            )}
            {entry && (
              <Button
                variant="ghost"
                size="icon"
                disabled={saving}
                busy={active === 'delete'}
                onClick={() => void run(remove, 'delete')}
                aria-label="Eintrag löschen"
              >
                <IconDelete className="text-destructive" aria-hidden />
              </Button>
            )}
          </>
        ) : undefined
      }
    >
      {/* The day this goes to (or the entry is on) when it is not today; an ingredient has no day. */}
      {!into && <DayNote date={entry?.date ?? date} />}
      <RecordTitle
        name={food.name}
        brand={food.brand}
        source={
          <Badge variant="secondary">
            {food.source === 'bls' ? 'BLS 4.0' : food.source === 'off' ? 'Open Food Facts' : 'Eigenes'}
          </Badge>
        }
        group={food.source === 'bls' ? food.group : undefined}
      />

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
          {!into && <MealTargetSelect id="meal" date={date} meal={meal} dm={dm} onChange={setPicked} />}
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

      <NewPortionDialog
        open={portionDialog}
        onOpenChange={setPortionDialog}
        unit={unit}
        onSave={async (label, gramsPerPortion) => {
          await saveRecord(db, 'foodPortions', {
            id: uuidv7(),
            foodId: food.id,
            label,
            grams: gramsPerPortion,
          });
          setAmount({ portion: { label, grams: gramsPerPortion }, quantity: 1 });
        }}
      />
    </Page>
  );
}

function NewPortionDialog({
  open,
  onOpenChange,
  unit,
  onSave,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  unit: 'g' | 'ml';
  onSave: (label: string, grams: number) => Promise<void>;
}) {
  const [label, setLabel] = useState('');
  const [grams, setGrams] = useState<number | null>(null);
  const valid = label.trim().length > 0 && grams !== null && grams > 0;
  const { busy, run } = useSubmitting();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>Eigene Portion</DialogTitle>
        </DialogHeader>
        <DialogBody>
          <TextField
            label="Bezeichnung"
            value={label}
            onChange={setLabel}
            maxLength={80}
            placeholder="z. B. Scheibe…"
          />
          <NumberField label="Menge" value={grams} onValueChange={setGrams} unit={unit} />
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Abbrechen
          </Button>
          <Button
            disabled={!valid}
            busy={busy}
            onClick={() =>
              void run(async () => {
                await onSave(label.trim(), grams!);
                setLabel('');
                setGrams(null);
                onOpenChange(false);
              })
            }
          >
            Portion speichern
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
