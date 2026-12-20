import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * The space around a chart in a card (spacing convention, plan section 6): `px-2 pb-4`, narrower at
 * the sides than `SectionBody` because the axis labels need the room. Every chart in a card (uPlot
 * and the own SVG charts) sits in it; `as="figure"` for a chart with a caption.
 */
export function ChartFrame({
  as = 'div',
  className,
  children,
  ...props
}: ComponentProps<'div'> & { as?: 'div' | 'figure'; children: ReactNode }) {
  const Comp = as;
  return (
    <Comp {...props} className={cn('px-2 pb-4', className)}>
      {children}
    </Comp>
  );
}
