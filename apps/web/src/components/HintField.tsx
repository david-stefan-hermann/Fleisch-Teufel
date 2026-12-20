import { MAX_HINT_LENGTH } from '@ft/shared';
import type { ComponentProps } from 'react';
import { TextAreaField } from '@/components/Field';
import { fmt0 } from '@/lib/format';

/**
 * The hint (or description) of a meal analysis with its label: one line while empty, growing with the
 * text up to about six lines, then it scrolls; at most `MAX_HINT_LENGTH` characters, "N von höchstens
 * 1.000 Zeichen" under it once the text is near the limit (80 %). Enter starts a new line; analysing is a button.
 * `children` stand between field and count (the hint chips of the photo preview).
 */
export function HintField(
  props: Omit<ComponentProps<typeof TextAreaField>, 'compact' | 'maxLength' | 'hint' | 'error'>,
) {
  const near = props.value.length >= MAX_HINT_LENGTH * 0.8;
  return (
    <TextAreaField
      {...props}
      compact
      maxLength={MAX_HINT_LENGTH}
      hint={near ? <HintCount length={props.value.length} /> : undefined}
    />
  );
}

/** "N von höchstens 1.000 Zeichen" once the text is near the limit (80 %), so cutting off is no surprise. */
export function HintCount({ length }: { length: number }) {
  if (length < MAX_HINT_LENGTH * 0.8) return null;
  return (
    <span className="tabular block">
      {fmt0(length)} von höchstens {fmt0(MAX_HINT_LENGTH)} Zeichen
    </span>
  );
}
