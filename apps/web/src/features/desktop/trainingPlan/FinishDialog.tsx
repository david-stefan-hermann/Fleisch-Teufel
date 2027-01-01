import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';

/** Asked when "Beenden" finds sets that were not ticked. `open`: how many; 0: closed. */
export function FinishDialog({
  open,
  busy,
  onClose,
  onFinish,
}: {
  open: number;
  /** It is being finished. */
  busy: boolean;
  onClose: () => void;
  onFinish: (takeAll: boolean) => void;
}) {
  return (
    <Dialog open={open > 0} onOpenChange={(on) => !on && onClose()}>
      <DialogContent className="sm:max-w-xs" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{open === 1 ? '1 Satz offen' : `${open} Sätze offen`}</DialogTitle>
        </DialogHeader>
        <DialogFooter className="flex-wrap">
          <Button variant="outline" disabled={busy} onClick={() => onFinish(false)}>
            Offen lassen
          </Button>
          <Button disabled={busy} onClick={() => onFinish(true)}>
            Alle übernehmen
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
