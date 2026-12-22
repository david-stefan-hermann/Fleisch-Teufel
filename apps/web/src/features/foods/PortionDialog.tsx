import type { Portion } from '@ft/shared';
import { useState } from 'react';
import { TextField } from '@/components/Field';
import { IconDelete } from '@/components/icons';
import { NumberField } from '@/components/NumberField';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useSubmitting } from '@/hooks/useSubmitting';

interface Props {
  unit: 'g' | 'ml';
  /** The portion to change; without it a new one. */
  portion?: Portion | null;
  /** The word of the action ("Portion speichern", in an editor's draft "Übernehmen"). */
  confirm: string;
  onSave: (portion: Portion) => Promise<void> | void;
  /** Deletes the portion at once (with the caller's undo): the red trash in the head. */
  onDelete?: () => Promise<void>;
}

/**
 * "Eigene Portion": name and weight of a portion, new on the food page, or one of the list in the own food
 * editor to change. A failed save stays open with an error toast.
 */
export function PortionDialog({
  open,
  onOpenChange,
  ...form
}: Props & { open: boolean; onOpenChange: (o: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent aria-describedby={undefined}>
        {/* Mounted per opening: it starts from the portion it was opened for. */}
        <PortionForm {...form} onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function PortionForm({ unit, portion, confirm, onSave, onDelete, onClose }: Props & { onClose: () => void }) {
  const [label, setLabel] = useState(portion?.label ?? '');
  const [grams, setGrams] = useState<number | null>(portion?.grams ?? null);
  const valid = label.trim().length > 0 && grams !== null && grams > 0;
  const { busy, run, active } = useSubmitting();
  return (
    <>
      <DialogHeader
        action={
          onDelete && (
            <Button
              variant="ghost-destructive"
              size="icon"
              aria-label={`„${portion?.label}“ löschen`}
              disabled={busy}
              busy={active === 'delete'}
              onClick={() =>
                void run(async () => {
                  await onDelete();
                  onClose();
                }, 'delete')
              }
            >
              <IconDelete aria-hidden />
            </Button>
          )
        }
      >
        <DialogTitle>Eigene Portion</DialogTitle>
      </DialogHeader>
      <DialogBody>
        <TextField
          label="Bezeichnung"
          value={label}
          onChange={setLabel}
          maxLength={80}
          placeholder="z. B. Scheibe…"
        />
        <NumberField label="Menge" value={grams} onValueChange={setGrams} unit={unit} />
      </DialogBody>
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          Abbrechen
        </Button>
        <Button
          disabled={!valid || busy}
          busy={active === 'save'}
          onClick={() =>
            void run(async () => {
              await onSave({ label: label.trim(), grams: grams! });
              onClose();
            }, 'save')
          }
        >
          {confirm}
        </Button>
      </DialogFooter>
    </>
  );
}
