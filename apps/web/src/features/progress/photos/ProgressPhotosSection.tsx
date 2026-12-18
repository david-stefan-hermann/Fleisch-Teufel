import { Link } from '@tanstack/react-router';
import { Section } from '@/components/Page';
import { choiceHoverClass, FooterRow } from '@/components/tappable';
import { fmt1, fmtDayDot } from '@/lib/format';
import { cn } from '@/lib/utils';
import { usePhotoDays, useTrendOn } from './hooks';
import { AddPhotosButton, RevealButton } from './parts';
import { ProgressImage } from './ProgressImage';
import { useRevealed } from './reveal';

/**
 * "Fotos" at the end of the progress page: one tile per day (newest left) with the first photo, the
 * day, the number of photos and the trend weight of that day. Blurred until the eye reveals them.
 */
export function ProgressPhotosSection() {
  const days = usePhotoDays();
  const trendOn = useTrendOn();
  const revealed = useRevealed();
  const count = days?.reduce((n, d) => n + d.photos.length, 0) ?? 0;
  return (
    <Section
      title="Fotos"
      action={
        <span className="flex items-center">
          {count > 0 && <RevealButton />}
          <AddPhotosButton />
        </span>
      }
    >
      {days && days.length > 0 && (
        <>
          <ul className="flex gap-2 overflow-x-auto px-4 pt-1 pb-3" aria-label="Fotos nach Tagen">
            {days.map((day) => {
              const first = day.photos[0]!;
              const trend = trendOn?.(day.date);
              return (
                <li key={day.date} className="shrink-0">
                  <Link
                    to="/progress/photos/$photoId"
                    params={{ photoId: first.id }}
                    className={cn(
                      'tabular flex w-[76px] flex-col items-center gap-0.5 rounded-lg pb-1 text-center focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none',
                      choiceHoverClass,
                    )}
                  >
                    <ProgressImage
                      photo={first}
                      size="thumb"
                      blurred={!revealed}
                      className="h-[101px] w-[76px] rounded-lg"
                      alt={`Foto vom ${fmtDayDot(day.date)}`}
                    />
                    <span className="mt-1 text-[11px] leading-tight">
                      {fmtDayDot(day.date)}
                      {day.photos.length > 1 && ` · ${day.photos.length}`}
                    </span>
                    {trend !== undefined && (
                      <span className="text-[11px] leading-tight text-muted-foreground">
                        {fmt1(trend)} kg
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
          <div className="border-t border-border/70 px-4">
            <FooterRow icon="right" asChild>
              <Link to="/progress/photos">Alle Fotos ({count})</Link>
            </FooterRow>
          </div>
        </>
      )}
    </Section>
  );
}
