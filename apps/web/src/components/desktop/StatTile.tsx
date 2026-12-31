import type { ReactNode } from 'react';
import { Stat, StatGrid } from '@/components/StatGrid';
import { Section } from '@/components/Page';
import { RowButton } from '@/components/tappable';
import { cn } from '@/lib/utils';
import { BEFORE_EDGE, BEFORE_FILL } from './scale';
import { Sparkline } from './Sparkline';
import { BEFORE } from './words';

/**
 * A figure of the overview: `Stat` with a course. Top right, level with the figure, the change against the
 * period before, above it that period's value (“davor 215”) with the colour of its bars. What is compared
 * with stands only in the page head (`PeriodControls`). The change is never red or green: whether more or
 * less is good is decided by the person's goal, not by a colour. With `onOpen` the whole tile opens its page.
 */
export function StatTile({
  label,
  value,
  unit,
  delta,
  before,
  sub,
  spark,
  sparkBefore,
  sparkColor,
  sparkBars,
  onOpen,
  className,
}: {
  label: string;
  value: ReactNode;
  unit?: string;
  /**
   * “+0,4 kg”, “-120 kcal”; null where nothing is compared right now. Without `delta` the tile never compares
   * and its course is lower.
   */
  delta?: string | null;
  /** The value before, without unit (“215”); only together with `sparkBefore`, whose bars it names. */
  before?: string | null;
  /** A grey line below the figure (“Budget 2.448 kcal”). */
  sub?: ReactNode;
  spark?: readonly (number | null)[];
  /** The bars of the period before, always pass them: they count for the scale and appear with `before`. */
  sparkBefore?: readonly (number | null)[];
  sparkColor?: string;
  sparkBars?: boolean;
  onOpen?: () => void;
  className?: string;
}) {
  const body = (
    <span className="block w-full">
      <span className="relative block">
        <StatGrid columns={1} className="text-left">
          <Stat label={label} value={value} unit={unit} align="start" sub={[sub ?? '\u00a0']} />
        </StatGrid>
        {delta != null && (
          <span data-slot="stat-delta" className="tabular absolute top-0 right-0 block text-right">
            <span className="flex h-4 items-center justify-end gap-1 text-micro text-muted-foreground">
              {before != null && (
                <>
                  {/* With a single day there are no bars to explain. */}
                  {(spark?.length ?? 0) > 1 && (
                    <span
                      aria-hidden
                      className="size-2.5 border-t-2"
                      style={{ background: BEFORE_FILL, borderColor: BEFORE_EDGE }}
                    />
                  )}
                  {BEFORE} {before}
                </>
              )}
            </span>
            <span className="block text-sm leading-7 font-semibold">{delta}</span>
          </span>
        )}
      </span>
      {spark && (
        <Sparkline
          values={spark}
          before={sparkBefore}
          showBefore={before != null}
          color={sparkColor}
          bars={sparkBars}
          height={delta === undefined ? 28 : 66}
          className="mt-1.5"
        />
      )}
    </span>
  );
  return (
    <Section className={cn('mb-0 min-w-0', className)} aria-label={label}>
      {onOpen ? (
        <RowButton onClick={onOpen} className="h-full px-4 py-3">
          {body}
        </RowButton>
      ) : (
        <div className="px-4 py-3">{body}</div>
      )}
    </Section>
  );
}
