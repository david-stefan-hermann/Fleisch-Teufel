import { useRouter } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { setDiaryFocus } from '@/features/diary/diaryScroll';
import { clearLogStart } from '@/lib/logFlow';
import { createPhone, type Phone } from './phone';
import { PhoneView } from './PhoneView';
import type { PhoneTarget } from './shellContext';
import { holdWindowEntry } from './windowEntry';

/** The X of a layer of the page over the whole screen (`FullscreenOverlay`): Esc is meant for it. */
const COVER = 'body > [role="dialog"][aria-modal="true"] > header button';

interface Props {
  target: PhoneTarget | null;
  /** Counts the windows opened: another one is a new window, also with the same target. */
  nr?: number;
  onClose: () => void;
  /** The window that stands, null once it is gone. A module function or from a hook: it must stay the same. */
  onStand?: (phone: Phone | null) => void;
}

function Pane({ target, onClose, onStand }: Props & { target: PhoneTarget }) {
  const app = useRouter();
  // A window shows the page it opened with; another target is another window (`key`).
  const [phone] = useState(() => createPhone(target));
  const closed = useRef(onClose);
  useEffect(() => {
    closed.current = onClose;
  });
  useEffect(() => {
    // The flow begins and ends here: the diary has no part in it, and what is below stays where it is.
    clearLogStart();
    const release = holdWindowEntry(app, phone);
    const end = phone.subscribe(() => phone.closed() && closed.current());
    onStand?.(phone);
    return () => {
      onStand?.(null);
      end();
      release();
      clearLogStart();
      setDiaryFocus(null);
    };
  }, [app, phone, onStand]);
  return (
    <DialogContent
      aria-describedby={undefined}
      className="gap-0 overflow-hidden p-0 sm:max-w-[var(--phone-w,26.75rem)]"
      onOpenAutoFocus={(e) => e.preventDefault()}
      onEscapeKeyDown={(e) => {
        // Used already: an amount wheel was ready (`components/desktop/wheels.ts`).
        if (e.defaultPrevented) return;
        e.preventDefault();
        const cover = document.querySelector<HTMLElement>(COVER);
        if (cover) cover.click();
        else void phone.back();
      }}
      // Only a click beside it closes: a menu that is closing gives the focus back to its row.
      onPointerDownOutside={(e) => {
        const at = e.detail.originalEvent.target;
        if (at instanceof Element && at.matches('[data-slot="dialog-overlay"]')) void phone.close();
      }}
      onInteractOutside={(e) => e.preventDefault()}
    >
      <DialogTitle className="sr-only">Eintragen</DialogTitle>
      <PhoneView phone={phone} />
    </DialogContent>
  );
}

/**
 * A page of the phone's app as a window over the current page, as high as its content. The back button of the page or the
 * browser, Esc and a click beside it close it, after a question about unsaved changes; saving closes it as well.
 */
export function PhoneWindow({ target, nr = 0, onClose, onStand }: Props) {
  return (
    <Dialog open={target !== null}>
      {target && <Pane key={nr} target={target} onClose={onClose} onStand={onStand} />}
    </Dialog>
  );
}
