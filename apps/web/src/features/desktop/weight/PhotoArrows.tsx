import { IconBack, IconForward } from '@/components/icons';
import { PhotoBadge } from '@/components/PhotoBadge';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/** Arrows left and right on a photo and "2 von 4": the pictures of the same day. */
export function PhotoArrows({
  index,
  count,
  onStep,
}: {
  index: number;
  count: number;
  onStep: (by: 1 | -1) => void;
}) {
  if (count < 2) return null;
  const arrow = (by: 1 | -1) => (
    <Button
      variant="on-photo"
      size="icon-lg"
      aria-label={`Foto: ${by < 0 ? 'vorheriges' : 'nächstes'} Bild des Tages`}
      onClick={() => onStep(by)}
      className={cn('absolute top-1/2 -translate-y-1/2', by < 0 ? 'left-2' : 'right-2')}
    >
      {by < 0 ? <IconBack className="size-5" aria-hidden /> : <IconForward className="size-5" aria-hidden />}
    </Button>
  );
  return (
    <>
      {arrow(-1)}
      {arrow(1)}
      <PhotoBadge className="tabular pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2">
        <span role="status">{`${index + 1} von ${count}`}</span>
      </PhotoBadge>
    </>
  );
}
