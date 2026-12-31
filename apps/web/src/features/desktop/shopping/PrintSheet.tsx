import type { ShoppingListView } from '@ft/shared';
import { CheckboxRow } from '@/components/ChoiceRows';

/** The slip for the shop: the name, the groups and what is open with boxes, only on paper. */
export function PrintSheet({ name, view }: { name: string; view: ShoppingListView }) {
  const groups = [
    { name: '', entries: view.ungrouped },
    ...view.groups.map((g) => ({ name: g.group.name, entries: g.entries })),
  ]
    .map((g) => ({ name: g.name, open: g.entries.filter((e) => e.doneAt === null) }))
    .filter((g) => g.open.length > 0);
  return (
    <article data-shop-print="" aria-hidden className="hidden print:block">
      <p className="mb-4 text-stat font-semibold">{name}</p>
      <div className="columns-2 gap-10">
        {groups.map((g) => (
          <div key={g.name} className="mb-5 break-inside-avoid">
            {g.name && <p className="mb-1 border-b pb-1 text-sm font-semibold">{g.name}</p>}
            {g.open.map((e) => (
              <CheckboxRow
                key={e.item.id}
                checked={false}
                onCheckedChange={() => {}}
                label={e.item.text}
                className="min-h-8 px-0"
              />
            ))}
          </div>
        ))}
      </div>
    </article>
  );
}
