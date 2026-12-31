import type { ProgressPhoto } from '@ft/shared';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { PoseChips } from '@/features/progress/photos/PoseChips';
import { Lightbox } from '@/features/progress/verlauf/Lightbox';
import type { VerlaufData } from '@/features/progress/verlauf/useVerlaufData';

/** A photo big (the app's `Lightbox`) in a window over the page, with the choice of its pose below. */
export function PhotoWindow({
  data,
  photos,
  list = photos,
  shown,
  onShow,
}: {
  data: Pick<VerlaufData, 'weights' | 'trend'>;
  /** Every photo the window may show. */
  photos: readonly ProgressPhoto[];
  /** The ones it steps through. A shown photo that is not (or no longer) among them steps through all. */
  list?: readonly ProgressPhoto[];
  /** The id of the shown photo; null is closed. */
  shown: string | null;
  onShow: (id: string | null) => void;
}) {
  const photo = photos.find((p) => p.id === shown);
  return (
    <Dialog open={!!photo} onOpenChange={(o) => !o && onShow(null)}>
      <DialogContent
        aria-describedby={undefined}
        className="overflow-y-auto p-0 sm:max-w-6xl"
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <DialogTitle className="sr-only">Foto</DialogTitle>
        {photo && (
          <>
            <Lightbox
              data={data}
              list={list.some((p) => p.id === photo.id) ? list : photos}
              photo={photo}
              onShow={(p) => onShow(p.id)}
              onClose={() => onShow(null)}
              className="lg:h-[70dvh]"
            />
            <div className="px-4 pb-4">
              <PoseChips photo={photo} undoable />
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
