import { useNavigate, useParams, useRouter } from '@tanstack/react-router';
import { Download, Share, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { useDb } from '@/app/session';
import { NotFoundPage } from '@/components/NotFoundPage';
import { Page } from '@/components/Page';
import { choiceHoverClass, InlineTarget } from '@/components/tappable';
import { Button } from '@/components/ui/button';
import { removePhotos, restorePhotos } from '@/db/progressPhotos';
import { downloadBlob, shareOrDownloadFile } from '@/features/reports/export';
import { useWeights } from '@/hooks/data';
import { useSubmitting } from '@/hooks/useSubmitting';
import { goBackOr } from '@/lib/history';
import { fmt2, fmtPhotoWhen } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useProgressPhoto, useProgressPhotos, useSavedStates, useTrendOn } from './hooks';
import { SavedBadge } from './parts';
import { PhotoTimeDialog } from './PhotoTimeDialog';
import { PoseChips } from './PoseChips';
import { ProgressImage } from './ProgressImage';
import { photoFile } from './share';

/**
 * One progress photo, always sharp (it was tapped on purpose): the big image, day and time (tap to
 * change), weight and trend of its day, the pose, the other photos of the day, sharing and the
 * download. The trash icon deletes it with undo and goes back.
 */
export function PhotoPage() {
  const { photoId } = useParams({ from: '/authed/progress/photos/$photoId' });
  const photo = useProgressPhoto(photoId);
  const photos = useProgressPhotos();
  const saved = useSavedStates(useMemo(() => (photo ? [photo] : undefined), [photo]));
  const weights = useWeights();
  const trendOn = useTrendOn();
  const db = useDb();
  const router = useRouter();
  const navigate = useNavigate();
  const [timeOpen, setTimeOpen] = useState(false);
  const { run, busy } = useSubmitting();

  if (photo === undefined) return null;
  if (photo === null || photo.deleted) return <NotFoundPage title="Foto" what="Foto nicht gefunden" />;

  const sameDay = photos?.filter((p) => p.date === photo.date) ?? [];
  const weighed = weights?.find((w) => w.date === photo.date)?.kg;
  const trend = trendOn?.(photo.date);

  async function remove() {
    await removePhotos(db, [photoId]);
    toast('Foto gelöscht', {
      action: { label: 'Rückgängig', onClick: () => void restorePhotos(db, [photoId]) },
    });
    goBackOr(router.history, 1, () => void navigate({ to: '/progress/photos', replace: true }));
  }

  return (
    <Page
      title="Foto"
      back="/progress/photos"
      withTabBar={false}
      pattern={false}
      actions={
        <Button variant="ghost" size="icon" aria-label="Löschen" onClick={() => void run(remove)}>
          <Trash2 aria-hidden />
        </Button>
      }
    >
      <ProgressImage
        photo={photo}
        size="full"
        fit="contain"
        className="aspect-[3/4] w-full rounded-2xl"
        alt={`Foto vom ${fmtPhotoWhen(photo)}`}
      />
      <div className="mt-3 flex items-center justify-between gap-2">
        <InlineTarget
          className="tabular font-semibold"
          onClick={() => setTimeOpen(true)}
          aria-label={`Tag und Uhrzeit: ${fmtPhotoWhen(photo)}`}
        >
          {fmtPhotoWhen(photo)}
        </InlineTarget>
        {saved?.get(photo.id) && <SavedBadge />}
      </div>
      {(weighed !== undefined || trend !== undefined) && (
        <dl className="tabular mt-2 grid grid-cols-[1fr_auto] gap-y-1 text-sm">
          {weighed !== undefined && (
            <>
              <dt className="text-muted-foreground">Gewicht</dt>
              <dd className="font-semibold">{fmt2(weighed)} kg</dd>
            </>
          )}
          {trend !== undefined && (
            <>
              <dt className="text-muted-foreground">Trend</dt>
              <dd className="font-semibold">{fmt2(trend)} kg</dd>
            </>
          )}
        </dl>
      )}
      <div className="mt-4">
        <PoseChips photo={photo} />
      </div>
      {sameDay.length > 1 && (
        <ul className="mt-4 flex gap-2 overflow-x-auto" aria-label="Fotos dieses Tages">
          {sameDay.map((p) => (
            <li key={p.id} className="shrink-0">
              <button
                type="button"
                aria-label={`Foto ${fmtPhotoWhen(p)}${p.pose ? `, ${p.pose}` : ''}`}
                aria-current={p.id === photo.id}
                onClick={() =>
                  void navigate({ to: '/progress/photos/$photoId', params: { photoId: p.id }, replace: true })
                }
                className={cn(
                  'block rounded-lg p-0.5 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none',
                  choiceHoverClass,
                  p.id === photo.id && 'ring-2 ring-primary',
                )}
              >
                <ProgressImage photo={p} size="thumb" className="h-16 w-12 rounded-md" alt="" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-5 grid grid-cols-2 gap-2">
        <Button
          variant="outline"
          disabled={busy}
          onClick={() => void run(async () => void (await shareOrDownloadFile(await photoFile(db, photo))))}
        >
          <Share aria-hidden />
          Teilen
        </Button>
        <Button
          variant="outline"
          disabled={busy}
          onClick={() =>
            void run(async () => {
              const file = await photoFile(db, photo);
              downloadBlob(file.name, file);
            })
          }
        >
          <Download aria-hidden />
          Herunterladen
        </Button>
      </div>
      <PhotoTimeDialog photos={[photo]} open={timeOpen} onOpenChange={setTimeOpen} />
    </Page>
  );
}
