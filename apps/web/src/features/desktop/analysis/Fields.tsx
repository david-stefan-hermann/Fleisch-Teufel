import { ChartLegend, type LegendEntry } from '@/components/ChartLegend';
import { ColumnChart } from '@/components/desktop/ColumnChart';
import { Stat, StatGrid } from '@/components/StatGrid';
import { cn } from '@/lib/utils';
import { withUnit } from '../shared/measures';
import type { FieldDef } from './fieldDef';

const COLS = [
  '',
  'grid-cols-1',
  'grid-cols-2',
  'grid-cols-2 @min-[70rem]:grid-cols-3',
  'grid-cols-2',
] as const;

/**
 * The chosen measures by weekday, time of day or kind of day: one unit side by side in one field, other units in
 * fields of their own. With a single field the answer stands at its left, else above each field.
 */
export function Fields({
  fields,
  height = 250,
  narrow = false,
}: {
  fields: readonly FieldDef[];
  height?: number;
  narrow?: boolean;
}) {
  const alone = fields.length === 1 && !narrow;
  return (
    <div
      className={cn(
        'grid gap-x-8 gap-y-5',
        narrow && fields.length === 1 ? 'grid-cols-1' : (COLS[fields.length] ?? COLS[3]),
      )}
    >
      {fields.map((f) => {
        const first = f.measures[0]!;
        const legend: LegendEntry[] = [
          ...(f.measures.length > 1
            ? f.measures.map((m) => ({
                key: m.key,
                swatch: 'region' as const,
                color: m.color,
                opacity: 1,
                label: m.label,
              }))
            : []),
          ...(f.legend ?? []),
        ];
        return (
          <div
            key={f.key}
            className={cn('min-w-0', alone && 'grid grid-cols-[13rem_minmax(0,1fr)] items-start gap-4')}
          >
            <StatGrid columns={1} className="text-left">
              {(alone ? f.facts : f.facts.slice(0, 1)).map((x) => (
                <Stat key={x.label} align="start" label={x.label} value={x.value} sub={[x.sub ?? '\u00a0']} />
              ))}
            </StatGrid>
            <div className={cn('min-w-0', !alone && 'mt-2')}>
              <ColumnChart
                label={f.measures.map((m) => m.label).join(', ')}
                height={height}
                format={(v) => withUnit(first, v)}
                targetLabel={f.targetLabel}
                columns={f.columns}
                fit={f.fit}
                showBefore={f.showBefore}
              />
              <div className="min-h-8 pt-2 pl-10">
                {legend.length > 0 && <ChartLegend layout="inline" items={legend} />}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
