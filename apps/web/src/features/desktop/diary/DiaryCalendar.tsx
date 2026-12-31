import type { Goal, ISODate, Settings } from '@ft/shared';
import { useState, type ComponentProps } from 'react';
import { CalendarRoll, ROLL_ROW, useRollFocus } from '@/components/desktop/CalendarRoll';
import { MonthGrid, MonthWeekdays } from '@/components/MonthGrid';
import { Section } from '@/components/Page';
import { RangeSwitch } from '@/components/RangeSwitch';
import { YearGrid } from '@/components/YearGrid';
import { useFirstMarkedDay, useMonthMarks } from '@/hooks/calendarData';
import { useGoals, useSettings, useToday } from '@/hooks/data';
import { useAppearance, type WeekMarksPref } from '@/lib/appearance';
import { calendarYears, firstOfMonth, monthOf, monthRows, monthsOfYear, type Month } from '@/lib/calendar';
import { fmtMonth } from '@/lib/format';
import { cn } from '@/lib/utils';
import { WeekTile } from './WeekTile';

/**
 * The calendar column of the diary (2.1): all months with the day marks below each other (`MonthGrid` as on the phone's
 * calendar page) or all years (`YearGrid`), both rolling (`CalendarRoll`). With `tall` the column reaches the lower edge
 * of the window: the week in figures (2.2) stands at its foot and the calendar takes what that leaves.
 */
export function DiaryCalendar({
  day,
  onPick,
  tall,
}: {
  day: ISODate;
  onPick: (date: ISODate) => void;
  tall: boolean;
}) {
  const today = useToday();
  const first = useFirstMarkedDay();
  const goals = useGoals();
  const settings = useSettings();
  const { weekMarks: variant } = useAppearance();
  const [view, setView] = useState<'month' | 'year'>('month');
  /** The month the view opens with: the day's, after a click in a year that one. */
  const [month, setMonth] = useState<Month | null>(null);
  const at = month ?? monthOf(day);
  const years = calendarYears(today, first ?? null, day);
  const shared = { today, variant, goals, settings };
  return (
    <div className={cn('flex shrink-0 flex-col gap-(--page-gap)', tall && 'min-h-(--page-fill)')}>
      <Section aria-label="Kalender" className="mb-0 flex flex-1 flex-col">
        <div className="p-2 pb-0">
          <RangeSwitch
            label="Kalender"
            options={[
              { value: 'month', label: 'Monat' },
              { value: 'year', label: 'Jahr' },
            ]}
            value={view}
            onChange={(v) => {
              setMonth(null);
              setView(v);
            }}
          />
        </div>
        {/* Once the first day is known: years put on top later would move what is being read. */}
        {first === undefined ? (
          <div className="min-h-70 flex-1" />
        ) : view === 'month' ? (
          <CalendarRoll
            key="month"
            ids={years.flatMap(monthsOfYear)}
            start={at}
            follow={{ id: monthOf(day), selector: `[data-date="${day}"]` }}
            label={(m) => fmtMonth(firstOfMonth(m))}
            head={<MonthWeekdays className="px-1 text-muted-foreground" />}
            height={(m) => monthRows(m).length * ROLL_ROW}
          >
            {(m) => (
              <div className="px-1">
                <MonthPart month={m} selected={monthOf(day) === m ? day : null} onPick={onPick} {...shared} />
              </div>
            )}
          </CalendarRoll>
        ) : (
          <CalendarRoll
            key="year"
            ids={years.map(String)}
            start={at.slice(0, 4)}
            follow={{ id: day.slice(0, 4), selector: `[data-month="${monthOf(day)}"]` }}
            label={(y) => y}
          >
            {(y, near) => (
              <YearPart
                year={Number(y)}
                near={near}
                selected={monthOf(day)}
                first={first}
                onPick={(m) => {
                  setMonth(m);
                  setView('month');
                }}
                {...shared}
              />
            )}
          </CalendarRoll>
        )}
      </Section>
      {tall && <WeekTile day={day} />}
    </div>
  );
}

interface Shared {
  today: ISODate;
  variant: WeekMarksPref;
  goals: Goal[] | undefined;
  settings: Settings | undefined;
}

function MonthPart({
  month,
  goals,
  settings,
  ...grid
}: Shared & Pick<ComponentProps<typeof MonthGrid>, 'month' | 'selected' | 'onPick'>) {
  const focus = useRollFocus();
  const marks = useMonthMarks([month], true, goals, settings, grid.today);
  return (
    <MonthGrid
      month={month}
      marks={marks.get(month)}
      onLeave={(d) => focus(monthOf(d), `[data-date="${d}"]`)}
      {...grid}
    />
  );
}

function YearPart({
  year,
  near,
  goals,
  settings,
  ...grid
}: Shared &
  Pick<ComponentProps<typeof YearGrid>, 'year' | 'selected' | 'first' | 'onPick'> & {
    /** Near the view: its months are read. */
    near: boolean;
  }) {
  const focus = useRollFocus();
  const marks = useMonthMarks(monthsOfYear(year), near, goals, settings, grid.today);
  return (
    <YearGrid
      year={year}
      marks={marks}
      onLeave={(m) => focus(m.slice(0, 4), `[data-month="${m}"]`)}
      {...grid}
    />
  );
}
