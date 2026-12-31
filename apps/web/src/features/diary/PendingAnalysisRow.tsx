import type { ISODate } from '@ft/shared';
import { Link } from '@tanstack/react-router';
import { Spinner } from '@/components/Spinner';
import { notify } from '@/lib/notify';
import { diaryRowClass, TextLink } from '@/components/tappable';
import { useDb } from '@/app/session';
import { MealPhoto, PhotoCount } from '@/components/MealPhoto';
import { RowTitle } from '@/components/RowTitle';
import { SwipeRow } from '@/components/SwipeRow';
import { waitingMealOf } from '@/db/diaryMeals';
import type { AiQueueItem } from '@/db/dexie';
import { restoreQueueItem, retryQueueItem, takeQueueItem } from '@/features/ai/queue';
import { useAiImages } from '@/features/ai/useAiImage';
import { useOffline } from '@/hooks/useOffline';
import { NO_VALUE } from '@/lib/format';
import { useRememberLogStart } from '@/lib/logFlow';
import { cn } from '@/lib/utils';
import { useRowDrag } from '@/components/Sortable';

/**
 * A photo that is not analysed yet, shown in its diary meal so it is visibly safe while offline:
 * the photo, the hint as title, the state, and no kcal (it counts in no sum). Once analysed the
 * queue logs it as a normal group (`logDeferred`) and this row goes away.
 *
 * Swipe left discards the photo (with undo), a failed analysis has "Wiederholen". The row itself is
 * a stretched link to the food page (like the group rows: a button cannot sit inside a link).
 */
export function PendingAnalysisRow({
  item,
  onOpen,
}: {
  item: AiQueueItem;
  /** The desktop's table opens the food page beside itself instead of leaving the page. */
  onOpen?: (search: { date: ISODate; meal: number; dm?: string }) => void;
}) {
  const db = useDb();
  const photos = useAiImages(item);
  const first = photos?.[0];
  const { dragging } = useRowDrag();
  const rememberStart = useRememberLogStart();
  const failed = item.status === 'failed';
  const offline = useOffline();
  const name = item.text.trim() || 'Foto-Analyse';
  // The meal the diary shows the row in (`readDay`), so the link opens that one.
  const shownIn = waitingMealOf(item);
  const search = { date: item.date, meal: shownIn.meal, dm: shownIn.diaryMealId ?? undefined };
  const state =
    item.status === 'analyzing'
      ? 'Wird analysiert…'
      : failed
        ? (item.error ?? 'Analyse fehlgeschlagen')
        : offline
          ? 'Gespeichert, wird analysiert, sobald du online bist'
          : 'Gespeichert, wird analysiert';

  async function discard() {
    const taken = await takeQueueItem(db, item.localId!);
    if (!taken) return;
    notify.undo(
      item.text.trim() ? `„${name}“ gelöscht` : `${name} gelöscht`,
      () => void restoreQueueItem(db, taken),
    );
  }

  return (
    <SwipeRow deleteLabel={`${name} löschen`} onDelete={() => void discard()} disabled={dragging}>
      <div className={cn(diaryRowClass, 'relative w-full select-none')}>
        <div className="relative size-12 shrink-0">
          <MealPhoto
            blob={first?.blob ?? null}
            blobKey={`aiPhoto:${item.localId}:${first?.id}`}
            alt=""
            className={cn('size-12 rounded-md', item.status !== 'analyzing' && 'saturate-50')}
          />
          <PhotoCount count={photos?.length ?? 0} />
          {item.status === 'analyzing' && (
            <div className="absolute inset-0 grid place-items-center rounded-md bg-scrim/45 text-on-photo">
              <Spinner size={5} />
            </div>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <RowTitle
            text={name}
            className="font-medium"
            wrap={(title) => (
              <Link
                to="/photo"
                search={search}
                onClick={(e) => {
                  if (!onOpen) return rememberStart(item.date);
                  e.preventDefault();
                  onOpen(search);
                }}
                draggable={false}
                className="block min-w-0 after:absolute after:inset-0 focus-visible:outline-none"
              >
                {title}
              </Link>
            )}
          />
          <div className={cn('text-xs text-muted-foreground', failed && 'text-destructive')}>{state}</div>
          {failed && (
            <TextLink
              draggable={false}
              onClick={() => void retryQueueItem(db, item.localId!)}
              className="relative z-10 -my-1 py-2 pr-3"
            >
              Wiederholen
            </TextLink>
          )}
        </div>
        <div
          className="tabular text-right font-semibold text-muted-foreground"
          aria-label="noch keine Kalorien"
        >
          {NO_VALUE}
        </div>
      </div>
    </SwipeRow>
  );
}
