import { MAX_SHOPPING_LIST_NAME, shoppingListName, type ShoppingList } from '@ft/shared';
import { useLiveQuery } from 'dexie-react-hooks';
import { useRef, useState } from 'react';
import { useDb } from '@/app/session';
import { NewName } from '@/components/desktop/NewName';
import { pickState, usePick } from '@/components/desktop/pick';
import { SelectionMenu } from '@/components/desktop/SelectionMenu';
import { useShell } from '@/features/desktop/frame/shellContext';
import { IconAccess, IconSelect } from '@/components/icons';
import { Section } from '@/components/Page';
import { RowButton } from '@/components/tappable';
import {
  deleteShoppingLists,
  moveShoppingLists,
  readShoppingCounts,
  renameShoppingList,
  startNewShoppingList,
} from '@/db/shopping';
import { ALL_LISTS, attempt, remember } from '@/features/shopping/actions';
import { useShoppingUndo } from '@/features/shopping/useShoppingUndo';
import { fmt0 } from '@/lib/format';
import { cn } from '@/lib/utils';
import { dragList } from './shopDrag';

/** "Deine Listen": open, choose, mark, order by dragging, delete, a new one by its name. */
export function ListsCard({
  lists,
  shown,
  held,
  onShow,
  onDeleted,
  onRestored,
  onRename,
}: {
  lists: readonly ShoppingList[];
  /** The list beside. */
  shown: string | null;
  /** Something of the list beside is marked or chosen, read at the key. */
  held: () => boolean;
  onShow: (listId: string) => void;
  onDeleted: (listIds: readonly string[]) => void;
  /** A list came back or changed by "Rückgängig" or "Wiederholen". */
  onRestored: (listId: string) => void;
  /** A double click names the list in the head of its card. */
  onRename: (listId: string) => void;
}) {
  const db = useDb();
  const shell = useShell();
  const counts = useLiveQuery(() => readShoppingCounts(db), [db]);
  const [marked, setMarked] = useState<ReadonlySet<string>>(new Set());
  const pick = usePick({ selected: marked, onChange: setMarked, chosen: shown });
  const [undo, redo] = useShoppingUndo(ALL_LISTS, (id) => id !== null && onRestored(String(id)));
  const acting = lists.filter((l) => marked.has(l.id));
  /** The list whose row got the focus by the keyboard: only there Delete means it. */
  const byKey = useRef<string | null>(null);

  async function remove(gone: readonly ShoppingList[]) {
    const ids = gone.map((l) => l.id);
    const step = await attempt(ALL_LISTS, () => deleteShoppingLists(db, ids));
    if (!step) return;
    remember(
      db,
      ALL_LISTS,
      gone.length === 1 ? `„${shoppingListName(gone[0]!)}“ gelöscht` : `${fmt0(gone.length)} Listen gelöscht`,
      step,
    );
    setMarked(new Set());
    onDeleted(ids);
  }

  async function move(id: string, before: string | null) {
    const moved = marked.has(id) ? lists.filter((l) => marked.has(l.id)).map((l) => l.id) : [id];
    if (before !== null && moved.includes(before)) return;
    const order = lists.map((l) => l.id).filter((k) => !moved.includes(k));
    order.splice(before === null ? order.length : order.indexOf(before), 0, ...moved);
    if (order.join() === lists.map((l) => l.id).join()) return;
    const step = await attempt(ALL_LISTS, () => moveShoppingLists(db, order, moved));
    remember(db, ALL_LISTS, 'Reihenfolge geändert', step);
  }

  return (
    <Section
      title="Deine Listen"
      className="mb-0"
      action={
        <SelectionMenu
          count={marked.size}
          onClear={() => setMarked(new Set())}
          items={[
            {
              kind: 'destructive',
              label: 'Ausgewählte löschen',
              onSelect: () => remove(acting),
            },
          ]}
          tile={{
            label: 'Aktionen für Einkaufslisten',
            items: [
              undo,
              redo,
              lists.length > 0 && {
                kind: 'view',
                icon: IconSelect,
                label: 'Alle auswählen',
                onSelect: () => setMarked(new Set(lists.map((l) => l.id))),
              },
              {
                kind: 'view',
                icon: IconAccess,
                label: 'Zugänge',
                onSelect: () => shell.openPhone({ to: '/shopping/access' }),
              },
            ],
          }}
        />
      }
    >
      <ul
        role="list"
        aria-label="Einkaufslisten"
        data-shop-lists=""
        className="divide-y divide-border/70 [&_button]:min-h-11!"
      >
        {lists.map((l) => {
          const name = shoppingListName(l);
          const open = counts?.get(l.id)?.open ?? 0;
          return (
            <li key={l.id} data-list={l.id}>
              <RowButton
                data-pick={l.id}
                aria-current={l.id === shown || undefined}
                {...pickState({ chosen: l.id === shown, marked: marked.has(l.id) })}
                className={cn('gap-2 text-sm', l.id === shown && 'font-semibold')}
                onFocus={(e) => {
                  byKey.current = e.currentTarget.matches(':focus-visible') ? l.id : null;
                }}
                onPointerDown={(e) => {
                  byKey.current = null;
                  pick.press(e, l.id);
                  const row = e.currentTarget.closest<HTMLElement>('[data-list]');
                  if (row) dragList(e, row, name, (before) => void move(l.id, before));
                }}
                onClick={(e) => {
                  if (pick.click(e, l.id)) return;
                  pick.from(l.id);
                  onShow(l.id);
                }}
                onDoubleClick={() => marked.size === 0 && onRename(l.id)}
                onKeyDown={(e) => {
                  if (e.key === ' ') {
                    e.preventDefault();
                    if (!e.repeat) pick.toggle(l.id);
                  } else if (e.key === 'Delete' || e.key === 'Backspace') {
                    // Not meant for the list: the key goes on to the entries beside.
                    if (held() || (marked.size === 0 && byKey.current !== l.id)) return;
                    e.preventDefault();
                    if (!e.repeat) void remove(marked.has(l.id) || byKey.current !== l.id ? acting : [l]);
                  }
                }}
              >
                <span className="min-w-0 flex-1 truncate" title={name}>
                  {name}
                </span>
                <span className="tabular text-xs font-normal text-muted-foreground">{fmt0(open)}</span>
              </RowButton>
            </li>
          );
        })}
      </ul>
      <div className="border-t border-border/70 p-2">
        <NewName
          label="Neue Liste"
          field="Name der Liste"
          maxLength={MAX_SHOPPING_LIST_NAME}
          onAdd={async (name) => {
            const id = await attempt(ALL_LISTS, async () => {
              const made = await startNewShoppingList(db);
              await renameShoppingList(db, made, name);
              return made;
            });
            if (id) onShow(id);
          }}
        />
      </div>
    </Section>
  );
}
