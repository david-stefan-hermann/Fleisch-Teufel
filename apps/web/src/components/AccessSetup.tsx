import { useEffect, useEffectEvent, useState, type ComponentProps, type ReactNode } from 'react';
import { CardActions } from '@/components/CardActions';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { CopyField } from '@/components/CopyField';
import { KeyValueList, KeyValueRow } from '@/components/KeyValueList';
import { EmptyState, Section, SectionBody } from '@/components/Page';
import { StepList } from '@/components/StepList';
import { SectionToggle } from '@/components/tappable';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent } from '@/components/ui/collapsible';
import { Skeleton } from '@/components/ui/skeleton';
import { useToday } from '@/hooks/data';
import { useDelayed } from '@/hooks/useDelayed';
import { useSubmitting } from '@/hooks/useSubmitting';
import { fmtDateOf } from '@/lib/format';
import { notify } from '@/lib/notify';
import { fmtReceived } from '@/lib/steps';

/** What the server tells about an access: whether there is one, since when, and its last use (server time). */
export interface AccessStatus {
  configured: boolean;
  createdAt: number | null;
  lastUsedAt: number | null;
}

/** One step of the setup, see `StepList`. */
export type SetupStep = ComponentProps<typeof StepList>['steps'][number];

/**
 * The one access of an account for a program that sends data to the app (steps, glucose), as the cards of its
 * settings page: create, replace and delete it, its last use, and the setup as numbered steps. The token is shown
 * right after it was made and never again; it lives in this component only. An account has one access per kind and a
 * new one ends the one before, so "Zugang erstellen" asks the server first and replaces only after a question.
 */
export function AccessSetup({
  title,
  status,
  fetchStatus,
  createToken,
  deleteToken,
  tokenFields,
  replaceNote,
  deleteNote,
  action,
  details,
  steps,
}: {
  /** The program or the source of the data ("Zukka", "Apple Health"). */
  title: string;
  /** What this device remembers: undefined while it is read, null when the server never answered (unknown). */
  status: AccessStatus | null | undefined;
  /** Asks the server and remembers the answer, so `status` follows; throws when there is none. */
  fetchStatus: () => Promise<AccessStatus>;
  createToken: () => Promise<{ token: string }>;
  deleteToken: () => Promise<unknown>;
  /** The new token and the address, worded and written like the fields of the program they go into. */
  tokenFields: (token: string) => { secret: { label: string; value: string }; address: string };
  /** What replacing and deleting mean for the program. */
  replaceNote: string;
  deleteNote: string;
  /** A button above the ones of the access, while there is one. */
  action?: ReactNode;
  /** Further cards about the access (its last calls), while there is one and no new token stands on the screen. */
  details?: ReactNode;
  /** The setup in the program (`StepList`). */
  steps: readonly SetupStep[];
}) {
  const today = useToday();
  const [token, setToken] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<'replace' | 'delete' | null>(null);
  const [guideOpen, setGuideOpen] = useState<boolean | null>(null);
  const { busy, run } = useSubmitting();

  /** The server did not answer; counts only while this device knows no status at all. */
  const [failed, setFailed] = useState(false);
  const slow = useDelayed(status === null && !failed);

  /** Offline the status stays what it was. */
  async function refresh() {
    await fetchStatus().then(
      () => setFailed(false),
      () => setFailed(true),
    );
  }

  // Also when the app comes back: from the program, whose first call shows here then.
  const load = useEffectEvent(() => {
    if (document.visibilityState === 'visible') void refresh();
  });
  useEffect(() => {
    const again = () => load();
    again();
    window.addEventListener('online', again);
    document.addEventListener('visibilitychange', again);
    return () => {
      window.removeEventListener('online', again);
      document.removeEventListener('visibilitychange', again);
    };
  }, []);

  // The guide is open while there is no access (and while its token is on screen), else closed.
  const open = guideOpen ?? (status?.configured === false || token !== null);

  /** "Zugang erstellen": what this device remembers may be old, the access may come from another one. */
  async function createFirst() {
    if ((await fetchStatus()).configured) setConfirm('replace');
    else await create();
  }

  async function create() {
    const { token: t } = await createToken();
    setToken(t);
    setConfirm(null);
    await refresh();
  }

  async function remove() {
    await deleteToken();
    setToken(null);
    setConfirm(null);
    await refresh();
    notify('Zugang gelöscht');
  }

  const fields = token === null ? null : tokenFields(token);

  return (
    <>
      <Section title={title}>
        {fields ? (
          <SectionBody>
            {/* The token is nowhere else: a narrow window keeps the page (`app/desktopPlace.ts`). */}
            <span hidden data-holds-page="" />
            <CopyField label={fields.secret.label} value={fields.secret.value} hint="Nur jetzt sichtbar" />
            <CopyField label="Adresse" value={fields.address} />
          </SectionBody>
        ) : status === undefined ? null : status === null ? (
          failed ? (
            <EmptyState compact title="Nur online verfügbar" className="pt-0" />
          ) : (
            slow && (
              <SectionBody aria-busy="true">
                <Skeleton className="h-11" />
              </SectionBody>
            )
          )
        ) : status.configured ? (
          <>
            <KeyValueList>
              <KeyValueRow
                label="Zuletzt empfangen"
                value={status.lastUsedAt ? fmtReceived(status.lastUsedAt, today) : 'noch nie'}
              />
              {status.createdAt && <KeyValueRow label="Eingerichtet" value={fmtDateOf(status.createdAt)} />}
            </KeyValueList>
            <CardActions className="pt-4">
              {action}
              <Button variant="outline" disabled={busy} onClick={() => setConfirm('replace')}>
                Zugang ersetzen
              </Button>
              <Button variant="destructive-outline" disabled={busy} onClick={() => setConfirm('delete')}>
                Zugang löschen
              </Button>
            </CardActions>
          </>
        ) : (
          <>
            <KeyValueList>
              <KeyValueRow label="Zugang" value="nicht eingerichtet" />
            </KeyValueList>
            <CardActions className="pt-4">
              <Button busy={busy} onClick={() => void run(createFirst)}>
                Zugang erstellen
              </Button>
            </CardActions>
          </>
        )}
      </Section>

      {status?.configured && !fields && details}

      <Collapsible open={open} onOpenChange={setGuideOpen}>
        <Section>
          <SectionToggle>Einrichten</SectionToggle>
          <CollapsibleContent>
            <StepList steps={steps} />
          </CollapsibleContent>
        </Section>
      </Collapsible>

      <ConfirmDialog
        open={confirm !== null}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={confirm === 'delete' ? 'Zugang löschen?' : 'Zugang ersetzen?'}
        description={confirm === 'delete' ? deleteNote : replaceNote}
        confirmLabel={confirm === 'delete' ? 'Löschen' : 'Ersetzen'}
        destructive={confirm === 'delete'}
        busy={busy}
        onConfirm={confirm === 'delete' ? remove : create}
      />
    </>
  );
}
