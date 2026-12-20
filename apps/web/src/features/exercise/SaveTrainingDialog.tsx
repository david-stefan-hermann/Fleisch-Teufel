import { useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ChoiceList } from '@/components/ChoiceList';
import { NameField } from '@/components/NameDialog';
import { useSubmitting } from '@/hooks/useSubmitting';

export type SaveTrainingMode = 'update' | 'new';

export interface SaveTrainingDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The saved training this comes from: offers "„…“ aktualisieren" (preselected) next to a new one. */
  existing?: { name: string } | null;
  /** Prefilled name for a new training. */
  defaultName: string;
  /** Called with the trimmed name (for an update: the existing one); the dialog closes once it resolves. */
  onConfirm: (name: string, mode: SaveTrainingMode) => Promise<void> | void;
}

/**
 * "Als Training speichern" of "Training eintragen": updates the saved training it comes from
 * (preselected) or saves the activities as a new one with a name (pattern of `SaveMealDialog`).
 */
export function SaveTrainingDialog({ open, onOpenChange, ...props }: SaveTrainingDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <SaveTrainingForm key={String(open)} {...props} onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function SaveTrainingForm({
  existing,
  defaultName,
  onConfirm,
  onClose,
}: Omit<SaveTrainingDialogProps, 'open' | 'onOpenChange'> & { onClose: () => void }) {
  const [mode, setMode] = useState<SaveTrainingMode>(existing ? 'update' : 'new');
  const [name, setName] = useState(defaultName);
  const { busy, run } = useSubmitting();
  const valid = mode === 'update' || name.trim().length > 0;
  const confirm = () => {
    if (!valid) return;
    void run(async () => {
      await onConfirm(mode === 'update' && existing ? existing.name : name.trim(), mode);
      onClose();
    });
  };
  return (
    <>
      <DialogHeader>
        <DialogTitle>Als Training speichern</DialogTitle>
        {mode === 'update' && existing && (
          <DialogDescription>
            Die Aktivitäten, wie sie hier stehen, ersetzen die von „{existing.name}“. Bereits eingetragene
            Trainings bleiben, wie sie sind.
          </DialogDescription>
        )}
      </DialogHeader>
      <DialogBody>
        {existing && (
          <ChoiceList
            label="Speichern als"
            value={mode}
            onChange={setMode}
            options={[
              { value: 'update', title: `„${existing.name}“ aktualisieren` },
              { value: 'new', title: 'Als neues Training speichern' },
            ]}
            className="-mx-4"
          />
        )}
        {mode === 'new' && (
          <NameField
            value={name}
            onChange={setName}
            onEnter={confirm}
            maxLength={80}
            placeholder="z. B. Gym-Besuch…"
          />
        )}
      </DialogBody>
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          Abbrechen
        </Button>
        <Button disabled={!valid} busy={busy} onClick={confirm}>
          Training speichern
        </Button>
      </DialogFooter>
    </>
  );
}
