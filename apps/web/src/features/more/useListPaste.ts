import { useLiveQuery } from 'dexie-react-hooks';
import { useDb } from '@/app/session';
import {
  mealPaste,
  mealSource,
  ownFoodSource,
  ownFoodSourceGone,
  readClipboardSettled,
  sportPaste,
  trainingClipboard,
  trainingPaste,
  type SportPaste,
} from '@/db/clipboard';
import type { UserDb } from '@/db/dexie';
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

type Open = (target: EditorTarget) => unknown;
type PasteSport = (sport: SportPaste) => void;

/**
 * What pasting into a list would do with what is in the clipboard now, null without something it takes. Read when it is
 * asked for, after a copy that is still being stored: a page may show what was copied before. `open` shows the list's
 * "new" editor, prefilled.
 */
export async function readListPaste(
  db: UserDb,
  list: PasteList,
  open: Open,
  onPasteSport?: PasteSport,
): Promise<(() => Promise<void>) | null> {
  const clip = await readClipboardSettled(db);
  const meal = list === 'meals' ? mealSource(clip) : null;
  if (meal)
    return async () => {
      const mealId = await startNewMeal(db, mealPaste(meal));
      await open({ to: '/meals/$mealId', params: { mealId } });
    };
  const training = list === 'trainings' ? trainingClipboard(clip) : null;
  if (training)
    return async () => {
      const templateId = await startNewTraining(db, await trainingPaste(db, training));
      await open({ to: '/trainings/$templateId', params: { templateId } });
    };
  const food = list === 'foods' ? ownFoodSource(clip) : null;
  if (food && !(await ownFoodSourceGone(db, food.foodId)))
    return async () => {
      await open({ to: '/custom-food/$id', params: { id: 'new' }, search: { copy: food.foodId } });
    };
  const sport = list === 'sports' ? await sportPaste(db, clip) : null;
  return sport ? async () => onPasteSport?.(sport) : null;
}

/**
 * What a list takes from the clipboard (the rules are in `db/clipboard.ts`): the words of its menu item and what it does
 * (`readListPaste`), null while the clipboard holds nothing for it.
 */
export function useListPaste(
  list: PasteList,
  open: Open,
  onPasteSport?: PasteSport,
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
  return {
    label: `„${name}“ als ${NOUN[list]} einfügen`,
    paste: async () => (await readListPaste(db, list, open, onPasteSport))?.(),
  };
}
