import type { ExerciseEntry } from '@ft/shared';
import { Link } from '@tanstack/react-router';
import { Footprints } from 'lucide-react';
import type { ReactNode } from 'react';
import { rowWithLinkClass } from '@/components/tappable';
import { Badge } from '@/components/ui/badge';
import { fmt0, fmt1 } from '@/lib/format';
import { cn } from '@/lib/utils';

/** "6,1 km" from meters. */
export const fmtKm = (m: number) => `${fmt1(m / 1000)} km`;

/**
 * Content of the steps row (also in the shared day image): blue footprints like the trainings, "8.432 Schritte", the
 * distance (and "nicht angerechnet" when steps do not count), the kcal.
 */
export function StepsRowBody({
  entry,
  credited,
  title,
}: {
  entry: ExerciseEntry;
  credited: boolean;
  /** The title, a stretched link in the diary; plain text in the day image. */
  title?: ReactNode;
}) {
  return (
    <>
      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-exercise/15 text-exercise-text">
        <Footprints className="size-4" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <div className="tabular truncate font-medium">{title ?? stepsTitle(entry)}</div>
        <div className="tabular flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-muted-foreground">
          <span>{entry.distanceM !== null ? fmtKm(entry.distanceM) : 'ohne Strecke'}</span>
          {!credited && (
            <Badge variant="secondary" className="px-1.5 py-0 text-[11px] font-normal">
              nicht angerechnet
            </Badge>
          )}
        </div>
      </div>
      <div className="tabular font-semibold text-exercise">+{fmt0(entry.kcal)}</div>
    </>
  );
}

export const stepsTitle = (entry: Pick<ExerciseEntry, 'steps'>) => `${fmt0(entry.steps ?? 0)} Schritte`;

/** The diary's steps row: a stretched link to the steps page (fetching sits in the card header). */
export function StepsRow({ entry, credited }: { entry: ExerciseEntry; credited: boolean }) {
  return (
    <div className={cn(rowWithLinkClass, 'relative w-full select-none')}>
      <StepsRowBody
        entry={entry}
        credited={credited}
        title={
          <Link
            to="/steps/$date"
            params={{ date: entry.date }}
            draggable={false}
            className="after:absolute after:inset-0 focus-visible:outline-none"
          >
            {stepsTitle(entry)}
          </Link>
        }
      />
    </div>
  );
}
