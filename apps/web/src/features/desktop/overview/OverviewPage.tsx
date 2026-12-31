import type { ISODate } from '@ft/shared';
import { useState, type ReactNode } from 'react';
import { DashGrid } from '@/components/desktop/DashGrid';
import { DesktopPage } from '@/components/desktop/DesktopPage';
import { useStored } from '@/lib/deskStore';
import { AVG_DAY } from '@/components/desktop/words';
import { IconCustomize } from '@/components/icons';
import { EmptyState } from '@/components/Page';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { DeskGate, useDesk } from '../data/deskData';
import { DayPanel } from '../shared/DayPanel';
import { AverageTile } from './AverageTile';
import { isBlank } from './blank';
import { CourseTile } from './CourseTile';
import { DayMap } from './DayMap';
import { NextDaysTile } from './NextDaysTile';
import { OffTargetTile } from './OffTargetTile';
import { StartTile } from './StartTile';
import { StepsTile } from './StepsTile';
import { TrainingTile } from './TrainingTile';
import { WeightTile } from './WeightTile';

const CARDS = [
  ['map', 'Wie läuft es?'],
  ['stats', 'Kennzahlen'],
  ['today', AVG_DAY],
  ['course', 'Verlauf'],
  ['nutrients', 'Neben dem Ziel'],
  ['plan', 'Nächste Tage'],
] as const;
type CardKey = (typeof CARDS)[number][0];

/**
 * The start page of the desktop: "how is it going?". The calendar of all days carries it with the period outlined; below
 * it the figures, the mean day of the period beside its course, what deviates in the food and what is planned.
 */
export function OverviewPage() {
  const [hidden, setHidden] = useStored<CardKey[]>('overview.hidden', []);
  const [picked, setPicked] = useState<ISODate | null>(null);
  const on = (k: CardKey) => !hidden.includes(k);
  return (
    <DesktopPage
      title="Übersicht"
      period
      panel={picked && <DayPanel date={picked} onClose={() => setPicked(null)} />}
      actions={
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" className="px-2.5">
              <IconCustomize aria-hidden />
              <span className="max-[1360px]:sr-only">Karten</span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-56">
            {CARDS.map(([k, label]) => (
              <DropdownMenuCheckboxItem
                key={k}
                checked={on(k)}
                // The tick says enough: with a fill per row "all on" would be a stack of boxes.
                className="data-[state=checked]:not-focus:bg-transparent"
                onSelect={(e) => e.preventDefault()}
                onCheckedChange={(v) => setHidden(v ? hidden.filter((h) => h !== k) : [...hidden, k])}
              >
                {label}
              </DropdownMenuCheckboxItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      }
    >
      <DeskGate>
        <Content on={on} picked={picked} onPick={setPicked} />
      </DeskGate>
    </DesktopPage>
  );
}

/** The row of figures. */
const Stats = ({ children }: { children: ReactNode }) => (
  <div className="col-span-12 grid grid-cols-2 gap-[var(--page-gap)] @min-[60rem]:grid-cols-4">
    {children}
  </div>
);

function Content({
  on,
  picked,
  onPick,
}: {
  on: (k: CardKey) => boolean;
  picked: ISODate | null;
  onPick: (d: ISODate) => void;
}) {
  const desk = useDesk();
  if (isBlank(desk))
    return (
      <DashGrid>
        <StartTile />
        {on('stats') && desk.weights.length > 0 && (
          <Stats>
            <WeightTile />
          </Stats>
        )}
      </DashGrid>
    );
  const alone = on('today') !== on('course');
  return (
    <>
      <DashGrid>
        {on('map') && <DayMap />}
        {on('stats') && (
          <Stats>
            <WeightTile />
            <TrainingTile />
            <StepsTile />
          </Stats>
        )}
        {on('today') && <AverageTile span={alone ? 12 : 4} />}
        {on('course') && <CourseTile span={alone ? 12 : 8} picked={picked} onPick={onPick} />}
        {on('nutrients') && <OffTargetTile />}
        {on('plan') && <NextDaysTile />}
      </DashGrid>
      {CARDS.every(([k]) => !on(k)) && <EmptyState title="Alle Karten sind ausgeblendet" />}
    </>
  );
}
