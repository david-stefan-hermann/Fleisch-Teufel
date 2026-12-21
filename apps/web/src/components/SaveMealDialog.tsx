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

export type SaveMealMode = 'new' | 'update';

export interface SaveMealDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Number of ingredients that go into the meal. */
  count: number;
  /** Prefilled name for a new meal. */
  defaultName: string;
  /** The saved meal this comes from: offers "„…“ aktualisieren" (preselected) next to a new meal. */
  existing?: { name: string } | null;
  /** The editor has changes that saving takes over too (group editor). */
  dirty?: boolean;
  /** Called with the trimmed name (for an update: the existing one); the dialog closes once it resolves. */
  onConfirm: (name: string, mode: SaveMealMode) => Promise<void> | void;
}

/**
 * "Als Meal speichern" of a diary meal, a copied meal, a diary group and the AI review: updates the saved meal
 * it comes from (preselected) or saves the ingredients as a new one with a name. The twin of
 * `SaveTrainingDialog` (plan 2026-12-koepfe-ein-menue, H2): the same order, the same preselection.
 */
export function SaveMealDialog({ open, onOpenChange, ...props }: SaveMealDialogProps) {
  const opening = useOpenCount(open);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        {/* A new form per opening starts again from the default name; closing keeps it while it fades. */}
        <SaveMealForm key={opening} {...props} onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function SaveMealForm({
  count,
  defaultName,
  existing,
  dirty,
  onConfirm,
  onClose,
}: Omit<SaveMealDialogProps, 'open' | 'onOpenChange'> & { onClose: () => void }) {
  const [mode, setMode] = useState<SaveMealMode>(existing ? 'update' : 'new');
  const [name, setName] = useState(defaultName);
  const { busy, run } = useSubmitting();
  const valid = mode === 'update' || name.trim().length > 0;
  // A failure stays open with the typed name (useSubmitting toasts it), so nothing is lost.
  const confirm = () => {
    if (!valid) return;
    void run(async () => {
      await onConfirm(mode === 'update' && existing ? existing.name : name.trim(), mode);
      onClose();
    });
  };
  const description = [
    count === 1
      ? '1 Zutat wird als wiederverwendbares Meal gespeichert.'
      : `Alle ${fmt0(count)} Zutaten werden einzeln als wiederverwendbares Meal gespeichert.`,
    dirty && 'Übernimmt auch deine Änderungen an diesem Eintrag.',
    mode === 'update' && 'Bereits eingetragene Tage bleiben, wie sie sind.',
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <>
      <DialogHeader>
        <DialogTitle>Als Meal speichern</DialogTitle>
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
              { value: 'new', title: 'Als neues Meal speichern' },
            ]}
            className="-mx-4"
          />
        )}
        {mode === 'new' && (
          <NameField
            value={name}
            onChange={setName}
            onEnter={confirm}
            placeholder="z. B. Mein Mittagessen…"
          />
        )}
      </DialogBody>
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          Abbrechen
        </Button>
        <Button disabled={!valid} busy={busy} onClick={confirm}>
          Meal speichern
        </Button>
      </DialogFooter>
    </>
  );
}
