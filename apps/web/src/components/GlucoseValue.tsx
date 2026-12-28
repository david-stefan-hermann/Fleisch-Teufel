import type { GlucoseTrend } from '@ft/shared';
import {
  IconArrowDown,
  IconArrowFlat,
  IconArrowSlightDown,
  IconArrowSlightUp,
  IconArrowUp,
  type IconType,
} from '@/components/icons';
import { fmtFixed } from '@/lib/format';
import { cn } from '@/lib/utils';

/**
 * The icons have empty room at their sides, the slanted ones more: these margins take it out, so every arrow stands
 * as far from the digits as the others and counts with its strokes alone when the pair is centred.
 */
const STRAIGHT = '-mr-1';
const SLANTED = '-mr-1.5 -ml-0.5';

/** Arrow and name of each trend; `unknown` has none. */
const TRENDS: Record<
  Exclude<GlucoseTrend, 'unknown'>,
  readonly [Icon: IconType, room: string, name: string, double?: true]
> = {
  DoubleUp: [IconArrowUp, STRAIGHT, 'stark steigend', true],
  SingleUp: [IconArrowUp, STRAIGHT, 'steigend'],
  FortyFiveUp: [IconArrowSlightUp, SLANTED, 'leicht steigend'],
  Flat: [IconArrowFlat, STRAIGHT, 'gleichbleibend'],
  FortyFiveDown: [IconArrowSlightDown, SLANTED, 'leicht fallend'],
  SingleDown: [IconArrowDown, STRAIGHT, 'fallend'],
  DoubleDown: [IconArrowDown, STRAIGHT, 'stark fallend', true],
};

/**
 * The current glucose value with its trend: the `value` of a `Stat` ("Blutzucker", the age as its `sub`). The value
 * in `--bolus`, the arrow drawn (a letter arrow comes from another font and sits at another height on every
 * system), centred on the digits, and both together centred under the label. The unit is only for screen readers.
 */
export function GlucoseValue({ mmol, trend }: { mmol: number; trend: GlucoseTrend }) {
  const known = trend === 'unknown' ? null : TRENDS[trend];
  const [Icon, room, name, double] = known ?? [];
  return (
    <span data-glucose-value="" className="flex items-center justify-center whitespace-nowrap">
      <span className="text-bolus">
        {fmtFixed(mmol, 1)}
        <span className="sr-only">{'\u00a0mmol/l'}</span>
      </span>
      {Icon && (
        <span role="img" aria-label={name} className={cn('flex shrink-0 text-foreground', room)}>
          <Icon className="size-5" aria-hidden />
          {double && <Icon className="-ml-1.5 size-5" aria-hidden />}
        </span>
      )}
    </span>
  );
}
