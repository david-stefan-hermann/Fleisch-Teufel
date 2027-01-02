import { useEffect, useRef, useState } from 'react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { FieldCheck } from './FieldCheck';

/** After Enter or Esc the focus is on the name again, else on the first button of its row or card. */
function focusBack(place: Element | null) {
  if (!document.activeElement?.matches('body, [role="dialog"]')) return;
  for (let el = place; el && !el.matches('main, [role="dialog"]'); el = el.parentElement) {
    const target = el.matches('tr[tabindex], button')
      ? el
      : el.querySelector('button, a[href], [tabindex="0"]');
    if (target instanceof HTMLElement) return target.focus({ preventScroll: true });
  }
}

/**
 * Renaming in place: the name itself becomes the field, the cursor at its end. Enter, the check mark in the
 * field (`FieldCheck`), a click beside and a page that goes away take it over, Esc cancels, an empty name changes
 * nothing, there are no line breaks. It is the app's `Input`, the same as in `NewName`; its edges reach beyond the line it
 * replaces, so nothing moves: `{renaming ? <InlineName name={m.name} onSave={save} onClose={() =>
 * setRenaming(false)} /> : m.name}`. Open it from a `HeadMenu` with `toField: true`, else the menu takes the
 * focus back when it closes.
 */
export function InlineName({
  name,
  draft,
  label = 'Name',
  placeholder,
  maxLength = 120,
  clearable = false,
  onSave,
  onClose,
  wrap = false,
  className,
  fieldClassName,
}: {
  name: string;
  /** What the field begins with instead of the name: a change that was begun before. */
  draft?: string;
  /** For screen readers: “Name der Mahlzeit”. */
  label?: string;
  placeholder?: string;
  maxLength?: number;
  /** What is changed may go (a note): an empty field is saved too, as ''. */
  clearable?: boolean;
  /** Only with a new name, an empty one only when `clearable`. */
  onSave: (name: string) => unknown;
  /** Always at the end: saved or cancelled. */
  onClose: () => void;
  /** The name may wrap (titles): the field is then as many lines high as the name. */
  wrap?: boolean;
  /** Place and size of the box around field and check mark. */
  className?: string;
  /** Only for more room at the right when something else sits in the field beside the check mark. */
  fieldClassName?: string;
}) {
  const over = useRef(false);
  /** What was typed so far; null before the first letter. */
  const typed = useRef<string | null>(null);
  const initial = draft ?? name;
  const [empty, setEmpty] = useState(!initial.trim());
  const take = (text: string) => {
    const next = text.replace(/\s+/g, ' ').trim();
    if ((next || clearable) && next !== name) onSave(next);
  };
  const end = (field: HTMLInputElement | HTMLTextAreaElement, save: boolean, byKey = false) => {
    if (over.current) return;
    over.current = true;
    if (save) take(field.value);
    const place = field.closest('[data-inline-box]')?.parentElement ?? null;
    onClose();
    if (byKey) window.setTimeout(() => focusBack(place));
  };
  const box = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const latest = useRef({ end, take });
  useEffect(() => {
    latest.current = { end, take };
  });
  // An element that is removed (browser back) says nothing about losing the focus.
  useEffect(
    () => () => {
      if (!over.current && typed.current !== null) latest.current.take(typed.current);
    },
    [],
  );
  // A window listens for Esc on the document, before the field: here Esc only cancels the input.
  useEffect(() => {
    const onEscape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.isComposing || e.target !== box.current || !box.current) return;
      e.preventDefault();
      e.stopPropagation();
      latest.current.end(box.current, false, true);
    };
    window.addEventListener('keydown', onEscape, true);
    return () => window.removeEventListener('keydown', onEscape, true);
  }, []);
  const Field = wrap ? 'textarea' : Input;
  return (
    <span
      data-inline-box=""
      className={cn(
        'relative block text-left',
        wrap
          ? // The lines of the title stay where they are: border and padding lie entirely outside.
            '-mx-[0.8125rem] -my-[0.3125rem] w-[calc(100%+1.625rem)]'
          : '-mx-2 -my-1.5 h-11 w-[calc(100%+1rem)] min-w-24 [[data-phone]_&]:-my-2.5',
        className,
      )}
    >
      <Field
        ref={box}
        {...(wrap ? { rows: 1 } : { type: 'text' })}
        data-inline-name=""
        aria-label={label}
        placeholder={placeholder}
        defaultValue={initial}
        maxLength={maxLength}
        autoFocus
        autoComplete="off"
        enterKeyHint="done"
        onFocus={(e) => e.currentTarget.setSelectionRange(initial.length, initial.length)}
        onInput={(e) => {
          typed.current = e.currentTarget.value;
          setEmpty(!typed.current.trim());
        }}
        onBlur={(e) => end(e.currentTarget, true)}
        onPaste={(e) => {
          const text = e.clipboardData.getData('text');
          if (!/[\r\n]/.test(text)) return;
          e.preventDefault();
          const f = e.currentTarget;
          f.setRangeText(text.replace(/\s+/g, ' ').trim(), f.selectionStart ?? 0, f.selectionEnd ?? 0, 'end');
          typed.current = f.value;
          setEmpty(!f.value.trim());
        }}
        // The row below has its own keys and clicks (open, choose, drag).
        onClick={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.nativeEvent.isComposing) return;
          if (e.key !== 'Enter') return;
          e.preventDefault();
          end(e.currentTarget, true, true);
        }}
        className={cn(
          'block w-full text-left text-foreground caret-primary',
          wrap
            ? 'field-sizing-content resize-none overflow-hidden rounded-md border border-focus-ring bg-card py-1 pr-10 pl-3 ring-[3px] ring-focus-ring outline-none [font:inherit] [letter-spacing:inherit]'
            : 'h-full! bg-card pr-10 font-normal',
          fieldClassName,
        )}
      />
      <FieldCheck
        empty={empty && !(clearable && name)}
        onTake={() => box.current && end(box.current, true, true)}
      />
    </span>
  );
}
