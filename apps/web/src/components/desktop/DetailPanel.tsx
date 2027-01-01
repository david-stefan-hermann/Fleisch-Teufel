import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { RowTitle } from '@/components/RowTitle';
import { cn } from '@/lib/utils';

/**
 * Details of an entry. Two forms, never a third, and neither moves the other content: with `onClose` a window
 * (the app's `Dialog`) over the dimmed page, the normal case; without `onClose` the fixed area at the right
 * (`panel` of `DesktopPage` with `panelStays`), there from the first frame and always showing something (the
 * first entry is chosen), only where one walks through entries one after another.
 */
export function DetailPanel({
  title,
  subtitle,
  actions,
  onClose,
  closeLabel = 'Schließen',
  footer,
  className,
  children,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  /** Icon buttons (`size="icon"`) in the head, mostly a `HeadMenu`. */
  actions?: ReactNode;
  onClose?: () => void;
  closeLabel?: string;
  /** The main action at the foot. */
  footer?: ReactNode;
  /** Width of the window (`sm:max-w-2xl`). */
  className?: string;
  children: ReactNode;
}) {
  if (onClose)
    return (
      <Dialog open onOpenChange={(o) => !o && onClose()}>
        <DialogContent className={className} {...(subtitle ? {} : { 'aria-describedby': undefined })}>
          <DialogHeader action={actions}>
            <DialogTitle>{title}</DialogTitle>
            {subtitle && <DialogDescription className="tabular">{subtitle}</DialogDescription>}
          </DialogHeader>
          <DialogBody className="gap-0 px-2">{children}</DialogBody>
          <DialogFooter>
            <Button variant="outline" onClick={onClose}>
              {closeLabel}
            </Button>
            {footer}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  return (
    <aside
      aria-label={typeof title === 'string' ? title : 'Einzelheiten'}
      className={cn(
        'flex max-h-full min-h-0 w-90 shrink-0 flex-col overflow-hidden rounded-lg border border-border/70 bg-card shadow-card max-xl:w-76',
        className,
      )}
    >
      <header className="flex min-h-13 items-center gap-2 border-b border-border/70 py-2 pr-2 pl-4">
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold">
            <RowTitle text={title} />
          </h2>
          {subtitle && <p className="tabular truncate text-xs text-muted-foreground">{subtitle}</p>}
        </div>
        {actions}
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
      {footer && <div className="grid gap-2 border-t border-border/70 p-3">{footer}</div>}
    </aside>
  );
}

/** A section in the details, with a line to the next one. */
export function DetailBlock({
  title,
  meta,
  className,
  children,
}: {
  title?: ReactNode;
  meta?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={cn('border-b border-border/70 px-4 py-3 last:border-b-0', className)}>
      {title && (
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">{title}</h3>
          {meta && <span className="tabular text-xs text-muted-foreground">{meta}</span>}
        </div>
      )}
      <div className="grid grid-cols-1">{children}</div>
    </section>
  );
}
