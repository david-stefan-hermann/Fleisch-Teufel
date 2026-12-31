import type { ProgressPhoto } from '@ft/shared';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { PoseChips } from '@/features/progress/photos/PoseChips';
import { Lightbox } from '@/features/progress/verlauf/Lightbox';
import { useDesk } from '../data/deskData';

/** A photo big (the app's `Lightbox`) in a window over the page, with the choice of its pose below. */
export function PhotoWindow({
  photos,
  shown,
  onShow,
}: {
  photos: readonly ProgressPhoto[];
  /** The id of the shown photo; null is closed. */
  shown: string | null;
  onShow: (id: string | null) => void;
}) {
  const desk = useDesk();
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
              data={{ weights: [...desk.weightEntries], trend: [...desk.trend] }}
              list={photos}
              photo={photo}
              onShow={(p) => onShow(p.id)}
              onClose={() => onShow(null)}
              className="lg:h-[70dvh]"
            />
            <div className="px-4 pb-4">
              <PoseChips photo={photo} />
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
