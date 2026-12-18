import { Link } from '@tanstack/react-router';
import { ChevronRight, ImageIcon } from 'lucide-react';
import { toast } from 'sonner';
import { useDb } from '@/app/session';
import { EmptyState, Page, Section } from '@/components/Page';
import { SwipeToDelete } from '@/components/SwipeToDelete';
import { rowWithLinkClass } from '@/components/tappable';
import { removePhotos, restorePhotos } from '@/db/progressPhotos';
import { fmt1, fmtWeekdayDot } from '@/lib/format';
import { cn } from '@/lib/utils';
import { usePhotoDays, useTrendOn } from './hooks';
import { AddPhotosButton, RevealButton } from './parts';
import { ProgressImage } from './ProgressImage';
import { useRevealed } from './reveal';

/** "Alle Fotos": one row per day (up to three thumbnails), swipe left deletes the day's photos. */
export function AllPhotosPage() {
  const db = useDb();
  const days = usePhotoDays();
  const trendOn = useTrendOn();
  const revealed = useRevealed();

  async function removeDay(ids: string[]) {
    await removePhotos(db, ids);
    toast(ids.length === 1 ? 'Foto gelöscht' : `${ids.length} Fotos gelöscht`, {
      action: { label: 'Rückgängig', onClick: () => void restorePhotos(db, ids) },
    });
  }

  return (
    <Page
      title="Alle Fotos"
      back="/progress"
      withTabBar={false}
      actions={
        <>
          {days && days.length > 0 && <RevealButton />}
          <AddPhotosButton />
        </>
      }
    >
      {days && days.length === 0 && <EmptyState icon={<ImageIcon />} title="Noch keine Fotos" />}
      {days && days.length > 0 && (
        <Section>
          <ul className="divide-y divide-border/70">
            {days.map((day) => {
              const trend = trendOn?.(day.date);
              const n = day.photos.length;
              return (
                <li key={day.date}>
                  <SwipeToDelete
                    label={`Fotos vom ${fmtWeekdayDot(day.date)} löschen`}
                    onDelete={() => void removeDay(day.photos.map((p) => p.id))}
                  >
                    <div className={cn(rowWithLinkClass, 'relative min-h-[70px]')}>
                      <span className="flex shrink-0 gap-1">
                        {day.photos.slice(0, 3).map((p) => (
                          <ProgressImage
                            key={p.id}
                            photo={p}
                            size="thumb"
                            blurred={!revealed}
                            className="h-[52px] w-10 rounded-md"
                            alt=""
                          />
                        ))}
                      </span>
                      <span className="min-w-0 flex-1">
                        <Link
                          to="/progress/photos/$photoId"
                          params={{ photoId: day.photos[0]!.id }}
                          className="tabular block font-medium after:absolute after:inset-0 focus-visible:outline-none"
                        >
                          {fmtWeekdayDot(day.date)}
                        </Link>
                        <span className="tabular block text-xs text-muted-foreground">
                          {n === 1 ? '1 Foto' : `${n} Fotos`}
                          {trend !== undefined && ` · ${fmt1(trend)} kg`}
                        </span>
                      </span>
                      <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                    </div>
                  </SwipeToDelete>
                </li>
              );
            })}
          </ul>
        </Section>
      )}
    </Page>
  );
}
