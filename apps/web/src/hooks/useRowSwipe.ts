import {
  DEFAULT_WEIGHT_KG,
  trainingItemsOf,
  type ExerciseTemplate,
  type ExerciseType,
  type Food,
  type Intensity,
  type Meal,
  type MealItem,
  type TrainingItem,
} from '@ft/shared';
import { useCallback, useMemo } from 'react';
import { useDb } from '@/app/session';
import type { SwipePin } from '@/components/SwipeRow';
import {
  copyActivityToClipboard,
  copyFoodToClipboard,
  copyItemToClipboard,
  copySavedMealToClipboard,
  copySavedTrainingToClipboard,
  copySportToClipboard,
  copyToClipboard,
  type FoodAmount,
} from '@/db/clipboard';
import type { AiDraftRow } from '@/db/dexie';
import { aiMealItems } from '@/db/entries';
import {
  foodPin,
  ingredientPin,
  mealPin,
  reviewRowPin,
  sportPin,
  trainingPin,
  type PinIndex,
} from '@/db/pins';
import { getFood, type RecentFood } from '@/foods/foodService';
import { usePinAction } from '@/hooks/usePins';
import { errorMessage } from '@/lib/api';
import { missingSportsText } from '@/lib/format';
import { notify, notifyCopied } from '@/lib/notify';

/** What a row passes to `ItemRow` / `IngredientCard`: the right swipe (copy, pin) and the pin mark. */
export interface RowSwipe {
  onCopy?: () => void;
  pin?: SwipePin;
  pinned: boolean;
}

/** A sport as a training row knows it: its key, the name and the MET values. */
export interface SportOfRow {
  key: string;
  name: string;
  met: ExerciseType['met'];
}

/** The values a training row copies: duration, intensity and (an activity's) note. */
export interface TrainingRowValues {
  minutes: number;
  intensity: Intensity;
  note?: string | null;
}

/**
 * The copy and the pin of every food and training row (plan "Every list of the app", D12): the food search, `/meals`,
 * `/custom-foods`, the ingredient lists of the meal editor, "Meal eintragen" and the AI review. One
 * `usePinIndex` per page (never per row); each maker returns the props for one row, so every list copies
 * and pins the same way and says it with the same toasts (`notifyCopied`, the toasts of `usePinAction`).
 *
 * - `food(food, amount)`: a food at the row's amount (a BLS food gets its full nutrients afterwards).
 * - `recent(r)`: a food of the history ("Häufig", "Kürzlich") at its last amount, with its values of now.
 * - `meal(meal)`: a saved meal at 1× as a group with its photo.
 * - `item(item, entryId?)`: an ingredient as it is; an estimate pins by saving an own food first (with
 *   `entryId`, the diary group editor, that entry is attached to it).
 * - `reviewRow(localId, row, food)`: an AI review row at its grams; an estimate (`est:…`) pins by saving
 *   an own food, which replaces the row's candidate.
 *
 *
 * The training side (block 4), the same anatomy on the training search, `/trainings`, the activity rows of
 * the training editor and of "Training eintragen":
 *
 * - `sport(sport, values)`: a sport with the row's duration and intensity as one training; pins the sport.
 * - `training(template, sports)`: a saved training with all its activities (`sports` resolves their MET;
 *   an activity whose sport is gone is left out and named, nothing to copy leaves only the pin); pins the training.
 * - `activity(sport, values)`: one activity with its values as one training; pins its sport.
 *
 * `pins` is the page's live `usePinIndex()` (the same one its order snapshot, `usePinSnapshot`, takes).
 * `weightKg` is the weight of the page's day (`useTrainingWeight(date)?.kg`): what a copied training's kcal
 * say until pasting computes them again with the weight of the day pasted into.
 */
export function useRowSwipe(pins: PinIndex | undefined, { weightKg }: { weightKg?: number } = {}) {
  const db = useDb();
  const pinAction = usePinAction(pins);
  const copy = useCallback(
    (name: string, write: () => Promise<unknown>) => () =>
      void write().then(
        () => notifyCopied(name),
        (e: unknown) => notify.error(errorMessage(e)),
      ),
    [],
  );
  const kg = weightKg ?? DEFAULT_WEIGHT_KG;
  return useMemo(() => {
    const isPinned = (kind: 'food' | 'meal' | 'sport' | 'training', ref: string | null | undefined) =>
      !!ref && !!pins?.isPinned({ kind, ref });
    const activityOf = (sport: SportOfRow, values: TrainingRowValues) => ({
      typeKey: sport.key,
      name: sport.name,
      type: sport,
      minutes: values.minutes,
      intensity: values.intensity,
      note: values.note ?? null,
    });
    return {
      food: (food: Food, amount: FoodAmount): RowSwipe => ({
        onCopy: copy(food.name, () =>
          copyFoodToClipboard(
            db,
            food,
            amount,
            food.source === 'bls' ? () => getFood(db, food.id) : undefined,
          ),
        ),
        pin: pinAction(foodPin(food), food),
        pinned: isPinned('food', food.id),
      }),
      recent: (r: RecentFood): RowSwipe => ({
        onCopy: copy(r.name, () => copyToClipboard(db, 'entry', r.name, [r.last])),
        pin: pinAction(foodPin({ id: r.foodId, name: r.name })),
        pinned: isPinned('food', r.foodId),
      }),
      meal: (meal: Meal): RowSwipe => ({
        onCopy: copy(meal.name, () => copySavedMealToClipboard(db, meal)),
        pin: pinAction(mealPin(meal)),
        pinned: isPinned('meal', meal.id),
      }),
      item: (item: MealItem, entryId: string | null = null): RowSwipe => ({
        onCopy: copy(item.name, () => copyItemToClipboard(db, item)),
        pin: pinAction(ingredientPin(item, entryId)),
        pinned: isPinned('food', item.foodId),
      }),
      reviewRow: (localId: number, row: AiDraftRow, food: Food | undefined): RowSwipe => {
        const item =
          food && row.grams && row.grams > 0
            ? aiMealItems([{ food, grams: row.grams, portion: row.portion ?? null }])[0]
            : undefined;
        return {
          onCopy: item ? copy(item.name, () => copyItemToClipboard(db, item)) : undefined,
          pin: item ? pinAction(reviewRowPin(localId, row), food) : undefined,
          pinned: isPinned('food', food?.id),
        };
      },
      sport: (sport: SportOfRow, values: TrainingRowValues): RowSwipe => ({
        onCopy: copy(sport.name, () => copySportToClipboard(db, activityOf(sport, values), kg)),
        pin: pinAction(sportPin(sport.key, sport.name)),
        pinned: isPinned('sport', sport.key),
      }),
      training: (
        t: Pick<
          ExerciseTemplate,
          'id' | 'name' | 'typeKey' | 'typeName' | 'minutes' | 'intensity' | 'note' | 'photoId'
        > & {
          extraItems?: TrainingItem[] | null;
        },
        sports: readonly SportOfRow[],
      ): RowSwipe => {
        const typeOf = (key: string) => sports.find((s) => s.key === key);
        const items = trainingItemsOf(t);
        // An activity whose own sport was deleted is left out of the copy, and said.
        const missing = missingSportsText(items.filter((i) => !typeOf(i.typeKey)).map((i) => i.typeName));
        return {
          onCopy:
            missing && !items.some((i) => typeOf(i.typeKey))
              ? undefined
              : copy(t.name, async () => {
                  await copySavedTrainingToClipboard(db, t, typeOf, kg);
                  if (missing) notify.error(missing);
                }),
          pin: pinAction(trainingPin(t)),
          pinned: isPinned('training', t.id),
        };
      },
      activity: (sport: SportOfRow, values: TrainingRowValues): RowSwipe => ({
        onCopy: copy(sport.name, () => copyActivityToClipboard(db, activityOf(sport, values), kg)),
        pin: pinAction(sportPin(sport.key, sport.name)),
        pinned: isPinned('sport', sport.key),
      }),
    };
  }, [db, pins, pinAction, copy, kg]);
}
