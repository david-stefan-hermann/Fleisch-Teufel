import { useEffect, useRef, useState } from 'react';
import { NumberField } from '@/components/NumberField';
import { rangeError, type Limits } from '@/lib/limits';
import { useSent } from './useSent';

/**
 * A figure of the profile that applies as soon as the field is left (Enter, a click elsewhere, another page), never a
 * number on the way to it. Esc brings the stored one back. While it is typed a value from another device waits.
 */
export function ProfileNumber({
  label,
  unit,
  stored,
  limits,
  integer,
  onSave,
}: {
  label: string;
  unit: string;
  stored: number | null;
  limits: Limits;
  integer?: boolean;
  /** Answers whether it was saved. */
  onSave: (v: number | null) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState<{ v: number | null } | null>(null);
  const [current, send] = useSent(stored);
  const value = draft ? draft.v : current;
  const error = rangeError(value, limits, unit);
  const latest = useRef<() => void>(() => {});
  useEffect(() => {
    latest.current = () => {
      if (!draft || rangeError(draft.v, limits, unit) !== null) return;
      setDraft(null);
      send(draft.v, onSave);
    };
  });
  useEffect(() => () => latest.current(), []);
  return (
    <NumberField
      label={label}
      unit={unit}
      integer={integer}
      value={value}
      onValueChange={(v) => setDraft({ v })}
      error={error}
      deferError
      onBlur={() => latest.current()}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !e.nativeEvent.isComposing) latest.current();
        if (e.key === 'Escape' && draft) {
          e.preventDefault();
          setDraft(null);
        }
      }}
    />
  );
}
