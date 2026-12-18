import { Check, Eye, EyeOff, Plus } from 'lucide-react';
import { useNavigate } from '@tanstack/react-router';
import { useDb } from '@/app/session';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { toggleRevealed, useRevealed } from './reveal';
import { pickProgressPhotos } from './upload';

/** "Gesichert": both images are on the server and the record went up. */
export function SavedBadge({ className }: { className?: string }) {
  return (
    <Badge variant="secondary" className={cn('px-1.5 py-0 text-[11px] text-good-text', className)}>
      <Check aria-hidden />
      Gesichert
    </Badge>
  );
}

/** A small grey tag (pose, "Dateidatum"). */
export function InfoBadge({ children, className }: { children: string; className?: string }) {
  return (
    <Badge variant="secondary" className={cn('px-1.5 py-0 text-[11px] font-normal', className)}>
      {children}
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
      {revealed ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
    </Button>
  );
}

/** "+": picks photos from the library and opens "Fotos hochladen" (`stay`: keeps the page, wide view). */
export function AddPhotosButton({ stay = false }: { stay?: boolean }) {
  const db = useDb();
  const navigate = useNavigate();
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label="Fotos hochladen"
      onClick={() =>
        pickProgressPhotos(db, stay ? undefined : () => void navigate({ to: '/progress/photos/upload' }))
      }
    >
      <Plus aria-hidden />
    </Button>
  );
}
