import { useEffect, useImperativeHandle, useRef, type Ref, type TouchEvent } from 'react';
import { Textarea } from '@/components/ui/textarea';
import { isComposingKey } from '@/lib/keys';

/**
 * What `EntryComposer` needs of the element that is typed into. Everything that depends on the kind of the element is in
 * this file: how a text gets in (typing, pasting, dictating, line breaks), how it grows, where the cursor is. The composer,
 * the keyboard (`lib/keyboard.ts`) and the pages know only `value`, `onChange` and this handle.
 */
export interface ComposerFieldHandle {
  isFocused: () => boolean;
  /** Focuses without scrolling anything, the cursor behind the text. */
  focus: () => void;
  /** Puts the cursor there, in sight, once the text is in the field. */
  place: (caret: number) => void;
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
  onEnter,
  onCaret,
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
  /** The return key sends (`onEnter`) instead of breaking the line. */
  singleLine: boolean;
  onEnter: () => void;
  /** Where the cursor is, whenever it moved or the text changed. */
  onCaret: (caret: number) => void;
  maxLength?: number;
  onTouchStart: (e: TouchEvent) => void;
  onTouchEnd: (e: TouchEvent) => void;
}) {
  const field = useRef<HTMLTextAreaElement>(null);
  const composing = useRef(false);
  // iOS gives the field the focus by itself when the app comes back to the front (and after a long press), and then
  // scrolls it to the middle of the screen, the page's head with it. The scroll waits for the keyboard and asks what the
  // last focus wanted, so the field takes the focus once more without scrolling. WebKit tells the system about its focus
  // before or after this event, depending on the version: hence now, right after the event and in the next frame. Never only
  // in the frame: an app that has just come back may draw its first one after the keyboard. React's `onFocus` never hears of
  // the app coming back: that is a `focus` without a `focusin`.
  useEffect(() => {
    const el = field.current!;
    let frame = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stay = () => {
      if (document.activeElement === el) el.focus({ preventScroll: true });
    };
    const focused = () => {
      stay();
      clearTimeout(timer);
      timer = setTimeout(stay);
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(stay);
    };
    el.addEventListener('focus', focused);
    return () => {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      el.removeEventListener('focus', focused);
    };
  }, []);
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
      place(caret) {
        const el = field.current;
        if (!el) return;
        el.setSelectionRange(caret, caret);
        // A field that scrolls does not follow a cursor set by a script.
        if (caret === el.value.length) el.scrollTop = el.scrollHeight;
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
      onChange={(e) => {
        onCaret(e.target.selectionEnd);
        onChange(e.target.value);
      }}
      onSelect={(e) => onCaret(e.currentTarget.selectionEnd)}
      onKeyDown={(e) => {
        if (!singleLine || e.key !== 'Enter') return;
        e.preventDefault();
        if (!e.repeat && !isComposingKey(e)) onEnter();
      }}
      onCompositionStart={() => (composing.current = true)}
      onCompositionEnd={() => (composing.current = false)}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
      className="max-h-[min(10.25rem,calc((100dvh-var(--kb-height,0px))*0.28))] min-h-11 flex-1 resize-none overscroll-contain rounded-composer bg-card px-4 py-2.25"
    />
  );
}
