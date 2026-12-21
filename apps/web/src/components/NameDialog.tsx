import { useId, useState, type ReactNode } from 'react';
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
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useSubmitting } from '@/hooks/useSubmitting';
import { isComposingKey } from '@/lib/keys';

export interface NameDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: ReactNode;
  /** Confirm button, e.g. "Meal speichern". */
  confirmLabel: string;
  /** Prefilled name, used again each time the dialog opens. */
  defaultName: string;
  maxLength?: number;
  placeholder?: string;
  /** Called with the trimmed name; the dialog closes once it resolves. */
  onConfirm: (name: string) => Promise<void> | void;
}

/**
 * The name field of a dialog that keeps something for reuse (plan K10): label "Name", 16 px input,
 * Enter confirms (`onEnter`), no autocomplete. Inside `NameDialog`; another dialog that asks a name with
 * more fields takes it too.
 */
export function NameField({
  value,
  onChange,
  onEnter,
  maxLength = 120,
  placeholder,
  autoFocus = true,
  label = 'Name',
}: {
  value: string;
  onChange: (value: string) => void;
  onEnter: () => void;
  maxLength?: number;
  placeholder?: string;
  autoFocus?: boolean;
  label?: string;
}) {
  const id = useId();
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        value={value}
        maxLength={maxLength}
        autoFocus={autoFocus}
        autoComplete="off"
        enterKeyHint="done"
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            // Enter that only confirms a word of the input method (Japanese, Chinese, Korean) is not a submit.
            if (isComposingKey(e)) return;
            onEnter();
          }
        }}
      />
    </div>
  );
}

/**
 * Counts the openings of a dialog, as the key of its form: a new form each time it opens, the same one
 * while it closes (a key that changed on closing reset the typed name during the fade-out).
 */
export function useOpenCount(open: boolean): number {
  const [seen, setSeen] = useState({ open, count: 0 });
  if (seen.open !== open) setSeen({ open, count: open ? seen.count + 1 : seen.count });
  return seen.count;
}

/**
 * Asks for a name: renaming (`NameTitle`, "Umbenennen"), and before something is saved for reuse ("Meal
 * speichern", "Training speichern": `saveItems`, `useNameAsk`). Enter confirms; an empty name cannot be
 * confirmed.
 */
export function NameDialog({ open, onOpenChange, ...props }: NameDialogProps) {
  const opening = useOpenCount(open);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        {/* A new form per opening starts again from the default name; closing keeps it while it fades. */}
        <NameForm key={opening} {...props} onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function NameForm({
  title,
  description,
  confirmLabel,
  defaultName,
  maxLength = 120,
  placeholder,
  onConfirm,
  onClose,
}: Omit<NameDialogProps, 'open' | 'onOpenChange'> & { onClose: () => void }) {
  const [name, setName] = useState(defaultName);
  const { busy, run } = useSubmitting();
  const valid = name.trim().length > 0;
  // A failure stays open with the typed name (useSubmitting toasts it), so nothing is lost.
  const confirm = () => {
    if (!valid) return;
    void run(async () => {
      await onConfirm(name.trim());
      onClose();
    });
  };
  return (
    <>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        {description && <DialogDescription>{description}</DialogDescription>}
      </DialogHeader>
      <DialogBody>
        <NameField
          value={name}
          onChange={setName}
          onEnter={confirm}
          maxLength={maxLength}
          placeholder={placeholder}
        />
      </DialogBody>
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          Abbrechen
        </Button>
        <Button disabled={!valid} busy={busy} onClick={confirm}>
          {confirmLabel}
        </Button>
      </DialogFooter>
    </>
  );
}
