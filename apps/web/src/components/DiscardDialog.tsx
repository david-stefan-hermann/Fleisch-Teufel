import { useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useSubmitting } from '@/hooks/useSubmitting';

/**
 * "Änderungen verwerfen?" when leaving an editor with unsaved changes (meal editor, training editor),
 * "Meal eintragen" or "Training eintragen", driven by a router blocker: keep editing, discard, or save (log) and leave.
 */
export function DiscardDialog({
  open,
  name,
  onKeepEditing,
  onDiscard,
  onSave,
  apply = false,
  logging = false,
  canSave = true,
}: {
  open: boolean;
  /** What was changed, e.g. the meal name. */
  name: string;
  onKeepEditing: () => void;
  onDiscard: () => Promise<void> | void;
  /** Saves; the dialog leaves the page afterwards (via the blocker). */
  onSave: () => Promise<void> | void;
  /** Editing a diary entry: the action is "Übernehmen" instead of "Speichern" (wording rule). */
  apply?: boolean;
  /** Logging a saved thing with changes for this entry only: the action is "Eintragen". */
  logging?: boolean;
  /** False while the form holds a value it refuses: saving is disabled, the error shows at its field. */
  canSave?: boolean;
}) {
  const { busy, run } = useSubmitting();
  // Which button runs, for its busy icon; a failure stays open and becomes a toast (useSubmitting).
  const [running, setRunning] = useState<'discard' | 'save' | null>(null);
  const start = (which: 'discard' | 'save', fn: () => Promise<void> | void) =>
    void run(async () => {
      setRunning(which);
      try {
        await fn();
      } finally {
        setRunning(null);
      }
    });
  return (
    <Dialog open={open} onOpenChange={(o) => !o && !busy && onKeepEditing()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Änderungen verwerfen?</DialogTitle>
          <DialogDescription>
            {logging
              ? `Du hast ${name} für diesen Eintrag geändert. Ohne Eintragen gehen die Änderungen verloren.`
              : apply
                ? `Du hast ${name} geändert. Wenn du die Änderungen nicht übernimmst, gehen sie verloren.`
                : `Du hast ${name} geändert. Ohne Speichern gehen die Änderungen verloren.`}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" disabled={busy} onClick={onKeepEditing}>
            Weiter bearbeiten
          </Button>
          <Button
            variant="destructive-outline"
            disabled={busy}
            busy={running === 'discard'}
            onClick={() => start('discard', onDiscard)}
          >
            Verwerfen
          </Button>
          <Button disabled={busy || !canSave} busy={running === 'save'} onClick={() => start('save', onSave)}>
            {logging ? 'Eintragen' : apply ? 'Übernehmen' : 'Speichern'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
