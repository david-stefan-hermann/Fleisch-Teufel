import { useCallback, useEffect, useState } from 'react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { CopyField } from '@/components/CopyField';
import { IconAccess, IconAdd } from '@/components/icons';
import { ItemList, ItemRow, RowAction } from '@/components/ItemRow';
import { NameDialog } from '@/components/NameDialog';
import { EmptyState, Page, Section, SectionBody } from '@/components/Page';
import { PageSkeleton } from '@/components/PageSkeleton';
import { Button } from '@/components/ui/button';
import { useDelayed } from '@/hooks/useDelayed';
import { ApiError, endpoints, type ShoppingAccess } from '@/lib/api';
import { fmtAgo, fmtDateOf } from '@/lib/format';
import { notify } from '@/lib/notify';

const nameOf = (access: ShoppingAccess) => access.name || 'Ohne Namen';

/**
 * Einkaufslisten → Zugänge: one access per program (Home Assistant, a script), each with a name and ended alone. The
 * token stands here right after it was made and never again. Everything here needs the server.
 */
export function AccessPage() {
  const [accesses, setAccesses] = useState<ShoppingAccess[] | null | 'offline'>(null);
  const [made, setMade] = useState<{ id: string; name: string; token: string } | null>(null);
  const [naming, setNaming] = useState(false);
  /** The access "Widerrufen" asks about; it stays while the dialog closes, so its title does. */
  const [ending, setEnding] = useState<ShoppingAccess | null>(null);
  const [endOpen, setEndOpen] = useState(false);
  const slow = useDelayed(accesses === null);

  const load = useCallback(
    () =>
      endpoints.shoppingAccesses().then(
        (r) => setAccesses(r.tokens),
        // What is on the screen stays; only a first load without an answer says so.
        () => setAccesses((now) => now ?? 'offline'),
      ),
    [],
  );
  useEffect(() => {
    void load();
    const again = () => void load();
    window.addEventListener('online', again);
    return () => window.removeEventListener('online', again);
  }, [load]);

  async function create(name: string) {
    try {
      setMade(await endpoints.createShoppingAccess(name));
    } finally {
      // Also after a lost answer: an access that exists has to be seen, or nobody could end it.
      await load();
    }
  }

  async function revoke(access: ShoppingAccess) {
    await endpoints.deleteShoppingAccess(access.id).catch((e: unknown) => {
      // Ended on another device already.
      if (!(e instanceof ApiError && e.status === 404)) throw e;
    });
    setAccesses((list) => (Array.isArray(list) ? list.filter((a) => a.id !== access.id) : list));
    if (made?.id === access.id) setMade(null);
    notify('Zugang widerrufen');
  }

  if (accesses === null) return slow ? <PageSkeleton title="Zugänge" /> : null;
  return (
    <Page
      title="Zugänge"
      back="/shopping"
      withTabBar={false}
      footer={
        accesses !== 'offline' && (
          <Button size="lg" onClick={() => setNaming(true)}>
            <IconAdd aria-hidden /> Neuer Zugang
          </Button>
        )
      }
    >
      {made && (
        <Section title={made.name}>
          <SectionBody>
            <CopyField label="Zugang" value={made.token} hint="Nur jetzt sichtbar" />
            <CopyField label="Adresse" value={`${window.location.origin}/api/shopping`} />
          </SectionBody>
        </Section>
      )}
      {accesses === 'offline' ? (
        <EmptyState icon={<IconAccess />} title="Nur online verfügbar" />
      ) : accesses.length === 0 ? (
        <EmptyState icon={<IconAccess />} title="Noch keine Zugänge" />
      ) : (
        <Section>
          <ItemList label="Zugänge">
            {accesses.map((a) => (
              <ItemRow
                key={a.id}
                title={nameOf(a)}
                subtitle={
                  a.lastUsedAt
                    ? `Zuletzt benutzt ${fmtAgo(a.lastUsedAt)}`
                    : `Noch nie benutzt · seit ${fmtDateOf(a.createdAt)}`
                }
                trailing={
                  <RowAction
                    aria-label={`„${nameOf(a)}“ widerrufen`}
                    onClick={() => {
                      setEnding(a);
                      setEndOpen(true);
                    }}
                  >
                    Widerrufen
                  </RowAction>
                }
              />
            ))}
          </ItemList>
        </Section>
      )}
      <NameDialog
        open={naming}
        onOpenChange={setNaming}
        title="Neuer Zugang"
        confirmLabel="Zugang erstellen"
        defaultName=""
        maxLength={60}
        placeholder="z. B. Home Assistant"
        onConfirm={create}
      />
      <ConfirmDialog
        open={endOpen}
        onOpenChange={setEndOpen}
        title={`„${ending ? nameOf(ending) : ''}“ widerrufen?`}
        description="Das Programm kommt dann nicht mehr an deine Einkaufslisten."
        confirmLabel="Widerrufen"
        destructive
        onConfirm={() => (ending ? revoke(ending) : undefined)}
      />
    </Page>
  );
}
