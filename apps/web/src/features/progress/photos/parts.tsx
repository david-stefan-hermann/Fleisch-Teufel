import { IconAdd, IconCheck, IconHide, IconShow, IconUpload } from '@/components/icons';
import { useNavigate } from '@tanstack/react-router';
import { useDb } from '@/app/session';
import { Badge } from '@/components/ui/badge';
import { Spinner } from '@/components/Spinner';
import { Button } from '@/components/ui/button';
import { toggleRevealed, useRevealed } from './reveal';
import { pickProgressPhotos, useUploadQueue } from './upload';

/** "Gesichert": both images are on the server and the record went up. */
export function SavedBadge({ className }: { className?: string }) {
  return (
    <Badge variant="good" className={className}>
      <IconCheck aria-hidden />
      Gesichert
    </Badge>
  );
}

/** Header icon that shows or blurs the photos (one state for every list of photos on the phone). */
export function RevealButton() {
  const revealed = useRevealed();
  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={toggleRevealed}
      aria-label={revealed ? 'Fotos verbergen' : 'Fotos zeigen'}
      aria-pressed={revealed}
    >
      {revealed ? <IconHide aria-hidden /> : <IconShow aria-hidden />}
    </Button>
  );
}

/**
 * "Fotos hochladen": picks photos from the library. On the phone the "+" of the photos card opens the
 * page "Fotos" with them; in the wide view (`stay`) a button with the word that keeps its page and
 * turns its icon while photos are read and stored.
 */
export function AddPhotosButton({ stay = false }: { stay?: boolean }) {
  const db = useDb();
  const navigate = useNavigate();
  const busy = useUploadQueue().waiting > 0;
  if (stay)
    return (
      <Button variant="outline" onClick={() => pickProgressPhotos(db)}>
        {busy ? <Spinner /> : <IconUpload aria-hidden />}
        Fotos hochladen
      </Button>
    );
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label="Fotos hochladen"
      onClick={() => pickProgressPhotos(db, () => void navigate({ to: '/progress/photos' }))}
    >
      <IconAdd aria-hidden />
    </Button>
  );
}
