import type { UserDb } from '@/db/dexie';
import { currentAppearance, onAppearance } from '@/lib/appearance';

/**
 * The assistant's figure was chosen on another device: an uploaded one is fetched, once per figure and, when that
 * failed, again when the connection or the person is back. Until it is here, or when the account has it no more, the standard figure shows (`useSkin`); the
 * choice stays as it is. Returns the stop function.
 */
export function watchFigure(db: UserDb): () => void {
  let asked = 'standard';
  const look = () => {
    const id = currentAppearance().assistantSkin;
    if (id === asked) return;
    asked = id;
    if (id === 'standard') return;
    void (async () => {
      const [{ BUILTIN_SKINS }, { listServerSkins, loadSkin }] = await Promise.all([
        import('@/features/assistant/skins/builtin'),
        import('@/features/assistant/skins/uploads'),
      ]);
      if (BUILTIN_SKINS.some((b) => b.id === id) || (await db.assistantSkins.get(id))) return;
      const info = (await listServerSkins()).find((s) => s.id === id);
      if (info) await loadSkin(db, info);
    })().catch(() => {
      asked = 'standard';
    });
  };
  look();
  const stop = onAppearance(look);
  const onShow = () => {
    if (document.visibilityState === 'visible') look();
  };
  window.addEventListener('online', look);
  // A VPN coming up is no `online`.
  document.addEventListener('visibilitychange', onShow);
  return () => {
    stop();
    window.removeEventListener('online', look);
    document.removeEventListener('visibilitychange', onShow);
  };
}
