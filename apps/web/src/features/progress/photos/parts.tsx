import { IconAdd, IconCheck, IconHide, IconShow, IconUpload } from '@/components/icons';
import { useNavigate } from '@tanstack/react-router';
import { useDb } from '@/app/session';
import { Badge } from '@/components/ui/badge';
import { FileDrop } from '@/components/FileDrop';
import { Spinner } from '@/components/Spinner';
import { Button } from '@/components/ui/button';
import type { HeadMenuItem } from '@/components/HeadMenu';
import { toggleRevealed } from './reveal';
import { pickProgressPhotos, takeProgressPhotos, useUploadQueue } from './upload';

/** "Gesichert": both images are on the server and the record went up. */
export function SavedBadge({ className }: { className?: string }) {
  return (
    <Badge variant="good" className={className}>
      <IconCheck aria-hidden />
      Gesichert
    </Badge>
  );
}

/**
 * The item of a head's ⋯ that shows or blurs the photos (one state for every list of photos on the phone):
 * "Fotos zeigen" / "Fotos verbergen", kind `view` (photos page, photos card, trash "Fotos").
 */
export function revealItem(revealed: boolean): HeadMenuItem {
  return {
    kind: 'view',
    label: revealed ? 'Fotos verbergen' : 'Fotos zeigen',
    icon: revealed ? IconHide : IconShow,
    onSelect: toggleRevealed,
  };
}

/**
 * "Fotos hochladen": picks photos from the library. On the phone the "+" of the photos card opens the
 * page "Fotos" with them; in the wide view (`stay`) a button with the word that keeps its page and
 * turns its icon while photos are read and stored.
 */
export function AddPhotosButton({
  stay = false,
  onPick,
  className,
}: {
  stay?: boolean;
  /** With `stay`: called once files are chosen. */
  onPick?: () => void;
  /** With `stay`: of the button's word (hide it where the head is narrow). */
  className?: string;
}) {
  const db = useDb();
  const navigate = useNavigate();
  const busy = useUploadQueue().waiting > 0;
  if (stay)
    return (
      <>
        <ProgressDrop onPick={onPick} />
        <Button variant="outline" onClick={() => pickProgressPhotos(db, onPick)}>
          {busy ? <Spinner /> : <IconUpload aria-hidden />}
          <span className={className}>Fotos hochladen</span>
        </Button>
      </>
    );
  const toList = () => void navigate({ to: '/progress/photos' });
  return (
    <>
      <ProgressDrop onPick={toList} />
      <Button
        variant="ghost"
        size="icon"
        aria-label="Fotos hochladen"
        onClick={() => pickProgressPhotos(db, toList)}
      >
        <IconAdd aria-hidden />
      </Button>
    </>
  );
}

/** Beside a button "Fotos hochladen": photos dragged onto the page go its way; `onPick` as there. */
export function ProgressDrop({ onPick }: { onPick?: () => void }) {
  const db = useDb();
  return <FileDrop multiple onFiles={(files) => takeProgressPhotos(db, files, onPick)} />;
}
