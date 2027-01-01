import { useRouter } from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useDb } from '@/app/session';
import { useEscape } from '@/components/desktop/escape';
import { Movable } from '@/components/desktop/Movable';
import { SidePlace } from '@/components/desktop/SidePlace';
import { Dialog } from '@/components/ui/dialog';
import { readMealDraft } from '@/db/mealDraft';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { notify } from '@/lib/notify';
import { createPhone } from '../frame/phone';
import { PhoneDialog } from '../frame/PhoneWindow';
import { PhoneView } from '../frame/PhoneView';
import { foodPickOf, MAX_ITEMS, type PickUndo } from './pick';

/** "Rückgängig" for a selection that went; one it takes the place of then gets the same offer. */
export function offerPick(undo: PickUndo | null) {
  if (undo) notify.undo('Auswahl aufgehoben', () => void undo().then(offerPick));
}

/**
 * The marked foods (`pick.ts`) and the app's meal editor over their draft: from 1280 px on fixed at the right in the
 * place of the food (`panel`), below that in a window opened from the ⋯. Nothing asks on the way to another page: the
 * draft stays, and so do the marks. Closing the window only hides it. Begun with two foods, the editor stays until no mark
 * is left; the last ingredient removed in it leaves it standing with its "Rückgängig" until Esc or another food.
 */
export function usePickPanel() {
  const app = useRouter();
  const db = useDb();
  const pick = useMemo(() => foodPickOf(db), [db]);
  const { marked, mealId, writes } = useSyncExternalStore(pick.subscribe, pick.get);
  useEffect(() => void pick.restore(), [pick]);
  // What the editor writes, and what becomes of the meal.
  const changed = useLiveQuery(
    async () =>
      mealId ? { draft: await readMealDraft(db, mealId), saved: await db.meals.get(mealId) } : null,
    [db, mealId],
  );
  useEffect(() => void pick.follow(), [pick, changed]);

  const editing = mealId !== null && marked.size <= MAX_ITEMS;
  const phone = useMemo(
    () => (mealId ? createPhone({ to: '/meals/$mealId', params: { mealId } }) : null),
    [mealId],
  );
  useEffect(() => {
    if (writes) phone?.renew();
  }, [writes, phone]);
  // Closed by the editor (saved, discarded, its back arrow): a draft that is still there shows again.
  useEffect(
    () =>
      phone?.router.subscribe('onRendered', () => {
        if (!phone.closed()) return;
        void readMealDraft(db, mealId!).then(async (draft) => {
          await pick.follow();
          if (draft) await phone.router.navigate({ to: '/meals/$mealId', params: { mealId: mealId! } });
        });
      }),
    [db, phone, pick, mealId],
  );

  const wide = useMediaQuery('(min-width: 1280px)');
  const [asked, setAsked] = useState(false);
  if (asked && (wide || !editing)) setAsked(false);
  const clear = useCallback(async () => offerPick(await pick.clear()), [pick]);
  const empty = editing && marked.size === 0;
  useEscape(wide && empty, () => void clear());
  // Esc, a click beside it, its back arrow: only the window goes. Saved, the draft is gone and the page closes itself.
  useEffect(() => {
    if (wide || !phone || !mealId) return;
    return phone.keepOpen(async () => {
      if (!(await readMealDraft(db, mealId))) return false;
      setAsked(false);
      if (pick.get().marked.size === 0) void clear();
      return true;
    });
  }, [wide, phone, mealId, db, pick, clear]);
  const inWindow = asked && !wide && editing;
  useEffect(() => {
    if (!inWindow || !phone) return;
    return app.history.block({
      enableBeforeUnload: false,
      blockerFn: ({ action }) => {
        if (action !== 'BACK') return false;
        void phone.back();
        return true;
      },
    });
  }, [app, inWindow, phone]);
  const [place, setPlace] = useState<HTMLDivElement | null>(null);
  const panel: ReactNode = wide && editing && <SidePlace place={setPlace} />;
  const layer: ReactNode = phone && editing && (
    <Movable
      host={wide ? place : null}
      frame={(content) =>
        asked ? (
          <Dialog open>
            <PhoneDialog phone={phone} title="Neues Meal">
              {content}
            </PhoneDialog>
          </Dialog>
        ) : null
      }
    >
      <PhoneView phone={phone} stays={wide} />
    </Movable>
  );
  return {
    pick,
    marked,
    /** A meal is being made of what is marked. */
    editing,
    /** What it is called in the editor; '' without a name. */
    name: (changed?.draft?.mealId === mealId && changed?.draft?.name.trim()) || '',
    /** Takes the marks away; what was set gets "Rückgängig". */
    clear,
    /** The editor shows at the right, in the place of the food. */
    beside: wide && editing,
    /** Below 1280 px the editor only shows when asked for. */
    open: !wide && editing ? () => setAsked(true) : undefined,
    panel,
    layer,
  };
}
