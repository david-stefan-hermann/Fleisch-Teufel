import {
  bolusAdvice,
  bolusChanged,
  bolusRulesVersion,
  currentBolusRules,
  type BolusAdvice,
  type BolusItem,
  type BolusRules,
  type DayMeal,
  type DiaryMealBolus,
  type FoodEntry,
} from '@ft/shared';
import { useState } from 'react';
import { useFeatures } from '@/app/session';
import { useToday } from '@/hooks/data';

/** What the bolus rules read of a diary entry. */
export function bolusItemOf(e: FoodEntry): BolusItem {
  return {
    name: e.name,
    source: e.source,
    foodId: e.foodId,
    portionLabel: e.portionLabel,
    nutrients: e.nutrients,
  };
}

/** The advice for a meal's entries now (waiting analyses have no values yet and do not count). */
export function mealBolusAdvice(meal: Pick<DayMeal, 'date' | 'entries'>): BolusAdvice | null {
  return bolusAdvice(meal.entries.map(bolusItemOf), currentBolusRules(meal.date));
}

export interface BolusState {
  /** The fresh advice, null below the carb threshold. */
  advice: BolusAdvice | null;
  /** The confirmed bolus of the meal. */
  frozen: DiaryMealBolus | null;
  /** The entries give other advice than the frozen one ("geändert"). */
  changed: boolean;
  /** The rules the shown values come from (glucose rows). */
  rules: BolusRules;
  /** The syringe in the header: no bolus yet and enough carbs, or the panel is open. */
  syringe: boolean;
  /** The glucose rows mark the meal's start only on the app's today, and only for advice not confirmed yet. */
  canConfirm: boolean;
  open: boolean;
  setOpen: (open: boolean) => void;
}

/**
 * The bolus of one diary meal for the card and the meal page; null without the feature for this
 * account. Open stays open until closed or confirmed; a reload closes it.
 */
export function useBolusAdvice(meal: Pick<DayMeal, 'date' | 'entries' | 'bolus'>): BolusState | null {
  const { bolus: enabled } = useFeatures();
  const today = useToday();
  const [open, setOpen] = useState(false);
  if (!enabled) return null;
  const advice = mealBolusAdvice(meal);
  const frozen = meal.bolus;
  const changed = frozen !== null && bolusChanged(frozen, advice);
  const shownRules = frozen && !changed ? bolusRulesVersion(frozen.rules) : null;
  return {
    advice,
    frozen,
    changed,
    rules: shownRules ?? currentBolusRules(meal.date),
    syringe: (frozen === null && advice !== null) || open,
    canConfirm: meal.date === today && advice !== null && (frozen === null || changed),
    open: open && (advice !== null || frozen !== null),
    setOpen,
  };
}
