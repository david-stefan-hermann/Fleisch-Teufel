import type { ComponentProps, ReactNode } from 'react';
import { Section, SectionBody } from '@/components/Page';
import { cn } from '@/lib/utils';
import { spanClass, type Span } from './span';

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

/** A card in the grid: `Section` without its own space below, as high as its row. */
export function DashCard({
  span,
  children,
  className,
  ...section
}: { span: Span; children: ReactNode; className?: string } & Omit<
  Parameters<typeof Section>[0],
  'children' | 'className'
>) {
  return (
    <Section {...section} className={cn('mb-0 flex min-w-0 flex-col', spanClass(span), className)}>
      {children}
    </Section>
  );
}

/** The content of a card: `SectionBody` whose column never grows wider than the card (charts, long names). */
export function DashBody({ className, ...props }: ComponentProps<typeof SectionBody>) {
  return <SectionBody className={cn('grid-cols-1', className)} {...props} />;
}
