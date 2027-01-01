import { addDays } from '@ft/shared';
import { Link } from '@tanstack/react-router';
import { useMemo, useState } from 'react';
import { DesktopPage } from '@/components/desktop/DesktopPage';
import { FillCard } from '@/components/desktop/FillCard';
import { usePeriod } from '@/components/desktop/period';
import { IconCompare, IconGallery, IconPlay } from '@/components/icons';
import { RangeSwitch, type RangeOption } from '@/components/RangeSwitch';
import { Button } from '@/components/ui/button';
import { useProgressPhotos } from '@/features/progress/photos/hooks';
import { AddPhotosButton } from '@/features/progress/photos/parts';
import { DeskGate } from '../data/deskData';
import { PhotoWindow } from '../shared/PhotoWindow';
import { LapseView } from './LapseView';
import { PairView } from './PairView';
import { NoPhotos, PhotoDrop, PoseChoice, usePhotoData, usePose } from './parts';
import { ofPose, photosIn } from './series';
import { photoPair, photoView } from './state';

const VIEWS: RangeOption<'vergleich' | 'zeitraffer'>[] = [
  { value: 'vergleich', label: 'Vergleich', icon: <IconCompare aria-hidden /> },
  { value: 'zeitraffer', label: 'Zeitraffer', icon: <IconPlay aria-hidden /> },
];

/**
 * Comparison and time lapse of the progress photos of the head's period (`/photos`). The page fills the window and
 * never scrolls; "Größe" makes the photos bigger, then only their area scrolls. All photos: `DeskPhotosPage`.
 */
export function PhotoComparePage() {
  return (
    <DesktopPage
      title="Fotos"
      period="single"
      actions={
        <>
          <Button variant="outline" asChild>
            <Link to="/progress/photos">
              <IconGallery aria-hidden />
              <span className="max-[1600px]:sr-only">Alle Fotos</span>
            </Link>
          </Button>
          <AddPhotosButton stay className="max-[1600px]:sr-only" />
        </>
      }
    >
      <PhotoDrop />
      <DeskGate>
        <Content />
      </DeskGate>
    </DesktopPage>
  );
}

function Content() {
  const data = usePhotoData();
  const photos = useProgressPhotos();
  const period = usePeriod();
  const { to } = period;
  // The period stops at the first day of diary and weight; photos may be older, so a length counts in full here.
  const from = period.key === 'own' ? period.from : addDays(to, 1 - Number(period.key));
  const view = photoView.use();
  const { pose, poses } = usePose(photos ?? []);
  const pair = photoPair.use();
  const [shown, setShown] = useState<string | null>(null);
  // A pair chosen in "Alle Fotos" is shown until the period changes.
  const kept = pair.keep === `${period.key} ${to}` ? `${pair.a?.date} ${pair.b?.date}` : '';
  const list = useMemo(
    () => photosIn(ofPose(photos ?? [], pose), from, to, kept ? kept.split(' ') : []),
    [photos, pose, from, to, kept],
  );
  if (!photos) return null;
  const lead = (
    <>
      <RangeSwitch
        label="Ansicht"
        options={VIEWS}
        value={view}
        onChange={(v) => photoView.set(v)}
        className="w-58"
      />
      <PoseChoice poses={poses} pose={pose} />
    </>
  );
  const View = view === 'vergleich' ? PairView : LapseView;
  return (
    <>
      <FillCard aria-label={view === 'vergleich' ? 'Vergleich' : 'Zeitraffer'}>
        {list.length === 0 ? (
          <NoPhotos />
        ) : (
          <View data={data} list={list} from={from} to={to} lead={lead} onOpen={(p) => setShown(p.id)} />
        )}
      </FillCard>
      <PhotoWindow data={data} photos={photos} list={list} shown={shown} onShow={setShown} />
    </>
  );
}
