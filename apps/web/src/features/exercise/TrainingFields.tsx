import { INTENSITY_LABELS_DE, uuidv7, type CustomExerciseType, type Intensity } from '@ft/shared';
import { useState, type ReactNode } from 'react';
import { ComputedValueField } from '@/components/ComputedValueField';
import { DurationField } from '@/components/DurationField';
import { useDb } from '@/app/session';
import { Field, TextAreaField, TextField } from '@/components/Field';
import { IconDelete } from '@/components/icons';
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
import type { UserDb } from '@/db/dexie';
import { deleteSport, updateSport } from '@/db/sports';
import { restoreRecord, saveRecord } from '@/db/write';
import { useSubmitting } from '@/hooks/useSubmitting';
import { fmt0, fmt1, NO_VALUE } from '@/lib/format';
import { notify } from '@/lib/notify';
import { notifySaved } from '@/lib/notifyChanged';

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

/** Deletes an own sport at once, with "Rückgängig" (its list, its dialog and its page). */
export async function deleteSportWithUndo(db: UserDb, sport: Pick<CustomExerciseType, 'id' | 'name'>) {
  await deleteSport(db, sport.id);
  notify.undo(`„${sport.name}“ gelöscht`, () => void restoreRecord(db, 'exerciseTypes', sport.id));
}

const MIN_MET = 1;
const MAX_MET = 25;

interface CustomTypeProps {
  /** The own sport to change; without it a new one. */
  sport?: CustomExerciseType | null;
  /** The name a new one starts with. */
  defaultName?: string;
  /** The MET value a new one starts with. */
  defaultMet?: number;
  /** A new sport was saved. */
  onCreated?: (id: string, name: string) => void;
  /** The sport was deleted by the red trash in the head (with undo). */
  onDeleted?: () => void;
}

/** "Eigene Sportart": name and MET value of a new own sport, or of one to change (`sport`). */
export function CustomTypeDialog({
  open,
  onOpenChange,
  ...form
}: CustomTypeProps & { open: boolean; onOpenChange: (o: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent aria-describedby={undefined}>
        {/* Mounted per opening: it starts from the sport it was opened for. */}
        <CustomTypeForm {...form} onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function CustomTypeForm({
  sport,
  defaultName = '',
  defaultMet = 6,
  onCreated,
  onDeleted,
  onClose,
}: CustomTypeProps & { onClose: () => void }) {
  const db = useDb();
  // As it was when the dialog opened: only what differs from it is written (`updateSport`).
  const [opened] = useState(sport ?? null);
  const [name, setName] = useState(opened?.name ?? defaultName);
  const [met, setMet] = useState<number | null>(opened?.met ?? defaultMet);
  const { run, busy, active } = useSubmitting();
  const metValid = met !== null && met >= MIN_MET && met <= MAX_MET;
  const typed = name.trim();
  const changed = !opened || typed !== opened.name || met !== opened.met;
  const valid = typed.length > 0 && metValid;

  async function save() {
    if (!opened) {
      const id = uuidv7();
      await saveRecord(db, 'exerciseTypes', { id, name: typed, met: met! });
      onCreated?.(id, typed);
      return onClose();
    }
    const change = await updateSport(db, opened.id, {
      ...(typed !== opened.name && { name: typed }),
      ...(met !== opened.met && { met: met! }),
    });
    if (change) notifySaved(db, typed, change);
    // Deleted on another device while the dialog was open.
    else notify.error('Die Sportart gibt es nicht mehr');
    onClose();
  }

  return (
    <>
      <DialogHeader
        action={
          opened && (
            <Button
              variant="ghost-destructive"
              size="icon"
              aria-label={`„${opened.name}“ löschen`}
              disabled={busy}
              busy={active === 'delete'}
              onClick={() =>
                void run(async () => {
                  await deleteSportWithUndo(db, opened);
                  onClose();
                  onDeleted?.();
                }, 'delete')
              }
            >
              <IconDelete className="size-5" aria-hidden />
            </Button>
          )
        }
      >
        <DialogTitle>Eigene Sportart</DialogTitle>
      </DialogHeader>
      <DialogBody>
        <TextField
          label="Name"
          value={name}
          onChange={setName}
          maxLength={80}
          enterKeyHint="next"
          placeholder="z. B. Stand-up-Paddling…"
        />
        <NumberField
          label="MET-Wert"
          hint="Gehen 3,5 · Radfahren 7 · Joggen 10"
          value={met}
          onValueChange={setMet}
          error={met !== null && !metValid ? `Zwischen ${MIN_MET} und ${MAX_MET}` : null}
        />
      </DialogBody>
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          Abbrechen
        </Button>
        <Button
          disabled={!valid || !changed || busy}
          busy={active === 'save'}
          onClick={() => void run(save, 'save')}
        >
          Speichern
        </Button>
      </DialogFooter>
    </>
  );
}

/** Highest kcal of one training (the schema's limit). */
export const MAX_TRAINING_KCAL = 20_000;

/** Whether typed kcal can be logged: none typed (computed), or a whole number in the range. */
export const validOwnKcal = (own: number | null) =>
  own === null || (Number.isFinite(own) && own >= 0 && own <= MAX_TRAINING_KCAL);

/**
 * Whether the kcal of a stored training were changed: another typed number, an emptied field, or the computed
 * value taken instead of a typed one. A number typed back to what the page opened with is no change.
 */
export const ownKcalChanged = (own: number | null, start: number | null, computed: number) =>
  own !== start && Math.round(own ?? computed) !== Math.round(start ?? computed);

/**
 * The kcal of a training: the computed value (with the formula below) until a number is typed (a
 * watch's value). A typed value stays when the duration changes. Without `onOwnChange` (the editor of
 * a saved training) the value is only shown. `marks` are short states next to the label
 * ("Standardgewicht").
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
