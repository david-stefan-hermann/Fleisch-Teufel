/**
 * The editor of an exercise of the plan. Every change is stored at once; closing says so, with one "Rückgängig" for
 * all of them. Finished trainings are not touched.
 */
import { MAX_SETS, MAX_WARMUP_SETS, type PlanExercise, type TrainingPlan } from '@ft/shared';
import { useRef, useState } from 'react';
import { useDb } from '@/app/session';
import { TextField } from '@/components/Field';
import { IconDelete } from '@/components/icons';
import { NumberField } from '@/components/NumberField';
import { RangeSwitch } from '@/components/RangeSwitch';
import { SwitchRow } from '@/components/tappable';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { joined } from '@/db/change';
import type { Change } from '@/db/dexie';
import * as tp from '@/db/trainingPlan';
import { clipFor, useCatalog } from '@/lib/exerciseCatalog';
import { notifyChanged } from '@/lib/notifyChanged';
import { ClipField } from './ClipField';
import type { InTurn } from './useSetWrites';

type Count = 'warmup' | 'sets' | 'from' | 'to';
const LIMITS: Record<Count, [number, number]> = {
  warmup: [0, MAX_WARMUP_SETS],
  sets: [1, MAX_SETS],
  from: [0, 999],
  to: [0, 999],
};
const fits = (n: number | null, [low, high]: [number, number]): n is number =>
  n !== null && n >= low && n <= high;

export function ExerciseEditor({
  plan,
  exercise,
  inTurn,
  onClose,
}: {
  plan: TrainingPlan;
  exercise: PlanExercise;
  inTurn: InTurn;
  onClose: () => void;
}) {
  const db = useDb();
  const catalog = useCatalog();
  const total = useRef<Change | null>(null);
  const [named] = useState(exercise.name);
  const [text, setText] = useState(() => ({ name: exercise.name, alt: exercise.alt?.name ?? '' }));
  const [numbers, setNumbers] = useState<Record<Count | 'altFrom' | 'altTo', number | null>>(() => ({
    warmup: exercise.warmup,
    sets: exercise.sets,
    from: exercise.from,
    to: exercise.to,
    altFrom: exercise.alt?.from ?? exercise.from,
    altTo: exercise.alt?.to ?? exercise.to,
  }));
  const type = (patch: Partial<typeof text>) => setText((t) => ({ ...t, ...patch }));

  const write = (run: () => Promise<Change>) =>
    void inTurn(async () => {
      const change = await run();
      if (change.length) total.current = joined(db, total.current, change);
    });
  const save = (patch: Partial<PlanExercise>) =>
    write(() => tp.changeExercise(db, plan.id, exercise.id, patch));
  const alt = exercise.alt;
  const typed = (field: keyof typeof numbers, n: number | null) =>
    setNumbers((all) => ({ ...all, [field]: n }));
  const take = (field: Count, n: number | null) => {
    typed(field, n);
    if (fits(n, LIMITS[field])) save({ [field]: n });
  };
  const takeAlt = (field: 'altFrom' | 'altTo', key: 'from' | 'to', n: number | null) => {
    typed(field, n);
    if (alt && fits(n, LIMITS[key])) save({ alt: { ...alt, [key]: n } });
  };

  /** Says what was changed; `removed`: the exercise goes, that has its own toast. */
  const close = (removed = false) => {
    onClose();
    // Renamed: the picture guessed by the old name comes along where the new one has none.
    const before = exercise.clip === null ? clipFor(named, null, catalog) : null;
    const name = text.name.trim() || named;
    if (!removed && before && name !== named && !clipFor(name, null, catalog)) save({ clip: before });
    void inTurn(async () => {
      if (removed) {
        const change = await tp.removeExercise(db, plan.id, exercise.id);
        if (change.length) notifyChanged(db, `„${name}“`, change, { message: `„${name}“ entfernt` });
      } else if (total.current) notifyChanged(db, `„${name}“`, total.current, { message: 'Plan geändert' });
    });
  };

  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogContent className="sm:max-w-sm" aria-describedby={undefined}>
        <DialogHeader
          action={
            <Button
              variant="ghost-destructive"
              size="icon"
              aria-label="Übung entfernen"
              title="Übung entfernen"
              onClick={() => close(true)}
            >
              <IconDelete />
            </Button>
          }
        >
          <DialogTitle>Übung</DialogTitle>
        </DialogHeader>
        <DialogBody className="gap-3">
          <TextField
            label="Name"
            maxLength={80}
            value={text.name}
            onChange={(name) => {
              type({ name });
              if (name.trim()) save({ name: name.trim() });
            }}
          />
          <ClipField name={exercise.name} clip={exercise.clip} onChange={(clip) => save({ clip })} />
          <div className="grid grid-cols-2 gap-2">
            <NumberField
              label="Aufwärmsätze"
              integer
              value={numbers.warmup}
              onValueChange={(n) => take('warmup', n)}
            />
            <NumberField
              label="Arbeitssätze"
              integer
              value={numbers.sets}
              onValueChange={(n) => take('sets', n)}
            />
            <NumberField
              label="Ziel von"
              integer
              value={numbers.from}
              onValueChange={(n) => take('from', n)}
            />
            <NumberField label="Ziel bis" integer value={numbers.to} onValueChange={(n) => take('to', n)} />
          </div>
          <RangeSwitch
            label="Zählung"
            options={[
              { value: 'reps', label: 'Wiederholungen' },
              { value: 'seconds', label: 'Sekunden' },
            ]}
            value={exercise.seconds ? 'seconds' : 'reps'}
            onChange={(v) => save({ seconds: v === 'seconds' })}
          />
          <RangeSwitch
            label="Last"
            options={[
              { value: 'kg', label: 'kg' },
              { value: 'band', label: 'Band' },
              { value: 'body', label: 'Körpergewicht' },
            ]}
            value={exercise.load}
            onChange={(load) => save({ load })}
          />
          <div>
            <SwitchRow
              label="je Seite"
              checked={exercise.perSide}
              onCheckedChange={(perSide) => write(() => tp.setPerSide(db, plan.id, exercise.id, perSide))}
            />
            <SwitchRow
              label="Supersatz mit der nächsten"
              checked={exercise.superset}
              onCheckedChange={(superset) => save({ superset })}
            />
          </div>
          <TextField
            label="Alternative"
            maxLength={80}
            value={text.alt}
            onChange={(next) => {
              type({ alt: next });
              const name = next.trim();
              save({
                alt: name
                  ? {
                      name,
                      from: alt?.from ?? exercise.from,
                      to: alt?.to ?? exercise.to,
                      clip: alt?.name === name ? alt.clip : null,
                    }
                  : null,
              });
            }}
          />
          {alt && (
            <div className="grid grid-cols-2 gap-2">
              <NumberField
                label="Alternative von"
                integer
                value={numbers.altFrom}
                onValueChange={(n) => takeAlt('altFrom', 'from', n)}
              />
              <NumberField
                label="Alternative bis"
                integer
                value={numbers.altTo}
                onValueChange={(n) => takeAlt('altTo', 'to', n)}
              />
            </div>
          )}
        </DialogBody>
        <DialogFooter className="flex-wrap">
          <Button onClick={() => close()}>Fertig</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
