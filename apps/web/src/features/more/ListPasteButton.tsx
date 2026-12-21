import { useNavigate } from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { useDb } from '@/app/session';
import { IconPaste } from '@/components/icons';
import { Button } from '@/components/ui/button';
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
import { useSubmitting } from '@/hooks/useSubmitting';

/** The three lists under "Mehr" that take what was copied as a new thing of their own. */
export type PasteList = 'meals' | 'foods' | 'trainings';

const NOUN: Record<PasteList, string> = {
  meals: 'neues Meal',
  foods: 'neues Lebensmittel',
  trainings: 'neues Training',
};

/**
 * The paste icon in the head of Mehr → Meals, Eigene Lebensmittel and Trainings (one piece for all
 * three, so they look and behave the same): shown while the clipboard holds something this list takes
 * (`mealSource`, `ownFoodSource` while its own food still exists, `trainingClipboard`), the twin of the
 * paste icon of a diary meal. A tap
 * opens the list's "new" editor prefilled with it under the same name; nothing is stored until
 * "Speichern", and an untouched copy leaves without a question.
 */
export function ListPasteButton({ list }: { list: PasteList }) {
  const db = useDb();
  const navigate = useNavigate();
  const clip = useClipboard();
  const { run, busy } = useSubmitting();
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
    <Button
      variant="ghost"
      size="icon"
      aria-label={`„${name}“ als ${NOUN[list]} einfügen`}
      busy={busy}
      onClick={() => void run(paste)}
    >
      <IconPaste className="text-primary" aria-hidden />
    </Button>
  );
}
