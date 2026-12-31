import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

/**
 * A place at least as high as `rows` rows (`--row-h`), so a tile with little content stays as high as one
 * with much. `fill`: it takes the rest of the tile (`flex-1`), never grows with the content, and what does
 * not fit scrolls inside.
 */
export function RowBox({
  rows,
  fill = false,
  className,
  children,
  ...props
}: { rows: number; fill?: boolean } & Omit<ComponentProps<'div'>, 'style'>) {
  return (
    <div
      {...props}
      className={cn(fill && 'relative flex-1', className)}
      style={{ minHeight: `calc(var(--row-h) * ${rows})` }}
    >
      {fill ? <div className="absolute inset-0 overflow-y-auto">{children}</div> : children}
    </div>
  );
}
