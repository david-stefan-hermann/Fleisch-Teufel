/**
 * The window of an exercise, the same for looking and for searching: in the middle, the exercise in 3D with muscles
 * and mistakes at the left, its history or the search at the right. Both columns are equally high and scroll by
 * themselves. Without the 3D files or WebGL the right column stands alone.
 */
import type { ReactNode } from 'react';
import { Exercise3D } from '@/components/desktop/Exercise3D';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useCatalog } from '@/lib/exerciseCatalog';
import { cn } from '@/lib/utils';

export function ExerciseWindow({
  title,
  clip,
  onClose,
  children,
}: {
  title: string;
  clip: string | null;
  onClose: () => void;
  /** The right column; it fills its height. */
  children: ReactNode;
}) {
  const catalog = useCatalog();
  // The window opens once its size is known: a window in the middle that shrinks afterwards stands beside it.
  if (catalog === undefined) return null;
  const with3d = catalog !== null;
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        place="center"
        className={with3d ? 'sm:max-w-5xl' : 'sm:max-w-xl'}
        aria-describedby={undefined}
      >
        <DialogHeader>
          <DialogTitle className="break-words">{title}</DialogTitle>
        </DialogHeader>
        <DialogBody className={cn('gap-4', with3d && 'lg:grid-cols-[28rem_minmax(0,1fr)]')}>
          {with3d && (
            <Exercise3D className="overflow-y-auto" clip={clip} entry={catalog.find((e) => e.id === clip)} />
          )}
          <div data-window-side="" className="relative h-154 min-w-0">
            <div className="absolute inset-0">{children}</div>
          </div>
        </DialogBody>
        <DialogFooter className="flex-wrap">
          <Button variant="outline" onClick={onClose}>
            Schließen
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
