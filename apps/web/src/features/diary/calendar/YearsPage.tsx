import type { Goal, ISODate, Settings } from '@ft/shared';
import { useNavigate, useRouter, useSearch } from '@tanstack/react-router';
import { memo, useCallback } from 'react';
import { Page, Section } from '@/components/Page';
import { YearGrid } from '@/components/YearGrid';
import { useFirstMarkedDay, useMonthMarks } from '@/hooks/calendarData';
import { useGoals, useSettings, useToday } from '@/hooks/data';
import { useAppearance, type WeekMarksPref } from '@/lib/appearance';
import { calendarYears, monthOf, monthsOfYear, yearOf, type Month } from '@/lib/calendar';
import { goBackOr } from '@/lib/history';
import { headBottom, pickMonth, useCalendarScroll } from './calendarScroll';
import { TodayButton } from './TodayButton';
import { useEscapeBack } from './useEscapeBack';

const monthButton = (list: HTMLElement, month: Month) =>
  list.querySelector<HTMLElement>(`[data-month="${month}"]`);

/** The way until a month stands in the middle between the head and the lower edge. */
function toMiddle(list: HTMLElement, month: Month): number {
  const el = monthButton(list, month);
  if (!el) return 0;
  const { top, bottom } = el.getBoundingClientRect();
  return (top + bottom) / 2 - (headBottom() + window.innerHeight) / 2;
}

/**
 * The years of the calendar (`/calendar/years`): a small picture of every month, opened where the months stood
 * (`month`). A tap goes back to the months, on that month.
 */
export function YearsPage() {
  const today = useToday();
  const search = useSearch({ from: '/authed/calendar/years' });
  const date = search.date ?? today;
  const month = search.month ?? monthOf(date);
  const first = useFirstMarkedDay();
  const goals = useGoals();
  const settings = useSettings();
  const { weekMarks: variant } = useAppearance();
  const router = useRouter();
  const navigate = useNavigate();
  const years = calendarYears(today, first ?? null, date);

  const open = (list: HTMLElement) => toMiddle(list, month);
  const todayIn = useCallback(
    (list: HTMLElement) => {
      const r = monthButton(list, monthOf(today))?.getBoundingClientRect();
      return !!r && r.top >= headBottom() && r.bottom <= window.innerHeight;
    },
    [today],
  );
  const { list, view, bringTo } = useCalendarScroll({
    ids: years.map(String),
    at: month.slice(0, 4),
    around: AROUND,
    open,
    target: (cards) => monthButton(cards, month),
    todayIn,
  });

  const goBack = useCallback(
    () =>
      goBackOr(
        router.history,
        1,
        () => void navigate({ to: '/calendar', search: { date: search.date }, replace: true }),
      ),
    [router, navigate, search.date],
  );
  useEscapeBack(goBack);
  const pick = useCallback(
    (m: Month) => {
      pickMonth(m);
      goBack();
    },
    [goBack],
  );
  const leave = useCallback((m: Month) => list.current && monthButton(list.current, m)?.focus(), [list]);

  return (
    <Page
      title="Jahre"
      back
      onBack={goBack}
      actions={
        <TodayButton
          inView={view.todayInView}
          onClick={() => list.current && bringTo(today.slice(0, 4), toMiddle(list.current, monthOf(today)))}
        />
      }
      withTabBar={false}
      className="px-(--calendar-side)"
    >
      <div ref={list}>
        {years.map((year, i) => (
          <YearCard
            key={year}
            year={year}
            near={i >= view.near[0] && i <= view.near[1]}
            selected={yearOf(month) === year ? month : null}
            today={today}
            first={first ?? null}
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

const YearCard = memo(function YearCard({
  year,
  near,
  goals,
  settings,
  ...grid
}: {
  year: number;
  /** Near the view: its months are read. */
  near: boolean;
  selected: Month | null;
  today: ISODate;
  first: ISODate | null;
  variant: WeekMarksPref;
  goals: Goal[] | undefined;
  settings: Settings | undefined;
  onPick: (month: Month) => void;
  onLeave: (month: Month) => void;
}) {
  const marks = useMonthMarks(monthsOfYear(year), near, goals, settings, grid.today);
  return (
    // isolate: one layer in WebKit, as the months' cards.
    <div data-card={year} className="isolate">
      <Section title={<span className="tabular">{year}</span>}>
        <YearGrid year={year} marks={marks} {...grid} />
      </Section>
    </div>
  );
});
