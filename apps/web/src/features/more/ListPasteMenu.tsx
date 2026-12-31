import { useNavigate } from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { useDb } from '@/app/session';
import { HeadMenu } from '@/components/HeadMenu';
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

/** The list's page title, which names its menu. */
const TITLE: Record<PasteList, string> = {
  meals: 'Meals',
  foods: 'Eigene Lebensmittel',
  trainings: 'Trainings',
  sports: 'Eigene Sportarten',
};

const NOUN: Record<PasteList, string> = {
  meals: 'neues Meal',
  foods: 'neues Lebensmittel',
  trainings: 'neues Training',
  sports: 'neue Sportart',
};

type PasteProps =
  | { list: Exclude<PasteList, 'sports'>; onPasteSport?: never }
  | { list: 'sports'; onPasteSport: (sport: SportPaste) => void };

/** Where an editor opens: the router by default; the desktop variant opens it in a window. */
type Open = (target: {
  to: string;
  params: Record<string, string>;
  search?: Record<string, string>;
}) => unknown;

/**
 * The paste of Mehr → Meals, Eigene Lebensmittel, Trainings and Eigene Sportarten (one piece for all four, so
 * they look and behave the same): the head's ⋯ (`HeadMenu`) with the one item „„…“ als neues … einfügen“, shown only while
 * the clipboard holds something this list takes (`mealSource`, `ownFoodSource` while its own food still
 * exists, `trainingClipboard`, `sportPaste`); paste always lives in a ⋯, never as a head icon (plan
 * 2026-12-koepfe-ein-menue, H1 "Paste"). The item opens the list's "new" editor prefilled with it under the
 * same name; nothing is stored until "Speichern", and an untouched copy leaves without a question.
 * The editor of a sport is the dialog of its page: `onPasteSport` opens it.
 */
export function ListPasteMenu(props: PasteProps) {
  const item = useListPaste(props);
  if (!item) return null;
  return <HeadMenu label={`Aktionen für ${TITLE[props.list]}`} size="page" items={[item]} />;
}

/** The item of that menu, null while the clipboard holds nothing for the list; for a page with a menu of its own. */
export function useListPaste({ list, onPasteSport, open }: PasteProps & { open?: Open }) {
  const db = useDb();
  const navigate = useNavigate();
  const go: Open = open ?? ((target) => navigate(target as never));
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
      await go({ to: '/meals/$mealId', params: { mealId } });
    } else if (training) {
      const templateId = await startNewTraining(db, await trainingPaste(db, training));
      await go({ to: '/trainings/$templateId', params: { templateId } });
    } else if (food) {
      await go({ to: '/custom-food/$id', params: { id: 'new' }, search: { copy: food.foodId } });
    } else if (sport) {
      onPasteSport?.(sport);
    }
  }

  return { kind: 'paste' as const, label: `„${name}“ als ${NOUN[list]} einfügen`, onSelect: paste };
}
