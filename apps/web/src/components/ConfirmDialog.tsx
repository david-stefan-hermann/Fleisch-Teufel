import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useSubmitting } from '@/hooks/useSubmitting';

/**
 * A question before an action that cannot be undone ("Endgültig löschen?"): "Abbrechen" or the action.
 * `onConfirm` runs through `useSubmitting` (a second tap is ignored, errors become toasts); the dialog
 * closes once it succeeded, unless `onConfirm` returns `false` (it changed `confirmLabel` or
 * `description` to ask again, e.g. "Hochladen fehlgeschlagen, trotzdem löschen"). `busy` locks the
 * dialog also while the page works on its own.
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  destructive = false,
  busy: outerBusy = false,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  confirmLabel: ReactNode;
  /** The action destroys data: the button is red. */
  destructive?: boolean;
  busy?: boolean;
  onConfirm: () => Promise<void | boolean> | void | boolean;
}) {
  const { run, busy: running } = useSubmitting();
  const busy = running || outerBusy;
  const confirm = () =>
    void run(async () => {
      if ((await onConfirm()) !== false) onOpenChange(false);
    });
  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" disabled={busy} onClick={() => onOpenChange(false)}>
            Abbrechen
          </Button>
          <Button variant={destructive ? 'destructive' : 'default'} busy={busy} onClick={confirm}>
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
