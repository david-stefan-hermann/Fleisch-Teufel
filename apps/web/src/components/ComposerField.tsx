import { useImperativeHandle, useRef, type Ref, type TouchEvent } from 'react';
import { Textarea } from '@/components/ui/textarea';

/**
 * What `EntryComposer` needs of the element that is typed into. Everything that depends on the kind of the element is in
 * this file: how a text gets in (typing, pasting, dictating, line breaks), how it grows, where the cursor is. The composer,
 * the keyboard (`lib/keyboard.ts`) and the pages know only `value`, `onChange` and this handle.
 */
export interface ComposerFieldHandle {
  isFocused: () => boolean;
  /** Focuses without scrolling anything, the cursor behind the text. */
  focus: () => void;
  /**
   * Makes the system draw the cursor anew at its place. iOS asks for that place only when the selection changes, not when
   * the field moves under it. Nothing while a word is being composed.
   */
  redrawCursor: () => void;
}

/** The editable element of the `EntryComposer`, never used without it. */
export function ComposerField({
  ref,
  id,
  value,
  onChange,
  placeholder,
  singleLine,
  maxLength,
  onTouchStart,
  onTouchEnd,
}: {
  ref: Ref<ComposerFieldHandle>;
  /** For the `Label` of the composer. */
  id: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  /** The return key does nothing instead of breaking the line. */
  singleLine: boolean;
  maxLength?: number;
  onTouchStart: (e: TouchEvent) => void;
  onTouchEnd: (e: TouchEvent) => void;
}) {
  const field = useRef<HTMLTextAreaElement>(null);
  const composing = useRef(false);
  useImperativeHandle(ref, () => {
    const isFocused = () => field.current !== null && document.activeElement === field.current;
    return {
      isFocused,
      focus() {
        const el = field.current;
        if (!el) return;
        el.focus({ preventScroll: true });
        el.setSelectionRange(el.value.length, el.value.length);
      },
      redrawCursor() {
        const el = field.current;
        if (!el || !isFocused() || composing.current || el.value === '') return;
        const { selectionStart, selectionEnd, selectionDirection } = el;
        // The same selection again would be no change.
        el.setSelectionRange(0, selectionStart === 0 && selectionEnd === 0 ? 1 : 0);
        el.setSelectionRange(selectionStart, selectionEnd, selectionDirection);
      },
    };
  });
  return (
    <Textarea
      ref={field}
      id={id}
      data-composer-field=""
      autoGrow
      rows={1}
      value={value}
      placeholder={placeholder}
      autoComplete="off"
      maxLength={maxLength}
      enterKeyHint={singleLine ? 'done' : 'enter'}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => {
        if (singleLine && e.key === 'Enter') e.preventDefault();
      }}
      onCompositionStart={() => (composing.current = true)}
      onCompositionEnd={() => (composing.current = false)}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
      className="max-h-[min(10.25rem,calc((100dvh-var(--kb-height,0px))*0.28))] min-h-11 flex-1 resize-none overscroll-contain bg-card py-2.25"
    />
  );
}
