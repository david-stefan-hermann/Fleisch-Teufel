import { useEffect, useRef, useState } from 'react';
import { NumberField } from '@/components/NumberField';
import { keepsMouse } from './pick';

/**
 * An amount changed in place, in a row of a table: it looks like text until the pointer or the focus is on it. What is
 * typed is told at once (`onType`, for sums that follow) and taken over when the field is left or with Enter; Esc and an
 * empty field or nought bring the old amount back. Then the focus is on the row again. A field that is taken away while
 * typing (browser back) is taken over too; an amount that comes from elsewhere meanwhile waits until the field is left.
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
  // `from`: the amount the row had when the field was left, null while typing. After the write the draft stays until the
  // row shows another one.
  const [draft, setDraft] = useState<{ value: number | null; from: number | null } | null>(null);
  if (draft && draft.from !== null && draft.from !== value) setDraft(null);
  const typed = useRef<number | null>(null);
  const cancel = () => {
    typed.current = null;
    setDraft(null);
    onType?.(null);
  };
  const take = () => {
    const next = typed.current;
    typed.current = null;
    if (!next || next <= 0 || next === value) return cancel();
    setDraft({ value: next, from: value });
    void onCommit(next).then((saved) => {
      onType?.(null);
      if (!saved) setDraft(null);
    });
  };
  // An element that is removed says nothing about losing the focus.
  const latest = useRef(take);
  useEffect(() => {
    latest.current = take;
  });
  useEffect(
    () => () => {
      if (typed.current !== null) latest.current();
    },
    [],
  );
  return (
    <span ref={keepsMouse} className="block text-right">
      <NumberField
        size="compact"
        width="sm"
        unit={unit}
        aria-label={label}
        tabIndex={-1}
        value={draft ? draft.value : value}
        onValueChange={(v) => {
          typed.current = v;
          setDraft({ value: v, from: null });
          onType?.(v && v > 0 ? v : null);
        }}
        className="justify-items-end"
        inputClassName="h-9! border-transparent bg-transparent text-sm font-normal shadow-none dark:bg-transparent group-hover/row:border-input focus:border-input focus:bg-card dark:focus:bg-card"
        onBlur={take}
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
