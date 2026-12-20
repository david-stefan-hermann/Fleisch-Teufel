import { IconCompare } from '@/components/icons';
import { useRef, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/** Arrow keys move the divider by this share of the width (percent). */
export const PHOTO_COMPARE_STEP = 5;

const clamp = (v: number) => Math.max(0, Math.min(100, v));

/** The divider position for a key, or null when the key does nothing. */
export function compareKey(key: string, at: number): number | null {
  if (key === 'ArrowLeft') return clamp(at - PHOTO_COMPARE_STEP);
  if (key === 'ArrowRight') return clamp(at + PHOTO_COMPARE_STEP);
  if (key === 'Home') return 0;
  if (key === 'End') return 100;
  return null;
}

/**
 * Two photos on top of each other with a divider (the comparison of the history view): `first` fills
 * the box, `second` shows right of the divider at `at` percent. A press anywhere on the picture moves
 * the divider there and drags it; the divider is a slider for the arrow keys, Home and End. `children`
 * lie on top (the A and B badges).
 */
export function PhotoCompare({
  at,
  onChange,
  first,
  second,
  label = 'Schieber',
  children,
}: {
  at: number;
  onChange: (at: number) => void;
  first: ReactNode;
  second: ReactNode;
  label?: string;
  children?: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const follow = (e: PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    onChange(clamp(((e.clientX - r.left) / (r.width || 1)) * 100));
  };
  const onKey = (e: KeyboardEvent) => {
    const next = compareKey(e.key, at);
    if (next === null) return;
    e.preventDefault();
    onChange(next);
  };
  return (
    <div
      ref={box}
      className="relative aspect-[3/4] w-full cursor-ew-resize touch-none overflow-hidden rounded-lg select-none"
      data-testid="compare-slider"
      onPointerDown={(e) => {
        dragging.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
        follow(e);
      }}
      onPointerMove={(e) => dragging.current && follow(e)}
      onPointerUp={() => (dragging.current = false)}
      onPointerCancel={() => (dragging.current = false)}
    >
      {first}
      <div className="absolute inset-0" style={{ clipPath: `inset(0 0 0 ${at}%)` }} data-testid="compare-top">
        {second}
      </div>
      {children}
      <div
        role="slider"
        tabIndex={0}
        data-compare-divider
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(at)}
        aria-valuetext={`${Math.round(at)} %`}
        onKeyDown={onKey}
        className="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-on-photo shadow-[0_0_0_1px_rgb(0_0_0/0.25)] focus-visible:outline-none [&:focus-visible>span]:ring-[3px] [&:focus-visible>span]:ring-focus-ring-on-photo"
        style={{ left: `${at}%` }}
      >
        <span
          aria-hidden
          data-compare-handle
          className={cn(
            buttonVariants({ variant: 'on-photo', size: 'icon-lg' }),
            'absolute top-1/2 left-1/2 -translate-1/2 shadow',
          )}
        >
          <IconCompare className="size-5" />
        </span>
      </div>
    </div>
  );
}
