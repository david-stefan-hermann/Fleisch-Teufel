import type { ComponentProps } from 'react';
import { Section } from '@/components/Page';
import { cn } from '@/lib/utils';

/**
 * A card exactly as high as the window leaves below the page head: the page never scrolls, only what scrolls inside
 * the card does. For a page that is one card (photos).
 */
export function FillCard({ className, ...props }: ComponentProps<typeof Section>) {
  return <Section {...props} className={cn('mb-0 flex h-(--page-fill) min-h-0 flex-col', className)} />;
}
