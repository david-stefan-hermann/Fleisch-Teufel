import { Slider } from '@/components/ui/slider';
import { cn } from '@/lib/utils';

/**
 * The one slider of the app (plan K16): a playback position (the time lapse), never an amount
 * (amounts use `AmountEditor` or `TotalAmount`). A 16 px thumb with a 46 px area (the inset counts from inside its 1 px border); whole steps from
 * `min` to `max`. `valueText` says what the position means ("Mo., 3. Nov.").
 */
export function Scrubber({
  label,
  min,
  max,
  value,
  onChange,
  valueText,
  disabled,
  className,
}: {
  label: string;
  min: number;
  max: number;
  value: number;
  onChange: (value: number) => void;
  valueText?: string;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <Slider
      aria-label={label}
      aria-valuetext={valueText}
      min={min}
      max={max}
      step={1}
      value={[value]}
      disabled={disabled}
      onValueChange={([v]) => v !== undefined && onChange(v)}
      className={cn('min-h-11', className)}
      thumbClassName="after:-inset-4"
    />
  );
}
