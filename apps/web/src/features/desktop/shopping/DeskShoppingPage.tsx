import { shoppingListName } from '@ft/shared';
import { useNavigate, useParams } from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useDb } from '@/app/session';
import { DesktopPage } from '@/components/desktop/DesktopPage';
import { IconShopping } from '@/components/icons';
import { EmptyState, Section } from '@/components/Page';
import { readShoppingLists } from '@/db/shopping';
import { notify } from '@/lib/notify';
import { useLeaveShoppingList, useShoppingList } from '@/features/shopping/useShoppingList';
import { ListMain } from './ListMain';
import { ListsCard } from './ListsCard';
import { PrintSheet } from './PrintSheet';
import { useUndoKeys } from './useShoppingKeys';

/** The list looked at last, while the app runs: what `/shopping` shows. */
let last: string | null = null;

/** The shopping lists on a computer: the lists on the left, the chosen one beside. Both addresses show this page. */
export function DeskShoppingPage() {
  const db = useDb();
  const navigate = useNavigate();
  const address = useParams({ strict: false }).listId ?? null;
  const lists = useLiveQuery(() => readShoppingLists(db), [db]);
  const remembered = lists?.some((l) => l.id === last) ? last : null;
  const shown = address ?? remembered ?? lists?.[0]?.id ?? null;
  const [seen, setSeen] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  /** Something of the list beside is marked or chosen. */
  const holds = useRef(false);
  const onHolds = useCallback((on: boolean) => {
    holds.current = on;
  }, []);
  // No toasts on the shopping pages: one from the page before, as the week plan's, goes.
  useEffect(() => void notify.dismiss(), []);
  useEffect(() => {
    if (shown !== null) last = shown;
  }, [shown]);

  const show = (listId: string, replace = false) => {
    setSeen(null);
    void navigate({ to: '/shopping/$listId', params: { listId }, replace });
  };
  const leave = (gone: readonly string[]) => {
    if (shown === null || !gone.includes(shown)) return;
    last = null;
    void navigate({ to: '/shopping', replace: true });
  };
  /** What "Rückgängig" brought back: a list that was gone is shown again. */
  const restored = (id: string) => {
    if (!lists?.some((l) => l.id === id)) show(id, true);
  };
  useUndoKeys(db, shown, (id) => {
    if (id !== null && lists && !lists.some((l) => l.id === id)) {
      // An entry or group of the list shown, or a list that was deleted.
      void db.shoppingLists.get(id).then((l) => (l && !l.deleted ? show(id, true) : setSeen(id)));
    } else setSeen(id);
  });

  return (
    <DesktopPage title="Einkaufslisten">
      {lists && (
        <div className="grid grid-cols-[13rem_minmax(0,1fr)] items-start gap-(--page-gap) xl:grid-cols-[16rem_minmax(0,1fr)] print:block">
          <div className="sticky top-[calc(var(--topbar-h)+var(--page-gap))] min-w-0 print:hidden">
            <ListsCard
              lists={lists}
              shown={shown}
              held={() => holds.current}
              onShow={(id) => show(id)}
              onDeleted={leave}
              onRestored={restored}
              onRename={(id) => {
                if (id !== shown) show(id);
                setRenaming(id);
              }}
            />
          </div>
          {shown === null ? (
            <Section aria-label="Liste" className="mb-0">
              <EmptyState icon={<IconShopping />} title="Noch keine Einkaufslisten" />
            </Section>
          ) : (
            <Shown
              key={shown}
              listId={shown}
              seen={seen}
              onSeen={setSeen}
              renaming={renaming === shown}
              onRenaming={(on) => setRenaming(on ? shown : null)}
              onDeleted={(id) => leave([id])}
              onHolds={onHolds}
            />
          )}
        </div>
      )}
    </DesktopPage>
  );
}

/** One list, keyed by its id: nothing of another one is ever drawn under it. */
function Shown({ listId, ...rest }: Omit<Parameters<typeof ListMain>[0], 'list' | 'view'>) {
  useLeaveShoppingList(listId);
  const found = useShoppingList(listId);
  if (found === undefined) return null;
  if (!found)
    return (
      <Section aria-label="Liste" className="mb-0">
        <EmptyState icon={<IconShopping />} title="Einkaufsliste nicht gefunden" />
      </Section>
    );
  return (
    <>
      <PrintSheet name={found.list ? shoppingListName(found.list) : ''} view={found.view} />
      <ListMain listId={listId} {...found} {...rest} />
    </>
  );
}
