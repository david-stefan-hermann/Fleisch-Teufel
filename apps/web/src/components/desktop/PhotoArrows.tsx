import { IconBack, IconForward } from '@/components/icons';
import { PhotoBadge } from '@/components/PhotoBadge';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/**
 * Arrows on a photo and „2 von 4“: the pictures of the same day. `sides`: left and right at the edges; `left` and
 * `right`: both arrows in a lower corner (two photos on top of each other).
 */
export function PhotoArrows({
  index,
  count,
  onStep,
  what = 'Foto',
  place = 'sides',
}: {
  index: number;
  count: number;
  onStep: (by: 1 | -1) => void;
  /** Belongs to the buttons' names: „Foto A“. */
  what?: string;
  place?: 'sides' | 'left' | 'right';
}) {
  if (count < 2) return null;
  const sides = place === 'sides';
  const arrow = (by: 1 | -1) => (
    <Button
      variant="on-photo"
      size="icon-lg"
      aria-label={`${what}: ${by < 0 ? 'vorheriges' : 'nächstes'} Bild des Tages`}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={() => onStep(by)}
      className={cn(sides && 'absolute top-1/2 -translate-y-1/2', sides && (by < 0 ? 'left-2' : 'right-2'))}
    >
      {by < 0 ? <IconBack className="size-5" aria-hidden /> : <IconForward className="size-5" aria-hidden />}
    </Button>
  );
  const position = (
    <PhotoBadge
      className={cn('tabular pointer-events-none', sides && 'absolute bottom-3 left-1/2 -translate-x-1/2')}
    >
      <span role="status">{`${index + 1} von ${count}`}</span>
    </PhotoBadge>
  );
  if (sides)
    return (
      <>
        {arrow(-1)}
        {arrow(1)}
        {position}
      </>
    );
  return (
    <div
      className={cn('absolute bottom-3 flex items-center gap-1.5', place === 'left' ? 'left-3' : 'right-3')}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {arrow(-1)}
      {position}
      {arrow(1)}
    </div>
  );
}
