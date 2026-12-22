import { parseISODate, WEEKDAYS_SHORT_DE, weekdayIndex, type ISODate, type StripMark } from '@ft/shared';
import { memo, useRef, useState, type KeyboardEvent } from 'react';
import { StripDay, stripDayClass, stripDayData, stripDayLabel, stripDayTinted } from '@/components/StripDay';
import { choiceHoverClass } from '@/components/tappable';
import type { WeekMarksPref } from '@/lib/appearance';
import { monthDays, monthOf, monthRows, moveDay, type Month } from '@/lib/calendar';
import { fmtDayLong, fmtMonth } from '@/lib/format';
import { cn } from '@/lib/utils';

/** The height of a week in px (`h-12`): the empty place of a month far from the view takes the same. */
export const MONTH_ROW = 48;

/** The names of the weekdays over the columns of `MonthGrid`, once for all months (in the page's head). */
export function MonthWeekdays({ className }: { className?: string }) {
  return (
    <div
      aria-hidden
      data-weekdays=""
      // In the text colour, as in the week strip: days scroll under the see-through head.
      // px-px: the border of the card the days stand in, so the names stand over their columns.
      className={cn('grid grid-cols-7 px-px text-center text-xs', className)}
    >
      {WEEKDAYS_SHORT_DE.map((name) => (
        <span key={name}>{name}</span>
      ))}
    </div>
  );
}

/**
 * The days of one month, Monday first, each drawn like in the week strip (`StripDay`) in the look `variant`.
 * Edge to edge in its `Section`; the weekdays stand above it (`MonthWeekdays`). A row is 48 px high whatever
 * the days hold, so the height follows from the month alone (`MONTH_ROW` a week).
 *
 * A grid with one tab stop: the day chosen, else today, else the first. Arrow keys walk by day and week,
 * Home and End in the week, Page Up and Down by month; a step out of the month goes to `onLeave`.
 */
export const MonthGrid = memo(function MonthGrid({
  month,
  marks,
  selected,
  today,
  variant,
  onPick,
  onLeave,
}: {
  month: Month;
  /** What each day holds; undefined while it is read (the numbers stand already). */
  marks: ReadonlyMap<ISODate, StripMark> | undefined;
  /** The day the diary shows. */
  selected: ISODate | null;
  today: ISODate;
  variant: WeekMarksPref;
  onPick: (date: ISODate) => void;
  /** A key led to a day of another month. */
  onLeave?: (date: ISODate) => void;
}) {
  const grid = useRef<HTMLDivElement>(null);
  const [focused, setFocused] = useState<ISODate | null>(null);
  const days = monthDays(month);
  const tabStop = [focused, selected, today].find((d) => d && monthOf(d) === month) ?? days[0]!;

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const from = (e.target as HTMLElement).closest<HTMLElement>('[data-date]')?.dataset.date;
    const to = from && !e.altKey && !e.ctrlKey && !e.metaKey ? moveDay(from, e.key) : null;
    if (!to) return;
    e.preventDefault();
    if (monthOf(to) === month) grid.current?.querySelector<HTMLElement>(`[data-date="${to}"]`)?.focus();
    else onLeave?.(to);
  };

  return (
    <div
      ref={grid}
      role="grid"
      aria-label={fmtMonth(`${month}-01`)}
      aria-colcount={7}
      data-marks={variant}
      onKeyDown={onKeyDown}
    >
      {monthRows(month).map((week) => (
        <div key={week[0]} role="row" className="grid grid-cols-7">
          {week.map((d) => {
            const isSelected = d === selected;
            const isToday = d === today;
            const mark = marks?.get(d);
            const column = weekdayIndex(d) + 1;
            return (
              <div
                key={d}
                role="gridcell"
                aria-colindex={column}
                aria-selected={isSelected}
                style={{ gridColumnStart: column }}
              >
                <button
                  type="button"
                  data-date={d}
                  tabIndex={d === tabStop ? 0 : -1}
                  aria-current={isToday ? 'date' : undefined}
                  onClick={() => onPick(d)}
                  onFocus={() => setFocused(d)}
                  {...stripDayData(mark, variant)}
                  className={cn(
                    // The whole cell is the control (44 px wide at 320 px), the day is drawn inside it. The focus
                    // ring is an inset one: the card clips what sticks out. The day makes room for it.
                    'group relative block h-12 w-full touch-manipulation scroll-mt-32 scroll-mb-8 rounded-lg focus-visible:ring-[3px] focus-visible:ring-focus-ring focus-visible:outline-none focus-visible:ring-inset',
                    !stripDayTinted(mark, isSelected, variant) && cn(choiceHoverClass, 'active:bg-accent'),
                  )}
                >
                  <span className="sr-only">
                    {stripDayLabel(isToday ? `Heute, ${fmtDayLong(d)}` : fmtDayLong(d), mark, variant)}
                  </span>
                  <span
                    className={stripDayClass({
                      mark,
                      selected: isSelected,
                      today: isToday,
                      variant,
                      inCell: true,
                    })}
                  >
                    <StripDay
                      day={parseISODate(d).getDate()}
                      mark={mark}
                      selected={isSelected}
                      today={isToday}
                      variant={variant}
                    />
                  </span>
                </button>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
});
