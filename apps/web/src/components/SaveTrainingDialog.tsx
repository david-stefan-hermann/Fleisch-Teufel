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
import { NameField, useOpenCount } from '@/components/NameDialog';
import { useSubmitting } from '@/hooks/useSubmitting';
import { fmt0 } from '@/lib/format';

export type SaveTrainingMode = 'update' | 'new';

export interface SaveTrainingDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Number of activities that go into the training (the line of `SaveMealDialog` for its ingredients). */
  count: number;
  /** The saved training this comes from: offers "„…“ aktualisieren" (preselected) next to a new one. */
  existing?: { name: string } | null;
  /** Prefilled name for a new training. */
  defaultName: string;
  /** Called with the trimmed name (for an update: the existing one); the dialog closes once it resolves. */
  onConfirm: (name: string, mode: SaveTrainingMode) => Promise<void> | void;
}

/**
 * "Als Training speichern" of "Training eintragen", of a logged package and of the diary's training card:
 * updates the saved training it comes from (preselected) or saves the activities as a new one with a
 * name. The twin of `SaveMealDialog`: the same line with the number of parts, the same name field.
 */
export function SaveTrainingDialog({ open, onOpenChange, ...props }: SaveTrainingDialogProps) {
  const opening = useOpenCount(open);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        {/* A new form per opening starts again from the default name; closing keeps it while it fades. */}
        <SaveTrainingForm key={opening} {...props} onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function SaveTrainingForm({
  count,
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
  const description = [
    count === 1
      ? '1 Aktivität wird als wiederverwendbares Training gespeichert.'
      : `Alle ${fmt0(count)} Aktivitäten werden als wiederverwendbares Training gespeichert.`,
    mode === 'update' &&
      existing &&
      `Die Aktivitäten, wie sie hier stehen, ersetzen die von „${existing.name}“. Bereits eingetragene Trainings bleiben, wie sie sind.`,
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <>
      <DialogHeader>
        <DialogTitle>Als Training speichern</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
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
