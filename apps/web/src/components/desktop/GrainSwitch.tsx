import { RangeSwitch } from '@/components/RangeSwitch';
import { cn } from '@/lib/utils';
import { GRAIN_LABEL, type Grain } from './grain';
import { usePeriod } from './period';

/**
 * "Werte je" hour, day, week, month: the one switch for every chart over time (the tile's `action`). The choice applies
 * on all pages; only what suits the period is offered (`grain.ts`).
 */
export function GrainSwitch({
  className,
  value,
}: {
  className?: string;
  /** Where a page begins with another step as long as nothing is chosen. */
  value?: Grain;
}) {
  const { grain, grains, setGrain } = usePeriod();
  return (
    <RangeSwitch
      label="Werte je"
      options={grains.map((g) => ({ value: g, label: GRAIN_LABEL[g] }))}
      value={value ?? grain}
      onChange={setGrain}
      className={cn('w-auto [&>button]:flex-auto [&>button]:px-3', className)}
    />
  );
}
