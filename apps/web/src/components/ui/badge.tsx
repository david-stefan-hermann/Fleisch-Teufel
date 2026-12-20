import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';
import { Slot } from 'radix-ui';

// At most as wide as its place; a badge of text alone (no icon) is a block there, so a text too long ends
// with "…" (a text inside a flex box cannot).
const badgeVariants = cva(
  'inline-flex w-fit max-w-full shrink-0 items-center [&:not(:has(>*))]:inline-block [&:not(:has(>*))]:text-ellipsis justify-center gap-1 overflow-hidden rounded-full border border-transparent px-2 py-0.5 text-xs font-medium whitespace-nowrap transition-[color,box-shadow] focus-visible:border-focus-ring focus-visible:ring-[3px] focus-visible:ring-focus-ring aria-invalid:border-destructive [&>svg]:pointer-events-none [&>svg]:size-3',
  {
    variants: {
      variant: {
        secondary: 'bg-secondary text-secondary-foreground [a&]:hover:bg-secondary/90',
        outline: 'border-border text-foreground [a&]:hover:bg-accent [a&]:hover:text-accent-foreground',
        // Marks with a meaning (plan K18): a 15 % tint of the colour token mixed into the card, so the badge
        // reads the same on a card and on a muted ground; text in the readable variant of the colour.
        exercise: 'bg-[color-mix(in_srgb,var(--exercise)_15%,var(--card))] text-exercise-text',
        good: 'bg-[color-mix(in_srgb,var(--good)_15%,var(--card))] text-good-text',
        warn: 'bg-[color-mix(in_srgb,var(--warn)_15%,var(--card))] text-warn-text',
        bolus: 'bg-[color-mix(in_srgb,var(--bolus)_15%,var(--card))] text-bolus',
        muted: 'bg-secondary text-muted-foreground',
      },
    },
    defaultVariants: {
      variant: 'secondary',
    },
  },
);

function Badge({
  className,
  variant = 'secondary',
  asChild = false,
  ...props
}: React.ComponentProps<'span'> & VariantProps<typeof badgeVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : 'span';

  return (
    <Comp
      data-slot="badge"
      data-variant={variant}
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    />
  );
}

export { Badge, badgeVariants };
