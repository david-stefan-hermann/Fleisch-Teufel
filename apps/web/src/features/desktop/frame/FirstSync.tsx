import { useLiveQuery } from 'dexie-react-hooks';
import { useState, type ReactNode } from 'react';
import { useDb } from '@/app/session';
import { EmptyState } from '@/components/Page';
import { Spinner } from '@/components/Spinner';
import { useSyncState } from '@/components/SyncIndicator';

/**
 * A device that has never finished a sync holds only a part of the account while its first one runs: figures made of it
 * would be wrong, and "Noch kein Gewicht eingetragen" untrue. Until then a desktop page waits (`on`). Offline or after an
 * error it shows what is there, and further attempts do not take it away again. It stands in the frame around every page,
 * so it sees the first attempt end on any of them.
 */
export function FirstSync({ on = true, children }: { on?: boolean; children: ReactNode }) {
  const db = useDb();
  const { status } = useSyncState();
  const never = useLiveQuery(async () => (await db.kv.get('sync.lastSyncAt')) === undefined, [db], false);
  const [ended, setEnded] = useState(false);
  if (!ended && (status === 'offline' || status === 'error' || status === 'unauthorized')) setEnded(true);
  if (!on || ended || !never || status !== 'syncing') return children;
  return (
    <div className="grid min-h-dvh place-items-center">
      <EmptyState icon={<Spinner size={6} />} title="Deine Daten werden geladen" />
    </div>
  );
}
