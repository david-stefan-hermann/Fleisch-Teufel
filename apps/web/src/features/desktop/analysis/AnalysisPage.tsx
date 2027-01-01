import type { ISODate } from '@ft/shared';
import { useState } from 'react';
import { DashGrid } from '@/components/desktop/DashGrid';
import { DesktopPage } from '@/components/desktop/DesktopPage';
import { DeskGate } from '../data/deskData';
import { DayPanel } from '../shared/DayPanel';
import { Changed } from './Changed';
import { CourseCard } from './CourseCard';
import { Hours } from './Hours';
import { OverBudget } from './OverBudget';
import { Picker } from './Picker';
import { TrainingDays } from './TrainingDays';
import { measureOf } from '../shared/measures';
import { usePicked } from './views';
import { Weekdays } from './Weekdays';

export function AnalysisPage() {
  return (
    <DeskGate
      fallback={
        <DesktopPage title="Analyse" period>
          {null}
        </DesktopPage>
      }
    >
      <Analysis />
    </DeskGate>
  );
}

/**
 * The measures are chosen at the top, everything below shows exactly those: over time, by weekday, by time of day, on
 * training and rest days. Also what changed against the period before and where days over the target come from.
 */
function Analysis() {
  const [day, setDay] = useState<ISODate | null>(null);
  const picked = usePicked();
  const list = picked.keys.map(measureOf);
  return (
    <DesktopPage title="Analyse" period panel={day && <DayPanel date={day} onClose={() => setDay(null)} />}>
      <DashGrid>
        <Picker picked={picked} />
        <CourseCard keys={picked.keys} day={day} onPick={setDay} />
        <Changed
          onShow={(key) => {
            picked.add(key);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
        />
        <Weekdays list={list} />
        <Hours list={list} />
        <TrainingDays list={list} />
        <OverBudget />
      </DashGrid>
    </DesktopPage>
  );
}
