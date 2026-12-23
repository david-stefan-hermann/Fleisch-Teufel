import { pinnedFirst } from '@ft/shared';
import { useNavigate } from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { IconAdd, IconMeals } from '@/components/icons';
import { notify } from '@/lib/notify';
import { useDb } from '@/app/session';
import { ListPasteMenu } from '@/features/more/ListPasteMenu';
import { SavedPicture } from '@/components/SavedPicture';
import { EmptyState, Page } from '@/components/Page';
import { ItemList, ItemRow } from '@/components/ItemRow';
import { Button } from '@/components/ui/button';
import { currentMeals } from '@/db/currentFood';
import { startNewMeal } from '@/db/mealDraft';
import { pinKey } from '@/db/pins';
import { deleteRecord, restoreRecord } from '@/db/write';
import { usePinIndex, usePinSnapshot } from '@/hooks/usePins';
import { useRowSwipe } from '@/hooks/useRowSwipe';
import { useSubmitting } from '@/hooks/useSubmitting';
import { fmt0, fmtIngredients } from '@/lib/format';
import { mealKcal } from './logMeal';

/**
 * Mehr → Meals: pinned first, then by name (as `/trainings`); tap opens, swipe left deletes (undo, trash),
 * swipe right copies the meal at 1× and pins it by holding. The order uses the pins as the page opened
 * (`usePinSnapshot`), the marks the live ones.
 */
export function MealsPage() {
  const db = useDb();
  const navigate = useNavigate();
  const { busy, run } = useSubmitting();
  const pinIndex = usePinIndex();
  const swipe = useRowSwipe(pinIndex);
  const atShow = usePinSnapshot(pinIndex, 'mount');
  const byName = useLiveQuery(
    async () =>
      (await currentMeals(db, await db.meals.filter((m) => !m.deleted).toArray())).sort((a, b) =>
        a.name.localeCompare(b.name, 'de', { sensitivity: 'base' }),
      ),
    [db],
  );
  const meals =
    byName &&
    atShow &&
    pinnedFirst(byName, (m) =>
      atShow.keys.has(pinKey({ kind: 'meal', ref: m.id })) ? { name: m.name, uses: 0, lastAt: null } : null,
    );
  return (
    <Page
      title="Meals"
      back="/more"
      withTabBar={false}
      actions={<ListPasteMenu list="meals" />}
      footer={
        <Button
          size="lg"
          busy={busy}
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
            // The same picture as in the food search, the pin as its mark (twin of `/trainings`).
            leading={<SavedPicture kind="meal" photoId={m.photoId} alt="Meal" />}
            title={m.name}
            subtitle={`${fmtIngredients(m.items.length)} · ${m.items.map((i) => i.name).join(', ')}`}
            value={{ value: fmt0(mealKcal(m)), unit: 'kcal' }}
            onPage
            {...swipe.meal(m)}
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
