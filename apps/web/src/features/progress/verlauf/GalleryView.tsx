import { photoSeries, sortPhotos, type ProgressPhoto } from '@ft/shared';
import { Download } from 'lucide-react';
import { useMemo } from 'react';
import { EmptyState, Section } from '@/components/Page';
import { Button } from '@/components/ui/button';
import type { VerlaufSearch } from '@/app/router';
import { choiceHoverClass } from '@/components/tappable';
import { fmt0, fmt1, fmtDayDot, fmtMonth, NO_VALUE } from '@/lib/format';
import { cn } from '@/lib/utils';
import { ProgressImage } from '../photos/ProgressImage';
import { PoseFilterChips, useOpenPhoto, usePoseFilter } from './parts';
import type { VerlaufData } from './useVerlaufData';

/** Every live photo as JPEG in one ZIP (folders by month), straight from the server. */
const ARCHIVE_PATH = '/api/progress-media/archive.zip';

/** The photos the gallery shows (and the big view opened from it steps through), old to new. */
export function galleryPhotos(
  data: Pick<VerlaufData, 'photos' | 'from'>,
  pose: string | null,
): ProgressPhoto[] {
  return (pose ? photoSeries(data.photos, pose) : sortPhotos(data.photos)).filter((p) => p.date >= data.from);
}

interface Month {
  key: string;
  photos: ProgressPhoto[];
  /** Lowest and highest weigh-in of the photo days. */
  kg: [number, number] | null;
}

/**
 * D: all photos of the range by month (newest first), with day, time, the day's weight and the pose; a
 * click opens the big view. "Alle herunterladen" fetches the ZIP of every photo.
 */
export function GalleryView({ data, search }: { data: VerlaufData; search: VerlaufSearch }) {
  const onOpen = useOpenPhoto();
  const { pose, poses, setPose } = usePoseFilter(data, search);
  const weighed = useMemo(() => new Map(data.weights.map((w) => [w.date, w.kg])), [data.weights]);
  const photos = useMemo(() => galleryPhotos(data, pose).reverse(), [data, pose]);
  const months = useMemo(() => {
    const out: Month[] = [];
    for (const p of photos) {
      const key = p.date.slice(0, 7);
      const last = out.at(-1);
      if (last?.key === key) last.photos.push(p);
      else out.push({ key, photos: [p], kg: null });
    }
    for (const m of out) {
      const kgs = m.photos.map((p) => weighed.get(p.date)).filter((v): v is number => v !== undefined);
      m.kg = kgs.length ? [Math.min(...kgs), Math.max(...kgs)] : null;
    }
    return out;
  }, [photos, weighed]);

  return (
    <Section>
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 pt-3">
        <h2 className="text-base font-semibold">
          Galerie{' '}
          <span className="text-xs font-normal text-muted-foreground">
            {fmt0(photos.length)} {photos.length === 1 ? 'Foto' : 'Fotos'}
          </span>
        </h2>
        <div className="flex flex-wrap items-center gap-3">
          <PoseFilterChips poses={poses} value={pose} onChange={setPose} />
          <Button variant="outline" size="sm" asChild>
            <a href={ARCHIVE_PATH} download>
              <Download aria-hidden />
              Alle herunterladen
            </a>
          </Button>
        </div>
      </div>
      {months.length === 0 ? (
        <EmptyState title="Keine Fotos in diesem Zeitraum" />
      ) : (
        <div className="p-4 pt-2">
          {months.map((m) => (
            <section key={m.key} className="mt-4 first:mt-2" aria-label={fmtMonth(`${m.key}-01`)}>
              <h3 className="tabular mb-2 text-sm font-semibold">
                {fmtMonth(`${m.key}-01`)}{' '}
                <span className="font-normal text-muted-foreground">
                  {fmt0(m.photos.length)}
                  {m.kg && ` · ${fmt1(m.kg[0])} kg bis ${fmt1(m.kg[1])} kg`}
                </span>
              </h3>
              <ul className="grid grid-cols-[repeat(auto-fill,minmax(132px,1fr))] gap-3">
                {m.photos.map((p) => {
                  const kg = weighed.get(p.date);
                  const body = (
                    <>
                      <ProgressImage
                        photo={p}
                        size="thumb"
                        alt=""
                        className="aspect-[3/4] w-full rounded-lg"
                      />
                      <span className="tabular mt-1 flex justify-between gap-1 text-xs">
                        <span className="text-muted-foreground">
                          {fmtDayDot(p.date)} {p.takenAt.slice(11, 16)}
                        </span>
                        <span className="font-semibold">
                          {kg !== undefined ? `${fmt1(kg)} kg` : NO_VALUE}
                        </span>
                      </span>
                      {p.pose && (
                        <span className="block truncate text-xs text-muted-foreground">{p.pose}</span>
                      )}
                    </>
                  );
                  return (
                    <li key={p.id} data-testid="gallery-tile">
                      <button
                        type="button"
                        aria-label={`Foto vom ${fmtDayDot(p.date)} ${p.takenAt.slice(11, 16)} öffnen`}
                        onClick={() => onOpen(p)}
                        className={cn(
                          choiceHoverClass,
                          'block w-full rounded-lg p-1 text-left focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none',
                        )}
                      >
                        {body}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
    </Section>
  );
}
