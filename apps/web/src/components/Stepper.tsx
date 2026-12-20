import { cn } from '@/lib/utils';

/**
 * Where a person is in a flow of a few steps (plan K17, the onboarding): one bar per step, filled up to
 * the current one, its name in 12 px under it; the current step is bold and `aria-current="step"`.
 */
export function Stepper({
  steps,
  current,
  className,
}: {
  steps: readonly string[];
  current: number;
  className?: string;
}) {
  return (
    <ol
      className={cn('grid gap-2', className)}
      style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}
      aria-label="Fortschritt"
    >
      {steps.map((s, i) => (
        <li
          key={s}
          aria-current={i === current ? 'step' : undefined}
          className="grid gap-1 text-center text-xs"
        >
          <span className={cn('h-1.5 rounded-full', i <= current ? 'bg-primary' : 'bg-muted')} aria-hidden />
          <span className={i === current ? 'font-semibold' : 'text-muted-foreground'}>{s}</span>
        </li>
      ))}
    </ol>
  );
}
