import type { ExerciseEntry } from '@ft/shared';
import { Link } from '@tanstack/react-router';
import { IconSteps } from '@/components/icons';
import type { ReactNode } from 'react';
import { RowIcon } from '@/components/RowIcon';
import { RowTitle } from '@/components/RowTitle';
import { diaryRowClass } from '@/components/tappable';
import { fmt0, fmt1 } from '@/lib/format';
import { cn } from '@/lib/utils';

/** "6,1 km" from meters. */
export const fmtKm = (m: number) => `${fmt1(m / 1000)} km`;

/**
 * Content of the steps row (also in the shared day image): blue footprints like the trainings, "8.432 Schritte", the
 * distance, the kcal burned (whether they count shows in the calorie card, not here).
 */
export function StepsRowBody({
  entry,
  wrap,
}: {
  entry: ExerciseEntry;
  /** Puts the title into the row's stretched link in the diary (`RowTitle wrap`); plain in the day image. */
  wrap?: (title: ReactNode) => ReactNode;
}) {
  return (
    <>
      <RowIcon tone="exercise" icon={<IconSteps aria-hidden />} />
      <div className="min-w-0 flex-1">
        <RowTitle text={stepsTitle(entry)} still={!wrap} wrap={wrap} className="tabular font-medium" />
        <div className="tabular truncate text-xs text-muted-foreground">
          {entry.distanceM !== null ? fmtKm(entry.distanceM) : 'ohne Strecke'}
        </div>
      </div>
      <div className="tabular font-semibold text-exercise">+{fmt0(entry.kcal)}</div>
    </>
  );
}

export const stepsTitle = (entry: Pick<ExerciseEntry, 'steps'>) => `${fmt0(entry.steps ?? 0)} Schritte`;

/** The diary's steps row: a stretched link to the steps page (fetching sits in the card header). */
export function StepsRow({
  entry,
  onClick,
}: {
  entry: ExerciseEntry;
  /** Takes the tap over from the link (`preventDefault`): the desktop opens the page beside the diary. */
  onClick?: (e: { preventDefault: () => void }) => void;
}) {
  return (
    <div className={cn(diaryRowClass, 'relative w-full select-none')}>
      <StepsRowBody
        entry={entry}
        wrap={(title) => (
          <Link
            to="/steps/$date"
            params={{ date: entry.date }}
            onClick={onClick}
            draggable={false}
            className="block min-w-0 after:absolute after:inset-0 focus-visible:outline-none"
          >
            {title}
          </Link>
        )}
      />
    </div>
  );
}
