import type { ComponentProps, ReactNode } from 'react';
import { IconClose, IconError, IconInfo, IconWarning } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

type Tone = 'neutral' | 'warn' | 'error';

const TONE: Record<Tone, { box: string; icon: ReactNode }> = {
  neutral: { box: 'bg-muted', icon: <IconInfo className="text-muted-foreground" /> },
  warn: { box: 'border border-warn/40 bg-warn/10', icon: <IconWarning className="text-warn-text" /> },
  error: { box: 'bg-destructive/10 text-destructive', icon: <IconError /> },
};

/**
 * The one box for a note inside a page (design system E25): something the person should know
 * (`neutral`), something that is off and what follows from it (`warn`), something that failed
 * (`error`, announced at once). The tone is never carried by colour alone: each has its icon
 * (WCAG 1.4.1); `icon` swaps it (a note of the AI), `icon={null}` leaves it out for a neutral box that
 * is a suggestion with buttons. `title` heads a longer note. Buttons go into `actions`. Banners above every page are
 * `app/AppBanners.tsx`, a mistake in a field stands under the field.
 */
export function Callout({
  tone = 'neutral',
  icon,
  title,
  actions,
  onClose,
  className,
  children,
  ...props
}: {
  tone?: Tone;
  icon?: ReactNode | null;
  /** A short heading in the text colour; the text below it turns grey. */
  title?: ReactNode;
  actions?: ReactNode;
  /** The X of a note about something that happened (a failure over the footer): it stays until it is closed. */
  onClose?: () => void;
} & Omit<ComponentProps<'div'>, 'children' | 'title'> & { children: ReactNode }) {
  const mark = icon === undefined ? TONE[tone].icon : icon;
  return (
    <div
      role={tone === 'error' ? 'alert' : undefined}
      {...props}
      className={cn('flex gap-2 rounded-lg p-4 text-sm text-pretty', TONE[tone].box, className)}
    >
      {mark !== null && (
        <span className="shrink-0 [&>svg]:size-5" aria-hidden>
          {mark}
        </span>
      )}
      <div className="grid min-w-0 flex-1 gap-2">
        {title ? (
          <div>
            <p className={cn('font-medium', tone !== 'error' && 'text-foreground')}>{title}</p>
            <div className={cn('mt-1', tone === 'neutral' && 'text-muted-foreground')}>{children}</div>
          </div>
        ) : (
          <div>{children}</div>
        )}
        {/* Wrapped rows 14 px apart: the hit areas of small buttons reach 7 px above and below them. */}
        {actions && <div className="flex flex-wrap gap-x-2 gap-y-3.5">{actions}</div>}
      </div>
      {onClose && (
        <Button
          variant="ghost"
          size="icon-sm"
          className="-my-1.5 -mr-1.5"
          onClick={onClose}
          aria-label="Hinweis schließen"
        >
          <IconClose aria-hidden />
        </Button>
      )}
    </div>
  );
}
