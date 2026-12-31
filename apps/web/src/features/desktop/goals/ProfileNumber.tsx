import { useEffect, useRef, useState } from 'react';
import { NumberField } from '@/components/NumberField';
import { rangeError, type Limits } from '@/lib/limits';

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
  const [draft, setDraft] = useState<{ v: number | null; was: number | null; sent: boolean } | null>(null);
  // Saved, or changed by somebody else after that: the field follows the stored value again.
  if (draft?.sent && draft.was !== stored) setDraft(null);
  const value = draft ? draft.v : stored;
  const error = rangeError(value, limits, unit);
  const latest = useRef<() => void>(() => {});
  useEffect(() => {
    latest.current = () => {
      if (!draft || draft.sent || rangeError(draft.v, limits, unit) !== null) return;
      if (draft.v === stored) return setDraft(null);
      setDraft({ v: draft.v, was: stored, sent: true });
      void onSave(draft.v).then((saved) => {
        if (!saved) setDraft(null);
      });
    };
  });
  useEffect(() => () => latest.current(), []);
  return (
    <NumberField
      label={label}
      unit={unit}
      integer={integer}
      value={value}
      onValueChange={(v) => setDraft({ v, was: stored, sent: false })}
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
