import type { DayMeal, DaySummary, ExerciseEntry, ISODate } from '@ft/shared';
import { IconShare } from '@/components/icons';
import { Spinner } from '@/components/Spinner';
import { useState } from 'react';
import { notify } from '@/lib/notify';
import { useDb } from '@/app/session';
import { Button } from '@/components/ui/button';
import { CheckboxRow } from '@/components/ChoiceRows';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useSubmitting } from '@/hooks/useSubmitting';
import type { ShareParts } from './DayShareImage';
import {
  collectShareData,
  renderDayImage,
  shareDayFileName,
  shareImage,
  type ShareImageResult,
} from './shareDay';

export interface ShareDayDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  date: ISODate;
  summary: DaySummary;
  exerciseCredited: boolean;
  /** Setting "Schritte aufs Ziel anrechnen" (the steps row says "nicht angerechnet" when off). */
  stepsCredited?: boolean;
  meals: DayMeal[];
  exercises: ExerciseEntry[];
  note: string;
}

/**
 * "Tag teilen": choose food (default), training and note, then the day goes to the share sheet as a
 * picture (`renderDayImage`). The choice is not kept. Training and note are disabled when the day
 * has none.
 */
export function ShareDayDialog({ open, onOpenChange, ...props }: ShareDayDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent aria-describedby={undefined}>
        {/* A new form per opening starts again from the defaults. */}
        <ShareDayForm key={String(open)} {...props} onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function ShareDayForm({
  onClose,
  ...data
}: Omit<ShareDayDialogProps, 'open' | 'onOpenChange'> & { onClose: () => void }) {
  const db = useDb();
  const { run, busy } = useSubmitting();
  const hasTraining = data.exercises.length > 0;
  const hasNote = data.note.trim().length > 0;
  const [parts, setParts] = useState<ShareParts>({ food: true, training: false, note: false });
  // The picture is ready but the share sheet wants a fresh tap (iOS after a long rasterizing).
  const [ready, setReady] = useState<File | null>(null);
  const chosen = {
    food: parts.food,
    training: parts.training && hasTraining,
    note: parts.note && hasNote,
  };
  const none = !chosen.food && !chosen.training && !chosen.note;

  function finish(result: ShareImageResult, file: File) {
    if (result === 'needs-tap') {
      setReady(file);
      return;
    }
    if (result === 'downloaded') notify.success('Bild erstellt');
    if (result !== 'aborted') onClose();
  }

  function share() {
    void run(async () => {
      if (ready) {
        finish(await shareImage(ready), ready);
        return;
      }
      const full = await collectShareData(db, { ...data, parts: chosen });
      const blob = await renderDayImage(full);
      const file = new File([blob], shareDayFileName(data.date), { type: 'image/png' });
      finish(await shareImage(file), file);
    });
  }

  const set = (key: keyof ShareParts) => (v: boolean) => {
    setReady(null);
    setParts((p) => ({ ...p, [key]: v }));
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>Tag teilen</DialogTitle>
      </DialogHeader>
      <DialogBody className="gap-1">
        {/* Rows edge to edge: the checkbox lines up with the dialog's text; 4 px between them keeps the
            48 px rhythm of the rows before the design system. */}
        <CheckboxRow label="Essen" checked={parts.food} onCheckedChange={set('food')} className="-mx-4" />
        <CheckboxRow
          label="Training"
          checked={chosen.training}
          onCheckedChange={set('training')}
          disabled={!hasTraining}
          hint={hasTraining ? undefined : 'Kein Training eingetragen'}
          className="-mx-4"
        />
        <CheckboxRow
          label="Notiz"
          checked={chosen.note}
          onCheckedChange={set('note')}
          disabled={!hasNote}
          hint={hasNote ? undefined : 'Keine Notiz'}
          className="-mx-4"
        />
      </DialogBody>
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          Abbrechen
        </Button>
        <Button onClick={share} disabled={none || busy}>
          {busy ? <Spinner /> : <IconShare aria-hidden />} {ready ? 'Bild teilen' : 'Teilen'}
        </Button>
      </DialogFooter>
    </>
  );
}
