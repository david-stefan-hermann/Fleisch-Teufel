import type { Settings } from '@ft/shared';
import { useDb } from '@/app/session';
import { changing } from '@/db/change';
import { saveSettings } from '@/db/settings';
import { useInTurn } from '@/hooks/useInTurn';
import { notifyChanged } from '@/lib/notifyChanged';

/**
 * Saves a setting that applies at once, only the given fields, with "Rückgängig". `what` names it in the toast: "Größe
 * geändert". Answers whether it was saved.
 */
export function useSaveSetting() {
  const db = useDb();
  const run = useInTurn();
  return async (what: string, patch: Partial<Omit<Settings, 'look'>>): Promise<boolean> => {
    const change = await run(() => changing(db, [db.settings], () => saveSettings(db, patch)));
    if (change) notifyChanged(db, what, change);
    return change !== undefined;
  };
}
