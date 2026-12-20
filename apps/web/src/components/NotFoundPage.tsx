import { Link, useRouter } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { useSyncState } from '@/components/SyncIndicator';
import { EmptyState, Page } from '@/components/Page';
import { Button } from '@/components/ui/button';
import { goBackOr } from '@/lib/history';

/**
 * The one shell of a page that cannot show what it is for (plan K6): page title without the tab bar,
 * the state in the middle and the ways on as buttons under it.
 */
function StatePage({ title, state, actions }: { title: string; state: string; actions: ReactNode }) {
  return (
    <Page title={title} back withTabBar={false}>
      <EmptyState title={state}>
        <div className="flex flex-wrap justify-center gap-2">{actions}</div>
      </EmptyState>
    </Page>
  );
}

/**
 * A record from the URL that this device does not have (unknown id, deleted, not synced yet): page
 * title, what is missing and a way back. Offline it may only not have arrived yet, so it says that
 * instead. `offline` overrides the sync state (a server lookup knows better).
 */
export function NotFoundPage({
  title,
  what,
  offline,
}: {
  title: string;
  /** "Eintrag nicht gefunden", "Lebensmittel nicht gefunden". */
  what: string;
  offline?: boolean;
}) {
  const router = useRouter();
  const sync = useSyncState();
  const isOffline = offline ?? sync.status === 'offline';
  return (
    <StatePage
      title={title}
      state={isOffline ? 'Nicht auf diesem Gerät, online erneut öffnen' : what}
      actions={
        <Button
          variant="outline"
          onClick={() => goBackOr(router.history, 1, () => void router.navigate({ to: '/' }))}
        >
          Zurück
        </Button>
      }
    />
  );
}

/**
 * A page that failed to render or load (the router's error component): what failed, "Neu laden" and
 * "Zum Tagebuch". No sentence about why; the error goes into the device error log.
 */
export function ErrorPage({
  title = 'Fehler',
  message = 'Die Seite konnte nicht geladen werden',
}: {
  title?: string;
  message?: string;
}) {
  return (
    <StatePage
      title={title}
      state={message}
      actions={
        <>
          <Button onClick={() => window.location.reload()}>Neu laden</Button>
          <Button variant="outline" asChild>
            <Link to="/">Zum Tagebuch</Link>
          </Button>
        </>
      }
    />
  );
}
