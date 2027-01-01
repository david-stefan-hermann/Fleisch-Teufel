import { addDays, startOfWeek, type ISODate, type StripMark } from '@ft/shared';
import { useLayoutEffect, useRef, useState } from 'react';
import { DateField } from '@/components/DateField';
import { MonthGrid, MonthWeekdays } from '@/components/MonthGrid';
import { PeriodNav } from '@/components/RangeSwitch';
import { Button } from '@/components/ui/button';
import { addMonths, monthOf } from '@/lib/calendar';
import { today as appToday } from '@/lib/day';
import { fmtDate, fmtMonth } from '@/lib/format';
import { cn } from '@/lib/utils';

const NO_MARK: StripMark = {
  food: false,
  training: false,
  verdict: null,
  level: null,
  eatenKcal: 0,
  budgetKcal: 0,
  trainingKcal: 0,
};

export type DateKind = 'day' | 'week' | 'range';
export interface Span {
  from: ISODate;
  to: ISODate;
}
const sorted = (a: ISODate, b: ISODate): Span => (a <= b ? { from: a, to: b } : { from: b, to: a });

/**
 * The calendar behind the date of a page header (`HeadDate`), made of the app's `MonthGrid` and `DateField`. Range: the
 * first click is the start, the second the end and applies; in between the band follows mouse or focus. Day and week:
 * one click applies. Typing always works, Enter applies. Escape and a click outside change nothing.
 */
export function DateMenu({
  kind,
  value,
  min,
  max,
  onApply,
  today = appToday(),
  marked,
}: {
  kind: DateKind;
  value: Span;
  min: ISODate;
  max: ISODate;
  onApply: (span: Span) => void;
  today?: ISODate;
  /** Days that hold a training, marked with a dot. */
  marked?: readonly ISODate[];
}) {
  const range = kind === 'range';
  const marks = marked && new Map<ISODate, StripMark>(marked.map((d) => [d, { ...NO_MARK, training: true }]));
  const [typed, setTyped] = useState<Span>({ from: value.from, to: value.to });
  /** The start is chosen, the end not yet. */
  const [start, setStart] = useState<ISODate | null>(null);
  const [hover, setHover] = useState<ISODate | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const [minMonth, maxMonth] = [monthOf(min), monthOf(max)];
  const count = range ? 2 : 1;
  /** The left month, so that `month` stands right and nothing goes beyond the data. */
  const leftFor = (month: string) => {
    const last = addMonths(maxMonth, 1 - count);
    const left = addMonths(month, 1 - count);
    return left < minMonth ? minMonth : left > last ? last : left;
  };
  const [left, setLeft] = useState(() => leftFor(monthOf(value.to)));
  const months = Array.from({ length: count }, (_, i) => addMonths(left, i));

  const inside = (d: ISODate) => d >= min && d <= max;
  const whole = (d: ISODate): Span => {
    const monday = startOfWeek(d);
    return kind === 'week' ? { from: monday, to: addDays(monday, 6) } : { from: d, to: d };
  };
  const span = start
    ? sorted(start, hover ?? start)
    : range
      ? sorted(typed.from, typed.to)
      : whole(typed.from);
  const peek = !range && hover ? whole(hover) : null;
  const valid = inside(typed.from) && inside(typed.to);

  const pick = (d: ISODate) => {
    if (!inside(d)) return;
    if (!range) return onApply(whole(d));
    if (start) return onApply(sorted(start, d));
    setStart(d);
    setHover(null);
    setTyped({ from: d, to: d });
  };
  const type = (end: 'from' | 'to', d: ISODate | null) => {
    if (!d) return;
    setStart(null);
    setTyped(range ? { ...typed, [end]: d } : { from: d, to: d });
    const month = monthOf(d);
    if (inside(d) && !months.includes(month))
      setLeft(leftFor(end === 'from' ? addMonths(month, count - 1) : month));
  };
  const step = (n: number) => setLeft(addMonths(left, n));
  /** With the arrow keys out of the month. */
  const leave = (d: ISODate) => {
    if (!inside(d)) return;
    if (!months.includes(monthOf(d))) step(monthOf(d) < left ? -1 : 1);
    requestAnimationFrame(() => box.current?.querySelector<HTMLElement>(`[data-date="${d}"]`)?.focus());
  };

  // `MonthGrid` knows one selected day only; the calendar lays the band over its days itself (`desktop.css`).
  useLayoutEffect(() => {
    for (const el of box.current?.querySelectorAll<HTMLElement>('[data-date]') ?? []) {
      const d = el.dataset.date!;
      const cell = el.parentElement!;
      const at = (s: Span | null) =>
        !s || d < s.from || d > s.to
          ? ''
          : ['in', d === s.from && 'start', d === s.to && 'end'].filter(Boolean).join(' ');
      const [now, over] = [at(span), at(peek)];
      if (now) cell.dataset.span = now;
      else delete cell.dataset.span;
      if (over && !now) cell.dataset.peek = over;
      else delete cell.dataset.peek;
      cell.setAttribute('aria-selected', String(!!now));
      if (inside(d)) el.removeAttribute('aria-disabled');
      else el.setAttribute('aria-disabled', 'true');
    }
  });

  const over = (target: EventTarget) => {
    const d = (target as Element).closest<HTMLElement>('[data-date]')?.dataset.date;
    if (d && d !== hover && inside(d)) setHover(d);
  };
  const field = (end: 'from' | 'to', label: string) => {
    const shown = start ? span[end] : typed[end];
    return (
      <DateField
        label={label}
        value={shown}
        max={null}
        error={inside(shown) ? null : shown < min ? `ab ${fmtDate(min)}` : `bis ${fmtDate(max)}`}
        // Firefox always draws its calendar icon and does not let it be hidden: it needs room of its own.
        className={cn(range ? 'w-44' : 'w-38', '[&_input::-webkit-calendar-picker-indicator]:hidden')}
        onChange={(d) => type(end, d)}
      />
    );
  };
  return (
    <form
      data-date-menu={kind}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) onApply(range ? sorted(typed.from, typed.to) : whole(typed.from));
      }}
    >
      <div className="flex min-h-21 items-start gap-2">
        {range ? (
          <>
            {field('from', 'Von')}
            {field('to', 'Bis')}
          </>
        ) : (
          field('from', kind === 'week' ? 'Woche mit dem Tag' : 'Tag')
        )}
        <Button type="submit" size="field" disabled={!valid} className="mt-5 ml-auto">
          Übernehmen
        </Button>
      </div>
      <div
        ref={box}
        className={cn('grid gap-6', range && 'grid-cols-2')}
        onPointerOver={(e) => over(e.target)}
        onPointerLeave={() => setHover(null)}
        onFocus={(e) => (e.target as Element).matches(':focus-visible') && over(e.target)}
      >
        {months.map((m, i) => (
          // Room for six weeks: while paging the surface keeps its height.
          <div key={i} className="min-h-70 w-70">
            <PeriodNav
              label={<span className="text-sm">{fmtMonth(`${m}-01`)}</span>}
              onPrev={() => step(-1)}
              onNext={() => step(1)}
              prevDisabled={left <= minMonth}
              nextDisabled={months.at(-1)! >= maxMonth}
              className={cn(
                i > 0 && '[&>button:first-child]:invisible',
                i < count - 1 && '[&>button:last-child]:invisible',
              )}
            />
            <MonthWeekdays className="mb-1 text-muted-foreground" />
            <MonthGrid
              month={m}
              marks={marks}
              selected={null}
              today={today}
              variant="dots"
              onPick={pick}
              onLeave={leave}
            />
          </div>
        ))}
      </div>
    </form>
  );
}
