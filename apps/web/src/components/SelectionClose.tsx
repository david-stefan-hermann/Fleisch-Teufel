import { IconClose } from '@/components/icons';
import { Button } from '@/components/ui/button';

/**
 * The X that ends a selection, at the end of a page head (`Page actions`), right of the `HeadMenu` with what the
 * selection offers. It leaves a state and is no action of its own (`data-head-indicator`): the menu beside it is the
 * head's one action.
 */
export function SelectionClose({ onClose }: { onClose: () => void }) {
  return (
    <Button variant="ghost" size="icon" aria-label="Auswahl beenden" data-head-indicator="" onClick={onClose}>
      <IconClose aria-hidden />
    </Button>
  );
}
