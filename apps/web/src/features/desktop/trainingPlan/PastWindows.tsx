/** The windows of an earlier day: duration with the course of its clock, and "runs already" before going on with it. */
import { shownSets, type TrainingChange, type TrainingSession } from '@ft/shared';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import * as tp from '@/db/trainingPlan';
import { fmtDayDot } from '@/lib/format';
import { ClockLog } from './ClockLog';
import { Minutes } from './DurationCell';

export function LogDialog({
  name,
  session,
  rows,
  first,
  onMinutes,
  onChange,
  onClose,
}: {
  /** The name of the unit. */
  name: string;
  session: TrainingSession;
  rows: tp.OpenSession['rows'];
  first: TrainingChange | undefined;
  onMinutes: (minutes: number | null) => void;
  onChange: Parameters<typeof ClockLog>[0]['onChange'];
  onClose: () => void;
}) {
  const ticks = rows.flatMap((r) => Object.values(shownSets(r).sets).map((c) => c.at ?? 0));
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-xs" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{`${name}, ${fmtDayDot(session.date)}`}</DialogTitle>
        </DialogHeader>
        <DialogBody className="gap-3">
          <div className="flex items-center justify-between gap-3 text-sm">
            <span className="font-semibold">Dauer</span>
            <span className="w-24">
              <Minutes session={session} first={first} onMinutes={onMinutes} />
            </span>
          </div>
          {!!session.log?.length && (
            <ClockLog
              log={session.log}
              lastSet={Math.max(0, ...ticks) || null}
              date={session.date}
              baseMs={session.baseMs}
              onChange={onChange}
            />
          )}
        </DialogBody>
        <DialogFooter>
          <Button onClick={onClose}>Fertig</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function BusyDialog({
  code,
  onFinish,
  onClose,
}: {
  code: string;
  /** Finishes the open session of the unit, then goes on with the chosen one. */
  onFinish: () => void;
  onClose: () => void;
}) {
  return (
    <ConfirmDialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={`${code} läuft schon`}
      confirmLabel="Offenes Training beenden"
      onConfirm={onFinish}
    />
  );
}
