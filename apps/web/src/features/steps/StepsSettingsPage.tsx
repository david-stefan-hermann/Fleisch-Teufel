import { DEFAULT_STEPS_MINIMUM, type StepsStatus } from '@ft/shared';
import { useEffect, useRef, useState } from 'react';
import { isAndroid, isIos } from '@/app/pwa';
import { useSession } from '@/app/session';
import { AccessSetup, type SetupStep } from '@/components/AccessSetup';
import { IconRefresh } from '@/components/icons';
import { ItemList, ItemRow } from '@/components/ItemRow';
import { NumberField } from '@/components/NumberField';
import { Page, Section, SectionBody } from '@/components/Page';
import { InlineCode } from '@/components/StepList';
import { Button } from '@/components/ui/button';
import { changing } from '@/db/change';
import { saveSettings } from '@/db/settings';
import { fetchSteps } from '@/features/steps/StepsRefreshButton';
import { useSettings, useToday } from '@/hooks/data';
import { fmt0 } from '@/lib/format';
import { notify } from '@/lib/notify';
import { notifyChanged } from '@/lib/notifyChanged';
import {
  fetchStepsStatus,
  fmtReceived,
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
 * HC Webhook from Health Connect on Android) with its setup, the last calls, and the minimum from which a day
 * gets an entry.
 */
export function StepsSettingsPage() {
  const { db, sync } = useSession();
  const status = useStepsStatus();
  const running = useStepsRunning();
  const android = isAndroid();

  return (
    <Page title="Schritte" back="/more" withTabBar={false}>
      <AccessSetup
        title={android ? 'Health Connect' : 'Apple Health'}
        status={status}
        fetchStatus={() => fetchStepsStatus(db)}
        createToken={() => stepsApi.createToken()}
        deleteToken={() => stepsApi.deleteToken()}
        tokenFields={(token) =>
          android
            ? { secret: { label: 'Wert', value: `Bearer ${token}` }, address: stepsHealthConnectUrl() }
            : { secret: { label: 'Zugang', value: token }, address: stepsImportUrl() }
        }
        replaceNote={`Der bisherige Zugang hört sofort auf zu gelten; ${android ? 'HC Webhook' : 'der Kurzbefehl'} braucht den neuen.`}
        deleteNote={`${android ? 'HC Webhook' : 'Der Kurzbefehl'} kann dann keine Schritte mehr senden. Eingetragene Schritte bleiben.`}
        action={
          isIos() && (
            <Button busy={running} onClick={() => void fetchSteps(db, () => sync.sync())}>
              {!running && <IconRefresh aria-hidden />}
              Jetzt abrufen
            </Button>
          )
        }
        details={!!status?.recent?.length && <RecentCalls calls={status.recent} />}
        steps={android ? HC_WEBHOOK_STEPS : SHORTCUT_STEPS}
      />
      <MinimumSection />
    </Page>
  );
}

/** "Letzte Abrufe": what the last calls of the program brought. */
function RecentCalls({ calls }: { calls: NonNullable<StepsStatus['recent']> }) {
  const today = useToday();
  return (
    <Section title="Letzte Abrufe">
      <ItemList label="Letzte Abrufe">
        {calls.slice(0, RECENT_SHOWN).map((r) => (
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
  );
}

/** The setup of HC Webhook: Android has no way to send Health Connect data from a web app. */
const HC_WEBHOOK_STEPS: readonly SetupStep[] = [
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
];

/** The shortcut's actions and the automation: steps iOS makes everyone do by hand. */
const SHORTCUT_STEPS: readonly SetupStep[] = [
  { title: 'Einstellungen → Kurzbefehle → Erweitert', detail: 'Teilen großer Datenmengen erlauben' },
  {
    title: 'Health-Messungen suchen',
    detail: 'Steps · Startdatum in den letzten 7 Tagen · Einheit Anzahl · Gruppieren nach Tag',
  },
  {
    title: 'Health-Messungen suchen',
    detail: (
      <>
        Strecke (Gehen und Laufen) · Startdatum in den letzten 7 Tagen · Einheit km · Gruppieren nach Tag
        <span className="block">Als eigene Aktion: „Health-Messungen suchen“, nicht „Steps filtern“</span>
      </>
    ),
  },
  {
    title: 'Inhalte von URL abrufen',
    detail: (
      <>
        Adresse · Methode POST · Header <InlineCode>Authorization</InlineCode>:{' '}
        <InlineCode>Bearer</InlineCode>, Leerzeichen, Zugang · Anfragetext JSON, Felder vom Typ Text:{' '}
        <InlineCode>stepDates</InlineCode> und <InlineCode>stepValues</InlineCode> (Startdatum und Wert aus
        2), <InlineCode>distanceDates</InlineCode> und <InlineCode>distanceValues</InlineCode> (aus 3),{' '}
        <InlineCode>now</InlineCode> (Aktuelles Datum) · jedes Datum: Datumsformat Eigenes{' '}
        <InlineCode>yyyy-MM-dd</InlineCode>
      </>
    ),
  },
  { title: 'Name', detail: STEPS_SHORTCUT_NAME },
  {
    title: 'Automation → + → Tageszeit',
    detail: <>Zeiten wählen (z. B. 12:00, 18:00, 22:00) · Sofort ausführen · {STEPS_SHORTCUT_NAME}</>,
  },
];

/** "Eintragen ab": a day gets a steps entry from this many steps on (saved when the field is left). */
function MinimumSection() {
  const settings = useSettings();
  const { db } = useSession();
  if (!settings) return null;
  async function save(stepsMinimum: number | null) {
    const change = await changing(db, [db.settings], () => saveSettings(db, { stepsMinimum }));
    notifyChanged(db, 'Eintragen ab', change);
  }
  return <MinimumField stored={settings.stepsMinimum} save={save} />;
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
