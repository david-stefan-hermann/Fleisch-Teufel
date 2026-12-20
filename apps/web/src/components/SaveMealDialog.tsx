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
  /** The saved meal this comes from: offers "„…“ aktualisieren" next to a new meal. */
  existing?: { name: string } | null;
  /** The editor has changes that saving takes over too (group editor). */
  dirty?: boolean;
  /** Called with the trimmed name; the dialog closes once it resolves. */
  onConfirm: (name: string, mode: SaveMealMode) => Promise<void> | void;
}

/**
 * "Als Meal speichern" of a diary meal, a copied meal and a diary group: asks for the name; for a group
 * logged from a saved meal also whether it becomes a new meal (default) or updates that one.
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
  const [mode, setMode] = useState<SaveMealMode>('new');
  const [name, setName] = useState(defaultName);
  const { busy, run } = useSubmitting();
  const valid = name.trim().length > 0;
  // A failure stays open with the typed name (useSubmitting toasts it), so nothing is lost.
  const confirm = () => {
    if (!valid) return;
    void run(async () => {
      await onConfirm(name.trim(), mode);
      onClose();
    });
  };
  function pick(next: SaveMealMode) {
    setMode(next);
    // Updating keeps the meal's name unless the person types another one.
    if (existing) setName(next === 'update' ? existing.name : defaultName);
  }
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
            onChange={pick}
            options={[
              { value: 'new', title: 'Als neues Meal speichern' },
              { value: 'update', title: `„${existing.name}“ aktualisieren` },
            ]}
            className="-mx-4"
          />
        )}
        <NameField
          value={name}
          onChange={setName}
          onEnter={confirm}
          autoFocus={!existing}
          placeholder="z. B. Mein Mittagessen…"
        />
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
