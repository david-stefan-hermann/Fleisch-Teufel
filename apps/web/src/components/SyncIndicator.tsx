import { IconNotSynced, IconRefresh, IconSynced, IconWarning } from '@/components/icons';
import { Spinner } from '@/components/Spinner';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useSession } from '@/app/session';
import { Button } from '@/components/ui/button';
import type { SyncState } from '@/sync/syncEngine';
import { fmt0, fmtAgo } from '@/lib/format';

export function useSyncState(): SyncState {
  const { sync } = useSession();
  const subscribe = useCallback((l: () => void) => sync.subscribe(l), [sync]);
  return useSyncExternalStore(subscribe, () => sync.getState());
}

export function syncLabel(s: SyncState): string {
  switch (s.status) {
    case 'syncing':
      return 'Synchronisiere…';
    case 'offline':
      return s.pending ? `Offline: ${s.pending} Änderung(en) warten` : 'Offline. Daten sind auf dem Gerät';
    case 'error':
      return s.error ?? 'Sync-Fehler';
    case 'unauthorized':
      return 'Bitte neu anmelden, um zu synchronisieren';
    default:
      if (s.needsUpdate) return 'App-Update nötig: neuere Daten konnten nicht geladen werden';
      if (s.rejected > 0)
        return s.rejected === 1
          ? '1 Datensatz vom Server abgelehnt'
          : `${fmt0(s.rejected)} Datensätze vom Server abgelehnt`;
      return s.lastSyncAt ? `Synchronisiert ${fmtAgo(s.lastSyncAt)}` : 'Noch nicht synchronisiert';
  }
}

/** How long a tap on the cloud shows the loading animation at least. */
export const MIN_SPIN_MS = 1000;

/**
 * The sync state as it is shown (words, icon, warning) and `syncNow` for a tap on it. A tap always shows the
 * loading animation for at least `MIN_SPIN_MS`, so it visibly did something even when the sync
 * takes no time or the device is offline (then only the animation, no message). Syncs the app
 * starts by itself show the animation only while they run.
 */
export function useSyncView() {
  const { sync } = useSession();
  const s = useSyncState();
  const [tapped, setTapped] = useState(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const syncNow = () => {
    if (tapped) return;
    setTapped(true);
    void Promise.allSettled([sync.sync(), new Promise((done) => setTimeout(done, MIN_SPIN_MS))]).then(() => {
      if (mounted.current) setTapped(false);
    });
  };
  const spinning = tapped || s.status === 'syncing';
  const label = spinning ? 'Synchronisiere…' : syncLabel(s);
  const warn = s.status === 'error' || s.status === 'unauthorized' || (s.status === 'idle' && s.rejected > 0);
  const Icon =
    s.status === 'offline' ? IconNotSynced : warn ? IconWarning : s.pending ? IconRefresh : IconSynced;
  return { label, spinning, warn: !spinning && warn, Icon, syncNow };
}

/** The cloud in a page header: the sync state as an icon, a tap syncs now. */
export function SyncIndicator() {
  const { label, spinning, warn, Icon, syncNow } = useSyncView();
  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        aria-label={label}
        title={label}
        // A state beside the head menu, never inside it (plan 2026-12-koepfe-ein-menue H1).
        data-head-indicator=""
        onClick={syncNow}
        className={warn ? 'text-warn-text' : 'text-muted-foreground'}
      >
        {spinning ? <Spinner size={6} /> : <Icon className="size-6" aria-hidden />}
      </Button>
      {/* Always mounted, so a change is read; only errors and refusals, never each sync. */}
      <span role="status" className="sr-only">
        {warn ? label : ''}
      </span>
    </>
  );
}
