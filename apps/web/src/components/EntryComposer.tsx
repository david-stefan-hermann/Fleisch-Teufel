import { useId, useImperativeHandle, useRef, type ComponentProps, type MouseEvent, type Ref } from 'react';
import { IconAdd, IconClose, IconSend, type IconType } from '@/components/icons';
import { PhotoStrip, type StripPhoto } from '@/components/PhotoStrip';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { isComposingKey } from '@/lib/keys';
import { cn } from '@/lib/utils';

export interface EntryComposerHandle {
  /**
   * Focuses the field with the cursor at the end of its text. iOS opens the keyboard only inside the touch
   * itself: set the text with `flushSync`, then call this in the same handler.
   */
  focus: () => void;
}

export interface EntryComposerProps {
  ref?: Ref<EntryComposerHandle>;
  /**
   * What the field takes ("Neuer Eintrag", "Gruppe ändern"): its visually hidden label. Never with the word
   * "Name": Safari would offer contacts and passwords (`lib/autofill.ts`).
   */
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
  /** Enter or the arrow. The composer never clears by itself; the owner sets `value`. */
  onSubmit: () => void;
  canSubmit: boolean;
  /** The most characters the thing being changed can hold; none for new entries (a paste of many lines). */
  maxLength?: number;
  /** Something existing is being changed: the plus becomes the X. */
  onCancel?: () => void;
  /** The photos waiting to be sent, above the text. */
  photos?: StripPhoto[];
  onRemovePhoto?: (key: string) => void;
  /** The items of the plus menu; none: no plus. */
  menu?: { label: string; icon: IconType; onSelect: () => void }[];
}

/** A round button at an end of the field, 40 px to see in the 44 px of the line. */
const RoundButton = ({ className, ...props }: ComponentProps<typeof Button>) => (
  <Button size="icon" className={cn('m-0.5 rounded-full', className)} {...props} />
);

/**
 * The press of a button that must not take the focus from the field, or the keyboard would close. `mousedown` moves the
 * focus, also after a touch; a prevented `pointerdown` would take the click away in WebKit.
 */
const keepFocus = { onMouseDown: (e: MouseEvent) => e.preventDefault() };

/**
 * The field at the foot of a list page that writes entries, like the one of a messenger: it goes into the
 * `footer` of a `Page followKeyboard`, so it stands on the keyboard. One field for everything the page writes
 * (a new entry, changing one, the name of a group): it stays the same element, so the keyboard stays open.
 * It grows with its text to about six lines (less above a keyboard on a small phone). Enter sends, Shift and
 * Enter break the line.
 */
export function EntryComposer({
  ref,
  label,
  placeholder,
  value,
  onChange,
  onSubmit,
  canSubmit,
  maxLength,
  onCancel,
  photos = [],
  onRemovePhoto,
  menu = [],
}: EntryComposerProps) {
  const id = useId();
  const field = useRef<HTMLTextAreaElement>(null);
  useImperativeHandle(ref, () => ({
    focus() {
      const el = field.current;
      if (!el) return;
      el.focus({ preventScroll: true });
      el.setSelectionRange(el.value.length, el.value.length);
    },
  }));
  const send = () => {
    if (canSubmit) onSubmit();
  };
  return (
    <div className="min-w-0 rounded-lg border border-input bg-card has-[textarea:focus-visible]:border-focus-ring has-[textarea:focus-visible]:ring-[3px] has-[textarea:focus-visible]:ring-focus-ring">
      <Label htmlFor={id} className="sr-only">
        {label}
      </Label>
      <PhotoStrip
        tone="composer"
        photos={photos}
        alt="Fotos"
        max={photos.length}
        onRemove={onRemovePhoto}
        className="pl-3"
      />
      <div className="flex items-end gap-0.5 p-0.5">
        {onCancel ? (
          <RoundButton variant="ghost" aria-label="Bearbeiten abbrechen" onClick={onCancel} {...keepFocus}>
            <IconClose className="size-5" aria-hidden />
          </RoundButton>
        ) : (
          menu.length > 0 && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <RoundButton aria-label="Hinzufügen">
                  <IconAdd className="size-5" aria-hidden />
                </RoundButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" side="top">
                {menu.map(({ label: word, icon: Icon, onSelect }) => (
                  <DropdownMenuItem key={word} onSelect={onSelect}>
                    <Icon aria-hidden /> {word}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )
        )}
        <Textarea
          ref={field}
          id={id}
          autoGrow
          rows={1}
          value={value}
          placeholder={placeholder}
          autoComplete="off"
          maxLength={maxLength}
          enterKeyHint="send"
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || e.shiftKey) return;
            // Enter that only confirms a word of the input method (Japanese, Chinese, Korean) sends nothing.
            if (isComposingKey(e)) return;
            e.preventDefault();
            send();
          }}
          // The box around it carries border, ground and focus ring. About six lines, less where a keyboard
          // leaves little room (`--vvh`), so a toast still fits above.
          className="max-h-[min(10.25rem,calc(var(--vvh,100dvh)*0.28))] min-h-11 resize-none border-0 bg-transparent px-2 py-2.5 shadow-none focus-visible:ring-0 dark:bg-transparent"
        />
        {/* It keeps its place while there is nothing to send, so the text never wraps anew when it appears. */}
        <RoundButton
          aria-label={onCancel ? 'Speichern' : 'Eintrag anlegen'}
          disabled={!canSubmit}
          onClick={send}
          className={canSubmit || onCancel ? undefined : 'invisible'}
          {...keepFocus}
        >
          <IconSend className="size-5" aria-hidden />
        </RoundButton>
      </div>
    </div>
  );
}
