import { hasPose, posesInUse, type ISODate, type ProgressPhoto } from '@ft/shared';
import { useMemo } from 'react';
import { ChoiceChips } from '@/components/ChoiceChips';
import { FileDrop } from '@/components/desktop/FileDrop';
import { IconUpload } from '@/components/icons';
import { EmptyState } from '@/components/Page';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useDb } from '@/app/session';
import { useOfferedPoses } from '@/features/progress/photos/hooks';
import { pickProgressPhotos, takeProgressPhotos } from '@/features/progress/photos/upload';
import { useDesk } from '../data/deskData';
import { photoPose } from './state';

/** The weigh-ins, trend and settings the photo views need, from the desktop's data. */
export function usePhotoData() {
  const desk = useDesk();
  return useMemo(
    () => ({
      today: desk.today,
      settings: desk.settings,
      weights: [...desk.weightEntries],
      trend: [...desk.trend],
    }),
    [desk],
  );
}
export type PhotoData = ReturnType<typeof usePhotoData>;

/** The chosen pose and those there are; a pose no photo has any more counts as "Alle". */
export function usePose(photos: readonly ProgressPhoto[]) {
  const wish = photoPose.use();
  const offered = useOfferedPoses();
  const poses = useMemo(() => posesInUse(photos, offered ?? []), [photos, offered]);
  return { pose: wish && hasPose(poses, wish) ? wish : null, poses };
}

const ALL = '__all';
export function PoseChoice({ poses, pose }: { poses: readonly string[]; pose: string | null }) {
  return (
    <ChoiceChips
      label="Pose wählen"
      options={[{ value: ALL, label: 'Alle' }, ...poses.map((p) => ({ value: p, label: p }))]}
      value={pose ?? ALL}
      onChange={(p) => photoPose.set(p === null || p === ALL ? null : p)}
    />
  );
}

export function NoPhotos() {
  const db = useDb();
  return (
    <EmptyState title="Noch keine Fotos">
      <Button onClick={() => pickProgressPhotos(db)}>
        <IconUpload aria-hidden />
        Fotos hochladen
      </Button>
    </EmptyState>
  );
}

/** Photos dragged onto a photo page go the way of its button "Fotos hochladen"; `onPick` as there. */
export function PhotoDrop({ onPick }: { onPick?: () => void }) {
  const db = useDb();
  return <FileDrop label="Fotos hier ablegen" onFiles={(files) => takeProgressPhotos(db, files, onPick)} />;
}

/** Behind the date of a photo that does not lie in the chosen period. */
export function Outside({ date, from, to }: { date: ISODate; from: ISODate; to: ISODate }) {
  if (date >= from && date <= to) return null;
  return (
    <Badge className="ml-2 align-middle">{date < from ? 'vor dem Zeitraum' : 'nach dem Zeitraum'}</Badge>
  );
}
