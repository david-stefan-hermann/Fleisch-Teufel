import type { ISODate } from '@ft/shared';
import { useMemo } from 'react';
import { DashCard } from '@/components/desktop/DashGrid';
import { grainNote } from '@/components/desktop/grain';
import { GrainSwitch } from '@/components/desktop/GrainSwitch';
import { usePeriod } from '@/components/desktop/period';
import { RowBox } from '@/components/desktop/RowBox';
import { TimeChart } from '@/components/desktop/TimeChart';
import { EmptyState } from '@/components/Page';
import { useDesk } from '../data/deskData';
import { coursePanels } from '../shared/panels';
import { regionsIn } from '../shared/regions';

/** The chosen measures over time, on one time axis with one crosshair (`panels.ts`). */
export function CourseCard({
  keys,
  day,
  onPick,
}: {
  keys: readonly string[];
  day: ISODate | null;
  onPick: (d: ISODate) => void;
}) {
  const desk = useDesk();
  const { from, to, prev, compare, grain } = usePeriod();
  const wanted = keys.join();
  const panels = useMemo(
    () => coursePanels(desk, wanted.split(','), { from, to, grain, prev, compare }),
    [desk, wanted, from, to, prev, compare, grain],
  );
  return (
    <DashCard span={12} title="Verlauf" subtitle={grainNote(grain)} action={<GrainSwitch />}>
      <RowBox rows={18} className="grid grid-cols-1 content-start">
        {keys.length ? (
          <TimeChart
            label="Verlauf der gewählten Größen"
            from={from}
            to={to}
            panels={panels}
            regions={regionsIn(desk, from, to)}
            selected={day}
            onSelect={onPick}
            legend="always"
            today={desk.today}
          />
        ) : (
          <EmptyState title="Keine Größe gewählt" />
        )}
      </RowBox>
    </DashCard>
  );
}
