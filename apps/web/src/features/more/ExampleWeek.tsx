import { stripMark, type StripMark } from '@ft/shared';
import { StripDay, stripDayClass } from '@/components/StripDay';
import type { WeekMarksPref } from '@/lib/appearance';
import { cn } from '@/lib/utils';

/**
 * The example week of the week strip looks (mockup v3): in the target with training, just over, under it,
 * over, far over with training, today (still running) with training and selected, an empty day.
 */
const EXAMPLE_WEEK: { weekday: string; day: number; eaten?: number; budget: number; training?: number }[] = [
  { weekday: 'Mo', day: 16, eaten: 2380, budget: 2420, training: 320 },
  { weekday: 'Di', day: 17, eaten: 2260, budget: 2100 },
  { weekday: 'Mi', day: 18, eaten: 1600, budget: 2100 },
  { weekday: 'Do', day: 19, eaten: 2440, budget: 2100 },
  { weekday: 'Fr', day: 20, eaten: 3150, budget: 2390, training: 290 },
  { weekday: 'Sa', day: 21, eaten: 1150, budget: 2400, training: 300 },
  { weekday: 'So', day: 22, budget: 2100 },
];
const EXAMPLE_TODAY = 5;
const EXAMPLE_MARKS: (StripMark | undefined)[] = EXAMPLE_WEEK.map((d, i) =>
  stripMark({
    food: d.eaten != null,
    training: !!d.training,
    eatenKcal: d.eaten ?? 0,
    budgetKcal: d.budget,
    trainingKcal: d.training ?? 0,
    complete: i !== EXAMPLE_TODAY,
    hasGoal: true,
    // The days of the example look the same for every goal.
    losing: false,
  }),
);

/** The example week in one look (not operable). */
export function ExampleWeek({ variant, className }: { variant: WeekMarksPref; className?: string }) {
  return (
    <span aria-hidden className={cn('grid grid-cols-7 gap-1', className)}>
      {EXAMPLE_WEEK.map((d, i) => {
        const selected = i === EXAMPLE_TODAY;
        const mark = EXAMPLE_MARKS[i];
        return (
          <span key={d.day} className={stripDayClass({ mark, selected, today: selected, variant })}>
            <StripDay weekday={d.weekday} day={d.day} mark={mark} selected={selected} variant={variant} />
          </span>
        );
      })}
    </span>
  );
}
