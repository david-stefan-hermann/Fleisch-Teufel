import { WEEKDAYS_LONG_DE, WEEKDAYS_SHORT_DE } from '@ft/shared';
import { ToggleGroup as ToggleGroupPrimitive } from 'radix-ui';
import { chooseByArrow } from '@/components/RangeSwitch';
import { choiceHoverClass } from '@/components/tappable';
import { cn } from '@/lib/utils';

/**
 * Which weekday the form below edits (goals per weekday): seven equal cells, the short name and a
 * value under it (`sub`, "2 300"), the chosen one filled with the inset ring of every chosen toggle
 * (`ui/toggle.tsx`). A radio group: arrow keys move and choose (`chooseByArrow`).
 */
export function WeekdayPicker({
  label,
  value,
  onChange,
  sub,
  subLabel,
}: {
  /** The accessible name of the group. */
  label: string;
  /** 0 = Monday. */
  value: number;
  onChange: (index: number) => void;
  sub: (index: number) => string;
  /** The value as it is read out ("2 300 kcal"); `sub` otherwise. */
  subLabel?: (index: number) => string;
}) {
  return (
    <ToggleGroupPrimitive.Root
      type="single"
      aria-label={label}
      value={String(value)}
      onValueChange={(v) => v && onChange(Number(v))}
      onKeyDownCapture={(e) => chooseByArrow(e, (radio) => onChange(Number(radio.dataset.value)))}
      className="grid grid-cols-7 gap-0.5"
    >
      {WEEKDAYS_SHORT_DE.map((w, i) => (
        <ToggleGroupPrimitive.Item
          key={w}
          value={String(i)}
          data-value={String(i)}
          aria-label={`${WEEKDAYS_LONG_DE[i]}, ${(subLabel ?? sub)(i)}`}
          className={cn(
            'flex h-14 min-w-0 flex-col items-center justify-center rounded-md border text-xs transition-colors focus-visible:ring-[3px] focus-visible:ring-focus-ring focus-visible:outline-none data-[state=on]:inset-ring-2 data-[state=on]:inset-ring-primary',
            value === i ? 'border-primary bg-primary text-primary-foreground' : choiceHoverClass,
          )}
        >
          <span>{w}</span>
          <span className="tabular text-sm font-semibold">{sub(i)}</span>
        </ToggleGroupPrimitive.Item>
      ))}
    </ToggleGroupPrimitive.Root>
  );
}
