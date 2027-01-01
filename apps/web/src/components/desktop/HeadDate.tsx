import type { ISODate } from '@ft/shared';
import { useRef, useState } from 'react';
import { IconBack, IconDate, IconForward } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { DateMenu, type DateKind, type Span } from './DateMenu';
import { Popover, PopoverContent, PopoverTrigger } from './Popover';

/**
 * The one date of a page header, equally high, equally shaped, with the same arrows on every page: a day (`DayNav`), a
 * week (`WeekNav`) or a period (`PeriodControls`). Left goes back, right forward; the button between shows the date and
 * opens the calendar (`DateMenu`).
 */
export function HeadDate({
  kind,
  label,
  text,
  value,
  min,
  max,
  back,
  forward,
  onStep,
  onChange,
  onToday,
  today,
}: {
  kind: DateKind;
  /** What the button is: "Zeitraum", "Tag", "Woche". */
  label: string;
  /** What it shows: "11.12. bis 17.12.2026". */
  text: string;
  value: Span;
  min: ISODate;
  max: ISODate;
  /** What the arrows do: "Tag zurück", "Woche vor"; `ended` where it goes no further. */
  back: { label: string; ended: boolean };
  forward: { label: string; ended: boolean };
  onStep: (dir: -1 | 1) => void;
  onChange: (from: ISODate, to: ISODate) => void;
  /** Back to today, null while today is shown; without it there is no button. */
  onToday?: (() => void) | null;
  /** The day the calendar marks as today. */
  today?: ISODate;
}) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const arrow = (dir: -1 | 1, { label: name, ended }: { label: string; ended: boolean }) => (
    <Button
      variant="ghost"
      size="icon"
      aria-label={name}
      title={name}
      // Not `disabled`: so the arrow keeps the keyboard focus at the end.
      aria-disabled={ended || undefined}
      className="h-full w-9 rounded-none text-muted-foreground after:hidden focus-visible:ring-2 focus-visible:ring-inset aria-disabled:pointer-events-none aria-disabled:opacity-40 max-[1100px]:w-7"
      onClick={() => !ended && onStep(dir)}
    >
      {dir < 0 ? <IconBack aria-hidden /> : <IconForward aria-hidden />}
    </Button>
  );
  return (
    <div className="flex shrink-0 items-center gap-1.5">
      <div
        role="group"
        aria-label="Datum"
        data-head-date=""
        className="flex h-11 items-center overflow-hidden rounded-md border border-input bg-card"
      >
        {arrow(-1, back)}
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <Button
              ref={button}
              variant="ghost"
              aria-label={`${label}: ${text}`}
              title={`${label} wählen`}
              className="tabular h-full gap-1.5 rounded-none border-x border-border px-2.5 text-sm font-medium after:hidden focus-visible:ring-2 focus-visible:ring-inset aria-expanded:bg-accent max-[1100px]:px-1.5"
            >
              <IconDate className="text-muted-foreground max-[1280px]:hidden" aria-hidden />
              {/* As wide as a whole period: while paging the arrow stays under the mouse. */}
              <span className={kind === 'day' ? 'min-w-24' : 'min-w-40'}>{text}</span>
            </Button>
          </PopoverTrigger>
          <PopoverContent aria-label={`${label} wählen`} opener={() => button.current}>
            <DateMenu
              kind={kind}
              value={value}
              min={min}
              max={max}
              today={today}
              onApply={(s) => {
                setOpen(false);
                onChange(s.from, s.to);
              }}
            />
          </PopoverContent>
        </Popover>
        {arrow(1, forward)}
      </div>
      {onToday !== undefined && (
        <Button variant="outline" disabled={!onToday} onClick={() => onToday?.()}>
          Heute
        </Button>
      )}
    </div>
  );
}
