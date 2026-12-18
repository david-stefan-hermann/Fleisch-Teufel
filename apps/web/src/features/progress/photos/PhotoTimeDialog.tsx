import { parseISODate, photoDayChoices, type ProgressPhoto } from '@ft/shared';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { useDb } from '@/app/session';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Wheel } from '@/components/Wheel';
import { restorePhotoTimes, setPhotosDay, setPhotoTime } from '@/db/progressPhotos';
import { useSubmitting } from '@/hooks/useSubmitting';
import { fmtWeekdayDot } from '@/lib/format';

const HOURS = Array.from({ length: 24 }, (_, h) => String(h).padStart(2, '0'));
const MINUTES = Array.from({ length: 60 }, (_, m) => String(m).padStart(2, '0'));

/**
 * Day and time of a progress photo: wheels for the day (60 before to 7 after its day), hour and
 * minute, like the time of a diary meal. The day is free: it is the day the photo counts for.
 */
export function PhotoTimeDialog({
  photo,
  open,
  onOpenChange,
}: {
  photo: ProgressPhoto;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showCloseButton={false}>
        {/* A new form per opening starts again from the photo's values. */}
        <PhotoTimeForm key={`${open}-${photo.updatedAt}`} photo={photo} onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

/** "So. 06.12. 2026, 07:16" of a stored `takenAt` (its calendar day, as the camera wrote it). */
function shotLabel(takenAt: string): string {
  const day = takenAt.slice(0, 10);
  return `${fmtWeekdayDot(day)} ${parseISODate(day).getFullYear()}, ${takenAt.slice(11, 16)}`;
}

function PhotoTimeForm({ photo, onClose }: { photo: ProgressPhoto; onClose: () => void }) {
  const db = useDb();
  const { run, busy } = useSubmitting();
  const days = useMemo(() => photoDayChoices(photo.date), [photo.date]);
  const dayLabels = useMemo(() => days.map(fmtWeekdayDot), [days]);
  const start = {
    day: days.indexOf(photo.date),
    hour: Number(photo.takenAt.slice(11, 13)),
    minute: Number(photo.takenAt.slice(14, 16)),
  };
  const [day, setDay] = useState(start.day);
  const [hour, setHour] = useState(start.hour);
  const [minute, setMinute] = useState(start.minute);
  const changed = day !== start.day || hour !== start.hour || minute !== start.minute;

  async function apply() {
    const before = { date: photo.date, takenAt: photo.takenAt, takenAtSource: photo.takenAtSource };
    const date = days[day]!;
    await setPhotoTime(db, photo.id, { date, takenAt: `${date}T${HOURS[hour]}:${MINUTES[minute]}` });
    onClose();
    toast('Tag und Uhrzeit geändert', {
      action: { label: 'Rückgängig', onClick: () => void setPhotoTime(db, photo.id, before) },
    });
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Tag und Uhrzeit</DialogTitle>
        {photo.takenAtSource !== 'manual' && (
          <DialogDescription className="tabular">Laut Foto: {shotLabel(photo.takenAt)}</DialogDescription>
        )}
      </DialogHeader>
      <DialogBody>
        <div className="grid grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)] gap-2 text-center">
          <span className="text-xs text-muted-foreground">Tag</span>
          <span className="text-xs text-muted-foreground">Stunde</span>
          <span className="text-xs text-muted-foreground">Minute</span>
          <TimeWheel label="Tag" items={dayLabels} index={day} onTurn={setDay} />
          <TimeWheel label="Stunde" items={HOURS} index={hour} onTurn={setHour} />
          <TimeWheel label="Minute" items={MINUTES} index={minute} onTurn={setMinute} />
        </div>
      </DialogBody>
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          Abbrechen
        </Button>
        <Button disabled={!changed || busy} onClick={() => void run(apply)}>
          Übernehmen
        </Button>
      </DialogFooter>
    </>
  );
}

/**
 * One day for several photos (the selection on "Fotos"): the day wheel of the time dialog, around
 * the newest photo's day; each photo keeps its time. `onDone` after the change (ends the selection).
 */
export function PhotosDayDialog({
  photos,
  open,
  onOpenChange,
  onDone,
}: {
  photos: readonly ProgressPhoto[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showCloseButton={false}>
        {open && photos.length > 0 && (
          <PhotosDayForm photos={photos} onClose={() => onOpenChange(false)} onDone={onDone} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function PhotosDayForm({
  photos,
  onClose,
  onDone,
}: {
  photos: readonly ProgressPhoto[];
  onClose: () => void;
  onDone: () => void;
}) {
  const db = useDb();
  const { run, busy } = useSubmitting();
  const anchor = useMemo(() => photos.reduce((a, p) => (p.date > a ? p.date : a), photos[0]!.date), [photos]);
  const days = useMemo(() => photoDayChoices(anchor), [anchor]);
  const dayLabels = useMemo(() => days.map(fmtWeekdayDot), [days]);
  const [day, setDay] = useState(() => days.indexOf(anchor));
  const date = days[day]!;
  const changed = photos.some((p) => p.date !== date);
  const n = photos.length;

  async function apply() {
    const before = await setPhotosDay(
      db,
      photos.map((p) => p.id),
      date,
    );
    onClose();
    onDone();
    toast(before.length === 1 ? 'Tag von 1 Foto geändert' : `Tag von ${before.length} Fotos geändert`, {
      action: { label: 'Rückgängig', onClick: () => void restorePhotoTimes(db, before) },
    });
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Tag</DialogTitle>
        <DialogDescription className="tabular">
          {n === 1 ? '1 Foto' : `${n} Fotos`}, die Uhrzeiten bleiben
        </DialogDescription>
      </DialogHeader>
      <DialogBody>
        <div className="mx-auto w-full max-w-48">
          <TimeWheel label="Tag" items={dayLabels} index={day} onTurn={setDay} />
        </div>
      </DialogBody>
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          Abbrechen
        </Button>
        <Button disabled={!changed || busy} onClick={() => void run(apply)}>
          Übernehmen
        </Button>
      </DialogFooter>
    </>
  );
}

function TimeWheel({
  label,
  items,
  index,
  onTurn,
}: {
  label: string;
  items: readonly string[];
  index: number;
  onTurn: (index: number) => void;
}) {
  return (
    <div className="relative">
      <div className="pointer-events-none absolute inset-x-0 top-11 h-11 rounded-lg bg-muted" aria-hidden />
      <Wheel
        label={label}
        items={items}
        index={index}
        onChange={onTurn}
        onSettle={onTurn}
        className="text-lg"
      />
    </div>
  );
}
