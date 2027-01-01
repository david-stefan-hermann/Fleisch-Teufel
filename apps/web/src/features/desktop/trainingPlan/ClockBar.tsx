/** The clock of the unit: start, pause, finish and its course. */
import { runTime, shownSets, timerState, type PlanUnit, type TrainingPlan } from '@ft/shared';
import { useState } from 'react';
import { useDb } from '@/app/session';
import { DropButton } from '@/components/desktop/DropButton';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/desktop/Popover';
import { IconPause, IconPlay } from '@/components/icons';
import { Button } from '@/components/ui/button';
import * as tp from '@/db/trainingPlan';
import type { PlanSessions } from '@/hooks/trainingPlan';
import { useSubmitting } from '@/hooks/useSubmitting';
import { notifyChanged } from '@/lib/notifyChanged';
import { cn } from '@/lib/utils';
import { ClockLog } from './ClockLog';
import { clockText } from './clockText';
import { FinishDialog } from './FinishDialog';
import { useNow } from './useNow';
import type { InTurn } from './useSetWrites';

export function ClockBar({
  plan,
  unit,
  sessions,
  today,
  inTurn,
  onFinished,
}: {
  plan: TrainingPlan;
  unit: PlanUnit;
  sessions: PlanSessions;
  today: string;
  inTurn: InTurn;
  /** Before a session is finished: the tab stays on its unit. */
  onFinished: () => void;
}) {
  const db = useDb();
  const ref: tp.TodayOf = { planId: plan.id, unitId: unit.id, today };
  const open = tp.openSessionOf(sessions.open, unit.id);
  // Finished today and nothing new begun: the way back stands at the clock.
  const last = sessions.past.findLast((p) => p.session.unitId === unit.id);
  const ended = !open && last?.session.date === today ? last : undefined;
  const shown = open ?? ended;
  const log = shown?.session.log ?? [];
  const state = timerState(log);
  const at = useNow(!ended && state === 'running');
  const [button, setButton] = useState<HTMLButtonElement | null>(null);
  const [asking, setAsking] = useState(0);
  const ticks = (shown?.rows ?? []).flatMap((r) => Object.values(shownSets(r).sets).map((c) => c.at ?? 0));
  const lastSet = Math.max(0, ...ticks) || null;

  const write = (takeAll: boolean) => {
    setAsking(0);
    onFinished();
    return inTurn(async () => {
      const id = tp.openSessionOf(await tp.readOpen(db, plan.id), unit.id)?.session.id;
      const change = await tp.finishSession(db, ref, { takeAll, today });
      if (!id || !change.length) return;
      const minutes = (await db.trainingSessions.get(id))?.minutes;
      const name = `„${unit.code}“`;
      notifyChanged(db, name, change, {
        message: `${name} eingetragen${minutes ? `, ${minutes} min` : ''}`,
      });
    });
  };
  // One guard for all three buttons: a second click finishes nothing.
  const { busy, run } = useSubmitting();
  const finish = (takeAll: boolean) => void run(() => write(takeAll));
  /** After what is still being written, such as the cell that was left for this click. */
  const askFinish = () =>
    void run(async () => {
      const found = await inTurn(() => tp.previewFinish(db, ref, { takeAll: false, today }));
      if (found?.open) setAsking(found.open);
      else if (found) await write(false);
    });

  return (
    <div data-timer="" className="flex shrink-0 items-center gap-2">
      {ended ? (
        <>
          <span data-timer-ended="" className="tabular text-sm font-semibold text-muted-foreground">
            Beendet{ended.session.minutes === null ? '' : `, ${ended.session.minutes} min`}
          </span>
          <Button
            onClick={() =>
              void inTurn(async () => {
                const change = await tp.reopenSession(db, ended.session.id, { today });
                const name = `„${unit.code}“`;
                if (change.length) notifyChanged(db, name, change, { message: `${name} läuft weiter` });
              })
            }
          >
            Weiter trainieren
          </Button>
        </>
      ) : (
        <>
          <span
            data-timer-time=""
            className={cn(
              'tabular w-32 shrink-0 text-right text-stat-md font-semibold whitespace-nowrap',
              state !== 'running' && 'text-muted-foreground',
            )}
          >
            {clockText(shown ? runTime(shown.session, at) : 0)}
          </span>
          <Button className="w-28" onClick={() => void inTurn(() => tp.tapClock(db, ref))}>
            {state === 'running' ? <IconPause aria-hidden /> : <IconPlay aria-hidden />}
            {state === 'running'
              ? 'Pausieren'
              : state === 'paused' || open?.session.baseMs
                ? 'Weiter'
                : 'Starten'}
          </Button>
          <Button variant="outline" disabled={!open || busy} onClick={askFinish}>
            Beenden
          </Button>
        </>
      )}
      <Popover>
        <PopoverTrigger asChild>
          <DropButton variant="outline" ref={setButton}>
            Verlauf
          </DropButton>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-72" opener={() => button}>
          <ClockLog
            name={unit.name || unit.code}
            log={log}
            lastSet={lastSet}
            date={shown?.session.date ?? today}
            baseMs={shown?.session.baseMs ?? null}
            onChange={async (edit, said) =>
              !!(await inTurn(async () => {
                const change = await tp.editLog(db, ended ? ended.session.id : ref, edit);
                if (change.length) notifyChanged(db, 'Verlauf', change, { message: said });
                return change.length > 0;
              }))
            }
          />
        </PopoverContent>
      </Popover>
      <FinishDialog open={asking} busy={busy} onClose={() => setAsking(0)} onFinish={finish} />
    </div>
  );
}
