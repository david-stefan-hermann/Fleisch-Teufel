import { Link } from '@tanstack/react-router';
import { useMemo, useSyncExternalStore } from 'react';
import { useDb } from '@/app/session';
import { Page, Section } from '@/components/Page';
import { rowWithLinkClass } from '@/components/tappable';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { currentUpload, subscribeUploading } from '@/db/progressMedia';
import { fmtPhotoWhen } from '@/lib/format';
import { cn } from '@/lib/utils';
import { ChevronRight } from 'lucide-react';
import { useProgressPhotos, useSavedStates } from './hooks';
import { InfoBadge, SavedBadge } from './parts';
import { ProgressImage } from './ProgressImage';
import { useRevealed } from './reveal';
import { pickProgressPhotos, useUploadQueue } from './upload';

/**
 * "Fotos hochladen": the photos not saved on the server yet plus those of this session, newest
 * first, each "wartet", on its way (indeterminate bar) or "Gesichert". The uploads run in the sync
 * engine, so leaving the page does not stop them.
 */
export function UploadPage() {
  const db = useDb();
  const photos = useProgressPhotos();
  const saved = useSavedStates(photos);
  const queue = useUploadQueue();
  const revealed = useRevealed();
  const uploading = useSyncExternalStore(subscribeUploading, currentUpload, () => null);
  const list = useMemo(() => {
    if (!photos || !saved) return undefined;
    const added = new Set(queue.added);
    return photos
      .filter((p) => added.has(p.id) || saved.get(p.id) === false)
      .sort((a, b) => b.takenAt.localeCompare(a.takenAt) || b.id.localeCompare(a.id));
  }, [photos, saved, queue.added]);
  const savedCount = list?.filter((p) => saved?.get(p.id)).length ?? 0;
  const total = (list?.length ?? 0) + queue.waiting;

  return (
    <Page
      title="Fotos hochladen"
      back="/progress"
      withTabBar={false}
      footer={
        <Button size="lg" onClick={() => pickProgressPhotos(db)}>
          Weitere Fotos
        </Button>
      }
    >
      {total > 0 && (
        <>
          <Section>
            <ul className="divide-y divide-border/70" aria-label="Fotos">
              {Array.from({ length: queue.waiting }, (_, i) => (
                <li key={`waiting-${i}`} className="flex min-h-20 items-center gap-3 px-4 py-2">
                  <Skeleton className="h-16 w-12 shrink-0 rounded-md" />
                  <div className="min-w-0 flex-1">
                    <Skeleton className="h-4 w-32" />
                    <span className="mt-1 block text-xs text-muted-foreground">wartet</span>
                  </div>
                </li>
              ))}
              {list?.map((p) => {
                const isSaved = saved?.get(p.id) === true;
                const sending = uploading !== null && (uploading === p.mediaId || uploading === p.thumbId);
                return (
                  <li key={p.id} className={cn(rowWithLinkClass, 'relative min-h-20')} data-photo={p.id}>
                    <ProgressImage
                      photo={p}
                      size="thumb"
                      blurred={!revealed}
                      className="h-16 w-12 shrink-0 rounded-md"
                      alt={`Foto vom ${fmtPhotoWhen(p)}`}
                    />
                    <div className="min-w-0 flex-1">
                      <Link
                        to="/progress/photos/$photoId"
                        params={{ photoId: p.id }}
                        className="tabular block truncate font-medium after:absolute after:inset-0 focus-visible:outline-none"
                      >
                        {fmtPhotoWhen(p)}
                      </Link>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                        {p.pose && <InfoBadge>{p.pose}</InfoBadge>}
                        {p.takenAtSource === 'file' && <InfoBadge>Dateidatum</InfoBadge>}
                        {isSaved ? <SavedBadge /> : !sending && <span>wartet</span>}
                      </div>
                      {!isSaved && sending && (
                        <div
                          className="upload-bar mt-2 w-full"
                          role="progressbar"
                          aria-label="Wird hochgeladen"
                        />
                      )}
                    </div>
                    <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                  </li>
                );
              })}
            </ul>
          </Section>
          <p className="tabular text-center text-sm text-muted-foreground" aria-live="polite">
            {savedCount} von {total} gesichert
          </p>
        </>
      )}
    </Page>
  );
}
