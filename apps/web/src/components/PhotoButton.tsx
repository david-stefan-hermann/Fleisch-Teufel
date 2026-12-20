import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

/**
 * A photo that is tapped (opens the big view, picks one of a day's photos, a frame of the film
 * strip): no own look but the focus ring and, with `selected`, a ring around the chosen one (the
 * others dimmed). `zoom` shows the zoom cursor (it opens the big view), `onPhoto` takes the light ring
 * of the dark photo views. `state` says how the chosen one is announced (`aria-pressed` for a choice,
 * `aria-current` for the shown one of a series).
 */
export function PhotoButton({
  zoom,
  state,
  selected,
  onPhoto,
  className,
  ...props
}: ComponentProps<'button'> & {
  zoom?: boolean;
  state?: 'pressed' | 'current';
  selected?: boolean;
  onPhoto?: boolean;
}) {
  return (
    <button
      type="button"
      {...(state === 'pressed' && { 'aria-pressed': !!selected })}
      {...(state === 'current' && { 'aria-current': !!selected })}
      className={cn(
        'block overflow-hidden rounded-md focus-visible:ring-[3px] focus-visible:outline-none',
        onPhoto ? 'focus-visible:ring-focus-ring-on-photo' : 'focus-visible:ring-focus-ring',
        zoom && 'cursor-zoom-in',
        selected === true && (onPhoto ? 'ring-2 ring-on-photo' : 'ring-2 ring-primary'),
        selected === false && 'opacity-80 hover:opacity-100',
        className,
      )}
      {...props}
    />
  );
}
