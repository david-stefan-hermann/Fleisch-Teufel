import { Callout } from '@/components/Callout';
import { SYNC_TABLES } from '@ft/shared';
import { useRef } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { IconCopy, IconDownload, IconRefresh, IconUpload } from '@/components/icons';
import { useEffect, useState } from 'react';
import { notify } from '@/lib/notify';
import { useSession } from '@/app/session';
import { requestPersistentStorage } from '@/app/pwa';
import { KeyValueList, KeyValueRow } from '@/components/KeyValueList';
import { ItemList, ItemRow } from '@/components/ItemRow';
import { CardActions } from '@/components/CardActions';
import { Page, Section, SectionBody } from '@/components/Page';
import { DisclosureRow } from '@/components/tappable';
import { Collapsible, CollapsibleContent } from '@/components/ui/collapsible';
import { syncLabel, useSyncState } from '@/components/SyncIndicator';
import { FileInput } from '@/components/FileInput';
import { Footnote } from '@/components/Footnote';
import { Button } from '@/components/ui/button';
import { createBackup, parseBackup, restoreBackup } from '@/db/backup';
import { countRejectedPhotos } from '@/db/photos';
import { rejectedReason, rejectedTitle, TABLE_LABELS } from '@/features/more/rejectedRecords';
import { canShareFiles, shareOrDownloadText } from '@/features/reports/export';
import { today } from '@/lib/day';
import { clearErrorLog, errorLogText, restoreErrorLog, useErrorLog } from '@/lib/errorLog';
import { errorMessage } from '@/lib/api';
import { useSharedSubmitting } from '@/hooks/useSharedSubmitting';
import { copyText } from '@/lib/copyText';
import { fmtAgo, fmt0, fmtBytes, fmtTime, fmtDate } from '@/lib/format';
import type { RejectedRecord } from '@/sync/syncEngine';

/** Error log lines shown before "N ältere". */
const ERRORS_SHOWN = 20;

export function DataPage() {
  const { db, sync } = useSession();
  const state = useSyncState();
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [usage, setUsage] = useState<{ usage: number; quota: number } | null>(null);
  const counts = useLiveQuery(async () => {
    const out: Record<string, number> = {};
    for (const t of SYNC_TABLES)
      out[t] = await db
        .syncTable(t)
        .filter((r) => !r.deleted)
        .count();
    return out;
  }, [db]);
  const rejectedPhotos = useLiveQuery(() => countRejectedPhotos(db), [db]);
  const errors = useErrorLog();
  const restoreInput = useRef<HTMLInputElement>(null);
  const [allErrors, setAllErrors] = useState(false);
  // One guard for everything that writes, deletes, syncs or builds a file, the restore included: a double tap
  // runs once, the pressed button shows the spinner, the others wait, and none starts beside another. It
  // hangs on the running action, so it still holds after the page was left and opened again.
  const { busy, run, active } = useSharedSubmitting(db);

  async function restore(file: File) {
    try {
      const backup = parseBackup(await file.text());
      // The device must know every newer change and deletion first, or the backup would undo them.
      const synced = await sync.sync().then(
        () => true,
        () => false,
      );
      if (!synced) {
        notify.error('Wiederherstellen braucht eine Verbindung zum Server');
        return;
      }
      const r = await restoreBackup(db, backup);
      const invalid = Object.values(r.invalid).reduce((a, b) => a + b, 0);
      notify.success(`${r.restored} Datensätze wiederhergestellt`, {
        description: `${r.unchanged} waren schon aktuell${invalid ? `, ${invalid} passten nicht zu dieser App-Version` : ''}. Sie werden mit dem nächsten Abgleich hochgeladen`,
      });
    } catch (e) {
      notify.error(e instanceof Error && !(e instanceof TypeError) ? e.message : errorMessage(e));
    }
  }
  const rejected = useLiveQuery(
    async () => ((await db.kv.get('sync.rejected'))?.value as RejectedRecord[] | undefined) ?? [],
    [db],
  );

  useEffect(() => {
    void navigator.storage?.persisted?.().then(setPersisted);
    void navigator.storage?.estimate?.().then((e) => setUsage({ usage: e.usage ?? 0, quota: e.quota ?? 0 }));
  }, []);

  async function clearRejected(list: RejectedRecord[]) {
    await sync.clearRejected();
    notify.undo('Liste geleert', () => void sync.restoreRejected(list));
  }

  function clearLog() {
    const removed = clearErrorLog();
    notify.undo('Protokoll geleert', () => restoreErrorLog(removed));
  }

  const clockMinutes = Math.round(Math.abs(state.clockOffset) / 60_000);

  return (
    <Page title="Daten & Sync" back="/more" withTabBar={false}>
      <Section title="Synchronisation">
        <KeyValueList>
          <KeyValueRow label="Status" value={syncLabel(state)} />
          {state.lastSyncAt && <KeyValueRow label="Letzter Abgleich" value={fmtAgo(state.lastSyncAt)} />}
          <KeyValueRow label="Wartet auf Upload" value={fmt0(state.pending)} />
        </KeyValueList>
        {(state.needsUpdate || clockMinutes >= 1 || !!rejectedPhotos) && (
          <SectionBody divided>
            {state.needsUpdate && (
              <Callout tone="warn">
                Der Server hat Daten einer neueren App-Version geschickt, die diese Version noch nicht kennt.
                Sie werden nach dem App-Update nachgeladen (Alles neu vom Server laden)
              </Callout>
            )}
            {clockMinutes >= 1 && (
              <Callout tone="warn">
                Die Uhr dieses Geräts geht etwa {fmt0(clockMinutes)}{' '}
                {clockMinutes === 1 ? 'Minute' : 'Minuten'} {state.clockOffset < 0 ? 'vor' : 'nach'}
              </Callout>
            )}
            {!!rejectedPhotos && (
              <Callout tone="warn">
                {fmt0(rejectedPhotos)} {rejectedPhotos === 1 ? 'Foto hat' : 'Fotos hat'} der Server endgültig
                abgelehnt (zu groß oder kein Bild); sie bleiben nur auf diesem Gerät
              </Callout>
            )}
          </SectionBody>
        )}
        <CardActions
          className={
            state.needsUpdate || clockMinutes >= 1 || !!rejectedPhotos
              ? undefined
              : 'border-t border-border/70 pt-4'
          }
        >
          <Button
            variant="outline"
            disabled={busy}
            busy={active === 'sync'}
            onClick={() =>
              void run(
                () =>
                  sync.sync().then(
                    (r) => notify.success(`Synchronisiert: ${r.pushed} hoch, ${r.pulled} runter`),
                    () => notify.error('Server nicht erreichbar'),
                  ),
                'sync',
              )
            }
          >
            <IconRefresh aria-hidden /> Jetzt synchronisieren
          </Button>
          <Button
            variant="outline"
            disabled={busy}
            busy={active === 'reset'}
            onClick={() =>
              void run(
                () =>
                  sync.resetAndPull().then(
                    (n) => notify.success(`${n} Datensätze neu geladen`),
                    () => notify.error('Server nicht erreichbar'),
                  ),
                'reset',
              )
            }
          >
            Alles neu vom Server laden
          </Button>
        </CardActions>
        {rejected && rejected.length > 0 && (
          <Collapsible>
            <DisclosureRow className="border-t border-border/70 px-4">
              {rejected.length} Datensätze wurden vom Server abgelehnt
            </DisclosureRow>
            <CollapsibleContent>
              <ItemList label="Abgelehnte Datensätze">
                {rejected.map((r, i) => (
                  <ItemRow key={i} title={rejectedTitle(r)} subtitle={rejectedReason(r.error)} multiline />
                ))}
              </ItemList>
              <CardActions className="pt-4">
                <Button
                  variant="outline"
                  disabled={busy}
                  busy={active === 'rejected'}
                  onClick={() => void run(() => clearRejected(rejected), 'rejected')}
                >
                  Liste leeren
                </Button>
              </CardActions>
            </CollapsibleContent>
          </Collapsible>
        )}
      </Section>
      <Section title="Auf diesem Gerät">
        <KeyValueList>
          {counts &&
            Object.entries(counts).map(([t, n]) => (
              <KeyValueRow key={t} label={TABLE_LABELS[t] ?? t} value={fmt0(n)} />
            ))}
          {usage && <KeyValueRow label="Speicher belegt" value={fmtBytes(usage.usage)} />}
          <KeyValueRow
            label="Dauerhafter Speicher"
            value={persisted === null ? 'unbekannt' : persisted ? 'ja' : 'nein'}
          />
        </KeyValueList>
        {persisted === false && (
          <CardActions className="border-t border-border/70 pt-4">
            <Button
              variant="outline"
              onClick={() => void requestPersistentStorage().then((p) => setPersisted(p ?? null))}
            >
              Dauerhaften Speicher anfordern
            </Button>
          </CardActions>
        )}
      </Section>
      <Section title="Sicherung">
        <CardActions>
          {/* "Ohne Fotos" belongs to the download: 4 px under it, the usual 8 px to the next button. */}
          <div className="grid gap-1">
            <Button
              variant="outline"
              disabled={busy}
              busy={active === 'backup'}
              onClick={() =>
                void run(async () => {
                  const dump = await createBackup(db, __APP_VERSION__);
                  await shareOrDownloadText(
                    `fleisch-teufel_backup_${today()}.json`,
                    JSON.stringify(dump, null, 1),
                    'application/json',
                  );
                }, 'backup')
              }
            >
              <IconDownload aria-hidden /> JSON-Sicherung {canShareFiles() ? 'teilen' : 'herunterladen'}
            </Button>
            <Footnote>Ohne Fotos</Footnote>
          </div>
          <FileInput
            ref={restoreInput}
            accept="application/json,.json"
            onFiles={([file]) => file && void run(() => restore(file), 'restore')}
          />
          <Button
            variant="outline"
            disabled={busy}
            busy={active === 'restore'}
            onClick={() => restoreInput.current?.click()}
          >
            <IconUpload aria-hidden /> Aus JSON-Sicherung wiederherstellen
          </Button>
        </CardActions>
      </Section>
      <Section
        title="Fehlerprotokoll"
        subtitle={
          errors.length > 0
            ? `${fmt0(errors.length)}\u00a0${errors.length === 1 ? 'Eintrag' : 'Einträge'}`
            : undefined
        }
      >
        <ItemList
          label="Fehlerprotokoll"
          empty="Keine Fehler aufgezeichnet"
          more={
            !allErrors && errors.length > ERRORS_SHOWN
              ? { label: `${fmt0(errors.length - ERRORS_SHOWN)} ältere`, onClick: () => setAllErrors(true) }
              : undefined
          }
        >
          {(allErrors ? errors : errors.slice(0, ERRORS_SHOWN)).map((e, i) => (
            <ItemRow
              // Two errors can share a millisecond; the rows hold no state, so the index costs nothing.
              key={`${e.at}:${i}`}
              title={
                <span className="tabular">
                  {fmtDate(new Date(e.at).toISOString().slice(0, 10))} {fmtTime(e.at)} · {e.source}
                </span>
              }
              subtitle={e.message}
              multiline
            />
          ))}
        </ItemList>
        {errors.length > 0 && (
          <CardActions className="pt-4">
            <Button
              variant="outline"
              onClick={() =>
                void copyText(errorLogText(errors)).then((ok) =>
                  ok ? notify.success('Protokoll kopiert') : notify.error('Kopieren nicht möglich'),
                )
              }
            >
              <IconCopy aria-hidden /> Kopieren
            </Button>
            <Button variant="outline" disabled={busy} onClick={clearLog}>
              Protokoll leeren
            </Button>
          </CardActions>
        )}
      </Section>
    </Page>
  );
}
