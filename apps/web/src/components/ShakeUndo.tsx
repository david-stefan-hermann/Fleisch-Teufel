import { useState, useSyncExternalStore } from 'react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { useShake } from '@/hooks/useShake';
import { isTyping } from '@/lib/keyboard';
import { shakeOffer } from '@/lib/shakeOffer';
import type { UndoEntry } from '@/lib/undoHistory';

const LAYER = '[role="dialog"], [role="alertdialog"], [role="menu"]';

/**
 * Shaking the phone takes back what was done last, on a page that shows no toasts for it: it asks first, naming it, like iOS
 * itself, so a walk through a shop takes nothing back. The same stands as "Rückgängig" in the page's `HeadMenu` (kind
 * `undo`), for phones without motion. While a text is typed the shake is the system's own ("Eingabe widerrufen"), under a
 * dialog or menu it does nothing.
 *
 * iOS has to be asked for motion: the page calls `offerShake()` in the tap of the first deletion (`lib/shakeOffer.ts`),
 * the question before that of the system is drawn here.
 */
export function ShakeUndo({
  last,
  onUndo,
}: {
  /** What a shake takes back; null: nothing. */
  last: UndoEntry | null;
  onUndo: (entry: UndoEntry) => Promise<unknown>;
}) {
  // Kept while the dialog closes, so its words do not vanish first.
  const [asked, setAsked] = useState<UndoEntry | null>(null);
  const [open, setOpen] = useState(false);
  const offered = useSyncExternalStore(shakeOffer.subscribe, shakeOffer.isOpen);
  useShake(() => {
    if (!last || isTyping() || document.querySelector(LAYER)) return;
    setAsked(last);
    setOpen(true);
  });
  return (
    <>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Rückgängig machen?"
        description={asked?.label}
        confirmLabel="Rückgängig"
        onConfirm={async () => {
          if (asked) await onUndo(asked);
        }}
      />
      <ConfirmDialog
        open={offered}
        onOpenChange={(on) => {
          if (!on) shakeOffer.answer(false);
        }}
        title="Durch Schütteln rückgängig machen?"
        confirmLabel="Erlauben"
        onConfirm={() => shakeOffer.answer(true)}
      />
    </>
  );
}
