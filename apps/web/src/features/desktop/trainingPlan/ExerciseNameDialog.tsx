import { NameDialog } from '@/components/NameDialog';

/** Asks for the exercise to do instead of one, or to add for today. */
export function ExerciseNameDialog({
  title,
  confirmLabel,
  onPick,
  onClose,
}: {
  title: string;
  confirmLabel: string;
  onPick: (picked: { name: string; clip: string | null }) => Promise<void> | void;
  onClose: () => void;
}) {
  return (
    <NameDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={title}
      confirmLabel={confirmLabel}
      defaultName=""
      maxLength={80}
      onConfirm={(name) => onPick({ name, clip: null })}
    />
  );
}
