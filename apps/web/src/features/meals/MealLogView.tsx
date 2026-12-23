import {
  get,
  mealRawGrams,
  N,
  rescaleItem,
  sumNutrients,
  scaleNutrients,
  targetsForDate,
  type Food,
  type Meal,
  type MealItem,
} from '@ft/shared';
import { useNavigate, useRouter } from '@tanstack/react-router';
import { IconRemove } from '@/components/icons';
import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { notify } from '@/lib/notify';
import { RowArrow } from '@/components/tappable';
import { ItemList, ItemRow } from '@/components/ItemRow';
import { useDb } from '@/app/session';
import { ConflictBanner } from '@/components/ConflictBanner';
import { SavedPicture } from '@/components/SavedPicture';
import { UsageMeta } from '@/components/UsageSubtitle';
import { NutrientBreakdown } from '@/components/NutrientBreakdown';
import { HeadMenu } from '@/components/HeadMenu';
import { HeaderMealPicker } from '@/components/HeaderMealPicker';
import { Page, Section, SectionBody } from '@/components/Page';
import { Button } from '@/components/ui/button';
import { TotalAmount } from '@/components/TotalAmount';
import { mealIdOf } from '@/db/diaryMeals';
import { entryAmountLabel } from '@/features/diary/MealCard';
import { useGoals, useToday } from '@/hooks/data';
import { usePinAction, usePinIndex } from '@/hooks/usePins';
import { useRemoveWithUndo } from '@/hooks/useRemoveWithUndo';
import { useRowSwipe } from '@/hooks/useRowSwipe';
import { useSubmitting } from '@/hooks/useSubmitting';
import { fmt0, fmtGrams, fmtIngredients } from '@/lib/format';
import { addFoodsToDraft, type AiItem } from '@/db/aiDraft';
import type { UserDb } from '@/db/dexie';
import { addItemsToGroupDraft } from '@/db/groupDraft';
import { addItemsToMealDraft } from '@/db/mealDraft';
import { mealPin } from '@/db/pins';
import { mealLogStats } from '@/db/suggestions';
import { getFood } from '@/foods/foodService';
import { isBasePortion } from '@/lib/amounts';
import { openTarget, returnFromInto, type FoodInto } from '@/lib/into';
import { prepareFlowTarget, useMealPickInUrl, useReturnToDiary } from '@/lib/logFlow';
import { RecordTitle } from '@/components/RecordTitle';
import { logItems } from './logMeal';

/**
 * Logging a saved meal (food search, tab "Eigene"): its ingredients read-only, a swipe or the X leaves
 * one out of this entry only (an open row goes with it; the last one too, then logging waits), a tap
 * shows the nutrients of one ingredient, the amount is set with `TotalAmount`. The head's ⋯ holds
 * "Bearbeiten" (the editor; saving there comes back here with the new ingredients), the meal's pin and,
 * while an ingredient is left out, "Wiederherstellen". On top "N× eingetragen · Zuletzt …" (`UsageMeta`).
 * It logs into the diary meal of its URL, shown and changed by `HeaderMealPicker` left of the menu (a
 * pick goes into the URL); the footer reads "Eintragen", like every footer that logs. With `into` (food
 * search for a meal, an AI review or a diary group) the kept ingredients are added there one by one
 * instead ("Hinzufügen"; no picker, no "Bearbeiten").
 */
export function MealLogView({
  meal,
  date,
  mealIndex,
  dm,
  mealName,
  into = null,
}: {
  meal: Meal;
  date: string;
  mealIndex: number;
  dm?: string;
  /** With `dm: 'new'`: the name picked for the new diary meal (`mn`). */
  mealName?: string;
  into?: FoodInto | null;
}) {
  const db = useDb();
  const navigate = useNavigate();
  const router = useRouter();
  const returnToDiary = useReturnToDiary();
  const pickMeal = useMealPickInUrl();
  const goals = useGoals();
  const today = useToday();
  // "N× eingetragen · Zuletzt …" as on "Training eintragen" (D2).
  const stats = useLiveQuery(() => mealLogStats(db, meal.id, date), [db, meal.id, date]);
  const [excluded, setExcluded] = useState<ReadonlySet<number>>(() => new Set());
  const [factor, setFactor] = useState(1);
  // One ingredient row at a time shows its nutrients.
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const targets = targetsForDate(goals ?? [], date);
  // The header pin pins the meal; each ingredient row copies (at the amount it would log) and pins its food.
  const pinIndex = usePinIndex();
  const headPin = usePinAction(pinIndex)(mealPin(meal));
  const swipe = useRowSwipe(pinIndex);
  // The meal as this view started (its ingredients and cooked weight, the twin of the activities of
  // "Training eintragen"). A change of the meal (another device) is taken over while nothing was changed
  // here; after a change the banner asks and the view keeps showing what the choices were made on.
  const [shown, setShown] = useState(meal);
  const touched = excluded.size > 0 || factor !== 1;
  // Also a food of the meal that changed (its `updatedAt` stays): taken over without a question.
  if (meal !== shown && !touched) setShown(meal);
  const conflict = meal.updatedAt !== shown.updatedAt && touched;
  function reload() {
    setExcluded(new Set());
    setFactor(1);
    setOpenIndex(null);
    setShown(meal);
  }
  function keepChoices() {
    // Left-out ingredients are kept by position; positions the meal no longer has are dropped.
    setExcluded(new Set([...excluded].filter((i) => i < meal.items.length)));
    setShown(meal);
  }
  const { items, cookedGrams } = shown;

  const kept = items.filter((_, i) => !excluded.has(i));
  // Same rounding as `logItems`, so the sums show what gets logged.
  const scaled = kept.map((it) => scaledItem(it, factor));
  const totals = sumNutrients(scaled.map((i) => i.nutrients));
  // The grams the factor applies to: a recipe's cooked weight (the whole pot), else what is kept here,
  // so a left-out ingredient does not shrink the others when grams are typed.
  const baseGrams = cookedGrams ?? mealRawGrams(kept);

  // Leaving out goes through the removal of every editor (`useRemoveWithUndo`) on the positions kept here:
  // gone at once, „„…“ entfernt“ with "Rückgängig"; its toasts close when the view goes (logged, left).
  const keptIndexes = items.flatMap((_, i) => (excluded.has(i) ? [] : [i]));
  const leaveOut = useRemoveWithUndo<number>(keptIndexes, (rest) =>
    setExcluded(new Set(items.flatMap((_, i) => (rest.includes(i) ? [] : [i])))),
  );
  function exclude(index: number) {
    if (openIndex === index) setOpenIndex(null);
    leaveOut.remove(keptIndexes.indexOf(index), items[index]!.name);
  }
  /** "Wiederherstellen" (⋯): every left out ingredient back at its place; the total amount stays. */
  function restoreAll() {
    leaveOut.restore(
      items.map((_, i) => i),
      'Zutaten wiederhergestellt',
    );
  }

  const { busy, run } = useSubmitting();
  // Logging and adding need an ingredient; the list may be empty after leaving out the last one.
  const empty = kept.length === 0;
  async function log() {
    const place = await prepareFlowTarget(db, { date, meal: mealIndex, dm, name: mealName });
    const ids = await logItems(db, kept, place, {
      factor,
      mealId: meal.id,
    });
    // The toast of "Training eintragen" (D3): the thing and its kcal.
    notify.success(`„${meal.name}“: ${fmt0(get(totals, N.kcal))} kcal`);
    await returnToDiary({ date, focus: { rows: ids, mealId: mealIdOf(place) } });
  }

  async function add(target: FoodInto) {
    const ok =
      target.kind === 'meal'
        ? await addItemsToMealDraft(db, target.mealId, scaled)
        : target.kind === 'group'
          ? await addItemsToGroupDraft(db, target.groupId, date, scaled)
          : await addFoodsToDraft(db, target.localId, await Promise.all(scaled.map((i) => aiItemOf(db, i))));
    if (!ok)
      return void notify.error(
        target.kind === 'meal'
          ? 'Das Meal gibt es nicht mehr'
          : target.kind === 'group'
            ? 'Den Eintrag gibt es nicht mehr'
            : 'Die Analyse gibt es nicht mehr',
      );
    notify.success(`„${meal.name}“: ${fmtIngredients(scaled.length)} hinzugefügt`);
    returnFromInto(router.history, () => openTarget(navigate, target, date, mealIndex, dm));
  }

  return (
    <Page
      title={into ? 'Hinzufügen' : 'Eintragen'}
      docTitle={meal.name}
      back
      withTabBar={false}
      actions={
        <>
          {/* The diary meal this log goes into (H7); adding to a meal, a review or a group has none. */}
          {!into && (
            <HeaderMealPicker
              date={date}
              meal={mealIndex}
              dm={dm}
              name={mealName}
              disabled={busy}
              onChange={pickMeal}
            />
          )}
          <HeadMenu
            label={`Aktionen für ${meal.name}`}
            size="page"
            items={[
              // While an ingredient is left out: every one back (C), as on "Training eintragen".
              excluded.size > 0 && { kind: 'restore', label: 'Wiederherstellen', onSelect: restoreAll },
              !into && {
                kind: 'edit',
                label: 'Bearbeiten',
                link: { to: '/meals/$mealId', params: { mealId: meal.id }, search: { from: 'log' } },
              },
              headPin && { kind: 'pin', pin: headPin },
            ]}
          />
        </>
      }
      footer={
        into ? (
          <Button size="lg" disabled={empty} busy={busy} onClick={() => void run(() => add(into))}>
            Hinzufügen
          </Button>
        ) : (
          <Button size="lg" disabled={empty} busy={busy} onClick={() => void run(log)}>
            Eintragen
          </Button>
        )
      }
    >
      <RecordTitle name={meal.name} />
      <UsageMeta stats={stats} today={today} />
      {conflict && <ConflictBanner logging onReload={reload} onKeep={keepChoices} />}
      {meal.photoId && (
        <Section>
          <SavedPicture kind="meal" size="hero" photoId={meal.photoId} alt={`Foto von ${meal.name}`} />
        </Section>
      )}
      <Section title="Zutaten">
        <ItemList label="Zutaten" className="border-t border-border/70">
          {items.map((it, i) =>
            excluded.has(i) ? null : (
              <ItemRow
                key={i}
                title={it.name}
                // The X at the end leaves less room: a long name takes a second line instead of being cut.
                subtitle={entryAmountLabel(it)}
                value={{ value: fmt0(get(it.nutrients, N.kcal)), unit: 'kcal' }}
                // SwipeRow swallows the click after a horizontal move, so a started swipe never opens.
                onOpen={() => setOpenIndex(openIndex === i ? null : i)}
                expanded={openIndex === i}
                controls={`ingredient-${i}-nutrients`}
                openIcon={<RowArrow icon="down" />}
                trailing={
                  <Button
                    variant="ghost"
                    size="icon-lg"
                    aria-label={`„${it.name}“ weglassen`}
                    onClick={() => exclude(i)}
                  >
                    <IconRemove className="size-5 text-muted-foreground" aria-hidden />
                  </Button>
                }
                deleteLabel={`${it.name} für diesen Eintrag entfernen`}
                leftKind="leaveOut"
                onDelete={() => exclude(i)}
                {...swipe.item(scaledItem(it, factor))}
                details={
                  openIndex === i && (
                    <SectionBody id={`ingredient-${i}-nutrients`}>
                      <NutrientBreakdown
                        title={entryAmountLabel(it)}
                        nutrients={it.nutrients}
                        targets={targets}
                      />
                    </SectionBody>
                  )
                }
              />
            ),
          )}
        </ItemList>
      </Section>
      {/* Sums and amount go with the last ingredient (as in the editors); "Rückgängig" brings them back. */}
      {!empty && (
        <>
          <Section title="Nährwerte">
            <SectionBody>
              <NutrientBreakdown nutrients={totals} targets={targets} />
            </SectionBody>
          </Section>
          <Section title="Menge">
            <SectionBody>
              <TotalAmount
                id="meal-scale"
                scale={factor}
                baseGrams={baseGrams}
                label={cookedGrams ? 'Gegessen (gekocht)' : 'Gegessen gesamt'}
                hint={cookedGrams ? `Ganzes Rezept ${fmtGrams(cookedGrams)} gekocht` : undefined}
                onCommit={setFactor}
              />
            </SectionBody>
          </Section>
        </>
      )}
    </Page>
  );
}

/** An ingredient at the amount this view logs (same rounding as `logItems`). */
const scaledItem = (it: MealItem, factor: number): MealItem =>
  factor === 1 ? it : rescaleItem(it, Math.round(it.quantity * factor * 1000) / 1000);

/**
 * An ingredient of a saved meal as a row of an AI review: its database food (portions included) when
 * there is one, else a snapshot with its values per 100 g, logged like an estimate (without food id).
 */
export async function aiItemOf(db: UserDb, item: MealItem): Promise<AiItem> {
  const grams = item.grams ?? 100;
  const portion =
    item.portionLabel && item.portionGrams && item.portionGrams > 0
      ? { label: item.portionLabel, grams: item.portionGrams }
      : null;
  const known = item.foodId ? await getFood(db, item.foodId).catch(() => null) : null;
  const per100 = item.per100 ?? scaleNutrients(item.nutrients, item.grams ? 10_000 / item.grams : 100);
  const food: Food = known ?? {
    id: item.foodId ?? `meal-item:${item.name}`,
    source: item.foodId?.startsWith('bls:') ? 'bls' : item.foodId?.startsWith('off:') ? 'off' : 'custom',
    sourceId: null,
    name: item.name,
    nameEn: null,
    brand: item.brand,
    group: null,
    unit: item.portionLabel?.endsWith('ml') ? 'ml' : 'g',
    nutrients: per100,
    portions: portion && !isBasePortion(portion) ? [portion] : [],
    estimated: !item.foodId,
  };
  return { food, grams, portion: portion && !isBasePortion(portion) ? portion : null };
}
