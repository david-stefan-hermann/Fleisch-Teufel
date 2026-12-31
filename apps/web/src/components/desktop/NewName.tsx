import { useId, useRef, useState } from 'react';
import { FieldNote } from '@/components/Field';
import { IconAdd } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { errorMessage } from '@/lib/api';
import { notify } from '@/lib/notify';
import { cn } from '@/lib/utils';
import { FieldCheck } from './FieldCheck';

const clean = (text: string) => text.replace(/\s+/g, ' ').trim();

/**
 * Adding something new by just a name: a button with a plus, as wide as its words, that becomes a field in
 * the same place on click. Enter, the check mark (`FieldCheck`) or a click beside adds, Esc cancels, empty
 * adds nothing. A refused name stays in the field with the reason below. Renaming is `InlineName`.
 */
export function NewName({
  label,
  field,
  maxLength = 120,
  disabled,
  onAdd,
  className,
}: {
  /** On the button: “Neue Liste”. */
  label: string;
  /** The name of the field and its placeholder: “Name der Liste”. */
  field: string;
  maxLength?: number;
  /** No more can be added: the list is full. */
  disabled?: boolean;
  /** Adds. If it answers with a text, the name is refused. */
  onAdd: (name: string) => unknown;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  /** Ended by key: the focus is on the button again afterwards. */
  const [back, setBack] = useState(false);
  const [refused, setRefused] = useState<{ name: string; why: string } | null>(null);
  const [empty, setEmpty] = useState(true);
  const box = useRef<HTMLInputElement>(null);
  const note = useId();
  /** Enter and the check mark. A refused name stays until it is changed. */
  const take = () => {
    const el = box.current;
    if (!el || (refused && clean(el.value) === refused.name)) return;
    setBack(true);
    el.blur();
  };
  if (!open)
    return (
      <Button
        variant="ghost"
        size="field"
        className={cn('w-fit max-w-full justify-start', className)}
        autoFocus={back}
        disabled={disabled}
        onClick={() => {
          setBack(false);
          setEmpty(true);
          setOpen(true);
        }}
      >
        <IconAdd aria-hidden />
        {label}
      </Button>
    );
  return (
    <div className={cn('grid gap-1.5', className)}>
      <div className="relative">
        <Input
          ref={box}
          // Refused: the same field anew, with the name in it.
          key={refused?.name ?? ''}
          autoFocus
          autoComplete="off"
          enterKeyHint="done"
          aria-label={field}
          aria-invalid={refused ? true : undefined}
          aria-describedby={refused ? note : undefined}
          placeholder={field}
          defaultValue={refused?.name}
          maxLength={maxLength}
          className="pr-10"
          onInput={(e) => setEmpty(!clean(e.currentTarget.value))}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.nativeEvent.isComposing || (e.key !== 'Enter' && e.key !== 'Escape')) return;
            e.preventDefault();
            if (e.key === 'Enter') return take();
            e.currentTarget.value = '';
            setBack(true);
            e.currentTarget.blur();
          }}
          onBlur={(e) => {
            const name = clean(e.currentTarget.value);
            setOpen(false);
            setRefused(null);
            // The same refused name again, only by a click beside: given up.
            if (!name || name === refused?.name) return;
            Promise.resolve(onAdd(name)).then(
              (why) => {
                if (typeof why !== 'string' || !why) return;
                setRefused({ name, why });
                setEmpty(false);
                setOpen(true);
              },
              (e: unknown) => notify.error(errorMessage(e)),
            );
          }}
        />
        <FieldCheck empty={empty} onTake={take} />
      </div>
      <FieldNote id={note} error={refused?.why} />
    </div>
  );
}
