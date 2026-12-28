import type { GlucoseTrend } from '@ft/shared';
import { fmtFixed, fmtMinutesAgo } from '@/lib/format';

/** Arrow and name of each trend; `unknown` has none. */
const TRENDS: Record<Exclude<GlucoseTrend, 'unknown'>, readonly [arrow: string, name: string]> = {
  DoubleUp: ['↑↑', 'stark steigend'],
  SingleUp: ['↑', 'steigend'],
  FortyFiveUp: ['↗', 'leicht steigend'],
  Flat: ['→', 'gleichbleibend'],
  FortyFiveDown: ['↘', 'leicht fallend'],
  SingleDown: ['↓', 'fallend'],
  DoubleDown: ['↓↓', 'stark fallend'],
};

/**
 * The current glucose value at the right end of a `ListHeading` that names its unit: the value in `--bolus`, the
 * trend as an arrow (read by its name) and its age in grey. It never wraps; the heading gives way.
 */
export function GlucoseValue({
  mmol,
  trend,
  minutes,
}: {
  mmol: number;
  trend: GlucoseTrend;
  /** Whole minutes since the measurement. */
  minutes: number;
}) {
  const known = trend === 'unknown' ? null : TRENDS[trend];
  return (
    // The negative margin keeps the heading as high as without a value.
    <span
      data-glucose-value=""
      className="tabular -my-1 flex shrink-0 items-baseline gap-1.5 whitespace-nowrap text-foreground"
    >
      <span className="text-stat leading-5 font-bold text-bolus">{fmtFixed(mmol, 1)}</span>
      {known && (
        <span role="img" aria-label={known[1]} className="text-base leading-5">
          {known[0]}
        </span>
      )}
      <span className="text-xs font-normal text-muted-foreground">{fmtMinutesAgo(minutes)}</span>
    </span>
  );
}
