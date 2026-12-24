import { MAX_SORT_ITEMS, placedEntries, type ShoppingItem, type ShoppingListView } from '@ft/shared';
import type { UserDb } from '@/db/dexie';
import { applyShoppingSort, readShoppingList } from '@/db/shopping';
import { ApiError, endpoints, MessageError } from '@/lib/api';
import { fmt0 } from '@/lib/format';
import { remember } from './actions';

/** What the AI can sort: the entries in their place, ticked ones too, whose text says something (not "Fotos", made for photos alone). */
export const sortableItems = (view: ShoppingListView): ShoppingItem[] =>
  placedEntries(view)
    .map((e) => e.item)
    .filter((item) => !item.autoNamed);

/** The refusals whose general words speak of a photo (`errorMessage`), in words that fit a list. */
const MESSAGES: Record<string, string> = {
  refused: 'Die KI hat das Sortieren abgelehnt',
  too_large: 'Die Liste ist zu lang zum Sortieren',
  validation: 'Die Liste lässt sich nicht sortieren',
  ai_timeout: 'Das Sortieren hat zu lange gedauert und wurde abgebrochen',
  no_result: 'Die KI hat kein brauchbares Ergebnis geliefert. Versuche es erneut',
};

/**
 * "Mit KI gruppieren und sortieren": sends the entries in their place (`only`: of these) and every group, and applies the answer
 * to the list as it is then. What was changed, put away or deleted while the AI worked stays (`applyShoppingSort`). Nothing
 * is repeated by itself: a request that timed out may have been paid for. Throws what `errorMessage` can say.
 */
export async function sortWithAi(
  db: UserDb,
  listId: string,
  only: ReadonlySet<string> | null,
): Promise<void> {
  // Read now, not from the page: a change that was just saved counts as sent.
  const found = await readShoppingList(db, listId);
  if (!found) return;
  const { view } = found;
  const items = sortableItems(view).filter((i) => !only || only.has(i.id));
  if (items.length === 0) return;
  if (items.length > MAX_SORT_ITEMS)
    throw new MessageError(`Mehr als ${fmt0(MAX_SORT_ITEMS)} Einträge auf einmal gehen nicht`);
  const groups = new Set(view.allGroups.map((g) => g.id));
  const answer = await endpoints
    .sortShopping({
      items: items.map(({ id, text, groupId }) => ({
        id,
        text,
        groupId: groupId !== null && groups.has(groupId) ? groupId : null,
      })),
      groups: view.allGroups.map(({ id, name }) => ({ id, name })),
    })
    .catch((e: unknown) => {
      throw e instanceof ApiError && MESSAGES[e.code] ? new MessageError(MESSAGES[e.code]) : e;
    });
  const sent = new Map(items.map((i) => [i.id, i.updatedAt]));
  const { sorted, undo } = await applyShoppingSort(db, listId, answer.groups, sent);
  // Everything it was asked for has changed meanwhile. A list that was in order already shows it itself.
  if (sorted === 0) throw new MessageError('Nichts sortiert');
  remember(db, listId, sorted === 1 ? '1 Eintrag sortiert' : `${fmt0(sorted)} Einträge sortiert`, undo);
}
