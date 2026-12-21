import { useNavigate } from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { useDb } from '@/app/session';
import { HeadMenu } from '@/components/HeadMenu';
import {
  mealPaste,
  mealSource,
  ownFoodSource,
  ownFoodSourceGone,
  trainingClipboard,
  trainingPaste,
} from '@/db/clipboard';
import { startNewMeal } from '@/db/mealDraft';
import { startNewTraining } from '@/db/trainingDraft';
import { useClipboard } from '@/hooks/data';

/** The three lists under "Mehr" that take what was copied as a new thing of their own. */
export type PasteList = 'meals' | 'foods' | 'trainings';

/** The list's page title, which names its menu. */
const TITLE: Record<PasteList, string> = {
  meals: 'Meals',
  foods: 'Eigene Lebensmittel',
  trainings: 'Trainings',
};

const NOUN: Record<PasteList, string> = {
  meals: 'neues Meal',
  foods: 'neues Lebensmittel',
  trainings: 'neues Training',
};

/**
 * The paste of Mehr → Meals, Eigene Lebensmittel and Trainings (one piece for all three, so they look and
 * behave the same): the head's ⋯ (`HeadMenu`) with the one item „„…“ als neues … einfügen“, shown only while
 * the clipboard holds something this list takes (`mealSource`, `ownFoodSource` while its own food still
 * exists, `trainingClipboard`); paste always lives in a ⋯, never as a head icon (plan
 * 2026-12-koepfe-ein-menue, H1 "Paste"). The item opens the list's "new" editor prefilled with it under the
 * same name; nothing is stored until "Speichern", and an untouched copy leaves without a question.
 */
export function ListPasteMenu({ list }: { list: PasteList }) {
  const db = useDb();
  const navigate = useNavigate();
  const clip = useClipboard();
  const meal = list === 'meals' ? mealSource(clip) : null;
  const food = list === 'foods' ? ownFoodSource(clip) : null;
  const training = list === 'trainings' ? trainingClipboard(clip) : null;
  // A copied own food deleted since: nothing to copy the values from, so no paste (never an empty form).
  const foodGone = useLiveQuery(
    async () => (food ? await ownFoodSourceGone(db, food.foodId) : false),
    [db, food?.foodId],
  );
  const name = meal?.name ?? (foodGone === false ? food?.name : undefined) ?? training?.name;
  if (name === undefined) return null;

  async function paste() {
    if (meal) {
      const mealId = await startNewMeal(db, mealPaste(meal));
      await navigate({ to: '/meals/$mealId', params: { mealId } });
    } else if (training) {
      const templateId = await startNewTraining(db, await trainingPaste(db, training));
      await navigate({ to: '/trainings/$templateId', params: { templateId } });
    } else if (food) {
      await navigate({ to: '/custom-food/$id', params: { id: 'new' }, search: { copy: food.foodId } });
    }
  }

  return (
    <HeadMenu
      label={`Aktionen für ${TITLE[list]}`}
      size="page"
      items={[{ kind: 'paste', label: `„${name}“ als ${NOUN[list]} einfügen`, onSelect: paste }]}
    />
  );
}
