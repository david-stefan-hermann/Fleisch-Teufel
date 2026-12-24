import {
  useEffect,
  useId,
  useImperativeHandle,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentProps,
  type Ref,
  type TouchEvent,
} from 'react';
import { flushSync } from 'react-dom';
import { ActionChips } from '@/components/ChoiceChips';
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
import {
  closeKeyboard,
  closeKeyboardAfterSend,
  expectKeyboard,
  keepFocus,
  isWritingEntry,
  onKeyboardRest,
  subscribeTyping,
} from '@/lib/keyboard';

export interface EntryComposerHandle {
  /**
   * Focuses the field with the cursor at the end of its text. iOS opens the keyboard only inside the touch
   * itself: set the text with `flushSync`, then call this in the same handler (`useComposerChange` does both).
   */
  focus: () => void;
  /** Ends typing: the keyboard goes. */
  blur: () => void;
  /** Something was sent: the keyboard goes, and the taps that follow it do not reach what moves into the arrow's place. */
  sent: () => void;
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
  /** The arrow, for a `singleLine` name the return key too. The composer never clears by itself; the owner sets `value`. */
  onSubmit: () => void;
  canSubmit: boolean;
  /** The arrow's name: "Eintrag anlegen", "Speichern". */
  submitLabel: string;
  /** A name (a group, a list): it has one line, and the return key (a tick on iOS) saves like the arrow. */
  singleLine?: boolean;
  /** The most characters a name can hold; none for entries (every line is one). */
  maxLength?: number;
  /** Something existing is being changed or named: the X stands in the place of the plus. */
  onCancel?: () => void;
  /** The photos waiting to be sent, above the text. */
  photos?: StripPhoto[];
  onRemovePhoto?: (key: string) => void;
  /**
   * What may be meant by the line the cursor is in (three at most fit), as chips above the text. A tap puts it in the place
   * of the line and goes on to the next. Their row stands as long as somebody types, also while there are none: the footer
   * must not move with every letter. Leave it out where there can never be any.
   */
  suggest?: (line: string) => readonly string[];
  /** The items of the plus menu; none: no plus. */
  menu?: { label: string; icon: IconType; onSelect: () => void }[];
}

/** A round button beside the field, 40 px to see in the 44 px of its line. */
const RoundButton = (props: ComponentProps<typeof Button>) => (
  <Button size="icon" className="mb-0.5 rounded-full" {...props} />
);

/** The line of `text` the cursor is in. */
function lineAt(text: string, caret: number) {
  const start = caret === 0 ? 0 : text.lastIndexOf('\n', caret - 1) + 1;
  const next = text.indexOf('\n', caret);
  return { start, end: next < 0 ? text.length : next };
}

/** The longest a send may take after the tap that started it, to count as sent by that tap. */
const SEND_MS = 3000;

/** A finger that moved further is no tap. One that rested is: iOS itself does nothing then. */
const TAP_PX = 10;

/**
 * The field at the foot of a page that writes its texts, like the one of a messenger: it goes into the `footer` of a
 * `Page followKeyboard`, so it stands on the keyboard. One field for everything the page writes (new entries, changing
 * one, the name of a group or a list): it stays the same element, so a change never flickers. Every send that worked closes the keyboard (`sent`); one that did nothing or failed leaves field, text and keyboard. The plus (or the X) and
 * the arrow stand beside it. The return key breaks the line, only the arrow sends (a name has one line: there it saves); the field grows with its lines to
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
  suggest,
  menu = [],
}: EntryComposerProps) {
  const id = useId();
  const field = useRef<ComposerFieldHandle>(null);
  const press = useRef<{ x: number; y: number } | null>(null);
  /** Where and when a finger last lifted in the composer: a send it started can be told from the return key. */
  const lifted = useRef<{ x: number; y: number; at: number } | null>(null);

  const [caret, setCaret] = useState(value.length);
  const typing = useSyncExternalStore(subscribeTyping, isWritingEntry, () => false);
  const line = lineAt(value, Math.min(caret, value.length));
  const suggestions = typing && suggest ? suggest(value.slice(line.start, line.end)) : [];
  /** Takes a suggestion: the line is written, the cursor goes to the next one, a new one behind the last. */
  const take = (text: string) => {
    const before = value.slice(0, line.start) + text;
    const after = value.slice(line.end) || '\n';
    const next = before + after;
    flushSync(() => onChange(next));
    const at = lineAt(next, before.length + 1).end;
    field.current?.place(at);
    // WebKit does not tell of a cursor set by a script.
    setCaret(at);
  };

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
    sent: () => {
      if (!isFocused()) return;
      const tap = lifted.current;
      // The write that follows the tap may take a moment.
      closeKeyboardAfterSend(tap && performance.now() - tap.at < SEND_MS ? tap : undefined);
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
    if (Math.hypot(t.clientX - start.x, t.clientY - start.y) > TAP_PX) return;
    e.preventDefault();
    focus();
  };

  return (
    // Everything beside the field, also the arrow that is disabled right after sending (it lets the press through).
    <div
      className="min-w-0"
      onMouseDown={keepFocus}
      onPointerUpCapture={(e) => (lifted.current = { x: e.clientX, y: e.clientY, at: performance.now() })}
    >
      <Label htmlFor={id} className="sr-only">
        {label}
      </Label>
      {typing && suggest && (
        // Sideways a phone has no room for it.
        <div
          className="-mt-2 mb-1.5 flex h-11 items-center pointer-coarse:landscape:hidden"
          data-suggestions=""
        >
          {suggestions.length > 0 && (
            <ActionChips
              oneLine
              label="Vorschläge"
              className="min-w-0 flex-1"
              items={suggestions.map((text) => ({ label: text, onClick: () => take(text) }))}
            />
          )}
        </div>
      )}
      <PhotoStrip
        tone="composer"
        photos={photos}
        alt="Fotos"
        max={photos.length}
        onRemove={onRemovePhoto}
        className="-mt-3 pb-2"
      />
      <div className="flex items-end gap-3">
        {onCancel ? (
          <RoundButton variant="ghost" aria-label="Bearbeiten abbrechen" onClick={onCancel}>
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
          onEnter={() => {
            if (canSubmit) onSubmit();
          }}
          onCaret={setCaret}
          maxLength={maxLength}
          onTouchStart={(e) => {
            const t = e.touches[0]!;
            press.current = e.touches.length === 1 ? { x: t.clientX, y: t.clientY } : null;
          }}
          onTouchEnd={onTouchEnd}
        />
        <RoundButton aria-label={submitLabel} disabled={!canSubmit} onClick={onSubmit}>
          <IconSend className="size-5" aria-hidden />
        </RoundButton>
      </div>
    </div>
  );
}
