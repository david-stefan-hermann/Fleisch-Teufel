import { useNavigate, useParams, useRouter } from '@tanstack/react-router';
import { IconDelete, IconDownload, IconShare } from '@/components/icons';
import { useMemo, useState } from 'react';
import { notify } from '@/lib/notify';
import { useDb } from '@/app/session';
import { NotFoundPage } from '@/components/NotFoundPage';
import { KeyValueList, KeyValueRow } from '@/components/KeyValueList';
import { Page, Section, SectionBody } from '@/components/Page';
import { InlineTarget } from '@/components/tappable';
import { Button } from '@/components/ui/button';
import { removePhotos, restorePhotos } from '@/db/progressPhotos';
import { downloadBlob, shareOrDownloadFile } from '@/features/reports/export';
import { useWeights } from '@/hooks/data';
import { useSubmitting } from '@/hooks/useSubmitting';
import { goBackOr } from '@/lib/history';
import { fmt2, fmtPhotoWhen } from '@/lib/format';
import { useProgressPhoto, useProgressPhotos, useSavedStates, useTrendOn } from './hooks';
import { SavedBadge } from './parts';
import { PhotoTimeDialog } from './PhotoTimeDialog';
import { PoseChips } from './PoseChips';
import { ProgressImage } from './ProgressImage';
import { photoFile } from './share';
import { PhotoButton } from '@/components/PhotoButton';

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
  const { run, busy, active } = useSubmitting();

  if (photo === undefined) return null;
  if (photo === null || photo.deleted) return <NotFoundPage title="Foto" what="Foto nicht gefunden" />;

  const sameDay = photos?.filter((p) => p.date === photo.date) ?? [];
  const weighed = weights?.find((w) => w.date === photo.date)?.kg;
  const trend = trendOn?.(photo.date);

  async function remove() {
    await removePhotos(db, [photoId]);
    notify.undo('Foto gelöscht', () => void restorePhotos(db, [photoId]));
    goBackOr(router.history, 1, () => void navigate({ to: '/progress/photos', replace: true }));
  }

  return (
    <Page
      title="Foto"
      back="/progress/photos"
      withTabBar={false}
      pattern={false}
      actions={
        <Button
          variant="ghost"
          size="icon"
          aria-label="Löschen"
          disabled={busy}
          busy={active === 'delete'}
          onClick={() => void run(remove, 'delete')}
        >
          <IconDelete className="text-destructive" aria-hidden />
        </Button>
      }
    >
      <Section>
        <ProgressImage
          photo={photo}
          size="full"
          fit="contain"
          className="aspect-[3/4] w-full"
          alt={`Foto vom ${fmtPhotoWhen(photo)}`}
        />
      </Section>
      <Section>
        <SectionBody>
          <div className="flex items-center justify-between gap-2">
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
            <KeyValueList dense>
              {weighed !== undefined && <KeyValueRow label="Gewicht" value={`${fmt2(weighed)} kg`} />}
              {trend !== undefined && <KeyValueRow label="Trend" value={`${fmt2(trend)} kg`} />}
            </KeyValueList>
          )}
          <PoseChips photo={photo} />
          {sameDay.length > 1 && (
            <ul className="flex gap-2 overflow-x-auto overscroll-x-contain" aria-label="Fotos dieses Tages">
              {sameDay.map((p) => (
                <li key={p.id} className="shrink-0">
                  <PhotoButton
                    aria-label={`Foto ${fmtPhotoWhen(p)}${p.pose ? `, ${p.pose}` : ''}`}
                    state="current"
                    selected={p.id === photo.id}
                    onClick={() =>
                      void navigate({
                        to: '/progress/photos/$photoId',
                        params: { photoId: p.id },
                        replace: true,
                        // Another photo of the day is a choice on this page: the page stays where it is.
                        resetScroll: false,
                      })
                    }
                    className="p-0.5"
                  >
                    <ProgressImage photo={p} size="thumb" className="h-16 w-12 rounded-md" alt="" />
                  </PhotoButton>
                </li>
              ))}
            </ul>
          )}
          <div className="grid grid-cols-2 gap-2">
            <Button
              variant="outline"
              disabled={busy}
              busy={active === 'share'}
              onClick={() =>
                void run(async () => void (await shareOrDownloadFile(await photoFile(db, photo))), 'share')
              }
            >
              <IconShare aria-hidden />
              Teilen
            </Button>
            <Button
              variant="outline"
              disabled={busy}
              busy={active === 'download'}
              onClick={() =>
                void run(async () => {
                  const file = await photoFile(db, photo);
                  downloadBlob(file.name, file);
                }, 'download')
              }
            >
              <IconDownload aria-hidden />
              Herunterladen
            </Button>
          </div>
        </SectionBody>
      </Section>
      <PhotoTimeDialog photos={[photo]} open={timeOpen} onOpenChange={setTimeOpen} />
    </Page>
  );
}
