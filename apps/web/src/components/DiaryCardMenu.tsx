import { useState, type ReactNode } from 'react';
import { IconCopy, IconDelete, IconHistory, IconMore, IconSaveForReuse } from '@/components/icons';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useSubmitting } from '@/hooks/useSubmitting';
import { cn } from '@/lib/utils';

/** The save action of a diary card's menu: its word and the dialog it opens. */
export interface DiaryCardSave {
  /** "Als Meal speichern" / "Als Training speichern". */
  label: string;
  /** No part can be saved (more activities than a saved training holds). */
  disabled?: boolean;
  /** The save dialog (`SaveMealDialog`, `SaveTrainingDialog`), controlled by the menu. */
  dialog: (state: { open: boolean; onOpenChange: (open: boolean) => void }) => ReactNode;
}

/**
 * The ⋯ menu of a diary card (a diary meal in its card and on its page, the training card; plan
 * 2026-12-tagebuch-koepfe, point 2): one order, one set of icons, one behaviour. [Kopieren] [save for
 * reuse] [Wie gestern eintragen, only when given] separator [the red delete word]. Nothing asks first:
 * copy says `notifyCopied`, save opens its dialog, yesterday and delete act at once with an undo toast
 * (the callers' functions do the writing and the toasts). One `useSubmitting` guards the actions.
 */
export function DiaryCardMenu({
  label,
  onCopy,
  save,
  yesterday,
  deleteLabel,
  onDelete,
  empty = false,
  iconClassName = 'size-5',
}: {
  /** The trigger's name: „Aktionen für <Mahlzeit>“, "Aktionen für Training". */
  label: string;
  onCopy: () => unknown;
  save: DiaryCardSave;
  /** "Wie gestern eintragen": only when the day before has something that fits. */
  yesterday?: (() => unknown) | null;
  /** "Mahlzeit löschen", "Alle Trainings löschen". */
  deleteLabel: string;
  onDelete: () => unknown;
  /** The card's own records are gone (an emptied meal page): copy, save and delete are disabled. */
  empty?: boolean;
  /** Icon size: 20 px in a card head; page heads pass '' and get their 24 px. */
  iconClassName?: string;
}) {
  const { busy, run } = useSubmitting();
  const [saveOpen, setSaveOpen] = useState(false);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" aria-label={label}>
            <IconMore className={cn(iconClassName, 'text-muted-foreground')} aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem
            disabled={empty || busy}
            onSelect={() => void run(async () => void (await onCopy()))}
          >
            <IconCopy aria-hidden /> Kopieren
          </DropdownMenuItem>
          <DropdownMenuItem disabled={empty || !!save.disabled} onSelect={() => setSaveOpen(true)}>
            <IconSaveForReuse aria-hidden /> {save.label}
          </DropdownMenuItem>
          {yesterday && (
            <DropdownMenuItem disabled={busy} onSelect={() => void run(async () => void (await yesterday()))}>
              <IconHistory aria-hidden /> Wie gestern eintragen
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            disabled={empty || busy}
            onSelect={() => void run(async () => void (await onDelete()))}
          >
            <IconDelete aria-hidden /> {deleteLabel}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {save.dialog({ open: saveOpen, onOpenChange: setSaveOpen })}
    </>
  );
}
