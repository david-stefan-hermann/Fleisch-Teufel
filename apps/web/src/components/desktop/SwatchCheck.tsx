import { IconCheck } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/** A check in the colour of its series, as a button in a row of such checks: what a chart shows. */
export function SwatchCheck({
  label,
  color,
  checked,
  onChange,
}: {
  label: string;
  /** A CSS colour (token variable) of the series. */
  color: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <Button
      variant="ghost"
      role="checkbox"
      aria-checked={checked}
      className={cn('gap-2 px-2 font-normal', checked && 'font-medium')}
      onClick={() => onChange(!checked)}
    >
      <span
        aria-hidden
        className={cn(
          'grid size-5 shrink-0 place-content-center rounded-md border',
          checked ? 'border-transparent text-card' : 'border-input',
        )}
        style={checked ? { background: color } : undefined}
      >
        {checked && <IconCheck className="size-4" />}
      </span>
      {label}
    </Button>
  );
}
