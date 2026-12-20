import { INTENSITY_LABELS_DE, uuidv7, type Intensity } from '@ft/shared';
import { useState, type ReactNode } from 'react';
import { ComputedValueField } from '@/components/ComputedValueField';
import { DurationField } from '@/components/DurationField';
import { useDb } from '@/app/session';
import { Field, TextAreaField, TextField } from '@/components/Field';
import { NumberField } from '@/components/NumberField';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { RangeSwitch } from '@/components/RangeSwitch';
import { saveRecord } from '@/db/write';
import { useSubmitting } from '@/hooks/useSubmitting';
import { fmt0, fmt1, NO_VALUE } from '@/lib/format';

/**
 * Duration, intensity, kcal (`kcal`, a slot: the sport page and logging show a field, the
 * editor of a saved training a total) and note of one activity. An own sport has a single MET
 * value: the intensity is locked on "Mittel".
 */
const INTENSITY_OPTIONS = (['light', 'moderate', 'vigorous'] as const satisfies readonly Intensity[]).map(
  (i) => ({ value: i, label: INTENSITY_LABELS_DE[i] }),
);

export function TrainingFields({
  name,
  intensity,
  onIntensityChange,
  intensityDisabled,
  minutes,
  onMinutesChange,
  note,
  onNoteChange,
  kcal,
}: {
  /** The sport, for the accessible name of the duration chips. */
  name?: string;
  intensity: Intensity;
  onIntensityChange: (i: Intensity) => void;
  /** Own sports have a single MET value. */
  intensityDisabled?: boolean;
  minutes: number | null;
  /** A valid duration (chip or typed); null while the field holds none. */
  onMinutesChange: (m: number | null) => void;
  note: string;
  onNoteChange: (note: string) => void;
  kcal?: ReactNode;
}) {
  return (
    <>
      <DurationField name={name} value={minutes} onCommit={onMinutesChange} />
      <Field label="Intensität">
        {(labelId) => (
          <RangeSwitch
            aria-labelledby={labelId}
            options={INTENSITY_OPTIONS}
            value={intensityDisabled ? 'moderate' : intensity}
            onChange={onIntensityChange}
            disabled={intensityDisabled}
          />
        )}
      </Field>
      {kcal}
      <TextAreaField
        label="Notiz (optional)"
        value={note}
        maxLength={2000}
        onChange={onNoteChange}
        placeholder="z. B. Bankdrücken 3 × 8 à 60 kg, Kniebeugen 4 × 10…"
      />
    </>
  );
}

/** "Eigene Sportart": name and MET value; mount it with a `key` per `defaultName` to prefill the name. */
export function CustomTypeDialog({
  open,
  onOpenChange,
  onCreated,
  defaultName = '',
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onCreated: (id: string) => void;
  defaultName?: string;
}) {
  const db = useDb();
  const [name, setName] = useState(defaultName);
  const [met, setMet] = useState<number | null>(6);
  const { run, busy } = useSubmitting();
  const valid = name.trim().length > 0 && met !== null && met >= 1 && met <= 25;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>Eigene Sportart</DialogTitle>
        </DialogHeader>
        <DialogBody>
          <TextField
            label="Name"
            value={name}
            onChange={setName}
            enterKeyHint="next"
            placeholder="z. B. Stand-up-Paddling…"
          />
          <NumberField
            label="MET-Wert"
            hint="Gehen 3,5 · Radfahren 7 · Joggen 10"
            value={met}
            onValueChange={setMet}
            error={met !== null && (met < 1 || met > 25) ? 'Zwischen 1 und 25' : null}
          />
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Abbrechen
          </Button>
          <Button
            disabled={!valid}
            busy={busy}
            onClick={() =>
              void run(async () => {
                const id = uuidv7();
                await saveRecord(db, 'exerciseTypes', { id, name: name.trim(), met: met! });
                onCreated(id);
                setName('');
                onOpenChange(false);
              })
            }
          >
            Speichern
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Highest kcal of one training (the schema's limit). */
export const MAX_TRAINING_KCAL = 20_000;

/** Whether typed kcal can be logged: none typed (computed), or a whole number in the range. */
export const validOwnKcal = (own: number | null) =>
  own === null || (Number.isFinite(own) && own >= 0 && own <= MAX_TRAINING_KCAL);

/**
 * The kcal of a training: the computed value (with the formula below) until a number is typed (a
 * watch's value). A typed value stays when the duration changes. Without `onOwnChange` (the editor of
 * a saved training) the value is only shown. `marks` are short states next to the label
 * ("Standardgewicht", "nicht angerechnet").
 */
export function TrainingKcal({
  label = 'Verbrauch',
  computed,
  own = null,
  onOwnChange,
  met,
  weightKg,
  minutes,
  marks = [],
}: {
  label?: string;
  computed: number;
  own?: number | null;
  onOwnChange?: (own: number | null) => void;
  met: number | null;
  weightKg: number;
  minutes: number | null;
  marks?: string[];
}) {
  return (
    <ComputedValueField
      label={label}
      marks={marks}
      computed={computed}
      own={own}
      onOwnChange={onOwnChange}
      unit="kcal"
      decimals={0}
      tone="exercise"
      error={validOwnKcal(own) ? null : `0 bis ${fmt0(MAX_TRAINING_KCAL)} kcal`}
      note={
        <>
          (MET {met ? fmt1(met) : NO_VALUE} − 1) × {fmt1(weightKg)} kg ×{' '}
          {minutes ? fmt1(minutes / 60) : NO_VALUE} h
        </>
      }
    />
  );
}
