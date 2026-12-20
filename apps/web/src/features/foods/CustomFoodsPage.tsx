import { get, N } from '@ft/shared';
import { Link } from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { IconAdd, IconOwnFood } from '@/components/icons';
import { ItemList, ItemRow } from '@/components/ItemRow';
import { useDb } from '@/app/session';
import { EmptyState, Page } from '@/components/Page';
import { Button } from '@/components/ui/button';
import { fmt0 } from '@/lib/format';

export function CustomFoodsPage() {
  const db = useDb();
  const foods = useLiveQuery(() => db.customFoods.filter((f) => !f.deleted).sortBy('name'), [db]);
  return (
    <Page
      title="Eigene Lebensmittel"
      back="/more"
      withTabBar={false}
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
          />
        ))}
      </ItemList>
    </Page>
  );
}
