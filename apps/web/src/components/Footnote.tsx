import type { ReactNode } from 'react';
import { Spinner } from '@/components/Spinner';
import { cn } from '@/lib/utils';

/**
 * A grey 12 px line about the data next to it (plan K17): the source of a food, the model and cost
 * of an analysis, "pro 100 g", the state of an online search, when a day was closed. `busy` puts the
 * `Spinner` in front, `icon` any other 16 px icon. Never an explanation of how to operate.
 */
export function Footnote({
  icon,
  busy = false,
  size = 'xs',
  className,
  children,
  ...rest
}: {
  icon?: ReactNode;
  busy?: boolean;
  /** `sm` (14 px) only where the line was that size before (the meal editor's per-100-g figures). */
  size?: 'xs' | 'sm';
  className?: string;
  children: ReactNode;
  role?: 'status';
  'aria-live'?: 'polite';
}) {
  const lead = busy ? <Spinner /> : icon;
  return (
    <p
      {...rest}
      className={cn(
        size === 'sm' ? 'text-sm' : 'text-xs',
        'text-muted-foreground text-pretty',
        lead && 'flex items-center gap-1.5 [&>svg]:size-4 [&>svg]:shrink-0',
        className,
      )}
    >
      {lead}
      {lead ? <span className="min-w-0">{children}</span> : children}
    </p>
  );
}
