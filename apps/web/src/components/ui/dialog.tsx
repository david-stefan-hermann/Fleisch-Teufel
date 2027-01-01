import * as React from 'react';
import { cn } from '@/lib/utils';
import { IconClose } from '@/components/icons';
import { Dialog as DialogPrimitive } from 'radix-ui';

import { Button } from '@/components/ui/button';
import { useFocusReturn } from '@/components/ui/focusReturn';

function Dialog({ ...props }: React.ComponentProps<typeof DialogPrimitive.Root>) {
  return <DialogPrimitive.Root data-slot="dialog" {...props} />;
}

function DialogTrigger({ ...props }: React.ComponentProps<typeof DialogPrimitive.Trigger>) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />;
}

function DialogPortal({ ...props }: React.ComponentProps<typeof DialogPrimitive.Portal>) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />;
}

function DialogClose({ ...props }: React.ComponentProps<typeof DialogPrimitive.Close>) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />;
}

function DialogOverlay({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Overlay>) {
  return (
    <DialogPrimitive.Overlay
      data-slot="dialog-overlay"
      className={cn(
        'fixed inset-0 z-50 bg-scrim/50 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0',
        className,
      )}
      {...props}
    />
  );
}

/** Whether an event target lies in the toaster (`notify`), which sits outside every dialog. */
function inToaster(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest('[data-sonner-toaster]') !== null;
}

/**
 * No X by default (design system E31): a dialog is left through its buttons ("Abbrechen", or the one
 * button of a note). `showCloseButton` is for a dialog without any footer button.
 */
function DialogContent({
  className,
  children,
  showCloseButton = false,
  place,
  onOpenAutoFocus,
  onCloseAutoFocus,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content> & {
  showCloseButton?: boolean;
  /** Desktop only: in the middle of the window instead of at the click (`nearClick.ts`). */
  place?: 'center';
}) {
  const focusReturn = useFocusReturn(onOpenAutoFocus, onCloseAutoFocus);
  return (
    <DialogPortal data-slot="dialog-portal">
      <DialogOverlay />
      <DialogPrimitive.Content
        data-slot="dialog-content"
        data-window={place}
        className={cn(
          // A dialog with a typing field is pinned to the top of the visual viewport, so it stays where it
          // is when the iOS keyboard opens (see useVisualViewport); any other dialog (a question, a
          // choice, date and time fields) is centred in the visual viewport below the status bar. `max-h`
          // keeps 12 px to both ends. Offsets go through `top` and `translate` because `transform`
          // belongs to the animation. `transition-none`: `duration-200` (the open animation's length)
          // alone would let every property change slide over 200 ms (`transition-property` is `all` by
          // default), so `top` and `max-h` would glide after the keyboard while iOS has already moved
          // the picture: the dialog seemed to jump twice.
          'fixed top-[calc(var(--vvt,0px)+var(--safe-top)+12px)] left-1/2 z-50 flex max-h-[calc(var(--vvh,100dvh)-var(--safe-top)-24px)] w-full max-w-[calc(100%-2rem)] -translate-x-1/2 flex-col gap-4 overflow-hidden rounded-lg border bg-background p-6 shadow-lg transition-none duration-200 outline-none data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:slide-out-to-top-2 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:slide-in-from-top-2 sm:max-w-lg',
          '[&:not(:has(textarea,input:not([type=checkbox],[type=radio],[type=file],[type=date],[type=time],[type=hidden])))]:top-[calc(var(--vvt,0px)+var(--safe-top)+(var(--vvh,100dvh)-var(--safe-top))/2)] [&:not(:has(textarea,input:not([type=checkbox],[type=radio],[type=file],[type=date],[type=time],[type=hidden])))]:-translate-y-1/2',
          className,
        )}
        {...props}
        {...focusReturn}
        // A tap or swipe on a toast (the undo of a deletion) is no tap outside: the dialog stays open.
        onInteractOutside={(e) => {
          props.onInteractOutside?.(e);
          if (inToaster(e.detail.originalEvent.target)) e.preventDefault();
        }}
      >
        {children}
        {showCloseButton && (
          // 40 px touch target around the 16 px icon, centred where the icon sat before.
          <DialogPrimitive.Close
            data-slot="dialog-close"
            className="absolute top-1 right-1 inline-flex size-10 items-center justify-center rounded-md opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-offset-2 focus-visible:outline-hidden disabled:pointer-events-none data-[state=open]:bg-accent data-[state=open]:text-muted-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4"
          >
            <IconClose />
            <span className="sr-only">Schließen</span>
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Content>
    </DialogPortal>
  );
}

/**
 * A layer over the whole dimmed page without a box of its own (`PhotoViewerOverlay`). Its content lies inside the
 * overlay, so `overlayRef` fades both at once.
 */
function DialogLayer({
  overlayRef,
  children,
  onOpenAutoFocus,
  onCloseAutoFocus,
}: Pick<
  React.ComponentProps<typeof DialogPrimitive.Content>,
  'children' | 'onOpenAutoFocus' | 'onCloseAutoFocus'
> & { overlayRef?: React.Ref<HTMLDivElement> }) {
  const focusReturn = useFocusReturn(onOpenAutoFocus, onCloseAutoFocus);
  return (
    <DialogPortal>
      <DialogOverlay ref={overlayRef} className="bg-scrim/60">
        <DialogPrimitive.Content
          data-slot="dialog-layer"
          aria-describedby={undefined}
          className="absolute inset-0 outline-none"
          {...focusReturn}
          // Only a toast lies outside.
          onInteractOutside={(e) => e.preventDefault()}
        >
          {children}
        </DialogPrimitive.Content>
      </DialogOverlay>
    </DialogPortal>
  );
}

/**
 * Title (always left-aligned, plan V23) and description. `action` sits at the right of the title: the red
 * trash of a dialog that edits a record (weight, creatine phase), deleting at once with undo.
 */
function DialogHeader({
  className,
  action,
  children,
  ...props
}: React.ComponentProps<'div'> & { action?: React.ReactNode }) {
  if (!action)
    return (
      <div
        data-slot="dialog-header"
        className={cn('flex shrink-0 flex-col gap-2 text-left', className)}
        {...props}
      >
        {children}
      </div>
    );
  return (
    <div
      data-slot="dialog-header"
      className={cn('flex shrink-0 items-start justify-between gap-2', className)}
      {...props}
    >
      <div className="flex min-w-0 flex-col gap-2 text-left">{children}</div>
      {/* A 40 px high icon button lines up with the title's first line. The end line of rows (`RowEnd` in
          `components/tappable.tsx`): a `ChoiceList` in the body (`-mx-4`) centres its check 30 px before
          its edge, 38 px inside the dialog's border; `-mr-1` lets the 36 px button (one `--head-icon-pitch`)
          end 20 px inside it, so its glyph centre stands on that line. `head-icons`: the one head cluster
          (as `Section` and `Page`, plan 2026-12-koepfe-ein-menue H6). Marked for the end line check
          (`e2e/rowEnds.ts`) and the head checks (`e2e/tapTargets.ts`). */}
      <div className="head-icons -mt-2.5 -mr-1" data-head-action="" data-head-cluster="">
        {action}
      </div>
    </div>
  );
}

function DialogFooter({
  className,
  showCloseButton = false,
  children,
  ...props
}: React.ComponentProps<'div'> & {
  showCloseButton?: boolean;
}) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn('flex shrink-0 flex-col-reverse gap-2 sm:flex-row sm:justify-end', className)}
      {...props}
    >
      {children}
      {showCloseButton && (
        <DialogPrimitive.Close asChild>
          <Button variant="outline">Schließen</Button>
        </DialogPrimitive.Close>
      )}
    </div>
  );
}

/**
 * Scrollable middle part between header and footer; header and buttons stay visible above the keyboard.
 * `overscroll-contain`: a swipe past its end never moves the page behind the dialog.
 */
function DialogBody({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="dialog-body"
      className={cn(
        '-mx-6 -my-1 grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] gap-4 overflow-y-auto overscroll-contain px-6 py-1',
        className,
      )}
      {...props}
    />
  );
}

/**
 * 22 px lines, so a title that wraps does not stick together; the -2 px margins keep the 18 px a one-line
 * title has always taken in the layout (and its text where it was).
 */
function DialogTitle({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn('-my-0.5 text-lg leading-5.5 font-semibold', className)}
      {...props}
    />
  );
}

function DialogDescription({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn('text-sm text-muted-foreground', className)}
      {...props}
    />
  );
}

export {
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogLayer,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
};
