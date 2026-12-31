import type { ISODate } from '@ft/shared';
import { useMemo } from 'react';
import { DashCard } from '@/components/desktop/DashGrid';
import { GrainSwitch } from '@/components/desktop/GrainSwitch';
import { usePeriod } from '@/components/desktop/period';
import { TimeChart, type TimePanel } from '@/components/desktop/TimeChart';
import { useDesk } from '../data/deskData';
import { measureOf } from '../shared/measures';
import { barsPanel, kcalPanel, weightPanel } from '../shared/panels';
import { regionsIn } from '../shared/regions';

export function CourseTile({
  span,
  picked,
  onPick,
}: {
  span: 8 | 12;
  picked: ISODate | null;
  onPick: (d: ISODate) => void;
}) {
  const desk = useDesk();
  const { from, to, prev, compare, grain } = usePeriod();
  // The same panels as in the analysis: a measure looks the same everywhere.
  const panels = useMemo<TimePanel[]>(() => {
    const c = { from, to, grain, prev, compare };
    return [
      weightPanel(desk, c, 130),
      kcalPanel(desk, c, 150),
      {
        ...barsPanel(desk, measureOf('training'), c, 56),
        // Without any training the axis would run from 0 to 1.
        domain: desk.rowsIn(from, to).some((r) => r.exerciseMinutes) ? undefined : [0, 60],
      },
    ];
  }, [desk, from, to, prev, compare, grain]);
  return (
    <DashCard span={span} title="Verlauf" action={<GrainSwitch />}>
      <TimeChart
        label="Verlauf"
        from={from}
        to={to}
        panels={panels}
        regions={regionsIn(desk, from, to)}
        selected={picked}
        onSelect={onPick}
        legend="always"
        today={desk.today}
      />
    </DashCard>
  );
}
