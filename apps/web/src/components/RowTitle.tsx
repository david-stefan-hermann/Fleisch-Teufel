import type { ReactNode } from 'react';
import { MarqueeText } from '@/components/MarqueeText';
import { PinMark } from '@/components/PinMark';
import { cn } from '@/lib/utils';

/**
 * The name of a list row (a food, meal, ingredient, sport, training or activity, and every `ItemRow`):
 * the one way a row draws its name. One line: `icon` (a 16 px sign of a group without a picture), then
 * `PinMark` fixed before the name when `pinned`, then the name. A name too long for its line runs
 * (`MarqueeText`: on its first appearance on the screen, two rounds, then cut off; a tap opens the row,
 * it does not run it again); `still` never runs (the shared day image, a dragged row), reduced motion
 * neither. Screen readers hear the name first, then ", angepinnt": accessible names start with the name.
 *
 * `wrap` puts the name (and its spoken pin) into an element of the row, such as the stretched link of a
 * group row. `lines` lets the name wrap instead (the error log, assistant turns: text, not a record). A
 * title that is no text (a date in tabular figures, a skeleton) is cut off.
 */
export function RowTitle({
  text,
  pinned = false,
  icon,
  still = false,
  lines = false,
  wrap,
  className,
}: {
  text: ReactNode;
  pinned?: boolean;
  /** A sign before the pin and the name (`MealGroupIcon`). */
  icon?: ReactNode;
  still?: boolean;
  lines?: boolean;
  wrap?: (name: ReactNode) => ReactNode;
  className?: string;
}) {
  const name =
    typeof text === 'string' && !lines ? (
      <MarqueeText text={text} still={still} replay={false} />
    ) : (
      <span className={cn('block min-w-0', lines ? 'break-words' : 'truncate')}>{text}</span>
    );
  const spoken = (
    <>
      {name}
      {pinned && <span className="sr-only">, angepinnt</span>}
    </>
  );
  return (
    <span data-row-title="" className={cn('flex min-w-0 items-center gap-1.5', className)}>
      {icon}
      {pinned && <PinMark />}
      {wrap ? wrap(spoken) : spoken}
    </span>
  );
}
