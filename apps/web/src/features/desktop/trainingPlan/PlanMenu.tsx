/** The plan shown, in the head of the page: choose, new, rename, duplicate, delete. */
import type { TrainingPlan } from '@ft/shared';
import { useRef, useState } from 'react';
import { useDb } from '@/app/session';
import { InlineName } from '@/components/desktop/InlineName';
import { IconAdd, IconCheck, IconCopy, IconDelete, IconEdit, IconRestore } from '@/components/icons';
import { DropButton } from '@/components/desktop/DropButton';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import * as tp from '@/db/trainingPlan';
import { useRemovedUnits } from '@/hooks/trainingPlan';
import { notifyChanged } from '@/lib/notifyChanged';
import { cn } from '@/lib/utils';
import { RemovedUnitsDialog } from './RemovedUnitsDialog';
import type { InTurn } from './useSetWrites';

/** A first plan, and every further one: empty, the view "Plan" asks for its first unit. */
export const NEW_PLAN: tp.NewPlan = { name: 'Neuer Plan' };

export function PlanMenu({
  plans,
  plan,
  inTurn,
  renaming,
  onRenaming,
  onActive,
  onNew,
}: {
  plans: readonly TrainingPlan[];
  plan: TrainingPlan;
  inTurn: InTurn;
  renaming: boolean;
  onRenaming: (renaming: boolean) => void;
  onActive: (planId: string) => void;
  onNew: () => void;
}) {
  const db = useDb();
  const [open, setOpen] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const removed = useRemovedUnits(plan.id);
  // "Umbenennen" hands the focus to the field: the menu must not take it back.
  const toField = useRef(false);
  const name = `„${plan.name}“`;
  if (renaming)
    return (
      <InlineName
        name={plan.name}
        label="Name des Plans"
        maxLength={80}
        onSave={(next) =>
          void inTurn(async () => {
            const change = await tp.renamePlan(db, plan.id, next);
            if (change.length) notifyChanged(db, name, change, { message: 'Plan umbenannt' });
          })
        }
        onClose={() => onRenaming(false)}
      />
    );
  return (
    <>
      {restoring && !!removed?.length && (
        <RemovedUnitsDialog plan={plan} units={removed} inTurn={inTurn} onClose={() => setRestoring(false)} />
      )}
      <DropdownMenu open={open} onOpenChange={setOpen}>
        <DropdownMenuTrigger asChild>
          <DropButton aria-label={`Plan ${plan.name}`}>{plan.name}</DropButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="start"
          onCloseAutoFocus={(e) => {
            if (toField.current) e.preventDefault();
            toField.current = false;
          }}
        >
          {plans.map((p) => (
            <DropdownMenuItem key={p.id} onSelect={() => onActive(p.id)}>
              <IconCheck className={cn(p.id !== plan.id && 'invisible')} aria-hidden />
              {p.name}
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={onNew}>
            <IconAdd aria-hidden />
            Neuer Plan
          </DropdownMenuItem>
          <DropdownMenuItem
            onSelect={() => {
              toField.current = true;
              onRenaming(true);
            }}
          >
            <IconEdit aria-hidden />
            Umbenennen
          </DropdownMenuItem>
          <DropdownMenuItem
            onSelect={() =>
              void inTurn(async () => {
                const { change, planId } = await tp.duplicatePlan(
                  db,
                  plan.id,
                  `${plan.name} Kopie`.slice(0, 80),
                );
                onActive(planId);
                if (change.length) notifyChanged(db, name, change, { message: 'Plan dupliziert' });
              })
            }
          >
            <IconCopy aria-hidden />
            Duplizieren
          </DropdownMenuItem>
          {!!removed?.length && (
            <DropdownMenuItem onSelect={() => setRestoring(true)}>
              <IconRestore aria-hidden />
              Entfernte Einheit zurückholen
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            onSelect={() =>
              void inTurn(async () => {
                const change = await tp.deletePlan(db, plan.id);
                if (change.length) notifyChanged(db, name, change, { message: `${name} gelöscht` });
              })
            }
          >
            <IconDelete aria-hidden />
            Plan löschen
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}
