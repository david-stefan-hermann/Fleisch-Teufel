import { useRef, useState } from 'react';
import { NumberField } from '@/components/NumberField';
import { keepsMouse } from './pick';

/**
 * An amount changed in place, in a row of a table: it looks like text until the pointer or the focus is on it. What is
 * typed is told at once (`onType`, for sums that follow) and taken over when the field is left or with Enter; Esc and an
 * empty field or nought bring the old amount back. Then the focus is on the row again.
 */
export function AmountField({
  label,
  value,
  unit,
  onType,
  onCommit,
}: {
  label: string;
  value: number;
  unit: string;
  /** The amount being typed; null when none is any more, or none that counts. */
  onType?: (value: number | null) => void;
  /** Writes; false when it failed, then the old amount shows again. */
  onCommit: (value: number) => Promise<boolean>;
}) {
  // `from`: the amount the draft stands over. It stays after the write until the row shows the new one.
  const [draft, setDraft] = useState<{ value: number | null; from: number } | null>(null);
  if (draft && draft.from !== value) setDraft(null);
  const typed = useRef<number | null>(null);
  const cancel = () => {
    typed.current = null;
    setDraft(null);
    onType?.(null);
  };
  return (
    <span ref={keepsMouse} className="block text-right">
      <NumberField
        size="compact"
        width="sm"
        unit={unit}
        aria-label={label}
        tabIndex={-1}
        value={draft && draft.from === value ? draft.value : value}
        onValueChange={(v) => {
          typed.current = v;
          setDraft({ value: v, from: value });
          onType?.(v && v > 0 ? v : null);
        }}
        className="justify-items-end"
        inputClassName="h-9! border-transparent bg-transparent text-sm font-normal shadow-none dark:bg-transparent group-hover/row:border-input focus:border-input focus:bg-card dark:focus:bg-card"
        onBlur={() => {
          const next = typed.current;
          typed.current = null;
          if (!next || next <= 0 || next === value) return cancel();
          void onCommit(next).then((saved) => {
            onType?.(null);
            if (!saved) setDraft(null);
          });
        }}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' && e.key !== 'Escape') return;
          e.preventDefault();
          e.stopPropagation();
          if (e.key === 'Escape') cancel();
          (e.currentTarget.closest<HTMLElement>('[data-pick]') ?? e.currentTarget).focus();
        }}
      />
    </span>
  );
}
