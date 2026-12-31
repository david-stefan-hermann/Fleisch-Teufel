import { useLiveQuery } from 'dexie-react-hooks';
import { useDb } from '@/app/session';
import {
  mealPaste,
  mealSource,
  ownFoodSource,
  ownFoodSourceGone,
  sportPaste,
  trainingClipboard,
  trainingPaste,
  type SportPaste,
} from '@/db/clipboard';
import { startNewMeal } from '@/db/mealDraft';
import { startNewTraining } from '@/db/trainingDraft';
import { useClipboard } from '@/hooks/data';

/** The four lists under "Mehr" that take what was copied as a new thing of their own. */
export type PasteList = 'meals' | 'foods' | 'trainings' | 'sports';

const NOUN: Record<PasteList, string> = {
  meals: 'neues Meal',
  foods: 'neues Lebensmittel',
  trainings: 'neues Training',
  sports: 'neue Sportart',
};

/** The address of an editor; a page of the desktop variant opens it in a window or beside its list. */
export interface EditorTarget {
  to: string;
  params: Record<string, string>;
  search?: Record<string, string>;
}

/**
 * What a list takes from the clipboard (the rules are in `db/clipboard.ts`): the words of its menu item and what it does,
 * null while the clipboard holds nothing for it. `open` shows the list's "new" editor, prefilled.
 */
export function useListPaste(
  list: PasteList,
  open: (target: EditorTarget) => unknown,
  onPasteSport?: (sport: SportPaste) => void,
): { label: string; paste: () => Promise<void> } | null {
  const db = useDb();
  const clip = useClipboard();
  const meal = list === 'meals' ? mealSource(clip) : null;
  const food = list === 'foods' ? ownFoodSource(clip) : null;
  const training = list === 'trainings' ? trainingClipboard(clip) : null;
  // A copied own food deleted since: nothing to copy the values from, so no paste (never an empty form).
  const foodGone = useLiveQuery(
    async () => (food ? await ownFoodSourceGone(db, food.foodId) : false),
    [db, food?.foodId],
  );
  const sport = useLiveQuery(
    async () => (list === 'sports' ? await sportPaste(db, clip) : null),
    [db, list, clip],
  );
  const name = meal?.name ?? (foodGone === false ? food?.name : undefined) ?? training?.name ?? sport?.name;
  if (name === undefined) return null;

  async function paste() {
    if (meal) {
      const mealId = await startNewMeal(db, mealPaste(meal));
      await open({ to: '/meals/$mealId', params: { mealId } });
    } else if (training) {
      const templateId = await startNewTraining(db, await trainingPaste(db, training));
      await open({ to: '/trainings/$templateId', params: { templateId } });
    } else if (food) {
      await open({ to: '/custom-food/$id', params: { id: 'new' }, search: { copy: food.foodId } });
    } else if (sport) {
      onPasteSport?.(sport);
    }
  }
  return { label: `„${name}“ als ${NOUN[list]} einfügen`, paste };
}
