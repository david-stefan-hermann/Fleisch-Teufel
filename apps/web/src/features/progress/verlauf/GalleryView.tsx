import { photoSeries, sortPhotos, type ProgressPhoto } from '@ft/shared';
import { IconDownload } from '@/components/icons';
import { useMemo } from 'react';
import { EmptyState, ListHeading, Section, SectionBody } from '@/components/Page';
import { PhotoTile } from '@/components/PhotoTile';
import { Button } from '@/components/ui/button';
import type { VerlaufSearch } from '@/app/router';
import { fmt0, fmt1, fmtDayDot, fmtMonth, NO_VALUE } from '@/lib/format';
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
    <Section title="Galerie" subtitle={`${fmt0(photos.length)} ${photos.length === 1 ? 'Foto' : 'Fotos'}`}>
      <SectionBody>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <PoseFilterChips poses={poses} value={pose} onChange={setPose} />
          <Button variant="outline" size="sm" asChild>
            <a href={ARCHIVE_PATH} download>
              <IconDownload aria-hidden />
              Alle herunterladen
            </a>
          </Button>
        </div>
        {months.length === 0 ? (
          <EmptyState compact title="Keine Fotos in diesem Zeitraum" />
        ) : (
          <div className="grid gap-4">
            {months.map((m) => (
              <section key={m.key} aria-label={fmtMonth(`${m.key}-01`)}>
                <ListHeading inset>
                  <span className="tabular">
                    {fmtMonth(`${m.key}-01`)}{' '}
                    <span className="font-normal">
                      {fmt0(m.photos.length)}
                      {m.kg && ` · ${fmt1(m.kg[0])} kg bis ${fmt1(m.kg[1])} kg`}
                    </span>
                  </span>
                </ListHeading>
                <ul className="grid grid-cols-[repeat(auto-fill,minmax(132px,1fr))] gap-3">
                  {m.photos.map((p) => {
                    const kg = weighed.get(p.date);
                    const when = `${fmtDayDot(p.date)} ${p.takenAt.slice(11, 16)}`;
                    return (
                      <li key={p.id} data-testid="gallery-tile">
                        <PhotoTile
                          width="fill"
                          aria-label={`Foto vom ${when} öffnen`}
                          onClick={() => onOpen(p)}
                          image={<ProgressImage photo={p} size="thumb" alt="" className="size-full" />}
                          lines={[
                            <span key="when" className="flex justify-between gap-1">
                              <span>{when}</span>
                              <span className="font-semibold">
                                {kg !== undefined ? `${fmt1(kg)} kg` : NO_VALUE}
                              </span>
                            </span>,
                            ...(p.pose ? [p.pose] : []),
                          ]}
                        />
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
        )}
      </SectionBody>
    </Section>
  );
}
