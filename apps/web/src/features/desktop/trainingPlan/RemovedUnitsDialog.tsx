/** Units taken out of the plan that still have finished trainings: back into the plan, under the same id. */
import type { TrainingPlan } from '@ft/shared';
import { useDb } from '@/app/session';
import { ItemList, ItemRow, RowAction } from '@/components/ItemRow';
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
import { today as appToday } from '@/lib/day';
import { fmtDayDotYear } from '@/lib/format';
import { notifyChanged } from '@/lib/notifyChanged';
import type { InTurn } from './useSetWrites';

export function RemovedUnitsDialog({
  plan,
  units,
  inTurn,
  onClose,
}: {
  plan: TrainingPlan;
  units: readonly tp.RemovedUnit[];
  inTurn: InTurn;
  onClose: () => void;
}) {
  const db = useDb();
  const restore = ({ unitId, name }: tp.RemovedUnit) => {
    onClose();
    void inTurn(async () => {
      const change = await tp.restoreUnit(db, plan.id, unitId);
      if (change.length) notifyChanged(db, `„${name}“`, change, { message: `„${name}“ zurückgeholt` });
    });
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-sm" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>Entfernte Einheit zurückholen</DialogTitle>
        </DialogHeader>
        <DialogBody>
          <ItemList>
            {units.map((u) => (
              <ItemRow
                key={u.unitId}
                title={u.name}
                subtitle={`Zuletzt ${fmtDayDotYear(u.lastDate, appToday())}`}
                trailing={<RowAction onClick={() => restore(u)}>Zurückholen</RowAction>}
              />
            ))}
          </ItemList>
        </DialogBody>
        <DialogFooter className="flex-wrap">
          <Button variant="outline" onClick={onClose}>
            Abbrechen
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
