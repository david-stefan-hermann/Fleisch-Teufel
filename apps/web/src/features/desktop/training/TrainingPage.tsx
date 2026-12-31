import { isStepsEntry, type ISODate } from '@ft/shared';
import { useMemo, useState } from 'react';
import { DashGrid } from '@/components/desktop/DashGrid';
import { DesktopPage } from '@/components/desktop/DesktopPage';
import { PeriodControls } from '@/components/desktop/PeriodControls';
import { useTrainingNames } from '@/features/exercise/training';
import { DeskGate, useDesk } from '../data/deskData';
import { DayPanel } from '../shared/DayPanel';
import { FigureTiles } from './FigureTiles';
import { KeptTiles } from './KeptTiles';
import { loggedTrainings } from './logged';
import { LoggedTile } from './LoggedTile';
import { SportChartTile } from './SportChartTile';
import { SportsTile } from './SportsTile';
import { StepsChartTile } from './StepsChartTile';

/**
 * Training and movement: figures with their change, the training by sport, the steps, what is logged, the saved
 * trainings and the own sports. A day opens the window of the day.
 */
export function TrainingPage() {
  const [day, setDay] = useState<ISODate | null>(null);
  return (
    <DesktopPage
      title="Training"
      controls={<PeriodControls compare="always" />}
      panel={day && <DayPanel date={day} onClose={() => setDay(null)} />}
    >
      <DeskGate>
        <Content day={day} onDay={setDay} />
      </DeskGate>
    </DesktopPage>
  );
}

function Content({ day, onDay }: { day: ISODate | null; onDay: (date: ISODate) => void }) {
  const desk = useDesk();
  const names = useTrainingNames();
  const log = useMemo(
    () => desk.rows.flatMap((r) => desk.exercisesOf(r.date)).filter((e) => !isStepsEntry(e)),
    [desk],
  );
  const trainings = useMemo(() => loggedTrainings(log, names), [log, names]);
  return (
    <DashGrid>
      <FigureTiles />
      <SportChartTile log={log} day={day} onDay={onDay} />
      <SportsTile log={log} />
      <StepsChartTile day={day} onDay={onDay} />
      <LoggedTile trainings={trainings} />
      <KeptTiles log={log} trainings={trainings} />
    </DashGrid>
  );
}
