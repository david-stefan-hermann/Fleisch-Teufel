import type { CSSProperties } from 'react';
import { TEUFEL_ICONS, type TeufelIconName } from '@/lib/teufelIcons';
import { cn } from '@/lib/utils';

/**
 * A devil drawing in the current text color (a mask over `currentColor`, class `.teufel-icon`).
 * Size and color come with `className`, e.g. `size-7 text-primary`. Decorative: always hidden from
 * assistive technology, the row it sits in has the name.
 */
export function TeufelIcon({ name, className }: { name: TeufelIconName; className?: string }) {
  return (
    <span
      aria-hidden
      data-teufel-icon={name}
      className={cn('teufel-icon', className)}
      style={{ '--teufel-src': `url(${JSON.stringify(TEUFEL_ICONS[name])})` } as CSSProperties}
    />
  );
}
