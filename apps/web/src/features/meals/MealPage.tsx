import { useParams, useSearch } from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { useDb } from '@/app/session';
import { NotFoundPage } from '@/components/NotFoundPage';
import { currentMeals } from '@/db/currentFood';
import { newMealPlaceholder, readMealDraft } from '@/db/mealDraft';
import { parseFoodInto } from '@/lib/into';
import { MealEditor } from './MealEditor';
import { MealAddView } from './MealAddView';
import { MealLogEditor } from './MealLogEditor';

/**
 * A saved meal. With day and meal in the URL (food search, tab "Eigene") it is logged with the editor's content
 * (`MealLogEditor`), with `into` as well its ingredients are added to that target instead (`MealAddView`);
 * without them (Mehr → Meals) it is edited (`MealEditor`), also a new meal that has only its draft.
 */
export function MealPage() {
  const { mealId } = useParams({ from: '/authed/meals/$mealId' });
  const search = useSearch({ from: '/authed/meals/$mealId' });
  const db = useDb();
  // Its ingredients with their foods as they are now.
  const meal = useLiveQuery(async () => {
    const stored = await db.meals.get(mealId);
    return stored ? (await currentMeals(db, [stored]))[0]! : null;
  }, [db, mealId]);
  // "Neues Meal": no record yet, only the editor's draft (a pasted one with what it started with).
  const fresh = useLiveQuery(async () => {
    const draft = await readMealDraft(db, mealId);
    return { isNew: draft?.isNew === true, pasted: draft?.pasted ?? null };
  }, [db, mealId]);
  const isNew = fresh?.isNew;

  // Read from the device: nothing while it reads.
  if (meal === undefined || isNew === undefined) return null;
  if (!meal && isNew) return <MealEditor meal={newMealPlaceholder(mealId, fresh?.pasted)} />;
  if (!meal || meal.deleted) return <NotFoundPage title="Meal" what="Meal nicht gefunden" />;
  if (search.date !== undefined && search.meal !== undefined) {
    const place = { date: search.date, mealIndex: search.meal, dm: search.dm };
    const into = parseFoodInto(search.into);
    return into ? (
      <MealAddView key={meal.id} meal={meal} {...place} into={into} />
    ) : (
      <MealLogEditor key={meal.id} meal={meal} {...place} mealName={search.mn} />
    );
  }
  return <MealEditor meal={meal} fromLog={search.from === 'log'} />;
}
