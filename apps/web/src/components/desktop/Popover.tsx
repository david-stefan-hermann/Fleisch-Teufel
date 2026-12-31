import { Popover as PopoverPrimitive } from 'radix-ui';
import type { ComponentProps } from 'react';
import { focusBack } from '@/components/ui/focusReturn';
import { cn } from '@/lib/utils';

export const Popover = PopoverPrimitive.Root;
export const PopoverTrigger = PopoverPrimitive.Trigger;
export const PopoverAnchor = PopoverPrimitive.Anchor;

/**
 * A surface that opens at its button and is no menu: looks and focus like `DropdownMenuContent`. Only the base of
 * `HeadDate` (calendar) and `LogMenu`; actions belong in a `HeadMenu`, forms in a `Dialog`.
 */
export function PopoverContent({
  className,
  opener,
  ...props
}: ComponentProps<typeof PopoverPrimitive.Content> & {
  /** Gets the focus back on close, with a ring only after a key. */
  opener: () => HTMLElement | null;
}) {
  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content
        data-slot="popover-content"
        sideOffset={6}
        collisionPadding={12}
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          const el = opener();
          // Where something else (a window) has put the focus already, it stays.
          if (
            el &&
            document.activeElement?.matches(
              'body, [data-slot="popover-content"], [data-slot="popover-content"] *',
            )
          )
            focusBack(el);
        }}
        className={cn(
          'z-50 max-h-(--radix-popover-content-available-height) origin-(--radix-popover-content-transform-origin) overflow-y-auto rounded-lg border bg-popover p-4 text-popover-foreground shadow-md outline-none data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0',
          className,
        )}
        {...props}
      />
    </PopoverPrimitive.Portal>
  );
}
