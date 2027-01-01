import { mealNameChoices } from '@/lib/meals';
import type { DeskData } from '../data/buildDeskData';

/** The standard names of the day's meals, as the settings have them. */
export const standardMealNames = (desk: Pick<DeskData, 'settings'>): string[] =>
  mealNameChoices(desk.settings).standard;

/**
 * The meals of every choice, filter and list: the standard ones, the own ones of the settings, then names only the diary
 * has (`used`). Assign by name, never by `slot`: an own meal has the number of another one there.
 */
export function mealNamesOf(desk: Pick<DeskData, 'settings'>, used: readonly string[] = []): string[] {
  const { standard, own } = mealNameChoices(desk.settings);
  return [...new Set([...standard, ...own, ...used.filter(Boolean)])];
}
