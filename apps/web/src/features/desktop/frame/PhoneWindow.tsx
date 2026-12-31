import type { HistoryLocation } from '@tanstack/react-router';
import { useRouter } from '@tanstack/react-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useEscape } from '@/components/desktop/escape';
import { Movable } from '@/components/desktop/Movable';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { setDiaryFocus } from '@/features/diary/diaryScroll';
import { clearLogStart } from '@/lib/logFlow';
import { createPhone, type Phone } from './phone';
import { PhoneView } from './PhoneView';
import type { PhoneTarget } from './shellContext';
import { holdWindowEntry } from './windowEntry';

/** The X of a layer of the page over the whole screen (`FullscreenOverlay`): Esc is meant for it. */
const COVER = 'body > [role="dialog"][aria-modal="true"] > header button';

/** What Esc does with a phone page: a layer over it closes first. */
export function escapePhone(leave: () => Promise<void>) {
  const cover = document.querySelector<HTMLElement>(COVER);
  if (cover) cover.click();
  else void leave();
}

interface Props {
  target: PhoneTarget | null;
  /** Counts the windows opened: another one is a new window, also with the same target. */
  nr?: number;
  /** The place in the page it stands in instead of a window. */
  host?: HTMLElement | null;
  onClose: () => void;
  /** The window that stands, null once it is gone. A module function or from a hook: it must stay the same. */
  onStand?: (phone: Phone | null) => void;
  /** A navigation to the page that is below already; true when it was taken over. */
  onSamePage?: (next: HistoryLocation) => boolean;
}

/** The window a page of the phone's app stands in; Esc, "back" and a click beside it close it (`phone`). */
export function PhoneDialog({
  phone,
  title = 'Eintragen',
  children,
}: {
  phone: Phone;
  title?: string;
  children: ReactNode;
}) {
  return (
    <DialogContent
      aria-describedby={undefined}
      className="gap-0 overflow-hidden p-0 sm:max-w-[var(--phone-w,26.75rem)]"
      onOpenAutoFocus={(e) => e.preventDefault()}
      onEscapeKeyDown={(e) => {
        // Used already: an amount wheel was ready (`components/desktop/wheels.ts`).
        if (e.defaultPrevented) return;
        e.preventDefault();
        escapePhone(phone.back);
      }}
      // Only a click beside it closes: a menu that is closing gives the focus back to its row.
      onPointerDownOutside={(e) => {
        const at = e.detail.originalEvent.target;
        if (at instanceof Element && at.matches('[data-slot="dialog-overlay"]')) void phone.close();
      }}
      onInteractOutside={(e) => e.preventDefault()}
    >
      <DialogTitle className="sr-only">{title}</DialogTitle>
      {children}
    </DialogContent>
  );
}

function Pane({ target, host, onClose, onStand, onSamePage }: Props & { target: PhoneTarget }) {
  const app = useRouter();
  // A window shows the page it opened with; another target is another window (`key`).
  const [phone] = useState(() => createPhone(target));
  const latest = useRef({ onClose, onSamePage });
  useEffect(() => {
    latest.current = { onClose, onSamePage };
  });
  useEffect(() => {
    // The flow begins and ends here: the page below has no part in it, and what is below stays where it is.
    clearLogStart();
    const release = holdWindowEntry(app, phone, (next) => latest.current.onSamePage?.(next) ?? false);
    const end = phone.subscribe(() => phone.closed() && latest.current.onClose());
    onStand?.(phone);
    return () => {
      onStand?.(null);
      end();
      release();
      clearLogStart();
      setDiaryFocus(null);
    };
  }, [app, phone, onStand]);
  // In the page Esc leads back to it, however deep one is: there is no window around it that says "one back".
  useEscape(!!host, () => escapePhone(phone.close));
  return (
    <Movable
      host={host ?? null}
      frame={(content) => (
        <Dialog open>
          <PhoneDialog phone={phone}>{content}</PhoneDialog>
        </Dialog>
      )}
    >
      <PhoneView phone={phone} stays={!!host} />
    </Movable>
  );
}

/**
 * A page of the phone's app over the current page: a window as high as its content, or (`host`) in its place in the page.
 * The back button of the page or the browser, Esc and a click beside the window close it, after a question about unsaved
 * changes; saving closes it as well.
 */
export function PhoneWindow({ target, nr = 0, ...rest }: Props) {
  return target && <Pane key={nr} target={target} {...rest} />;
}
