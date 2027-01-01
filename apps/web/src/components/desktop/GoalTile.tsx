import { Section } from '@/components/Page';
import { TargetBar } from '@/components/MacroBars';
import { Stat, StatGrid } from '@/components/StatGrid';
import { RowButton } from '@/components/tappable';
import { cn } from '@/lib/utils';

/**
 * The way to a goal in one tile: where one stands today, what is missing, when it is likely to be reached.
 * The bar below starts at the start and ends at the goal, filled is what is done. What the chosen period adds
 * is the fourth value of the same row. As wide as two `StatTile`, as high as one.
 */
export function GoalTile({
  label,
  now,
  rest,
  change,
  when,
  start,
  end,
  done,
  onOpen,
  className,
}: {
  /** The quantity (“Gewicht”), also the name of the tile. */
  label: string;
  /** Today's state, with a grey line below. */
  now: { value: string; unit: string; sub?: string };
  /** What is missing to the goal. */
  rest: { value: string; unit: string };
  /** The change in the chosen period, with comparison the one before below it. */
  change: { label: string; value: string; unit: string; sub?: string };
  /** The month (“März 2027”); a date would suggest precision. */
  when: string;
  /** Labels at the left and right end of the bar. */
  start: string;
  end: string;
  /** Share of the way, 0 to 1. */
  done: number;
  onOpen: () => void;
  className?: string;
}) {
  const percent = Math.round(Math.max(0, Math.min(1, done)) * 100);
  return (
    <Section className={cn('mb-0 min-w-0', className)} aria-label={label}>
      <RowButton onClick={onOpen} className="h-full items-start px-4 py-3">
        <span className="flex h-full w-full flex-col text-left">
          <StatGrid columns={4} className="grid-cols-[5fr_4fr_4fr_4fr]">
            <Stat
              align="start"
              label={`${label} heute`}
              value={now.value}
              unit={now.unit}
              sub={[now.sub ?? '\u00a0']}
            />
            <Stat
              align="start"
              label="Noch bis zum Ziel"
              value={rest.value}
              unit={rest.unit}
              sub={[`Ziel ${end}`]}
            />
            <Stat align="start" label="Ziel erreicht" value={when} sub={['voraussichtlich']} />
            <Stat
              align="start"
              label={change.label}
              value={change.value}
              unit={change.unit}
              sub={[change.sub ?? '\u00a0']}
            />
          </StatGrid>
          <span className="mt-auto block pt-4">
            <TargetBar
              size="lg"
              variant="min"
              label={`Weg zum Ziel, ${label}`}
              value={percent}
              target={100}
              valueText={`${percent}\u00a0% geschafft`}
              color="bg-primary"
            />
          </span>
          <span className="tabular mt-1.5 flex justify-between text-micro leading-4 text-muted-foreground">
            <span>Start {start}</span>
            <span className="font-semibold text-foreground">{percent}&nbsp;% geschafft</span>
            <span>Ziel {end}</span>
          </span>
        </span>
      </RowButton>
    </Section>
  );
}
