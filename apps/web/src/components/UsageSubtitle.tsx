import type { ISODate } from '@ft/shared';
import { PageMeta } from '@/components/Page';
import { Badge } from '@/components/ui/badge';
import { fmt0, lastLoggedLabel } from '@/lib/format';

/**
 * The subline of a row in the food and the training search (twins, Z24): "3× eingetragen" (how often
 * the person logged it) always at its start, so a long name never moves the badge, then the parts
 * ("Eigenmarke", "1 × Becher (250 g)"). The parts break only between each other: an amount or a
 * duration goes whole onto the next line instead of being cut by the badge.
 */
export function UsageSubtitle({
  count,
  parts,
}: {
  count: number;
  parts: readonly (string | null | undefined)[];
}) {
  const shown = parts.filter((p): p is string => !!p);
  if (count <= 0 && shown.length === 0) return null;
  return (
    <span
      data-slot="usage-subtitle"
      className="flex flex-wrap items-center gap-x-1 gap-y-0.5 whitespace-normal"
    >
      {count > 0 && (
        <>
          <Badge variant="secondary">{fmt0(count)}× eingetragen</Badge>{' '}
        </>
      )}
      {shown.map((p, i) => (
        <span key={i} data-slot="usage-part" className="max-w-full truncate">
          {i < shown.length - 1 ? `${p} ·` : p}
          {i < shown.length - 1 && ' '}
        </span>
      ))}
    </span>
  );
}

/**
 * How often and when a saved thing was logged, on top of the page that logs it ("Meal eintragen", "Training
 * eintragen"; plan 2026-12-angleichung, D2): `PageMeta` with "N× eingetragen" (`Badge` secondary, as in the
 * searches) and "Zuletzt heute" / "Zuletzt am Dienstag". Nothing while it was never logged.
 */
export function UsageMeta({
  stats,
  today,
}: {
  /** Loggings and the last day within `SUGGESTION_DAYS`; null or no loggings: nothing. */
  stats: { count: number; lastDate: ISODate } | null | undefined;
  today: ISODate;
}) {
  if (!stats || stats.count <= 0) return null;
  return (
    <PageMeta badges={<Badge variant="secondary">{fmt0(stats.count)}× eingetragen</Badge>}>
      <span>{lastLoggedLabel(stats.lastDate, today)}</span>
    </PageMeta>
  );
}
