import type { ComponentProps, KeyboardEvent, MouseEvent, ReactNode } from 'react';
import { cn } from '@/lib/utils';

/*
 * The controls of an own SVG chart (forecast chart, history view): the chart chooses a day, a mark is
 * dragged along it, a thumbnail on it opens a photo. Each has its role, its tab stop and its focus
 * look here; what a key or a drag does stays with the chart.
 */

type SliderValue = {
  /** What the slider chooses ("Tag der Prognose"). */
  label: string;
  min: number;
  max: number;
  now: number;
  /** The chosen value in words (a day). */
  valueText: string;
};

/**
 * The whole chart as the slider of the chosen day: touch or drag it (the caller's pointer handlers, on
 * the `<svg>`), the arrow keys once focused (`onKeyDown`). Vertical moves keep scrolling the page
 * (`touch-pan-y`).
 *
 * The slider is a transparent area over the whole drawing, not the `<svg>` itself: the children of a
 * slider are presentational for assistive technology, so the parts that open something (`controls`, the
 * photos of the photo bar as `ChartButton`) lie above it as its siblings and stay reachable. `children`
 * draw the chart and are hidden from assistive technology (the slider says the chosen day). The
 * `<svg>` is a group; `data-testid` names the slider.
 */
export function ChartSlider({
  label,
  min,
  max,
  now,
  valueText,
  className,
  children,
  controls,
  'data-testid': testId,
  ...props
}: Omit<ComponentProps<'svg'>, 'role' | 'tabIndex'> &
  SliderValue & {
    /** Interactive parts drawn above the chart (`ChartButton`). */
    controls?: ReactNode;
    'data-testid'?: string;
  }) {
  return (
    <svg
      role="group"
      className={cn(
        'block touch-pan-y rounded-md select-none has-[[data-slot=chart-slider]:focus-visible]:ring-[3px] has-[[data-slot=chart-slider]:focus-visible]:ring-focus-ring',
        className,
      )}
      {...props}
    >
      <g aria-hidden="true">{children}</g>
      <rect
        data-slot="chart-slider"
        role="slider"
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={now}
        aria-valuetext={valueText}
        tabIndex={0}
        x={0}
        y={0}
        width="100%"
        height="100%"
        fill="transparent"
        className="outline-none"
        data-testid={testId}
      />
      {controls}
    </svg>
  );
}

/**
 * A mark inside a chart that is dragged or moved with the arrow keys (A and B of the comparison). Its
 * children draw it, including an invisible area of at least 44 px to grab; `className` gives the focus
 * look of what it draws.
 */
export function ChartMark({
  label,
  min,
  max,
  now,
  valueText,
  className,
  ...props
}: Omit<ComponentProps<'g'>, 'role' | 'tabIndex'> & SliderValue) {
  return (
    <g
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={now}
      aria-valuetext={valueText}
      className={cn('cursor-ew-resize outline-none', className)}
      {...props}
    />
  );
}

/**
 * A part of a chart that opens something (a photo on the photo bar): a tap, Enter or the space bar run
 * `onPress`; neither reaches the chart around it (which would choose a day).
 */
export function ChartButton({
  label,
  onPress,
  className,
  ...props
}: Omit<ComponentProps<'g'>, 'role' | 'tabIndex' | 'onClick' | 'onKeyDown'> & {
  label: string;
  onPress: () => void;
}) {
  return (
    <g
      role="button"
      tabIndex={0}
      aria-label={label}
      className={cn('cursor-pointer outline-none', className)}
      onClick={(e: MouseEvent) => {
        e.stopPropagation();
        onPress();
      }}
      onKeyDown={(e: KeyboardEvent) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        e.stopPropagation();
        onPress();
      }}
      {...props}
    />
  );
}
