import { IconClose } from '@/components/icons';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { ICON_FILES, useAppearance } from '@/lib/appearance';
import { cn } from '@/lib/utils';

/**
 * Where a banner above every page sits (`AppBanners`): under the status bar, centred, never wider than
 * the content, lifted by a light shadow (`shadow-sm`, not `shadow-card`: it floats over the page and has to stand
 * out from it). A warning banner is a `Callout tone="warn"` inside it.
 */
export function BannerPlace({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        'mx-auto mt-[calc(var(--safe-top)+0.5rem)] w-[calc(100%-1rem)] max-w-xl rounded-lg shadow-sm',
        className,
      )}
    >
      {children}
    </div>
  );
}

/** A banner above every page (update, install): the card surface, an optional X at its end. */
export function Banner({
  children,
  onClose,
  className,
}: {
  children: ReactNode;
  onClose?: () => void;
  className?: string;
}) {
  return (
    <BannerPlace>
      <div
        role="status"
        aria-live="polite"
        className={cn(
          'flex items-center gap-3 rounded-lg border border-border bg-card px-3 py-2 text-sm',
          className,
        )}
      >
        <div className="min-w-0 flex-1">{children}</div>
        {onClose && (
          <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Hinweis schließen">
            <IconClose aria-hidden />
          </Button>
        )}
      </div>
    </BannerPlace>
  );
}

/** The app's home screen icon in the look the person chose (install banner and dialog). */
export function AppIcon({ size }: { size: number }) {
  const { iconMode } = useAppearance();
  return (
    // The inset hairline is a free value on purpose: it only edges the icon picture against a ground of its own
    // colour, and no token is a translucent border.
    <img
      src={ICON_FILES[iconMode].touch}
      width={size}
      height={size}
      alt=""
      className="shrink-0 rounded-md shadow-[inset_0_0_0_1px_rgb(0_0_0/0.08)]"
    />
  );
}
