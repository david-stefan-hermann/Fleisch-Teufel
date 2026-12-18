import { parseISODate, type ProgressPhoto } from '@ft/shared';
import { useId, useState } from 'react';
import { toast } from 'sonner';
import { useDb } from '@/app/session';
import { TextLink } from '@/components/tappable';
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
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { restorePhotoTimes, setPhotosTime } from '@/db/progressPhotos';
import { useSubmitting } from '@/hooks/useSubmitting';
import { today } from '@/lib/day';
import { fmtWeekdayDot } from '@/lib/format';

/**
 * Day and time of one progress photo or of several (the selection on "Fotos"), with the native date
 * and time fields like the weight and creatine dialogs: any day up to today. The day is free: it is the
 * day the photos count for. Several photos with different times start without a time ("unverändert":
 * each keeps its own) until one is set. `onDone` after a change (ends the selection).
 */
export function PhotoTimeDialog({
  photos,
  open,
  onOpenChange,
  onDone,
}: {
  photos: readonly ProgressPhoto[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone?: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showCloseButton={false}>
        {/* A new form per opening starts again from the photos' values. */}
        {open && photos.length > 0 && (
          <PhotoTimeForm photos={photos} onClose={() => onOpenChange(false)} onDone={onDone} />
        )}
      </DialogContent>
    </Dialog>
  );
}

/** "So. 06.12. 2026, 07:16" of a stored `takenAt` (its calendar day, as the camera wrote it). */
function shotLabel(takenAt: string): string {
  const day = takenAt.slice(0, 10);
  return `${fmtWeekdayDot(day)} ${parseISODate(day).getFullYear()}, ${takenAt.slice(11, 16)}`;
}

const timeOf = (p: ProgressPhoto) => p.takenAt.slice(11, 16);

function PhotoTimeForm({
  photos,
  onClose,
  onDone,
}: {
  photos: readonly ProgressPhoto[];
  onClose: () => void;
  onDone?: () => void;
}) {
  const db = useDb();
  const id = useId();
  const { run, busy } = useSubmitting();
  const first = photos[0]!;
  const n = photos.length;
  // The newest day of the photos; one common time, else none (each keeps its own).
  const startDate = photos.reduce((a, p) => (p.date > a ? p.date : a), first.date);
  const sameTime = photos.every((p) => timeOf(p) === timeOf(first));
  const [date, setDate] = useState(startDate);
  const [time, setTime] = useState<string | null>(sameTime ? timeOf(first) : null);
  const max = today();
  const changed = photos.some((p) => p.date !== date || (time !== null && timeOf(p) !== time));

  async function apply() {
    const before = await setPhotosTime(
      db,
      photos.map((p) => p.id),
      { date, time },
    );
    onClose();
    onDone?.();
    if (before.length === 0) return;
    toast(n === 1 ? 'Tag und Uhrzeit geändert' : `Tag und Uhrzeit von ${before.length} Fotos geändert`, {
      action: { label: 'Rückgängig', onClick: () => void restorePhotoTimes(db, before) },
    });
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Tag und Uhrzeit</DialogTitle>
        {n === 1 && first.takenAtSource !== 'manual' ? (
          <DialogDescription className="tabular">Laut Foto: {shotLabel(first.takenAt)}</DialogDescription>
        ) : (
          n > 1 && <DialogDescription className="tabular">{n} Fotos</DialogDescription>
        )}
      </DialogHeader>
      <DialogBody className="grid grid-cols-2 items-start gap-3">
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-date`}>Tag</Label>
          <Input
            id={`${id}-date`}
            type="date"
            value={date}
            max={max}
            onChange={(e) => e.target.value && setDate(e.target.value)}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-time`}>Uhrzeit</Label>
          <Input
            id={`${id}-time`}
            type="time"
            value={time ?? ''}
            onChange={(e) => setTime(e.target.value || (sameTime ? timeOf(first) : null))}
          />
          {time === null ? (
            <span className="text-xs text-muted-foreground">unverändert</span>
          ) : (
            !sameTime && (
              <TextLink tone="quiet" className="justify-self-start" onClick={() => setTime(null)}>
                Uhrzeiten behalten
              </TextLink>
            )
          )}
        </div>
      </DialogBody>
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          Abbrechen
        </Button>
        <Button disabled={!changed || busy || date > max} onClick={() => void run(apply)}>
          Übernehmen
        </Button>
      </DialogFooter>
    </>
  );
}
