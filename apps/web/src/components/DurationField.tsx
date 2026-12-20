import { MAX_MINUTES } from '@ft/shared';
import { useState } from 'react';
import { NumberField } from '@/components/NumberField';
import { ChoiceChips } from '@/components/ChoiceChips';
import { fmt0 } from '@/lib/format';
import { cn } from '@/lib/utils';

/** The durations one tap away; everything else is typed. */
const DURATION_CHIPS = [10, 15, 20, 30, 45, 60, 90, 120];
const DURATION_OPTIONS = DURATION_CHIPS.map((m) => ({ value: m, label: `${m} Min.` }));

/**
 * The duration of a training: the frequent ones as chips, a minute field for any other (design
 * system E3; no wheel). `onCommit` reports every valid duration, null while the field holds none.
 */
export function DurationField({
  value,
  onCommit,
  label = 'Dauer',
  name,
  className,
}: {
  value: number | null;
  onCommit: (minutes: number | null) => void;
  label?: string;
  /** What is timed, for the accessible name of the chips ("Dauer Radfahren schnell wählen"). */
  name?: string;
  className?: string;
}) {
  const [error, setError] = useState<string | null>(null);
  return (
    <div className={cn('grid gap-2', className)}>
      <NumberField
        label={label}
        value={value}
        unit="Min."
        integer
        deferError
        onValueChange={(m) => {
          if (m === null || !(m >= 1)) {
            setError('Bitte eine Dauer ab 1 Minute eingeben');
            return onCommit(null);
          }
          if (m > MAX_MINUTES) {
            setError(`Höchstens ${fmt0(MAX_MINUTES)} Minuten`);
            return onCommit(null);
          }
          setError(null);
          onCommit(Math.round(m));
        }}
        error={error}
      />
      <ChoiceChips
        // Not the field's name again: "Dauer schnell wählen" (like "Gesamtmenge schnell wählen").
        label={`${name ? `${label} ${name}` : label} schnell wählen`}
        options={DURATION_OPTIONS}
        value={value !== null && DURATION_CHIPS.includes(value) ? value : null}
        onChange={(m) => {
          if (m === null) return;
          setError(null);
          onCommit(m);
        }}
      />
    </div>
  );
}
