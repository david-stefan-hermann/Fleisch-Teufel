import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

/**
 * A pill on a photo or a camera picture ("Barcode … erkannt", "Neu", "A"/"B" of a comparison): dark
 * scrim, white text. `size="sm"` on a thumbnail (11 px). Placing it (`absolute …`) is the caller's.
 */
export function PhotoBadge({
  size = 'default',
  className,
  ...props
}: ComponentProps<'span'> & { size?: 'default' | 'sm' }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full bg-scrim/60 font-semibold whitespace-nowrap text-on-photo [&_svg]:shrink-0',
        size === 'sm' ? 'h-4 px-1.5 text-micro' : 'h-8 px-3 text-sm [&_svg]:size-4',
        className,
      )}
      {...props}
    />
  );
}
