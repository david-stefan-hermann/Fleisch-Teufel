import { useNavigate } from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { IconAdd, IconMeals } from '@/components/icons';
import { notify } from '@/lib/notify';
import { useDb } from '@/app/session';
import { MealPhoto } from '@/components/MealPhoto';
import { EmptyState, Page } from '@/components/Page';
import { ItemList, ItemRow } from '@/components/ItemRow';
import { Button } from '@/components/ui/button';
import { startNewMeal } from '@/db/mealDraft';
import { deleteRecord, restoreRecord } from '@/db/write';
import { useSubmitting } from '@/hooks/useSubmitting';
import { fmt0, fmtIngredients } from '@/lib/format';
import { mealKcal } from './logMeal';

export function MealsPage() {
  const db = useDb();
  const navigate = useNavigate();
  const { busy, run } = useSubmitting();
  const meals = useLiveQuery(
    async () =>
      (await db.meals.filter((m) => !m.deleted).toArray()).sort((a, b) =>
        a.name.localeCompare(b.name, 'de', { sensitivity: 'base' }),
      ),
    [db],
  );
  return (
    <Page
      title="Meals"
      back="/more"
      withTabBar={false}
      footer={
        <Button
          size="lg"
          disabled={busy}
          onClick={() =>
            void run(async () => {
              const mealId = await startNewMeal(db);
              await navigate({ to: '/meals/$mealId', params: { mealId } });
            })
          }
        >
          <IconAdd aria-hidden /> Neues Meal
        </Button>
      }
    >
      {meals?.length === 0 && <EmptyState icon={<IconMeals />} title="Noch keine Meals" />}
      <ItemList onPage label="Meals">
        {meals?.map((m) => (
          <ItemRow
            key={m.id}
            to={{ to: '/meals/$mealId', params: { mealId: m.id } }}
            leading={<MealPhoto photoId={m.photoId} alt="" className="size-12 rounded-md" />}
            title={m.name}
            subtitle={`${fmtIngredients(m.items.length)} · ${m.items.map((i) => i.name).join(', ')}`}
            value={{ value: fmt0(mealKcal(m)), unit: 'kcal' }}
            onPage
            deleteLabel={`${m.name} löschen`}
            onDelete={async () => {
              await deleteRecord(db, 'meals', m.id);
              notify.undo(`„${m.name}“ gelöscht`, () => void restoreRecord(db, 'meals', m.id));
            }}
          />
        ))}
      </ItemList>
    </Page>
  );
}
