import { useState } from 'react';
import { useDb } from '@/app/session';
import { removeWeightWithUndo } from '@/features/progress/removeWeight';
import { WeightDialog as ProgressWeightDialog } from '@/features/progress/WeightDialog';
import { useToday, useWeights } from '@/hooks/data';
import type { WeighIn } from './weighIns';

/** The weight dialog of "Fortschritt", to be opened from everywhere on the desktop: it reads its data itself. */
export function WeightDialog({
  entry,
  onClose,
}: {
  /** The weigh-in to change; `new` logs one; null is closed. */
  entry: 'new' | WeighIn | null;
  onClose: () => void;
}) {
  const db = useDb();
  const today = useToday();
  const weights = useWeights();
  const date = entry && entry !== 'new' ? entry.date : null;
  // As on the phone, the record is the one of the moment the dialog opened, also while it closes.
  const found = date ? weights?.find((w) => w.date === date) : undefined;
  const [held, setHeld] = useState(found ?? null);
  const record =
    entry === null ? held : entry === 'new' ? null : held?.date === date ? held : (found ?? null);
  if (record !== held) setHeld(record);
  return (
    <ProgressWeightDialog
      // A weigh-in opens once its record is read, never as a new one.
      open={entry === 'new' || (entry !== null && record !== null)}
      onOpenChange={(open) => !open && onClose()}
      today={today}
      entry={record}
      last={weights?.at(-1)?.kg ?? null}
      weights={weights}
      onDelete={record ? () => void removeWeightWithUndo(db, record) : undefined}
    />
  );
}
