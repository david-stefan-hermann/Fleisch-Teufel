import { hasPose, posesInUse, samePose, type ISODate, type ProgressPhoto } from '@ft/shared';
import { useNavigate } from '@tanstack/react-router';
import { useMemo } from 'react';
import { useObjectUrl } from '@/components/MealPhoto';
import { fmt2 } from '@/lib/format';
import { ChoiceChips } from '@/components/ChoiceChips';
import { Field } from '@/components/Field';
import type { VerlaufSearch } from '@/app/router';
import { useOfferedPoses } from '../photos/hooks';
import type { VerlaufData } from './useVerlaufData';
import { useProgressThumb } from '../photos/ProgressImage';

export const kg2 = (v: number) => `${fmt2(v)}\u00a0kg`;
export const signedKg = (v: number) => `${v > 0 ? '+' : ''}${fmt2(v)} kg`;

/** The photo a day shows: the one picked by id, else one of the picked pose, else its first. */
export interface PhotoPick {
  id: string | null;
  pose: string | null;
}
export const NO_PICK: PhotoPick = { id: null, pose: null };

export function pickOfDay(photos: readonly ProgressPhoto[], pick: PhotoPick): ProgressPhoto | null {
  return (
    photos.find((p) => p.id === pick.id) ??
    (pick.pose ? photos.find((p) => p.pose && samePose(p.pose, pick.pose!)) : undefined) ??
    photos[0] ??
    null
  );
}

/** Photos by day (old to new days, by time within a day). */
export function photosByDay(photos: readonly ProgressPhoto[]): Map<ISODate, ProgressPhoto[]> {
  const map = new Map<ISODate, ProgressPhoto[]>();
  for (const p of photos) (map.get(p.date) ?? map.set(p.date, []).get(p.date)!).push(p);
  return map;
}

/** A thumbnail inside an SVG chart (`<image>`), a grey box until it is there. */
export function SvgThumb({
  photo,
  x,
  y,
  width,
  height,
  clipPath,
  className,
}: {
  photo: Pick<ProgressPhoto, 'id' | 'thumbId'>;
  x: number;
  y: number;
  width: number;
  height: number;
  clipPath: string;
  className?: string;
}) {
  const url = useObjectUrl(useProgressThumb(photo), photo.thumbId);
  return url ? (
    <image
      href={url}
      x={x}
      y={y}
      width={width}
      height={height}
      preserveAspectRatio="xMidYMid slice"
      clipPath={clipPath}
      className={className}
    />
  ) : (
    <rect x={x} y={y} width={width} height={height} rx={6} fill="var(--muted)" className={className} />
  );
}

/**
 * The pose filter of comparison, time lapse and gallery (search param `pose`, replaced): the poses on live
 * photos (`posesInUse`, also ones no longer offered); a pose no photo has any more counts as "Alle".
 */
export function usePoseFilter(data: VerlaufData, search: VerlaufSearch) {
  const navigate = useNavigate({ from: '/progress/verlauf' });
  const offered = useOfferedPoses();
  const poses = useMemo(() => posesInUse(data.photos, offered ?? []), [data.photos, offered]);
  const pose = search.pose && hasPose(poses, search.pose) ? search.pose : null;
  const setPose = (next: string | null) =>
    void navigate({
      search: (s) => ({ ...s, pose: next ?? undefined, a: undefined, b: undefined }),
      replace: true,
      resetScroll: false,
    });
  return { pose, poses, setPose };
}

/** The key of the chip "Alle" (no pose filter). */
const ALL = '__all';

/** "Alle" and the poses as chips under the label "Pose" (like the poses of a photo). */
export function PoseFilterChips({
  poses,
  value,
  onChange,
}: {
  poses: readonly string[];
  value: string | null;
  onChange: (pose: string | null) => void;
}) {
  const chosen = value === null ? ALL : (poses.find((p) => samePose(p, value)) ?? value);
  return (
    <Field label="Pose">
      <ChoiceChips
        label="Pose wählen"
        options={[{ value: ALL, label: 'Alle' }, ...poses.map((p) => ({ value: p, label: p }))]}
        value={chosen}
        onChange={(p) => onChange(p === null || p === ALL ? null : p)}
      />
    </Field>
  );
}

/** Opens the big view of a photo (search param `foto`, pushed: back closes it). */
export function useOpenPhoto(): (photo: ProgressPhoto) => void {
  const navigate = useNavigate({ from: '/progress/verlauf' });
  return (photo) => void navigate({ search: (s) => ({ ...s, foto: photo.id }), resetScroll: false });
}
