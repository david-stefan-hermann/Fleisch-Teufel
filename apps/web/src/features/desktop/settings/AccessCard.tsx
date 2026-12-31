import { useState } from 'react';
import { CardActions } from '@/components/CardActions';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { CopyField } from '@/components/CopyField';
import { NewName } from '@/components/desktop/NewName';
import { PartsCard } from '@/components/desktop/PartsCard';
import { KeyValueList, KeyValueRow } from '@/components/KeyValueList';
import { EmptyState, Section, SectionBody } from '@/components/Page';
import { Button } from '@/components/ui/button';
import { accessName, useAccesses } from '@/features/shopping/useAccesses';
import { useToday } from '@/hooks/data';
import { ApiError, type ShoppingAccess } from '@/lib/api';
import { fmtDateOf } from '@/lib/format';
import { notify } from '@/lib/notify';
import { fmtReceived } from '@/lib/steps';

type Named = Pick<ShoppingAccess, 'id' | 'name'>;

/**
 * The accesses of other programs to the shopping lists (on the phone the page "Zugänge"), each looking like the one access of
 * the steps and of the glucose (`AccessSetup`). A new token stands in the place of the figures until the page is left.
 */
export function AccessCard() {
  const today = useToday();
  const { accesses, create, revoke } = useAccesses();
  /** The tokens made since the page opened. */
  const [made, setMade] = useState<readonly (Named & { token: string })[]>([]);
  /** Stays while the dialog closes, so its title does. */
  const [ask, setAsk] = useState<{ what: 'replace' | 'delete'; access: Named } | null>(null);
  const [open, setOpen] = useState(false);

  async function make(name: string, replaces?: string) {
    const others = (list: typeof made) => list.filter((m) => m.id !== replaces);
    try {
      const token = await create(name, replaces);
      setMade((list) => [token, ...others(list)]);
    } catch (e) {
      // Replaced or deleted meanwhile (another tab, an answer that got lost): nothing was made.
      if (!replaces || !(e instanceof ApiError && e.status === 404)) throw e;
      setMade(others);
      notify('Diesen Zugang gibt es nicht mehr');
    }
  }
  const question = (what: 'replace' | 'delete', access: Named) => {
    setAsk({ what, access });
    setOpen(true);
  };
  const deleting = ask?.what === 'delete';
  const known = Array.isArray(accesses) ? accesses : [];
  // A token whose access the server could not list yet is shown all the same: there is no second time.
  const rows: (Named & Partial<ShoppingAccess>)[] = [
    ...made.filter((m) => !known.some((a) => a.id === m.id)),
    ...known,
  ];

  return (
    <PartsCard title="Zugang zu Einkaufslisten">
      {accesses === 'offline' && rows.length === 0 && (
        <Section aria-label="Zugänge">
          <EmptyState compact title="Nur online verfügbar" />
        </Section>
      )}
      {Array.isArray(accesses) && rows.length === 0 && (
        <Section aria-label="Zugänge">
          <KeyValueList>
            <KeyValueRow label="Zugang" value="nicht eingerichtet" />
          </KeyValueList>
        </Section>
      )}
      {rows.map((a) => {
        const token = made.find((m) => m.id === a.id)?.token;
        return (
          <Section key={a.id} title={accessName(a)}>
            {token ? (
              <SectionBody>
                {/* The token is nowhere else: a narrow window keeps the page (`app/desktopPlace.ts`). */}
                <span hidden data-holds-page="" />
                <CopyField label="Zugang" value={token} hint="Nur jetzt sichtbar" />
                <CopyField label="Adresse" value={`${window.location.origin}/api/shopping`} />
              </SectionBody>
            ) : (
              <>
                <KeyValueList>
                  <KeyValueRow
                    label="Zuletzt benutzt"
                    value={a.lastUsedAt ? fmtReceived(a.lastUsedAt, today) : 'noch nie'}
                  />
                  {a.createdAt && <KeyValueRow label="Eingerichtet" value={fmtDateOf(a.createdAt)} />}
                </KeyValueList>
                <CardActions className="pt-4">
                  <Button variant="outline" onClick={() => question('replace', a)}>
                    Zugang ersetzen
                  </Button>
                  <Button variant="destructive-outline" onClick={() => question('delete', a)}>
                    Zugang löschen
                  </Button>
                </CardActions>
              </>
            )}
          </Section>
        );
      })}
      {accesses !== null && accesses !== 'offline' && (
        <Section aria-label="Neuer Zugang">
          <SectionBody>
            <NewName
              label="Neuer Zugang"
              field="Name, z. B. Home Assistant"
              maxLength={60}
              onAdd={(name) => make(name)}
            />
          </SectionBody>
        </Section>
      )}
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={`„${ask ? accessName(ask.access) : ''}“ ${deleting ? 'löschen' : 'ersetzen'}?`}
        description={
          deleting
            ? 'Das Programm kommt dann nicht mehr an deine Einkaufslisten.'
            : 'Der bisherige Zugang hört sofort auf zu gelten; das Programm braucht den neuen.'
        }
        confirmLabel={deleting ? 'Löschen' : 'Ersetzen'}
        destructive={deleting}
        onConfirm={async () => {
          if (!ask) return;
          if (!deleting) return make(accessName(ask.access), ask.access.id);
          await revoke(ask.access);
          notify('Zugang gelöscht');
        }}
      />
    </PartsCard>
  );
}
