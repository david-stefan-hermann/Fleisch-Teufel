import type { ISODate, WeightEntry } from '@ft/shared';
import { useState } from 'react';
import { useDb } from '@/app/session';
import { removeWeightWithUndo } from '@/features/progress/removeWeight';
import { WeightDialog as ProgressWeightDialog } from '@/features/progress/WeightDialog';
import { useToday, useWeights } from '@/hooks/data';
import type { WeighIn } from './weighIns';

/** The weight dialog of "Fortschritt", to be opened from everywhere on the desktop: it reads its data itself. */
export function WeightDialog({
  entry,
  date: day,
  onClose,
}: {
  /** The weigh-in to change; `new` logs one; null is closed. */
  entry: 'new' | WeighIn | null;
  /** The day a new weigh-in starts on; without it today. */
  date?: ISODate;
  onClose: () => void;
}) {
  const db = useDb();
  const today = useToday();
  const weights = useWeights();
  const date = entry && entry !== 'new' ? entry.date : null;
  // As on the phone, the record is the one of the moment the dialog opened; `date` is null while it closes, which keeps
  // the record on the screen, and the next opening reads it anew.
  const [held, setHeld] = useState<{ date: ISODate | null; record: WeightEntry | null }>({
    date: null,
    record: null,
  });
  let record = held.record;
  if (entry === 'new') record = null;
  else if (date && (held.date !== date || !record)) record = weights?.find((w) => w.date === date) ?? null;
  if (held.date !== date || held.record !== record) setHeld({ date, record });
  return (
    <ProgressWeightDialog
      // A weigh-in opens once its record is read, never as a new one.
      open={entry === 'new' || (entry !== null && record !== null)}
      onOpenChange={(open) => !open && onClose()}
      // For a new weigh-in the dialog only takes its first date from this.
      today={entry === 'new' ? (day ?? today) : today}
      entry={record}
      last={weights?.at(-1)?.kg ?? null}
      weights={weights}
      onDelete={record ? () => void removeWeightWithUndo(db, record) : undefined}
    />
  );
}
