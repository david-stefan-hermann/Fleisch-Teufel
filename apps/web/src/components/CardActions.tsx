import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * Buttons of a card, one under the other at full width (plan K7): `outline` by default, `default` only
 * when the card is the main thing of its page, `destructive-outline` for what deletes. Long labels wrap
 * instead of running out of the card. Stands after the card's `SectionBody` (or alone in a card with a
 * title) and brings the card's side and bottom padding itself.
 */
export function CardActions({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      data-card-actions=""
      className={cn(
        'grid gap-2 px-4 pb-4 [&>[data-slot=button]]:h-auto [&>[data-slot=button]]:min-h-10 [&>[data-slot=button]]:w-full [&>[data-slot=button]]:py-2 [&>[data-slot=button]]:whitespace-normal',
        className,
      )}
    >
      {children}
    </div>
  );
}
