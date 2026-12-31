import { cn } from '@/lib/utils';

/**
 * An amount against its goal without a verdict: the mark is the goal, the bar may go beyond it in the same colour. `planned`
 * is the pale part that is not eaten yet; `preview` comes on top while something is dragged.
 */
export function PlanBar({
  label,
  text,
  eaten,
  planned = 0,
  preview = 0,
  goal,
  color,
  className,
}: {
  label: string;
  /** The amounts in words: “1.850 kcal von 2.100 kcal”. */
  text: string;
  eaten: number;
  planned?: number;
  preview?: number;
  goal: number;
  color: 'kcal' | 'protein';
  className?: string;
}) {
  const max = Math.max(goal * 1.2, eaten + planned + preview, 1);
  const width = (v: number) => ({ width: `${(Math.max(0, v) / max) * 100}%` });
  const fill = color === 'protein' ? 'bg-protein' : 'bg-(--bar-neutral)';
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={Math.round(max)}
      aria-valuenow={Math.round(eaten + planned)}
      aria-valuetext={text}
      className={cn('relative h-2', className)}
    >
      <div className="absolute inset-x-0 inset-y-0.25 flex overflow-hidden rounded-full bg-muted">
        <div className={cn('h-full', fill)} style={width(eaten)} />
        <div className={cn('h-full opacity-55', fill)} style={width(planned)} />
        <div
          className="h-full bg-primary/60 transition-[width] motion-reduce:transition-none"
          style={width(preview)}
        />
      </div>
      {goal > 0 && (
        <div
          className="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-foreground"
          style={{ left: `${(goal / max) * 100}%` }}
        />
      )}
    </div>
  );
}
