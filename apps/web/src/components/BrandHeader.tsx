import type { ReactNode } from 'react';
import { AppLogo } from '@/components/AppLogo';
import { cn } from '@/lib/utils';

/**
 * The app's name block (plan K17): logo, "Fleisch-Teufel" and grey lines under it (version, licence, a
 * greeting). `size="lg"` is the login page, where it is the page's heading (h1, 72 px logo).
 */
export function BrandHeader({
  children,
  size = 'md',
  className,
}: {
  /** Grey lines under the name, each its own element (a `p`). */
  children?: ReactNode;
  size?: 'md' | 'lg';
  className?: string;
}) {
  const Heading = size === 'lg' ? 'h1' : 'h2';
  return (
    <div className={cn('flex flex-col items-center gap-2 text-center', size === 'lg' && 'gap-3', className)}>
      <AppLogo size={size === 'lg' ? 72 : 64} />
      <Heading
        className={cn('font-bold tracking-tight', size === 'lg' ? 'text-stat-lg' : 'text-title')}
        translate="no"
      >
        Fleisch-Teufel
      </Heading>
      {children && <div className="grid gap-2 text-sm text-muted-foreground text-pretty">{children}</div>}
    </div>
  );
}
