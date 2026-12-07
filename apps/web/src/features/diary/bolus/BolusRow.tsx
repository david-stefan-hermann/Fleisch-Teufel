import { bolusShort, type DayMeal, type DiaryMealBolus } from '@ft/shared';
import { Syringe } from 'lucide-react';
import { toast } from 'sonner';
import { useDb } from '@/app/session';
import { SwipeToDelete } from '@/components/SwipeToDelete';
import { rowClass } from '@/components/tappable';
import { Badge } from '@/components/ui/badge';
import { removeBolus, restoreBolus } from '@/db/bolus';
import { cn } from '@/lib/utils';
import { useDiaryDrag } from '../DiaryDnd';
import { BolusPanel, bolusPanelId } from './BolusPanel';
import type { BolusState } from './useBolusAdvice';

/**
 * Below a meal's entries: the bolus row once confirmed (a tap opens the panel), the panel while open.
 * Not a diary entry: never dragged or copied.
 */
export function BolusBlock({ meal, state }: { meal: DayMeal; state: BolusState }) {
  return (
    <>
      {state.frozen && <BolusRow meal={meal} bolus={state.frozen} state={state} />}
      {state.open && <BolusPanel meal={meal} state={state} />}
    </>
  );
}

/** "Bolus" with the frozen advice in short; "geändert" once the entries give other advice. Swipe left deletes. */
function BolusRow({ meal, bolus, state }: { meal: DayMeal; bolus: DiaryMealBolus; state: BolusState }) {
  const db = useDb();
  const { dragging } = useDiaryDrag();
  const remove = async () => {
    state.setOpen(false);
    const removed = await removeBolus(db, meal.id);
    toast('Bolus gelöscht', {
      action: { label: 'Rückgängig', onClick: () => void restoreBolus(db, meal, { bolus: removed }) },
    });
  };
  return (
    <div className="border-t border-border/70">
      <SwipeToDelete label="Bolus löschen" onDelete={() => void remove()} disabled={dragging}>
        <button
          type="button"
          aria-expanded={state.open}
          aria-controls={state.open ? bolusPanelId(meal.id) : undefined}
          onClick={() => state.setOpen(!state.open)}
          className={cn(rowClass, 'w-full text-left select-none aria-expanded:bg-accent')}
        >
          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-bolus/15 text-bolus">
            <Syringe className="size-4" aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex min-w-0 items-center gap-2">
              <span className="font-medium">Bolus</span>
              {state.changed && (
                <Badge variant="secondary" className="shrink-0 px-1.5 py-0 text-[11px] font-normal">
                  geändert
                </Badge>
              )}
            </span>
            <span className="tabular block truncate text-xs text-muted-foreground">{bolusShort(bolus)}</span>
          </span>
        </button>
      </SwipeToDelete>
    </div>
  );
}
