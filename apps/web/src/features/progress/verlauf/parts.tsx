import { samePose, type ISODate, type ProgressPhoto } from '@ft/shared';
import type { ReactNode } from 'react';
import { useObjectUrl } from '@/components/MealPhoto';
import { fmt2 } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useProgressThumb } from '../photos/ProgressImage';

export const kg2 = (v: number) => `${fmt2(v)} kg`;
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

/** One key figure of the history view (same look as the figures on the progress page). */
export function Figure({
  label,
  value,
  sub,
  tone,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  tone?: 'good';
}) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={cn('text-xl font-bold', tone === 'good' && 'text-good-text')}>{value}</dd>
      {sub && <dd className="truncate text-[11px] text-muted-foreground">{sub}</dd>}
    </div>
  );
}

/** A legend entry below a chart: swatch and label. */
export function LegendItem({ swatch, children }: { swatch: ReactNode; children: ReactNode }) {
  return (
    <li className="flex items-center gap-1.5">
      {swatch}
      {children}
    </li>
  );
}

export function Swatch({ color, opacity = 1 }: { color: string; opacity?: number }) {
  return (
    <span aria-hidden className="inline-block size-2.5 rounded-sm" style={{ background: color, opacity }} />
  );
}
