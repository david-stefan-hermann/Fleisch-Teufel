import { IconPinned } from '@/components/icons';
import { cn } from '@/lib/utils';

/**
 * The mark of a pinned thing, right after its title (`ItemRow pinned`, the diary row bodies): the pin in
 * `primary`, 16 px, read as "angepinnt". A sign, never a button: pinning happens by the swipe and the
 * header pin (`PinToggleButton`).
 */
export function PinMark({ className }: { className?: string }) {
  return (
    <IconPinned
      role="img"
      aria-label="angepinnt"
      data-pin-mark=""
      // A sign inside the text, never the row's end sign (`e2e/rowEnds.ts`).
      data-row-picture=""
      className={cn('size-4 shrink-0 text-primary', className)}
    />
  );
}
