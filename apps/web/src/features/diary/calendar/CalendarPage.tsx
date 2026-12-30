import type { Goal, ISODate, Settings } from '@ft/shared';
import { Link, useNavigate, useRouter, useSearch } from '@tanstack/react-router';
import { memo, useCallback, useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { MonthGrid, MONTH_ROW, MonthWeekdays } from '@/components/MonthGrid';
import { Page, Section } from '@/components/Page';
import { InlineTarget, RowArrow } from '@/components/tappable';
import { useFirstMarkedDay, useMonthMarks } from '@/hooks/calendarData';
import { useGoals, useSettings, useToday } from '@/hooks/data';
import { useAppearance, type WeekMarksPref } from '@/lib/appearance';
import { calendarYears, firstOfMonth, monthOf, monthRows, monthsOfYear, type Month } from '@/lib/calendar';
import { fmtMonthName } from '@/lib/format';
import { goBackOr } from '@/lib/history';
import { headBottom, pickedMonth, pickMonth, useCalendarScroll } from './calendarScroll';
import { TodayButton } from './TodayButton';
import { useEscapeBack } from './useEscapeBack';

/** What of the next month shows below the month the calendar opens at. */
const PEEK = 56;
/** The space between the head and a month that stands at its top. */
const GAP = 16;

const cardOf = (list: HTMLElement, month: Month) => list.querySelector<HTMLElement>(`[data-card="${month}"]`);

/** The way until a month's card stands right under the head. */
function toStart(card: HTMLElement): number {
  return card.getBoundingClientRect().top - headBottom() - GAP;
}

/** The way until it ends at the lower edge: the months before it fill the screen, not empty days ahead. */
function toEnd(card: HTMLElement): number {
  return Math.min(card.getBoundingClientRect().bottom - window.innerHeight + PEEK, toStart(card));
}

/** Whether the row of `date` stands between the head and the lower edge (computed: its days may not be drawn yet). */
function dayInView(list: HTMLElement, date: ISODate): boolean {
  const days = cardOf(list, monthOf(date))?.querySelector('[data-days]');
  if (!days) return false;
  const row = monthRows(monthOf(date)).findIndex((week) => week.includes(date));
  const top = days.getBoundingClientRect().top + row * MONTH_ROW;
  return top >= headBottom() && top + MONTH_ROW <= window.innerHeight;
}

/**
 * The calendar of the diary (`/calendar`): every month of whole years below each other, each day drawn like in
 * the week strip. A tap on a day opens it in the diary in place of the calendar; the year in the head opens
 * the years as pictures (`YearsPage`).
 */
export function CalendarPage() {
  const today = useToday();
  const { date: param } = useSearch({ from: '/authed/calendar' });
  const date = param ?? today;
  const first = useFirstMarkedDay();
  const goals = useGoals();
  const settings = useSettings();
  const { weekMarks: variant } = useAppearance();
  const router = useRouter();
  const navigate = useNavigate();
  // Picked under "Jahre" just now: that month stands under the head.
  const [picked] = useState(pickedMonth);
  useEffect(() => pickMonth(null), []);
  // Not waited for: years before the usual ones are put on top once known, and the view stays (`useCalendarScroll`).
  const months = calendarYears(today, first ?? null, date).flatMap(monthsOfYear);
  const at = picked ?? monthOf(date);

  const open = (list: HTMLElement) => {
    const card = cardOf(list, at);
    return card ? (picked ? toStart(card) : toEnd(card)) : 0;
  };
  const todayIn = useCallback((list: HTMLElement) => dayInView(list, today), [today]);
  const { list, view, measure, bringTo } = useCalendarScroll({
    ids: months,
    at,
    fresh: picked !== null,
    around: AROUND,
    open,
    target: (cards) =>
      picked
        ? (cardOf(cards, picked)?.querySelector<HTMLElement>('[data-date][tabindex="0"]') ?? null)
        : cards.querySelector<HTMLElement>(`[data-date="${date}"]`),
    todayIn,
  });
  const current = months[view.current] ?? at;

  const goBack = useCallback(
    () =>
      goBackOr(router.history, 1, () => void navigate({ to: '/', search: { date: param }, replace: true })),
    [router, navigate, param],
  );
  useEscapeBack(goBack);
  const pick = useCallback(
    (d: ISODate) => {
      // The day already shown: the calendar just closes. Another one takes its place in the history, so back
      // leads to the day shown before, never into the calendar.
      if (d === date) goBack();
      else void navigate({ to: '/', search: { date: d === today ? undefined : d }, replace: true });
    },
    [date, today, goBack, navigate],
  );
  const showToday = () => {
    const card = list.current && cardOf(list.current, monthOf(today));
    if (card) bringTo(monthOf(today), toEnd(card));
  };
  // An arrow key left the month. Its neighbour is filled as long as the focus is near the view; when the page was
  // scrolled away meanwhile, it comes back to the focus.
  const leave = useCallback(
    (d: ISODate) => {
      const card = list.current && cardOf(list.current, monthOf(d));
      if (!card) return;
      const day = () => card.querySelector<HTMLElement>(`[data-date="${d}"]`);
      if (!day()) {
        window.scrollBy({ top: toStart(card), behavior: 'instant' });
        flushSync(measure);
      }
      day()?.focus();
    },
    [list, measure],
  );

  return (
    <Page
      title={
        <InlineTarget asChild className="tabular mr-0">
          <Link to="/calendar/years" search={{ date: param, month: current }}>
            {current.slice(0, 4)}
            <span className="sr-only">, Jahre</span>
            <RowArrow icon="down" />
          </Link>
        </InlineTarget>
      }
      docTitle="Kalender"
      back
      onBack={goBack}
      actions={<TodayButton inView={view.todayInView} onClick={showToday} />}
      headerExtra={<MonthWeekdays className="-mx-[calc(1rem-var(--calendar-side))]" />}
      withTabBar={false}
      className="px-(--calendar-side)"
    >
      <div ref={list}>
        {months.map((month, i) => (
          <MonthCard
            key={month}
            month={month}
            filled={i >= view.near[0] && i <= view.near[1]}
            selected={monthOf(date) === month ? date : null}
            today={today}
            variant={variant}
            goals={goals}
            settings={settings}
            onPick={pick}
            onLeave={leave}
          />
        ))}
      </div>
    </Page>
  );
}

const AROUND = [1, 1] as const;

const MonthCard = memo(function MonthCard({
  month,
  filled,
  ...days
}: DaysProps & {
  /** Near the view: the days are drawn and read. Else their place stands empty at the same height. */
  filled: boolean;
}) {
  return (
    // isolate: over the fixed page pattern WebKit gives every positioned box of a page a layer of its own (hundreds
    // of days: half a second a month while scrolling); inside a stacking context the card is one.
    <div data-card={month} className="isolate">
      {/* A title of its own make: sixty running names would each measure themselves. */}
      <Section title={<span>{fmtMonthName(firstOfMonth(month))}</span>} subtitle={month.slice(0, 4)}>
        <div data-days="" className="pb-1.5">
          {filled ? (
            <MonthDays month={month} {...days} />
          ) : (
            <div style={{ height: monthRows(month).length * MONTH_ROW }} />
          )}
        </div>
      </Section>
    </div>
  );
});

interface DaysProps {
  month: Month;
  selected: ISODate | null;
  today: ISODate;
  variant: WeekMarksPref;
  goals: Goal[] | undefined;
  settings: Settings | undefined;
  onPick: (date: ISODate) => void;
  onLeave: (date: ISODate) => void;
}

function MonthDays({ month, goals, settings, ...grid }: DaysProps) {
  const marks = useMonthMarks([month], true, goals, settings, grid.today);
  return <MonthGrid month={month} marks={marks.get(month)} {...grid} />;
}
