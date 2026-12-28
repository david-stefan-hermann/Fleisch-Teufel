import { get, N, pinnedFirst } from '@ft/shared';
import { Link } from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { IconAdd, IconOwnFood } from '@/components/icons';
import { ItemList, ItemRow } from '@/components/ItemRow';
import { useDb } from '@/app/session';
import { ListPasteMenu } from '@/features/more/ListPasteMenu';
import { EmptyState, Page } from '@/components/Page';
import { Button } from '@/components/ui/button';
import { pinKey } from '@/db/pins';
import { deleteRecord, restoreRecord } from '@/db/write';
import { notify } from '@/lib/notify';
import { customToFood, rowFoodAmount } from '@/foods/foodService';
import { useUserPortions } from '@/hooks/data';
import { usePinIndex, usePinSnapshot } from '@/hooks/usePins';
import { useRowSwipe } from '@/hooks/useRowSwipe';
import { compareByName, fmt0 } from '@/lib/format';

/**
 * Mehr → Eigene Lebensmittel: pinned first, then by name (as `/meals`); swipe right copies a food at its
 * default portion and pins it by holding; swipe left deletes it with undo (the twin of `/meals` and
 * `/trainings`, plan 2026-12-angleichung D1).
 */
export function CustomFoodsPage() {
  const db = useDb();
  const pinIndex = usePinIndex();
  const userPortions = useUserPortions();
  const swipe = useRowSwipe(pinIndex);
  const atShow = usePinSnapshot(pinIndex, 'mount');
  const byName = useLiveQuery(
    async () => (await db.customFoods.filter((f) => !f.deleted).toArray()).sort(compareByName),
    [db],
  );
  const foods =
    byName &&
    atShow &&
    pinnedFirst(byName, (f) =>
      atShow.keys.has(pinKey({ kind: 'food', ref: f.id })) ? { name: f.name, uses: 0, lastAt: null } : null,
    );
  return (
    <Page
      title="Eigene Lebensmittel"
      back="/more"
      withTabBar={false}
      actions={<ListPasteMenu list="foods" />}
      footer={
        <Button size="lg" asChild>
          <Link to="/custom-food/$id" params={{ id: 'new' }}>
            <IconAdd aria-hidden /> Neues Lebensmittel
          </Link>
        </Button>
      }
    >
      {foods?.length === 0 && <EmptyState icon={<IconOwnFood />} title="Noch keine eigenen Lebensmittel" />}
      <ItemList onPage label="Eigene Lebensmittel">
        {foods?.map((f) => (
          <ItemRow
            key={f.id}
            to={{ to: '/custom-food/$id', params: { id: f.id } }}
            title={f.name}
            subtitle={[f.brand, f.barcode].filter(Boolean).join(' · ') || 'Eigenes Lebensmittel'}
            value={{ value: fmt0(get(f.nutrients, N.kcal)), unit: `kcal/100\u00a0${f.unit}` }}
            onPage
            {...swipe.food(
              customToFood(f),
              rowFoodAmount(customToFood(f), undefined, userPortions.get(f.id)),
            )}
            deleteLabel={`${f.name} löschen`}
            onDelete={async () => {
              await deleteRecord(db, 'customFoods', f.id);
              notify.undo(`„${f.name}“ gelöscht`, () => void restoreRecord(db, 'customFoods', f.id));
            }}
          />
        ))}
      </ItemList>
    </Page>
  );
}
