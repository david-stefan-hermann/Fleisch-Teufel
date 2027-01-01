import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect } from 'react';
import { useDb } from '@/app/session';
import { foodDrafts } from '@/db/foodDraft';
import { mealDrafts } from '@/db/mealDraft';
import { notify } from '@/lib/notify';

/**
 * The editor beside a list goes on to something else once its record is deleted. When another device deleted it over
 * unsaved changes, that is said: a deletion wins over a draft, and nobody here asked for it.
 */
export function useLeaveDeleted(
  table: 'meals' | 'customFoods',
  shown: string | null,
  close: () => Promise<void>,
) {
  const db = useDb();
  const gone = useLiveQuery(
    () =>
      db.transaction('r', [db[table], db.outbox, db.kv], async () => {
        const record = shown ? await db[table].get(shown) : undefined;
        if (!record?.deleted) return null;
        // What this device deletes waits in the outbox at that moment; what the sync brought does not.
        const here = await db.outbox.get(`${table}:${record.id}`);
        const draft = await (table === 'meals' ? mealDrafts : foodDrafts).read(db, record.id);
        return { id: record.id, name: record.name, untold: !here && !!draft };
      }),
    [db, table, shown],
  );
  const id = gone?.id === shown ? gone?.id : undefined;
  const name = gone?.untold ? gone.name : null;
  useEffect(() => {
    if (!id) return;
    if (name !== null) notify(`„${name}“ wurde auf einem anderen Gerät gelöscht`, { id: `deleted-${id}` });
    void close();
  }, [id, name, close]);
}
