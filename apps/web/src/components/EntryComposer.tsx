import {
  useEffect,
  useId,
  useImperativeHandle,
  useRef,
  type ComponentProps,
  type MouseEvent,
  type Ref,
  type TouchEvent,
} from 'react';
import { ComposerField, type ComposerFieldHandle } from '@/components/ComposerField';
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
import { closeKeyboard, expectKeyboard, onKeyboardRest } from '@/lib/keyboard';

export interface EntryComposerHandle {
  /**
   * Focuses the field with the cursor at the end of its text. iOS opens the keyboard only inside the touch
   * itself: set the text with `flushSync`, then call this in the same handler (`useComposerChange` does both).
   */
  focus: () => void;
  /** Ends typing: the keyboard goes. */
  blur: () => void;
  isFocused: () => boolean;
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
  /** The arrow, the only way to send. The composer never clears by itself; the owner sets `value`. */
  onSubmit: () => void;
  canSubmit: boolean;
  /** The arrow's name: "Eintrag anlegen", "Speichern". */
  submitLabel: string;
  /** A name (a group, a list): it has one line, so the return key does nothing. */
  singleLine?: boolean;
  /** The most characters a name can hold; none for entries (every line is one). */
  maxLength?: number;
  /** Something existing is being changed or named: the X stands in the place of the plus. */
  onCancel?: () => void;
  /** The photos waiting to be sent, above the text. */
  photos?: StripPhoto[];
  onRemovePhoto?: (key: string) => void;
  /** The items of the plus menu; none: no plus. */
  menu?: { label: string; icon: IconType; onSelect: () => void }[];
}

/** A round button beside the field, 40 px to see in the 44 px of its line. */
const RoundButton = (props: ComponentProps<typeof Button>) => (
  <Button size="icon" className="mb-0.5 rounded-full" {...props} />
);

/**
 * The press of a button that must not take the focus from the field, or the keyboard would close. `mousedown` moves the
 * focus, also after a touch; a prevented `pointerdown` would take the click away in WebKit.
 */
const keepFocus = { onMouseDown: (e: MouseEvent) => e.preventDefault() };

/** A finger that moved further or rested longer is no tap. */
const TAP_PX = 10;
const TAP_MS = 400;

/**
 * The field at the foot of a page that writes its texts, like the one of a messenger: it goes into the `footer` of a
 * `Page followKeyboard`, so it stands on the keyboard. One field for everything the page writes (new entries, changing
 * one, the name of a group or a list): it stays the same element, so the keyboard stays open. The plus (or the X) and
 * the arrow stand beside it. The return key breaks the line, only the arrow sends; the field grows with its lines to
 * about six (less above a keyboard on a small phone), then it scrolls.
 *
 * iOS scrolls a field that is tapped to the middle of the screen, the head of the page with it. So the tap that opens the
 * keyboard is answered here: first the page makes room (`expectKeyboard`), then the field, already in its place, gets the
 * focus without scrolling. Once it has the focus every touch is the system's own (cursor, selection, menu).
 */
export function EntryComposer({
  ref,
  label,
  placeholder,
  value,
  onChange,
  onSubmit,
  canSubmit,
  submitLabel,
  singleLine = false,
  maxLength,
  onCancel,
  photos = [],
  onRemovePhoto,
  menu = [],
}: EntryComposerProps) {
  const id = useId();
  const field = useRef<ComposerFieldHandle>(null);
  const press = useRef<{ x: number; y: number; at: number } | null>(null);

  const focus = () => {
    expectKeyboard();
    field.current?.focus();
  };
  const isFocused = () => field.current?.isFocused() ?? false;
  useImperativeHandle(ref, () => ({
    focus,
    isFocused,
    blur: () => {
      if (isFocused()) closeKeyboard();
    },
  }));

  // The keyboard came or came back with the app, and the field moved under its cursor.
  useEffect(() => onKeyboardRest(() => field.current?.redrawCursor()), []);
  // The field goes with the keyboard open (a selection starts): nothing tells the page otherwise.
  useEffect(() => () => closeKeyboard(), []);

  const onTouchEnd = (e: TouchEvent) => {
    const start = press.current;
    press.current = null;
    const t = e.changedTouches[0];
    if (!start || !t || isFocused() || !e.cancelable) return;
    if (Math.hypot(t.clientX - start.x, t.clientY - start.y) > TAP_PX || e.timeStamp - start.at > TAP_MS)
      return;
    e.preventDefault();
    focus();
  };

  return (
    <div className="min-w-0">
      <Label htmlFor={id} className="sr-only">
        {label}
      </Label>
      <PhotoStrip
        tone="composer"
        photos={photos}
        alt="Fotos"
        max={photos.length}
        onRemove={onRemovePhoto}
        className="-mt-3 pb-2"
      />
      <div className="flex items-end gap-2">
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
        <ComposerField
          ref={field}
          id={id}
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          singleLine={singleLine}
          maxLength={maxLength}
          onTouchStart={(e) => {
            const t = e.touches[0]!;
            press.current = e.touches.length === 1 ? { x: t.clientX, y: t.clientY, at: e.timeStamp } : null;
          }}
          onTouchEnd={onTouchEnd}
        />
        <RoundButton aria-label={submitLabel} disabled={!canSubmit} onClick={onSubmit} {...keepFocus}>
          <IconSend className="size-5" aria-hidden />
        </RoundButton>
      </div>
    </div>
  );
}
