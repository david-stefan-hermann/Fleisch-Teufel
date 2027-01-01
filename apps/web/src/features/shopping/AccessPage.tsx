import { useState } from 'react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { CopyField } from '@/components/CopyField';
import { IconAccess, IconAdd } from '@/components/icons';
import { ItemList, ItemRow, RowAction } from '@/components/ItemRow';
import { NameDialog } from '@/components/NameDialog';
import { EmptyState, Page, Section, SectionBody } from '@/components/Page';
import { PageSkeleton } from '@/components/PageSkeleton';
import { Button } from '@/components/ui/button';
import { useDelayed } from '@/hooks/useDelayed';
import type { ShoppingAccess } from '@/lib/api';
import { fmtAgo, fmtDateOf } from '@/lib/format';
import { accessName, useAccesses } from './useAccesses';

/**
 * Einkaufslisten → Zugänge: one access per program (Home Assistant, a script), each with a name and ended alone. The
 * token stands here right after it was made and never again. Everything here needs the server.
 */
export function AccessPage() {
  const { accesses, create: createAccess, revoke: revokeAccess } = useAccesses();
  const [made, setMade] = useState<{ id: string; name: string; token: string } | null>(null);
  const [naming, setNaming] = useState(false);
  /** The access "Widerrufen" asks about; it stays while the dialog closes, so its title does. */
  const [ending, setEnding] = useState<ShoppingAccess | null>(null);
  const [endOpen, setEndOpen] = useState(false);
  const slow = useDelayed(accesses === null);

  async function create(name: string) {
    setMade(await createAccess(name));
  }

  async function revoke(access: ShoppingAccess) {
    await revokeAccess(access);
    if (made?.id === access.id) setMade(null);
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
                title={accessName(a)}
                subtitle={
                  a.lastUsedAt
                    ? `Zuletzt benutzt ${fmtAgo(a.lastUsedAt)}`
                    : `Noch nie benutzt · seit ${fmtDateOf(a.createdAt)}`
                }
                trailing={
                  <RowAction
                    aria-label={`„${accessName(a)}“ widerrufen`}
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
        title={`„${ending ? accessName(ending) : ''}“ widerrufen?`}
        description="Das Programm kommt dann nicht mehr an deine Einkaufslisten."
        confirmLabel="Widerrufen"
        destructive
        onConfirm={() => (ending ? revoke(ending) : undefined)}
      />
    </Page>
  );
}
