import { createElement } from 'react';
import { toast, type ExternalToast, type ToasterProps } from 'sonner';
import { IconCheck, IconError } from '@/components/icons';
import { buttonVariants } from '@/components/ui/button';
import { BOTTOM_BARS, bottomBarsNow } from '@/lib/bottomBars';
import { cn } from '@/lib/utils';

/**
 * Every toast of the app (design system E32, E33). Pages never import `sonner` (ESLint).
 *
 * - `notify.undo(message, onUndo)`: something was done that can be taken back (deleted, moved, logged).
 *   Neutral, with "Rückgängig". Whatever logs into the diary says so through `notifyLogged`
 *   (`lib/notifyLogged.ts`).
 * - `notify.undoLast()`: Ctrl Z on a computer, presses "Rückgängig" of the latest one of these.
 * - `notify.success(message)`: something was saved or sent and there is nothing to take back.
 * - `notify.error(message)`: something failed in the background. A mistake in a field is shown under
 *   the field instead.
 * - `notify(message)`: a neutral note.
 *
 * A toast with an action stays `ACTION_MS` (Material: 4 to 10 s; WCAG 2.2.1 wants time to react),
 * every other one sonner's 4 s. While keyboard focus is inside the toasts, toasts with an action stay
 * (WCAG 2.2.1) and get their full time again once it leaves. The name of the record a message is about
 * stands in „…“, a target ("in Mittagessen") does not; no period at the end. `notify(…, { action })` is
 * refused by ESLint.
 */
export const ACTION_MS = 10_000;

type Message = Parameters<typeof toast>[0];
type ToastFn = (message: Message, options?: ExternalToast) => string | number;

/** The gap between a toast and what lies under it (bar or home indicator). */
export const TOAST_GAP = 12;

/** What a toast keeps free at the bottom of a page: the tab bar and the page footer (`lib/bottomBars.ts`). */
export { BOTTOM_BARS };

/**
 * Writes `--toast-bottom` on `<html>`, the toasts' distance from the bottom of the layout viewport: `TOAST_GAP`
 * above the bars at the bottom of the page and the keyboard (`bottomBarsNow`), else above the home indicator.
 */
export function placeToasts(): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const value = `${bottomBarsNow() + TOAST_GAP}px`;
  if (root.style.getPropertyValue('--toast-bottom') !== value)
    root.style.setProperty('--toast-bottom', value);
}

let placing = false;

/**
 * Keeps `--toast-bottom` up to date from the first toast on: once at once (the toast appears in the
 * right place), then on every change of the page (another route, a footer that comes or goes or grows with
 * its text), of the window and of the keyboard (`lib/keyboard.ts` writes its variables on `<html>`), at most
 * once a frame.
 */
function watchBottom() {
  placeToasts();
  if (placing || typeof window === 'undefined') return;
  placing = true;
  let frame = 0;
  let settle: ReturnType<typeof setTimeout> | undefined;
  const bump = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(placeToasts);
    // The bars slide and iOS reports its last step late: once more when all of it has come to rest.
    clearTimeout(settle);
    settle = setTimeout(placeToasts, 300);
  };
  window.addEventListener('resize', bump);
  window.visualViewport?.addEventListener('resize', bump);
  window.visualViewport?.addEventListener('scroll', bump);
  document.addEventListener('input', bump);
  new MutationObserver(bump).observe(document.body, { childList: true, subtree: true });
  new MutationObserver(bump).observe(document.documentElement, { attributeFilter: ['style'] });
}

/**
 * Just above what is at the bottom of the page (`placeToasts`): "Rückgängig" is in thumb reach,
 * nothing light sits under the iOS status bar. Before the first measurement: the home indicator.
 */
const TOAST_BOTTOM = `var(--toast-bottom, calc(var(--safe-bottom) + ${TOAST_GAP}px))`;

/**
 * The one `Toaster` (mounted in `main.tsx`). Unstyled sonner with the app's tokens: a calm card on the
 * page ground (hairline border, soft shadow, 14 px text in normal weight, a 16 px mark for success and
 * error), 56 px high with or without an action. "Rückgängig" is a quiet underlined word (a ghost
 * `Button size="sm"`: 32 px to see, 46 px to hit through its `after:` area, inside the toast). An error
 * keeps the text colour and shows itself by its red mark and a reddish border. No close button: a toast
 * leaves by itself or by a swipe down or sideways (`swipeDirections`; sonner's own unlayered styles
 * move it, so no class here may set `transform`, `touch-action` or `transition` on the toast).
 * Unstyled sonner no longer hides the contents of the toasts stacked behind the front one: the last
 * class does.
 */
export const TOASTER_PROPS = {
  position: 'bottom-center',
  offset: { bottom: TOAST_BOTTOM },
  mobileOffset: { bottom: TOAST_BOTTOM, left: 16, right: 16 },
  swipeDirections: ['bottom', 'left', 'right'],
  customAriaLabel: 'Mitteilungen',
  containerAriaLabel: 'Mitteilungen',
  icons: {
    success: createElement(IconCheck, { 'aria-hidden': true }),
    error: createElement(IconError, { 'aria-hidden': true }),
  },
  toastOptions: {
    unstyled: true,
    closeButtonAriaLabel: 'Schließen',
    classNames: {
      toast:
        'flex min-h-14 w-(--width) items-center gap-2.5 rounded-lg border border-border bg-card py-2 pr-4 pl-4 font-sans text-sm text-foreground shadow-md has-[[data-action]]:pr-2 data-[front=false]:data-[expanded=false]:*:opacity-0',
      success: '[&_[data-icon]]:text-good-text',
      error: 'border-destructive/40 [&_[data-icon]]:text-destructive',
      icon: 'flex size-4 shrink-0 items-center justify-center [&_svg]:size-4',
      content: 'flex min-w-0 flex-1 flex-col gap-0.5',
      title: 'font-normal text-pretty',
      description: 'text-muted-foreground',
      actionButton: cn(
        buttonVariants({ variant: 'ghost', size: 'sm' }),
        'text-foreground underline underline-offset-2',
      ),
    },
  },
} satisfies ToasterProps;

/**
 * Sonner ends a swipe only on `pointerup`. When the browser cancels the pointer instead (Safari does
 * when it takes the gesture or drops the capture), the toast would stay "swiping": shifted, its
 * direction locked, and the toaster "interacting", which stops every toast's time for good. A
 * `pointercancel` inside a toast is answered with a `pointerup` there, so sonner's own handler ends
 * the swipe (dismissing it when the finger got far enough, else putting the toast back).
 */
let swipeWatched = false;

function watchSwipe() {
  if (swipeWatched || typeof document === 'undefined') return;
  swipeWatched = true;
  document.addEventListener(
    'pointercancel',
    (e) => {
      if (!(e.target instanceof Element) || !e.target.closest('[data-sonner-toast]')) return;
      const init = { bubbles: true, clientX: e.clientX, clientY: e.clientY };
      e.target.dispatchEvent(
        typeof PointerEvent === 'function'
          ? new PointerEvent('pointerup', { ...init, pointerId: e.pointerId, pointerType: e.pointerType })
          : new MouseEvent('pointerup', init),
      );
    },
    true,
  );
  // A tap must not focus the toast (its `li` has `tabIndex` 0): that closes the keyboard of the field one types into,
  // and sonner gives the focus back later, outside any touch on the field, so the keyboard would open by itself.
  document.addEventListener('mousedown', (e) => {
    if (inToaster(e.target)) e.preventDefault();
  });
}

/** Toasts with an action that are on screen: what is needed to set their time again. */
const timedToasts = new Map<string | number, { fn: ToastFn; message: Message; options: ExternalToast }>();
let held = false;
let watching = false;

function inToaster(node: EventTarget | null | undefined): boolean {
  return node instanceof Element && node.closest('[data-sonner-toaster]') !== null;
}

/** Gives every toast with an action on screen `Infinity` (held) or its own time again (from the start). */
function retime(hold: boolean) {
  const live = new Set(toast.getToasts().map((t) => t.id));
  for (const [id, { fn, message, options }] of timedToasts) {
    if (!live.has(id)) {
      timedToasts.delete(id);
      continue;
    }
    fn(message, { ...options, id, duration: hold ? Infinity : options.duration });
  }
}

function hold() {
  if (held) return;
  held = true;
  retime(true);
}

function release() {
  if (!held) return;
  held = false;
  retime(false);
}

/**
 * A toast taken away under the focus (its action pressed) fires no `focusout` in every engine: once it
 * is gone, focus that is no longer in the toasts lets the others run again.
 */
function settleSoon() {
  setTimeout(() => {
    if (held && !inToaster(document.activeElement)) release();
  }, 450);
}

function watchFocus() {
  if (watching || typeof document === 'undefined') return;
  watching = true;
  // Only keyboard focus holds, not one that a script set after a tap.
  document.addEventListener('focusin', (e) => {
    if (!inToaster(e.target)) release();
    else if (e.target instanceof Element && e.target.matches(':focus-visible')) hold();
  });
  document.addEventListener('focusout', (e) => {
    if (inToaster(e.target) && !inToaster(e.relatedTarget)) release();
  });
}

/** A toast with an action: the long time unless the caller sets one, held while focus is inside. */
function showTimed(fn: ToastFn, message: Message, options: ExternalToast) {
  watchFocus();
  watchBottom();
  watchSwipe();
  const action = options.action;
  const withSettle: ExternalToast =
    action && typeof action === 'object' && 'onClick' in action
      ? {
          ...options,
          action: {
            ...action,
            onClick: (event) => {
              // Pressed: it still slides out, but offers nothing any more.
              timedToasts.delete(id);
              action.onClick(event);
              settleSoon();
            },
          },
        }
      : options;
  const own = { ...withSettle, duration: options.duration ?? ACTION_MS };
  const id = fn(message, held ? { ...own, duration: Infinity } : own);
  // A toast said anew counts as the latest one.
  timedToasts.delete(id);
  timedToasts.set(id, { fn, message, options: { ...own, id } });
  return id;
}

const UNDO = 'Rückgängig';

/**
 * Presses "Rückgängig" of the latest toast that still offers it (Ctrl Z on a computer, `features/desktop/frame/keys.ts`)
 * and takes that toast away; false when none does.
 */
function undoLast(): boolean {
  const live = new Set(toast.getToasts().map((t) => t.id));
  for (const [id, { options }] of [...timedToasts].reverse()) {
    const { action } = options;
    if (!live.has(id) || !action || typeof action !== 'object' || !('onClick' in action)) continue;
    if (action.label !== UNDO) continue;
    toast.dismiss(id);
    // Whoever offers it needs no event: `notify.undo` takes a function without one.
    (action.onClick as () => void)();
    return true;
  }
  return false;
}

/** Without options the toast is called with the message alone. */
function call(fn: ToastFn, message: Message, options?: ExternalToast) {
  watchBottom();
  watchSwipe();
  if (!options) return fn(message);
  return options.action ? showTimed(fn, message, options) : fn(message, options);
}

export const notify = Object.assign(
  (message: Message, options?: ExternalToast) => call(toast, message, options),
  {
    success: (message: Message, options?: ExternalToast) => call(toast.success, message, options),
    error: (message: Message, options?: ExternalToast) => call(toast.error, message, options),
    /** Done, and "Rückgängig" takes it back. */
    undo: (message: Message, onUndo: () => void, options?: ExternalToast) =>
      showTimed(toast, message, {
        duration: ACTION_MS,
        ...options,
        action: { label: UNDO, onClick: () => onUndo() },
      }),
    undoLast,
    dismiss: (id?: number | string) => {
      const result = toast.dismiss(id);
      settleSoon();
      return result;
    },
  },
);

/**
 * The one toast after a copy into the diary's clipboard (a swipe, a menu, the hidden copy button of a
 * row): neutral, the copied thing's name in „…“. Pasting is the way back, so it has no "Rückgängig".
 */
export function notifyCopied(name: string) {
  return notify(`„${name}“ kopiert`);
}
