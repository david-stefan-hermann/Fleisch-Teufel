import { RowButton } from '@/components/tappable';
import { NO_VALUE } from '@/lib/format';
import { cn } from '@/lib/utils';

export interface DayStripDay {
  key: string;
  /** "Fr" and "01.01." */
  weekday: string;
  date: string;
  /** What the button says to a screen reader: the day and what it holds. */
  label: string;
  /** One line each, with the same height in all days; null text: nothing there. `name` stands before the text. */
  lines: readonly { key: string; name?: string; text: string | null }[];
  /** The figure at the foot and what it is measured against. */
  value: string;
  of: string;
}

/** Days side by side, each a button that opens it; four in a row below 960 px for itself (`DashGrid`). */
export function DayStrip({ days, onOpen }: { days: readonly DayStripDay[]; onOpen: (key: string) => void }) {
  return (
    <ul role="list" className="grid grid-cols-4 gap-2 @min-[60rem]:grid-cols-7">
      {days.map((d) => (
        <li key={d.key} className="grid min-w-0">
          <RowButton
            aria-label={d.label}
            onClick={() => onOpen(d.key)}
            className="flex-col items-stretch gap-0 rounded-md bg-muted/60 p-2 text-xs"
          >
            <span className="flex w-full items-baseline justify-between">
              <span className="font-semibold">{d.weekday}</span>
              <span className="tabular text-muted-foreground">{d.date}</span>
            </span>
            <span className="my-1.5 grid flex-1 content-start gap-1">
              {d.lines.map((l) => (
                <span
                  key={l.key}
                  className={cn(
                    'line-clamp-2 min-h-8 leading-4 break-words hyphens-auto',
                    l.text === null && 'text-muted-foreground/70',
                  )}
                >
                  {l.name && <span className="text-muted-foreground">{l.name}: </span>}
                  {l.text ?? NO_VALUE}
                </span>
              ))}
            </span>
            <span className="tabular border-t border-border/70 pt-1">
              <span className="font-semibold">{d.value}</span>
              <span className="text-muted-foreground"> / {d.of}</span>
            </span>
          </RowButton>
        </li>
      ))}
    </ul>
  );
}
