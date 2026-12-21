import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';
import { Slot } from 'radix-ui';
import { Spinner } from '@/components/Spinner';

const buttonVariants = cva(
  // `relative` plus an invisible `after:` area: every size is at least 44 px to hit (design system E37)
  // without looking bigger. The area is measured from the padding box (inside a border), so it reaches 1 to 11 px
  // past the visible edge.
  "relative inline-flex shrink-0 touch-manipulation items-center justify-center gap-2 rounded-md text-sm font-medium whitespace-nowrap transition-[color,background-color,border-color,box-shadow,opacity] outline-none focus-visible:border-focus-ring focus-visible:ring-[3px] focus-visible:ring-focus-ring disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 after:absolute after:content-['']",
  {
    variants: {
      variant: {
        default: 'bg-primary text-primary-foreground hover:bg-primary/90',
        destructive:
          'bg-destructive text-destructive-foreground hover:bg-destructive/90 dark:bg-destructive/60',
        outline:
          'border bg-background shadow-xs hover:bg-accent hover:text-accent-foreground dark:border-input dark:bg-input-fill/30 dark:hover:bg-input-fill/50',
        // A deleting action in a stack of outline buttons ("Konto löschen", "Verwerfen").
        'destructive-outline':
          'border bg-background text-destructive shadow-xs hover:bg-destructive/10 hover:text-destructive dark:border-input dark:bg-input-fill/30 dark:hover:bg-destructive/15',
        secondary: 'bg-secondary text-secondary-foreground hover:bg-secondary/80',
        ghost: 'hover:bg-accent hover:text-accent-foreground dark:hover:bg-accent/50',
        // A deleting action without a box: "Alle löschen" in a card head, the red trash in a header.
        'ghost-destructive':
          'text-destructive hover:bg-accent hover:text-destructive dark:hover:bg-accent/50',
        // On a photo or a camera picture (camera bar, big photo view): round, dark scrim, white icon.
        // `aria-pressed` (torch on) turns it white with a dark icon.
        'on-photo':
          'rounded-full bg-scrim/55 text-on-photo hover:bg-scrim/70 focus-visible:ring-focus-ring-on-photo aria-pressed:bg-on-photo aria-pressed:text-photo-bg aria-pressed:hover:bg-on-photo/90',
        // The red trash on the dark photo scheme (big photo view): `on-photo` with the dark theme's red,
        // which reads on the scrim over a photo surface in both themes (test/contrast.test.ts).
        'on-photo-destructive':
          'rounded-full bg-scrim/55 text-on-photo-destructive hover:bg-scrim/70 focus-visible:ring-focus-ring-on-photo',
      },
      size: {
        default: 'h-10 px-4 py-2 has-[>svg]:px-3 after:inset-x-0 after:-inset-y-[3px]',
        sm: 'h-8 gap-1.5 rounded-md px-3 has-[>svg]:px-2.5 after:inset-x-0 after:-inset-y-[7px]',
        lg: 'h-12 rounded-md px-6 text-base has-[>svg]:px-4 after:inset-0',
        // Exactly 44 px to hit. In a head (`head-icons` in index.css) it is one `--head-icon-pitch` wide and
        // the areas of two neighbours meet at their edge, never overlap.
        icon: 'size-10 after:-inset-0.5',
        'icon-sm': 'size-8 after:-inset-[7px]',
        // As high as the field it stands next to (44 px; the manual barcode field).
        field: 'h-11 px-4 py-2 has-[>svg]:px-3 after:inset-0',
        'icon-lg': 'size-11 after:-inset-px',
        // 48 px: the arrows of the big photo view, round on the photo (`on-photo`).
        'icon-xl': 'size-12 after:inset-0',
      },
    },
    compoundVariants: [
      // Sizes set `rounded-md`; a button on a photo stays round in every size.
      { variant: ['on-photo', 'on-photo-destructive'], class: 'rounded-full' },
      // A filled button that is disabled turns grey instead of half transparent: dark text on a
      // dimmed red could hardly be read in the dark theme. `muted-foreground` on `muted` keeps 4.5:1
      // in both themes (test/contrast.test.ts).
      {
        variant: ['default', 'destructive', 'secondary'],
        class: 'disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100',
      },
    ],
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
);

function Button({
  className,
  variant = 'default',
  size = 'default',
  asChild = false,
  busy = false,
  disabled,
  children,
  ...props
}: React.ComponentProps<'button'> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
    /**
     * An action running (`useSubmitting().busy`): the button is disabled and shows the `Spinner` in front of
     * its word, which stays (never "Speichere…"); an icon button (`size` `icon…`) shows the spinner in place of
     * its icon. Not with `asChild`.
     */
    busy?: boolean;
  }) {
  const Comp = asChild ? Slot.Root : 'button';
  // An icon button has no word to keep: its icon gives way to the spinner (its label says what runs). A word
  // with an icon keeps the word; its icon gives way too, so one sign stands in front.
  const iconOnly = typeof size === 'string' && size.startsWith('icon');
  const spinning = busy && !asChild;

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      aria-busy={spinning || undefined}
      className={cn(
        buttonVariants({ variant, size, className }),
        spinning && '[&>svg:not([data-slot=spinner])]:hidden',
      )}
      disabled={disabled || busy}
      {...props}
    >
      {spinning && iconOnly ? (
        <Spinner size={size === 'icon-lg' || size === 'icon-xl' ? 5 : 4} />
      ) : spinning ? (
        <>
          <Spinner />
          {children}
        </>
      ) : (
        children
      )}
    </Comp>
  );
}

export { Button, buttonVariants };
