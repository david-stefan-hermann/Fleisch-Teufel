import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useDb } from '@/app/session';
import { Movable } from '@/components/desktop/Movable';
import { SidePlace } from '@/components/desktop/SidePlace';
import { Dialog } from '@/components/ui/dialog';
import { readMealDraft } from '@/db/mealDraft';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { createPhone } from '../frame/phone';
import { PhoneDialog } from '../frame/PhoneWindow';
import { PhoneView } from '../frame/PhoneView';
import { foodPickOf, MAX_ITEMS } from './pick';

/**
 * The marked foods (`pick.ts`) and the app's meal editor over their draft: from 1280 px on fixed at the right in the
 * place of the food (`panel`), below that in a window opened from the ⋯. Nothing asks on the way to another page: the
 * draft stays, and so do the marks.
 */
export function usePickPanel() {
  const db = useDb();
  const pick = useMemo(() => foodPickOf(db), [db]);
  const { marked, mealId, writes } = useSyncExternalStore(pick.subscribe, pick.get);
  useEffect(() => void pick.restore(), [pick]);
  // What the editor writes, and what becomes of the meal.
  const changed = useLiveQuery(
    async () => (mealId ? [await readMealDraft(db, mealId), await db.meals.get(mealId)] : null),
    [db, mealId],
  );
  useEffect(() => void pick.follow(), [pick, changed]);

  const editing = mealId !== null && marked.size >= 2 && marked.size <= MAX_ITEMS;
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
    /** A meal can be made of what is marked. */
    editing,
    /** The editor shows at the right, in the place of the food. */
    beside: wide && editing,
    /** Below 1280 px the editor only shows when asked for. */
    open: !wide && editing ? () => setAsked(true) : undefined,
    panel,
    layer,
  };
}
