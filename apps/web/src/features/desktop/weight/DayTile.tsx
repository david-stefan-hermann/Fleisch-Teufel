import { addDays, diffDays, N, type ISODate, type ProgressPhoto } from '@ft/shared';
import { useState } from 'react';
import { IconBack, IconForward } from '@/components/icons';
import { KeyValueList, KeyValueRow } from '@/components/KeyValueList';
import { EmptyState } from '@/components/Page';
import { PhotoButton } from '@/components/PhotoButton';
import { Button } from '@/components/ui/button';
import { DashCard } from '@/components/desktop/DashGrid';
import { PhotoStage } from '@/components/desktop/PhotoStage';
import { ProgressImage } from '@/features/progress/photos/ProgressImage';
import { towardsGoal } from '@/features/progress/verlauf/VerlaufView';
import { fmt0, fmt2, fmtDate, fmtWeekdayShort, NO_VALUE } from '@/lib/format';
import { useDesk } from '../data/deskData';
import { weightChange } from '../shared/weighIns';
import { PhotoArrows } from './PhotoArrows';

/**
 * The chosen day: photo and figures. The tile is always equally high, the photo fits in (also landscape, also none).
 * Without a photo on this day the last one before it stands there.
 */
export function DayTile({
  photos,
  from,
  to,
  day,
  onDay,
  onPhoto,
}: {
  /** All photos, old to new. */
  photos: readonly ProgressPhoto[];
  from: ISODate;
  to: ISODate;
  day: ISODate;
  onDay: (d: ISODate) => void;
  onPhoto: (p: ProgressPhoto) => void;
}) {
  const desk = useDesk();
  const [pick, setPick] = useState<string | null>(null);
  const near = photos.findLast((p) => p.date <= day);
  const ofDay = near ? photos.filter((p) => p.date === near.date) : [];
  const index = Math.max(
    0,
    ofDay.findIndex((p) => p.id === pick),
  );
  const photo = ofDay[index];
  const ago = photo ? diffDays(photo.date, day) : 0;
  const weighed = desk.weights.find((w) => w.date === day)?.kg;
  const trend = desk.trendOn(day);
  const since = day === from && trend !== null ? 0 : (weightChange(desk, from, day)?.kg ?? null);
  const row = desk.rowByDate.get(day);
  const kcal = row && desk.nutrientOf(row, N.kcal);
  const kg = (v: number | null | undefined) => (v == null ? NO_VALUE : `${fmt2(v)}\u00a0kg`);
  const arrow = (by: 1 | -1) => (
    <Button
      variant="ghost"
      size="icon"
      aria-label={by < 0 ? 'Einen Tag zurück' : 'Einen Tag vor'}
      disabled={by < 0 ? day <= from : day >= to}
      onClick={() => onDay(addDays(day, by))}
    >
      {by < 0 ? <IconBack aria-hidden /> : <IconForward aria-hidden />}
    </Button>
  );
  return (
    <DashCard
      span={4}
      title={<span className="tabular">{`${fmtWeekdayShort(day)} ${fmtDate(day)}`}</span>}
      className="@max-[60rem]:col-span-12"
      action={
        <div className="flex">
          {arrow(-1)}
          {arrow(1)}
        </div>
      }
    >
      <PhotoStage rows={7}>
        {photo ? (
          <>
            <PhotoButton
              aria-label="Großansicht: Foto des Tages"
              zoom
              onClick={() => onPhoto(photo)}
              className="absolute inset-0 rounded-none"
            >
              <ProgressImage
                photo={photo}
                size="full"
                fit="contain"
                alt={`Foto vom ${fmtDate(photo.date)}`}
                className="size-full"
              />
            </PhotoButton>
            <PhotoArrows
              index={index}
              count={ofDay.length}
              onStep={(by) => setPick(ofDay[(index + by + ofDay.length) % ofDay.length]!.id)}
            />
          </>
        ) : (
          <EmptyState compact title="Kein Foto" className="absolute inset-0 place-content-center" />
        )}
      </PhotoStage>
      <KeyValueList dense className="p-4">
        <KeyValueRow
          label="Foto"
          value={
            !photo
              ? NO_VALUE
              : `${photo.pose ?? 'Ohne Pose'}${ago ? `, ${fmt0(ago)} ${ago === 1 ? 'Tag' : 'Tage'} vorher` : ''}`
          }
        />
        <KeyValueRow label="Gewogen" value={kg(weighed)} />
        <KeyValueRow label="Geglättet" value={kg(trend)} />
        <KeyValueRow
          label="Seit Beginn"
          value={since === null ? NO_VALUE : `${since > 0 ? '+' : ''}${kg(since)}`}
          tone={since !== null && towardsGoal(since, desk) ? 'good' : undefined}
        />
        <KeyValueRow
          label="Gegessen"
          value={row && kcal ? `${fmt0(kcal)} von ${fmt0(desk.budgetOf(row))}\u00a0kcal` : NO_VALUE}
        />
      </KeyValueList>
    </DashCard>
  );
}
