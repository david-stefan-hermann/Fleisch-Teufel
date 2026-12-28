import { useEffect, useState } from 'react';
import { useDb, useFeatures } from '@/app/session';
import { CardActions } from '@/components/CardActions';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { CopyField } from '@/components/CopyField';
import { KeyValueList, KeyValueRow } from '@/components/KeyValueList';
import { NotFoundPage } from '@/components/NotFoundPage';
import { EmptyState, Page, Section, SectionBody } from '@/components/Page';
import { InlineCode, StepList } from '@/components/StepList';
import { SectionToggle } from '@/components/tappable';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent } from '@/components/ui/collapsible';
import { Skeleton } from '@/components/ui/skeleton';
import { useToday } from '@/hooks/data';
import { useDelayed } from '@/hooks/useDelayed';
import { useSubmitting } from '@/hooks/useSubmitting';
import { fmtDateOf } from '@/lib/format';
import {
  fetchGlucoseStatus,
  glucoseApi,
  glucoseUrl,
  refreshGlucoseStatus,
  useGlucoseStatus,
} from '@/lib/glucose';
import { notify } from '@/lib/notify';
import { fmtReceived } from '@/lib/steps';

/**
 * Mehr → Blutzucker, only for accounts with the bolus feature: the access for Zukka, the iPhone app that uploads
 * the readings of the CGM. The twin of Mehr → Schritte (`StepsSettingsPage`): one access per account, its password
 * shown right after it was made and never again.
 */
export function GlucoseSettingsPage() {
  const { bolus } = useFeatures();
  if (!bolus)
    return <NotFoundPage title="Blutzucker" what="Für dieses Konto nicht verfügbar" offline={false} />;
  return <GlucoseAccess />;
}

function GlucoseAccess() {
  const db = useDb();
  const status = useGlucoseStatus();
  const today = useToday();
  const [token, setToken] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<'replace' | 'delete' | null>(null);
  const [guideOpen, setGuideOpen] = useState<boolean | null>(null);
  const { busy, run } = useSubmitting();

  /** The server did not answer; counts only while this device knows no status at all. */
  const [failed, setFailed] = useState(false);
  const slow = useDelayed(status === null && !failed);

  // Also when the app comes back: from Zukka, whose first upload shows here then.
  useEffect(() => {
    const load = () => {
      if (document.visibilityState === 'visible')
        void refreshGlucoseStatus(db).then((s) => setFailed(s === null));
    };
    load();
    window.addEventListener('online', load);
    document.addEventListener('visibilitychange', load);
    return () => {
      window.removeEventListener('online', load);
      document.removeEventListener('visibilitychange', load);
    };
  }, [db]);

  // The guide is open while there is no access (and while its password is on screen), else closed.
  const open = guideOpen ?? (status?.configured === false || token !== null);

  /** "Zugang erstellen": what this device remembers may be old, the access may come from another one. */
  async function createFirst() {
    if ((await fetchGlucoseStatus(db)).configured) setConfirm('replace');
    else await create();
  }

  async function create() {
    const { token: t } = await glucoseApi.createToken();
    setToken(t);
    setConfirm(null);
    await refreshGlucoseStatus(db);
  }

  async function remove() {
    await glucoseApi.deleteToken();
    setToken(null);
    setConfirm(null);
    await refreshGlucoseStatus(db);
    notify('Zugang gelöscht');
  }

  return (
    <Page title="Blutzucker" back="/more" withTabBar={false}>
      <Section title="Zukka">
        {token ? (
          <SectionBody>
            <CopyField label="Passwort" value={token} hint="Nur jetzt sichtbar" />
            <CopyField label="Adresse" value={glucoseUrl()} />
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

      <Collapsible open={open} onOpenChange={setGuideOpen}>
        <Section>
          <SectionToggle>Einrichten</SectionToggle>
          <CollapsibleContent>
            <StepList
              steps={[
                { title: 'Zukka: Einstellungen → Nightscout', detail: 'Nightscout und Upload einschalten' },
                { title: 'URL', detail: 'Adresse von oben · Port leer' },
                { title: <InlineCode>API_SECRET</InlineCode>, detail: 'Passwort von oben · Token leer' },
                { title: 'Verbindung testen' },
              ]}
            />
          </CollapsibleContent>
        </Section>
      </Collapsible>

      <ConfirmDialog
        open={confirm !== null}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={confirm === 'delete' ? 'Zugang löschen?' : 'Zugang ersetzen?'}
        description={
          confirm === 'delete'
            ? 'Zukka kann dann keine Werte mehr senden.'
            : 'Der bisherige Zugang hört sofort auf zu gelten; Zukka braucht das neue Passwort.'
        }
        confirmLabel={confirm === 'delete' ? 'Löschen' : 'Ersetzen'}
        destructive={confirm === 'delete'}
        busy={busy}
        onConfirm={confirm === 'delete' ? remove : create}
      />
    </Page>
  );
}
