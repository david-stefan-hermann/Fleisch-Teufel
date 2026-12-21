import { IconRefresh, IconSteps } from '@/components/icons';
import { notify } from '@/lib/notify';
import { useSession } from '@/app/session';
import { Spinner } from '@/components/Spinner';
import { Button } from '@/components/ui/button';
import type { UserDb } from '@/db/dexie';
import { runStepsShortcut, useStepsRunning } from '@/lib/steps';
import { cn } from '@/lib/utils';

/** Runs the shortcut (`runStepsShortcut`); when no import arrived in time, a toast says so. */
export async function fetchSteps(db: UserDb, sync: () => Promise<unknown>): Promise<void> {
  if ((await runStepsShortcut(db, sync)) === 'timeout') notify('Keine neuen Schritte empfangen');
}

/**
 * Starts the shortcut and shows that it waits until its import arrived and the app synced: ↻ spins (steps
 * page), the blue footprints of the training card header pulse.
 */
export function StepsRefreshButton({
  icon = 'refresh',
  className,
}: {
  icon?: 'refresh' | 'footprints';
  className?: string;
}) {
  const { db, sync } = useSession();
  const running = useStepsRunning();
  const footprints = icon === 'footprints';
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={running ? 'Schritte werden abgerufen' : 'Schritte abrufen'}
      disabled={running}
      className={cn(!footprints && 'text-muted-foreground', 'disabled:opacity-100', className)}
      draggable={false}
      // In the training card head the footprints stay visible beside its menu, like the bolus syringe
      // (owner, plan 2026-12-koepfe-ein-menue H1-b): a head sign, not one of the head's menu actions.
      data-head-indicator={footprints ? '' : undefined}
      onClick={(e) => {
        e.stopPropagation();
        void fetchSteps(db, () => sync.sync());
      }}
    >
      {footprints ? (
        <IconSteps
          className={cn('size-5 text-exercise', running && 'animate-pulse motion-reduce:animate-none')}
          aria-hidden
        />
      ) : running ? (
        <Spinner size={5} />
      ) : (
        <IconRefresh className="size-5" aria-hidden />
      )}
    </Button>
  );
}
