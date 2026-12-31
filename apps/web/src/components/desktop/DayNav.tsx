import { addDays, startOfWeek, type ISODate } from '@ft/shared';
import { today as appToday } from '@/lib/day';
import { HeadDate } from './HeadDate';
import { fmtSpan } from './PeriodControls';

interface NavProps {
  day: ISODate;
  min: ISODate;
  max: ISODate;
  onChange: (d: ISODate) => void;
  today?: ISODate;
}
interface StepNavProps extends NavProps {
  /** The arrows, where paging is something else than choosing a day (one step of the browser history). */
  onStep?: (dir: -1 | 1) => void;
}

/** The day in the page header (`controls` of `DesktopPage`): `HeadDate` with one date. */
export function DayNav({ day, min, max, onChange, onStep, today = appToday() }: StepNavProps) {
  return (
    <HeadDate
      kind="day"
      label="Tag"
      text={fmtSpan(day, day)}
      value={{ from: day, to: day }}
      onChange={onChange}
      min={min}
      max={max}
      back={{ label: 'Tag zurück', ended: day <= min }}
      forward={{ label: 'Tag vor', ended: day >= max }}
      onStep={onStep ?? ((dir) => onChange(addDays(day, dir)))}
      onToday={day === today ? null : () => onChange(today)}
      today={today}
    />
  );
}

/** The week in the page header: Monday to Sunday, any chosen day leads to its week. */
export function WeekNav({ day, min, max, onChange, onStep, today = appToday() }: StepNavProps) {
  const monday = startOfWeek(day);
  const sunday = addDays(monday, 6);
  return (
    <HeadDate
      kind="week"
      label="Woche"
      text={fmtSpan(monday, sunday)}
      value={{ from: monday, to: sunday }}
      onChange={onChange}
      min={min}
      max={max}
      back={{ label: 'Vorherige Woche', ended: addDays(monday, -1) < min }}
      forward={{ label: 'Nächste Woche', ended: sunday >= max }}
      onStep={onStep ?? ((dir) => onChange(addDays(monday, dir * 7)))}
      onToday={monday === startOfWeek(today) ? null : () => onChange(today)}
      today={today}
    />
  );
}
