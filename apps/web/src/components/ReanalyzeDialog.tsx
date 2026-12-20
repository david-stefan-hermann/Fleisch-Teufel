import type { ReactNode } from 'react';
import { HintField } from '@/components/HintField';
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

/**
 * "Neu analysieren?" before one more Claude call with the photos of an analysis (plan K9): the AI review
 * when its ingredients were changed, the diary group editor. `description` says what follows (the
 * ingredients are replaced, nothing is written yet). With `hint` the dialog carries the analysis hint
 * (the group editor has no hint field of its own); the review keeps its hint on the page.
 */
export function ReanalyzeDialog({
  open,
  onOpenChange,
  description,
  hint,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  description: ReactNode;
  hint?: { value: string; onChange: (value: string) => void };
  onConfirm: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Neu analysieren?</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {hint && (
          <DialogBody>
            <HintField
              label="Hinweis für die Analyse (optional)"
              value={hint.value}
              placeholder="z. B. „mit Butter gebraten“, „halbe Portion“, „250 g Hähnchen“…"
              onChange={hint.onChange}
            />
          </DialogBody>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Abbrechen
          </Button>
          <Button onClick={onConfirm}>Neu analysieren</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
