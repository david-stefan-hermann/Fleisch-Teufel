import { get, N, pinnedFirst } from '@ft/shared';
import { Link } from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { IconAdd, IconOwnFood } from '@/components/icons';
import { ItemList, ItemRow } from '@/components/ItemRow';
import { useDb } from '@/app/session';
import { ListPasteButton } from '@/features/more/ListPasteButton';
import { EmptyState, Page } from '@/components/Page';
import { Button } from '@/components/ui/button';
import { pinKey } from '@/db/pins';
import { customToFood, rowFoodAmount } from '@/foods/foodService';
import { usePinIndex, usePinSnapshot } from '@/hooks/usePins';
import { useRowSwipe } from '@/hooks/useRowSwipe';
import { fmt0 } from '@/lib/format';

/**
 * Mehr → Eigene Lebensmittel: pinned first, then by name (as `/meals`); swipe right copies a food at its
 * default portion and pins it by holding (no left swipe: deleting is in the editor).
 */
export function CustomFoodsPage() {
  const db = useDb();
  const pinIndex = usePinIndex();
  const swipe = useRowSwipe(pinIndex);
  const atShow = usePinSnapshot(pinIndex, 'mount');
  const byName = useLiveQuery(() => db.customFoods.filter((f) => !f.deleted).sortBy('name'), [db]);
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
      actions={<ListPasteButton list="foods" />}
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
            {...swipe.food(customToFood(f), rowFoodAmount(customToFood(f)))}
          />
        ))}
      </ItemList>
    </Page>
  );
}
