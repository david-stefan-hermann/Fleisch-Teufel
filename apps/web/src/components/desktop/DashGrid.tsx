import type { ComponentProps, ReactNode } from 'react';
import { Section, SectionBody } from '@/components/Page';
import { cn } from '@/lib/utils';

/**
 * The grid of a desktop page: 12 columns, the page's one gap (`--page-gap`) between the cards, cards of a row equally high.
 * With less than 960 px for itself at most two cards stand side by side.
 */
export function DashGrid({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className="@container">
      <div className={cn('grid grid-cols-12 gap-[var(--page-gap)]', className)}>{children}</div>
    </div>
  );
}

const SPAN = {
  2: 'col-span-4 @min-[60rem]:col-span-2',
  3: 'col-span-6 @min-[60rem]:col-span-3',
  4: 'col-span-6 @min-[60rem]:col-span-4',
  5: 'col-span-12 @min-[60rem]:col-span-5',
  6: 'col-span-12 @min-[60rem]:col-span-6',
  7: 'col-span-12 @min-[60rem]:col-span-7',
  8: 'col-span-12 @min-[60rem]:col-span-8',
  9: 'col-span-12 @min-[60rem]:col-span-9',
  12: 'col-span-12',
} as const;

/** A card in the grid: `Section` without its own space below, as high as its row. */
export function DashCard({
  span,
  children,
  className,
  ...section
}: { span: keyof typeof SPAN; children: ReactNode; className?: string } & Omit<
  Parameters<typeof Section>[0],
  'children' | 'className'
>) {
  return (
    <Section {...section} className={cn('mb-0 flex min-w-0 flex-col', SPAN[span], className)}>
      {children}
    </Section>
  );
}

/** The content of a card: `SectionBody` whose column never grows wider than the card (charts, long names). */
export function DashBody({ className, ...props }: ComponentProps<typeof SectionBody>) {
  return <SectionBody className={cn('grid-cols-1', className)} {...props} />;
}
