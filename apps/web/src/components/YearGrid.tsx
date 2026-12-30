import { weekdayIndex, type ISODate, type StripMark } from '@ft/shared';
import { memo, useRef, useState, type KeyboardEvent } from 'react';
import { choiceHoverClass } from '@/components/tappable';
import type { WeekMarksPref } from '@/lib/appearance';
import {
  firstOfMonth,
  monthDays,
  monthOf,
  monthsOfYear,
  moveMonth,
  yearOf,
  type Month,
} from '@/lib/calendar';
import { fmtMonth, fmtMonthShort } from '@/lib/format';
import { cn } from '@/lib/utils';

type Marks = ReadonlyMap<ISODate, StripMark>;

/**
 * The twelve months of a year as small pictures, three in a row, in a `Section` of their own. A picture has
 * one dot a day: green in the target, red over it, dark grey under it, blue for training alone, light grey for
 * food without a verdict (`kcalVerdict`); in the look `dots` red means food, as in the week strip. A tap picks the month.
 *
 * One tab stop: the chosen month, else the current one, else January; arrow keys walk through the months,
 * a step out of the year goes to `onLeave`.
 */
export function YearGrid({
  year,
  marks,
  selected,
  today,
  first,
  variant,
  onPick,
  onLeave,
}: {
  year: number;
  /** What the days of each month hold; a month not read yet is missing. */
  marks: ReadonlyMap<Month, Marks>;
  /** The month the calendar stood on. */
  selected: Month | null;
  today: ISODate;
  /** The first day that holds something: the days before it are paler, like the ones ahead. */
  first: ISODate | null;
  variant: WeekMarksPref;
  onPick: (month: Month) => void;
  /** A key led to a month of another year. */
  onLeave?: (month: Month) => void;
}) {
  const grid = useRef<HTMLDivElement>(null);
  const [focused, setFocused] = useState<Month | null>(null);
  const months = monthsOfYear(year);
  const tabStop = [focused, selected, monthOf(today)].find((m) => m && yearOf(m) === year) ?? months[0]!;

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const from = (e.target as HTMLElement).closest<HTMLElement>('[data-month]')?.dataset.month;
    const to = from && !e.altKey && !e.ctrlKey && !e.metaKey ? moveMonth(from, e.key) : null;
    if (!to) return;
    e.preventDefault();
    if (yearOf(to) === year) grid.current?.querySelector<HTMLElement>(`[data-month="${to}"]`)?.focus();
    else onLeave?.(to);
  };

  return (
    <div
      ref={grid}
      role="group"
      aria-label={String(year)}
      className="grid grid-cols-3 px-2 pb-2"
      onKeyDown={onKeyDown}
    >
      {months.map((month) => {
        const current = month === monthOf(today);
        const chosen = month === selected;
        return (
          <button
            key={month}
            type="button"
            data-month={month}
            tabIndex={month === tabStop ? 0 : -1}
            aria-current={chosen ? 'true' : undefined}
            onClick={() => onPick(month)}
            onFocus={() => setFocused(month)}
            className={cn(
              'relative touch-manipulation scroll-mt-20 scroll-mb-8 rounded-md px-2 pt-2 pb-2.5 text-left text-sm font-medium focus-visible:z-10 focus-visible:ring-[3px] focus-visible:ring-focus-ring focus-visible:outline-none',
              chosen ? 'bg-accent inset-ring-2 inset-ring-primary' : cn(choiceHoverClass, 'active:bg-accent'),
            )}
          >
            <span className="sr-only">{monthLabel(month, marks.get(month), variant, current)}</span>
            <span
              aria-hidden
              className={cn(current && 'font-semibold', current && !chosen && 'text-primary')}
            >
              {fmtMonthShort(firstOfMonth(month))}
            </span>
            <MonthPicture
              month={month}
              marks={marks.get(month)}
              today={current ? today : null}
              // Only the months the border lies in care about the day; every other picture keeps its props.
              paleBefore={
                first === null || monthOf(first) > month ? 'all' : monthOf(first) === month ? first : null
              }
              paleAfter={monthOf(today) < month ? 'all' : current ? today : null}
              variant={variant}
            />
          </button>
        );
      })}
    </div>
  );
}

/** "März 2026, 22 Tage im Ziel, 7 über dem Ziel, 1 unter dem Ziel" (in the look without a verdict: the days with food). */
function monthLabel(
  month: Month,
  marks: Marks | undefined,
  variant: WeekMarksPref,
  current: boolean,
): string {
  let food = 0;
  const judged = { ok: 0, over: 0, under: 0 };
  for (const m of marks?.values() ?? []) {
    if (m.food) food++;
    if (m.verdict) judged[m.verdict]++;
  }
  const days = (n: number) => `${n} ${n === 1 ? 'Tag' : 'Tage'}`;
  // The first part carries the word: "2 Tage im Ziel, 1 über dem Ziel".
  const parts =
    variant === 'dots'
      ? []
      : (
          [
            [judged.ok, 'im Ziel'],
            [judged.over, 'über dem Ziel'],
            [judged.under, 'unter dem Ziel'],
          ] as const
        )
          .filter(([n]) => n > 0)
          .map(([n, word], i) => `${i === 0 ? days(n) : n} ${word}`);
  return [
    fmtMonth(firstOfMonth(month)),
    current && 'aktueller Monat',
    ...parts,
    parts.length === 0 && food > 0 && `${days(food)} mit Essen`,
  ]
    .filter(Boolean)
    .join(', ');
}

type Kind = 'ok' | 'over' | 'under' | 'food' | 'plain' | 'training' | 'empty' | 'pale';
const STROKE: Record<Kind, string> = {
  ok: 'stroke-good',
  over: 'stroke-over',
  food: 'stroke-primary',
  under: 'stroke-muted-foreground',
  plain: 'stroke-bar-neutral',
  training: 'stroke-exercise',
  empty: 'stroke-muted-foreground/90',
  pale: 'stroke-muted-foreground/40',
};

function kindOf(mark: StripMark | undefined, variant: WeekMarksPref): Kind | null {
  if (mark?.food) return variant === 'dots' ? 'food' : (mark.verdict ?? 'plain');
  return mark?.training ? 'training' : null;
}

/**
 * One path per colour: a dot is a line of no length with round ends, so a month is a handful of elements and
 * five years draw at once.
 */
const MonthPicture = memo(function MonthPicture({
  month,
  marks,
  today,
  paleBefore,
  paleAfter,
  variant,
}: {
  month: Month;
  marks: Marks | undefined;
  today: ISODate | null;
  paleBefore: ISODate | 'all' | null;
  paleAfter: ISODate | 'all' | null;
  variant: WeekMarksPref;
}) {
  const lead = weekdayIndex(firstOfMonth(month));
  const dots = monthDays(month).map((d, i) => {
    const pale =
      paleBefore === 'all' ||
      paleAfter === 'all' ||
      (!!paleBefore && d < paleBefore) ||
      (!!paleAfter && d > paleAfter);
    return {
      d,
      cx: ((lead + i) % 7) * 10 + 5,
      cy: Math.floor((lead + i) / 7) * 10 + 5,
      kind: kindOf(marks?.get(d), variant) ?? (pale ? 'pale' : 'empty'),
    };
  });
  const paths = new Map<Kind, string>();
  for (const { d, cx, cy, kind } of dots)
    if (d !== today) paths.set(kind, `${paths.get(kind) ?? ''}M${cx} ${cy}h.01`);
  const now = dots.find(({ d }) => d === today);
  return (
    <svg viewBox="0 0 70 60" aria-hidden className="mt-1 block h-auto w-full fill-none" strokeLinecap="round">
      {[...paths].map(([kind, d]) => (
        <path
          key={kind}
          d={d}
          data-kind={kind}
          strokeWidth={isSmall(kind) ? 2.8 : 7.2}
          className={STROKE[kind]}
        />
      ))}
      {now && (
        <>
          {/* Smaller than the others: the circle around it needs the room. */}
          <path
            d={`M${now.cx} ${now.cy}h.01`}
            data-kind={now.kind}
            strokeWidth={isSmall(now.kind) ? 2.8 : 5.6}
            className={STROKE[now.kind]}
          />
          <circle
            cx={now.cx}
            cy={now.cy}
            r={4.6}
            strokeWidth={1.2}
            data-kind="today"
            className="stroke-foreground"
          />
        </>
      )}
    </svg>
  );
});

const isSmall = (kind: Kind) => kind === 'empty' || kind === 'pale';
