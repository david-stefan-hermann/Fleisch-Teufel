import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

const TINT = {
  exercise: 'bg-exercise/15 text-exercise-text [&_svg]:size-4',
  bolus: 'bg-bolus/15 text-bolus [&_svg]:size-4',
} as const;

/**
 * The round 32 px mark at the start of a row that is not a food (steps, bolus): the icon on a 15 % tint
 * of its colour. `filled` (bolus only): the full colour with a 20 px icon in its foreground, the check of
 * the glucose row that marked a meal's start. `label` names it as an image; without one it is decoration.
 * `empty` keeps the place without a mark (rows aligned under a marked one).
 */
export function RowIcon({
  icon,
  tone,
  filled,
  empty,
  label,
}: {
  icon?: ReactNode;
  tone: 'exercise' | 'bolus';
  filled?: boolean;
  empty?: boolean;
  label?: string;
}) {
  if (empty) return <span className="size-8 shrink-0" aria-hidden />;
  return (
    <span
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
      className={cn(
        'flex size-8 shrink-0 items-center justify-center rounded-full',
        filled && tone === 'bolus' ? 'bg-bolus text-bolus-foreground [&_svg]:size-5' : TINT[tone],
      )}
    >
      {icon}
    </span>
  );
}
