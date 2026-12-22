import { Button } from '@/components/ui/button';

/**
 * "Heute" in the head of the calendar's two pages: goes to today, pale while today is on the screen. It stays
 * focusable then (`aria-disabled`): after a key press the focus would fall off the page otherwise.
 */
export function TodayButton({ inView, onClick }: { inView: boolean; onClick: () => void }) {
  return (
    <Button
      variant="ghost"
      size="sm"
      aria-disabled={inView || undefined}
      onClick={() => !inView && onClick()}
      className="transition-none aria-disabled:cursor-default aria-disabled:opacity-50 aria-disabled:hover:bg-transparent"
    >
      Heute
    </Button>
  );
}
