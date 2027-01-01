import type { ComponentProps } from 'react';
import { IconExpand } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/**
 * The button that opens what is picked from or looked into below it: its words and a chevron. The trigger of a
 * `DropdownMenu` or a `Popover` (`asChild`).
 */
export function DropButton({ children, className, ...props }: ComponentProps<typeof Button>) {
  return (
    <Button variant="ghost" {...props} className={cn('max-w-full', className)}>
      <span className="truncate">{children}</span>
      <IconExpand aria-hidden />
    </Button>
  );
}
