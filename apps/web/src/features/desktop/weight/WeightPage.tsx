import { phaseSpan, type ISODate } from '@ft/shared';
import { useMemo, useState } from 'react';
import { IconWeight } from '@/components/icons';
import { EmptyState } from '@/components/Page';
import { Button } from '@/components/ui/button';
import { DashCard, DashGrid } from '@/components/desktop/DashGrid';
import { DesktopPage } from '@/components/desktop/DesktopPage';
import { usePeriod } from '@/components/desktop/period';
import { useStored } from '@/lib/deskStore';
import { useProgressPhotos } from '@/features/progress/photos/hooks';
import { DeskGate, useDesk } from '../data/deskData';
import { PhotoWindow } from '../shared/PhotoWindow';
import { WeightDialog } from '../shared/WeightDialog';
import type { WeighIn } from '../shared/weighIns';
import { DayTile } from './DayTile';
import { FiguresTile } from './FiguresTile';
import { ForecastTile } from './ForecastTile';
import { useForecast, type Ahead } from './useForecast';
import { WeeksTile } from './WeeksTile';
import { WeighInsTile } from './WeighInsTile';

/**
 * Figures, the weight with its forecast, the chosen day with its photo, below them weeks and weigh-ins. The period in
 * the head decides the data; at the forecast only its reach is chosen. The pointer in the chart chooses the day.
 */
export function WeightPage() {
  return (
    <DesktopPage title="Gewicht" period="single">
      <DeskGate>
        <Content />
      </DeskGate>
    </DesktopPage>
  );
}

function Content() {
  const desk = useDesk();
  const { from, to } = usePeriod();
  const [entry, setEntry] = useState<'new' | WeighIn | null>(null);
  const [ahead, setAhead] = useStored<Ahead>('weight.days-ahead', '14');
  const [picked, setPicked] = useState<ISODate | null>(null);
  const [shown, setShown] = useState<string | null>(null);
  const day = picked && picked >= from && picked <= to ? picked : to;
  const allPhotos = useProgressPhotos();
  const photos = useMemo(() => allPhotos ?? [], [allPhotos]);
  const { curve, end, range } = useForecast(desk, from, to, ahead, day);
  const phases = desk.settings.waterPhases;
  const spans = useMemo(() => (phases ?? []).map(phaseSpan), [phases]);
  const photoDays = useMemo(
    () => [...new Set(photos.map((p) => p.date))].filter((d) => d >= from && d <= to),
    [photos, from, to],
  );
  return (
    <>
      <DashGrid>
        {desk.weights.length === 0 ? (
          <DashCard span={12}>
            <EmptyState icon={<IconWeight />} title="Noch kein Gewicht eingetragen">
              <Button onClick={() => setEntry('new')}>Gewicht eintragen</Button>
            </EmptyState>
          </DashCard>
        ) : (
          <>
            <FiguresTile from={from} to={to} end={end} />
            <ForecastTile
              curve={curve}
              range={range}
              photoDays={photoDays}
              phases={spans}
              from={from}
              to={to}
              ahead={ahead}
              onAhead={setAhead}
              day={day}
              onDay={setPicked}
            />
            <DayTile
              photos={photos}
              from={from}
              to={to}
              day={day}
              onDay={setPicked}
              onPhoto={(p) => setShown(p.id)}
            />
            <WeeksTile from={from} to={to} />
            <WeighInsTile from={from} to={to} onOpen={setEntry} />
          </>
        )}
      </DashGrid>
      <PhotoWindow
        data={{ weights: [...desk.weightEntries], trend: [...desk.trend] }}
        photos={photos}
        shown={shown}
        onShow={setShown}
      />
      <WeightDialog entry={entry} onClose={() => setEntry(null)} />
    </>
  );
}
