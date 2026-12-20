import { IconPinned } from '@/components/icons';
import { Spinner } from '@/components/Spinner';
import type { SwipePin } from '@/components/SwipeRow';
import { Button } from '@/components/ui/button';
import { useSubmitting } from '@/hooks/useSubmitting';
import { cn } from '@/lib/utils';

/**
 * The header pin (D11): in `Page actions` of every page that logs or edits a pinnable thing, the second
 * way beside the swipe of its rows. A ghost icon button with `aria-pressed`, named "Anpinnen"; pressed it
 * shows the pin in `primary`. `pin` comes from `usePinAction`, so the toast is the swipe's. While a pin
 * that first saves something runs, the button is disabled and shows the `Spinner` in place of the icon.
 */
export function PinToggleButton({ pin }: { pin: SwipePin }) {
  const { busy, run } = useSubmitting();
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label="Anpinnen"
      aria-pressed={pin.pinned}
      disabled={busy}
      onClick={() => void run(async () => void (await pin.onToggle()))}
    >
      {busy ? (
        <Spinner size={6} />
      ) : (
        <IconPinned
          className={cn('size-6', pin.pinned ? 'text-primary' : 'text-muted-foreground')}
          aria-hidden
        />
      )}
    </Button>
  );
}
