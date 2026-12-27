import { DEFAULT_STEPS_MINIMUM } from '@ft/shared';
import { IconRefresh } from '@/components/icons';
import { useEffect, useRef, useState } from 'react';
import { notify } from '@/lib/notify';
import { InlineCode, StepList } from '@/components/StepList';
import { SectionToggle } from '@/components/tappable';
import { isAndroid, isIos } from '@/app/pwa';
import { useSession } from '@/app/session';
import { CardActions } from '@/components/CardActions';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { CopyField } from '@/components/CopyField';
import { NumberField } from '@/components/NumberField';
import { ItemList, ItemRow } from '@/components/ItemRow';
import { KeyValueList, KeyValueRow } from '@/components/KeyValueList';
import { EmptyState, Page, Section, SectionBody } from '@/components/Page';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent } from '@/components/ui/collapsible';
import { Skeleton } from '@/components/ui/skeleton';
import { saveSettings } from '@/db/settings';
import { fetchSteps } from '@/features/steps/StepsRefreshButton';
import { useSettings, useToday } from '@/hooks/data';
import { useDelayed } from '@/hooks/useDelayed';
import { useSubmitting } from '@/hooks/useSubmitting';
import { fmt0, fmtDateOf } from '@/lib/format';
import {
  fetchStepsStatus,
  fmtReceived,
  refreshStepsStatus,
  stepsApi,
  stepsHealthConnectUrl,
  stepsImportUrl,
  STEPS_SHORTCUT_NAME,
  useStepsRunning,
  useStepsStatus,
} from '@/lib/steps';

/** Calls listed under "Letzte Abrufe" (the server keeps a few more). */
const RECENT_SHOWN = 5;

/**
 * Mehr → Schritte: the personal access for what sends the steps (the iOS shortcut from Apple Health,
 * HC Webhook from Health Connect on Android), the minimum from which a day gets an entry, and the
 * setup as numbered steps (done by hand once, like the iOS install). The token is shown right after
 * it was made, never again. An account has one access, so making one ends the one before: it is only made
 * once the server said that there is none.
 */
export function StepsSettingsPage() {
  const { db, sync } = useSession();
  const status = useStepsStatus();
  const today = useToday();
  const running = useStepsRunning();
  const [token, setToken] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<'replace' | 'delete' | null>(null);
  const [guideOpen, setGuideOpen] = useState<boolean | null>(null);
  const { busy, run } = useSubmitting();
  const ios = isIos();
  const android = isAndroid();
  const sender = android ? 'HC Webhook' : 'Der Kurzbefehl';

  /** The server did not answer; counts only while this device knows no status at all. */
  const [failed, setFailed] = useState(false);
  const slow = useDelayed(status === null && !failed);

  useEffect(() => {
    const load = () => void refreshStepsStatus(db).then((s) => setFailed(s === null));
    load();
    window.addEventListener('online', load);
    return () => window.removeEventListener('online', load);
  }, [db]);

  const configured = !!status?.configured;
  // The guide is open while there is no access (and while its token is on screen), else closed.
  const open = guideOpen ?? (status?.configured === false || token !== null);

  /** "Zugang erstellen": what this device remembers may be old, the access may come from another one. */
  async function createFirst() {
    if ((await fetchStepsStatus(db)).configured) setConfirm('replace');
    else await create();
  }

  async function create() {
    const { token: t } = await stepsApi.createToken();
    setToken(t);
    setConfirm(null);
    await refreshStepsStatus(db);
  }

  async function remove() {
    await stepsApi.deleteToken();
    setToken(null);
    setConfirm(null);
    await refreshStepsStatus(db);
    notify('Zugang gelöscht');
  }

  return (
    <Page title="Schritte" back="/more" withTabBar={false}>
      <Section title={android ? 'Health Connect' : 'Apple Health'}>
        {token ? (
          <SectionBody>
            <CopyField
              label={android ? 'Wert' : 'Zugang'}
              value={android ? `Bearer ${token}` : token}
              hint="Nur jetzt sichtbar"
            />
            <CopyField label="Adresse" value={android ? stepsHealthConnectUrl() : stepsImportUrl()} />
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
        ) : configured ? (
          <>
            <KeyValueList>
              <KeyValueRow
                label="Zuletzt empfangen"
                value={status.lastUsedAt ? fmtReceived(status.lastUsedAt, today) : 'noch nie'}
              />
              {status.createdAt && <KeyValueRow label="Eingerichtet" value={fmtDateOf(status.createdAt)} />}
            </KeyValueList>
            <CardActions className="pt-4">
              {ios && (
                <Button busy={running} onClick={() => void fetchSteps(db, () => sync.sync())}>
                  {!running && <IconRefresh aria-hidden />}
                  Jetzt abrufen
                </Button>
              )}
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

      {configured && !token && status?.recent && status.recent.length > 0 && (
        <Section title="Letzte Abrufe">
          <ItemList label="Letzte Abrufe">
            {status.recent.slice(0, RECENT_SHOWN).map((r) => (
              <ItemRow
                key={r.at}
                title={<span className="tabular">{fmtReceived(r.at, today)}</span>}
                subtitle={
                  r.error
                    ? 'nicht übernommen'
                    : `${fmt0(r.days)} ${r.days === 1 ? 'Tag' : 'Tage'} · ${fmt0(r.written)} geändert · ${fmt0(r.withDistance)} mit Strecke`
                }
                lines={(r.error ? [r.error] : r.warnings).map((text) => ({
                  text,
                  tone: r.error ? ('error' as const) : ('warn' as const),
                }))}
              />
            ))}
          </ItemList>
        </Section>
      )}

      <Collapsible open={open} onOpenChange={setGuideOpen}>
        <Section>
          <SectionToggle>{android ? 'HC Webhook' : 'Kurzbefehl'}</SectionToggle>
          <CollapsibleContent>{android ? <HcWebhookGuide /> : <ShortcutGuide />}</CollapsibleContent>
        </Section>
      </Collapsible>

      <MinimumSection />

      <ConfirmDialog
        open={confirm !== null}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={confirm === 'delete' ? 'Zugang löschen?' : 'Zugang ersetzen?'}
        description={
          confirm === 'delete'
            ? `${sender} kann dann keine Schritte mehr senden. Eingetragene Schritte bleiben.`
            : `Der bisherige Zugang hört sofort auf zu gelten; ${android ? 'HC Webhook' : 'der Kurzbefehl'} braucht den neuen.`
        }
        confirmLabel={confirm === 'delete' ? 'Löschen' : 'Ersetzen'}
        destructive={confirm === 'delete'}
        busy={busy}
        onConfirm={confirm === 'delete' ? remove : create}
      />
    </Page>
  );
}

/** The setup of HC Webhook: Android has no way to send Health Connect data from a web app. */
function HcWebhookGuide() {
  return (
    <StepList
      steps={[
        {
          title: 'HC Webhook aus dem Play Store installieren',
          detail: 'Zugriff auf Health Connect erlauben: Schritte und Distanz',
        },
        { title: 'Datentypen', detail: 'Schritte und Distanz an · Auflösung jeweils Täglich' },
        {
          title: 'Webhooks → Adresse hinzufügen',
          detail: (
            <>
              Kopfzeile hinzufügen: Schlüssel <InlineCode>Authorization</InlineCode>, Wert von oben
            </>
          ),
        },
        { title: 'Intervall (Minuten)', detail: 'z. B. 60' },
      ]}
    />
  );
}

/** The shortcut's actions and the automation: steps iOS makes everyone do by hand. */
function ShortcutGuide() {
  const K = InlineCode;
  return (
    <StepList
      steps={[
        { title: 'Einstellungen → Kurzbefehle → Erweitert', detail: 'Teilen großer Datenmengen erlauben' },
        {
          title: 'Health-Messungen suchen',
          detail: 'Steps · Startdatum in den letzten 7 Tagen · Einheit Anzahl · Gruppieren nach Tag',
        },
        {
          title: 'Health-Messungen suchen',
          detail: (
            <>
              Strecke (Gehen und Laufen) · Startdatum in den letzten 7 Tagen · Einheit km · Gruppieren nach
              Tag
              <span className="block">
                Als eigene Aktion: „Health-Messungen suchen“, nicht „Steps filtern“
              </span>
            </>
          ),
        },
        {
          title: 'Inhalte von URL abrufen',
          detail: (
            <>
              Adresse · Methode POST · Header <K>Authorization</K>: <K>Bearer</K>, Leerzeichen, Zugang ·
              Anfragetext JSON, Felder vom Typ Text: <K>stepDates</K> und <K>stepValues</K> (Startdatum und
              Wert aus 2), <K>distanceDates</K> und <K>distanceValues</K> (aus 3), <K>now</K> (Aktuelles
              Datum) · jedes Datum: Datumsformat Eigenes <K>yyyy-MM-dd</K>
            </>
          ),
        },
        { title: 'Name', detail: STEPS_SHORTCUT_NAME },
        {
          title: 'Automation → + → Tageszeit',
          detail: <>Zeiten wählen (z. B. 12:00, 18:00, 22:00) · Sofort ausführen · {STEPS_SHORTCUT_NAME}</>,
        },
      ]}
    />
  );
}

/** "Eintragen ab": a day gets a steps entry from this many steps on (saved when the field is left). */
function MinimumSection() {
  const settings = useSettings();
  const { db } = useSession();
  if (!settings) return null;
  return <MinimumField stored={settings.stepsMinimum} save={(v) => saveSettings(db, { stepsMinimum: v })} />;
}

const MAX_STEPS_MINIMUM = 100_000;

/** What a typed minimum is stored as (the default is null), or undefined when it cannot be saved. */
function storedOf(v: number | null): number | null | undefined {
  if (v === null || Number.isNaN(v) || v < 0 || v > MAX_STEPS_MINIMUM) return undefined;
  const n = Math.round(v);
  return n === DEFAULT_STEPS_MINIMUM ? null : n;
}

/**
 * The minimum as one value that acts at once (plan Z15): saved when the field is left or the page
 * closes, never a number on the way to the one meant. A failed save stays unsaved and is tried again
 * on the next leave. While nothing typed is waiting, the field follows the record (another device).
 */
export function MinimumField({
  stored,
  save,
}: {
  stored: number | null;
  save: (v: number | null) => Promise<unknown>;
}) {
  // undefined: untouched, the field shows the record.
  const [draft, setDraft] = useState<number | null | undefined>(undefined);
  // The draft was saved: once the record says the same, the field follows the record again.
  const [savedDraft, setSavedDraft] = useState(false);
  const storedNorm = stored === DEFAULT_STEPS_MINIMUM ? null : stored;
  if (draft !== undefined && savedDraft && storedOf(draft) === storedNorm) {
    setDraft(undefined);
    setSavedDraft(false);
  }
  const value = draft === undefined ? (stored ?? DEFAULT_STEPS_MINIMUM) : draft;
  const valid = draft === undefined || storedOf(draft) !== undefined;

  // For leaving the field and the page: the latest typed value, the record and a save in flight.
  const latest = useRef<number | null | undefined>(undefined);
  const record = useRef(storedNorm);
  const inFlight = useRef<number | null | undefined>(undefined);
  const saveRef = useRef(save);
  useEffect(() => {
    record.current = storedNorm;
    saveRef.current = save;
  });

  const commit = useRef(() => {
    const typed = latest.current;
    if (typed === undefined) return;
    const next = storedOf(typed);
    if (next === undefined || next === inFlight.current) return;
    const done = () => {
      if (latest.current === typed) setSavedDraft(true);
    };
    if (next === record.current) return done();
    inFlight.current = next;
    saveRef.current(next).then(
      () => {
        inFlight.current = undefined;
        done();
        notify.success('Gespeichert');
      },
      () => {
        inFlight.current = undefined;
        notify.error('Speichern nicht möglich');
      },
    );
  });
  // Leaving the page with the field still focused saves the last value too.
  useEffect(() => {
    const run = commit.current;
    return () => run();
  }, []);

  function change(v: number | null) {
    latest.current = v;
    setDraft(v);
    setSavedDraft(false);
  }

  return (
    <Section title="Eintragen ab">
      <SectionBody>
        <NumberField
          aria-label="Eintragen ab"
          value={value}
          unit="Schritte"
          integer
          onValueChange={change}
          onBlur={() => commit.current()}
          error={valid ? null : '0 bis 100.000 Schritte'}
        />
      </SectionBody>
    </Section>
  );
}
