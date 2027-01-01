import { Link, useNavigate } from '@tanstack/react-router';
import { useDb } from '@/app/session';
import { HeadMenu } from '@/components/HeadMenu';
import { Section } from '@/components/Page';
import { PhotoTile } from '@/components/PhotoTile';
import { FooterRow } from '@/components/tappable';
import { fmt1, fmtDayDot } from '@/lib/format';
import { usePhotoDays, useTrendOn } from './hooks';
import { ProgressDrop, revealItem } from './parts';
import { ProgressImage } from './ProgressImage';
import { useRevealed } from './reveal';
import { pickProgressPhotos } from './upload';

/**
 * "Fotos" at the end of the progress page: one tile per day (newest left) with the first photo, the
 * day, the number of photos and the trend weight of that day. Blurred until "Fotos zeigen" reveals them.
 * The head's ⋯: "Fotos hochladen" (picks photos, then opens "Fotos") and, while there are photos, "Fotos
 * zeigen" / "Fotos verbergen".
 */
export function ProgressPhotosSection() {
  const db = useDb();
  const navigate = useNavigate();
  const days = usePhotoDays();
  const trendOn = useTrendOn();
  const revealed = useRevealed();
  const toList = () => void navigate({ to: '/progress/photos' });
  const count = days?.reduce((n, d) => n + d.photos.length, 0) ?? 0;
  return (
    <Section
      title="Fotos"
      action={
        // Always a ⋯ (it always holds "Fotos hochladen"), so the head never turns from an icon into a menu.
        <HeadMenu
          label="Aktionen für Fotos"
          items={[
            {
              kind: 'add',
              label: 'Fotos hochladen',
              onSelect: () => pickProgressPhotos(db, toList),
            },
            count > 0 && revealItem(revealed),
          ]}
        />
      }
    >
      <ProgressDrop onPick={toList} />
      {days && days.length > 0 && (
        <>
          <ul
            // -mt-1 pt-1: room above for the tiles' 3 px focus mark, the strip keeps its place.
            className="-mt-1 flex gap-1 overflow-x-auto overscroll-x-contain px-4 pt-1 pb-4"
            aria-label="Fotos nach Tagen"
          >
            {days.map((day) => {
              const first = day.photos[0]!;
              const trend = trendOn?.(day.date);
              return (
                <li key={day.date} className="shrink-0">
                  <PhotoTile
                    width={76}
                    to={{ to: '/progress/photos/$photoId', params: { photoId: first.id } }}
                    image={
                      <ProgressImage
                        photo={first}
                        size="thumb"
                        blurred={!revealed}
                        className="size-full"
                        alt={`Foto vom ${fmtDayDot(day.date)}`}
                      />
                    }
                    lines={[
                      `${fmtDayDot(day.date)}${day.photos.length > 1 ? ` · ${day.photos.length}` : ''}`,
                      ...(trend !== undefined ? [`${fmt1(trend)} kg`] : []),
                    ]}
                  />
                </li>
              );
            })}
          </ul>
          <FooterRow icon="right" asChild>
            <Link to="/progress/photos">Alle Fotos ({count})</Link>
          </FooterRow>
        </>
      )}
    </Section>
  );
}
