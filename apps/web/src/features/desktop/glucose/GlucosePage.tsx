import { addDays, dayStartOf, toCsv, type ISODate } from '@ft/shared';
import { useEffect, useMemo, useState } from 'react';
import { useDb, useFeatures } from '@/app/session';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { DashGrid } from '@/components/desktop/DashGrid';
import { DesktopPage } from '@/components/desktop/DesktopPage';
import { usePeriod } from '@/components/desktop/period';
import { trailed, useArrival, type Arrival } from '@/components/desktop/trail';
import { Footnote } from '@/components/Footnote';
import { HeadMenu } from '@/components/HeadMenu';
import { IconAccess, IconDownload, IconGlucose, IconWarning } from '@/components/icons';
import { EmptyState } from '@/components/Page';
import { RangeSwitch } from '@/components/RangeSwitch';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { downloadText } from '@/features/reports/export';
import { useDelayed } from '@/hooks/useDelayed';
import { errorMessage } from '@/lib/api';
import { dayStartHour } from '@/lib/day';
import { fmtDate, fmtDayDot, fmtTime } from '@/lib/format';
import { refreshGlucoseStatus, useGlucoseStatus } from '@/lib/glucose';
import { notify } from '@/lib/notify';
import { DeskGate, useDesk } from '../data/deskData';
import { useShell } from '../frame/shellContext';
import { DayView } from './DayView';
import { askedAt, useGlucoseHistory, type GlucoseHistoryState, type Held } from './history';
import { MealPanel } from './MealPanel';
import { mealCurvesOf, type MealCurve } from './meals';
import { MealsView } from './MealsView';
import { Overview } from './Overview';
import { BEFORE, dayStartAt, glucoseDays } from './readings';

type View = 'overview' | 'meals';
const VIEWS = [
  { value: 'overview', label: 'Übersicht' },
  { value: 'meals', label: 'Mahlzeiten' },
] as const;
/** Part of the browser history, like the period. */
const shownView = trailed<View>('glucose.view', 'overview', {
  path: '/glucose',
  fits: (v) => VIEWS.some((o) => o.value === v),
});
/** So far before the period the table of a rare meal looks for more of them. */
const EARLIER_DAYS = 90;
/** Held after the first answer, so every length of the period shows at once. */
const AHEAD_DAYS = 372;

/**
 * Glucose beside the food. "Übersicht": all days on each other, below them each by itself; for one day its curve with the
 * meals. "Mahlzeiten": the same meal on different days. Only what the sensor measured and the diary says: no dose, no
 * advice, no verdict.
 */
export function GlucosePage() {
  if (useFeatures().bolus) return <Glucose />;
  return (
    <DesktopPage title="Blutzucker">
      <EmptyState icon={<IconGlucose />} title="Für dieses Konto nicht verfügbar" />
    </DesktopPage>
  );
}

function Glucose() {
  const view = shownView.use();
  const { from, today } = usePeriod();
  const startHour = dayStartOf(dayStartHour());
  const begin = view === 'meals' ? addDays(from, -EARLIER_DAYS) : from;
  const needed = dayStartAt(begin, startHour) - BEFORE * 60_000;
  const history = useGlucoseHistory(needed, dayStartAt(addDays(today, -AHEAD_DAYS), startHour));
  const { held } = history;
  const some = held !== null && held.first !== null;
  return (
    <DesktopPage
      title="Blutzucker"
      period="single"
      actions={<Actions history={history} startHour={startHour} />}
      toolbar={
        some && (
          <>
            <RangeSwitch
              label="Ansicht"
              options={VIEWS}
              value={view}
              onChange={(v) => shownView.set(v)}
              className="w-72"
            />
            {history.error !== null && <Stale held={held} error={history.error} onRetry={history.retry} />}
          </>
        )
      }
    >
      <DeskGate>
        {some && held.from <= needed ? (
          <Content held={held} view={view} startHour={startHour} />
        ) : (
          <Without history={history} />
        )}
      </DeskGate>
    </DesktopPage>
  );
}

function Content({ held, view, startHour }: { held: Held; view: View; startHour: number }) {
  const desk = useDesk();
  const { from, to, days: count, showDay } = usePeriod();
  // After back or forward an open window is closed: it belonged to what showed before.
  const arrival = useArrival();
  const [opened, setOpened] = useState<{ id: string; date: ISODate; on: Arrival } | null>(null);
  const single = count === 1;
  // Before the first reading there was no sensor: those days are not "without values".
  const firstAt = held.first!;
  const days = useMemo(() => {
    const list = glucoseDays(held, from, to, startHour);
    return single ? list : list.filter((d) => d.end > firstAt);
  }, [held, from, to, startHour, single, firstAt]);
  const meals = useMemo(() => {
    const first = view === 'meals' ? addDays(from, -EARLIER_DAYS) : from;
    if (view !== 'meals' && !single) return [];
    return desk
      .rowsIn(first, to)
      .flatMap((r) => mealCurvesOf(desk, held, r.date))
      .filter((m) => single || m.at >= firstAt);
  }, [desk, held, from, to, view, single, firstAt]);
  const open =
    opened?.on === arrival
      ? mealCurvesOf(desk, held, opened.date).find((m) => m.id === opened.id)
      : undefined;
  const onMeal = (m: MealCurve) => setOpened({ id: m.id, date: m.date, on: arrival });
  const onDay = (date: ISODate) => {
    // The day is a new page and begins at the top, also from the end of "Tag für Tag".
    showDay(date, 0);
    shownView.set('overview');
    setOpened(null);
  };
  return (
    <>
      <DashGrid>
        {view === 'meals' ? (
          <MealsView meals={meals} from={from} picked={open?.id ?? null} onMeal={onMeal} />
        ) : single ? (
          <DayView
            key={from}
            held={held}
            day={days[0]!}
            meals={meals}
            picked={open?.id ?? null}
            onMeal={onMeal}
          />
        ) : (
          <Overview held={held} days={days} startHour={startHour} onDay={onDay} />
        )}
      </DashGrid>
      {open && (
        <MealPanel
          meal={open}
          onClose={() => setOpened(null)}
          onDay={view === 'overview' && single ? undefined : () => onDay(open.date)}
        />
      )}
    </>
  );
}

/** Nothing to show: on the way, no answer, no access or no reading yet. */
function Without({ history: { held, error, retry } }: { history: GlucoseHistoryState }) {
  const db = useDb();
  const { openPhone } = useShell();
  const status = useGlucoseStatus();
  const waiting = useDelayed(error === null && held?.first !== null);
  useEffect(() => void refreshGlucoseStatus(db), [db]);
  if (error !== null && held?.first !== null)
    return (
      <EmptyState icon={<IconWarning />} title={errorMessage(error)}>
        <Button variant="outline" onClick={retry}>
          Erneut versuchen
        </Button>
      </EmptyState>
    );
  if (held?.first !== null)
    return (
      waiting && (
        <div aria-busy="true" className="grid gap-[var(--page-gap)]">
          <span role="status" className="sr-only">
            Lädt…
          </span>
          <Skeleton className="h-32 rounded-lg" />
          <Skeleton className="h-128 rounded-lg" />
        </div>
      )
    );
  if (status === undefined) return null;
  return (
    <EmptyState
      icon={<IconGlucose />}
      title={status?.configured === false ? 'Kein Zugang eingerichtet' : 'Noch keine Werte'}
    >
      <Button
        variant={status?.configured === false ? 'default' : 'outline'}
        onClick={() => openPhone({ to: '/settings/glucose' })}
      >
        {status?.configured === false ? 'Zugang einrichten' : 'Zugang ansehen'}
      </Button>
    </EmptyState>
  );
}

/** The last state stays while the server does not answer; it stands beside the view, so nothing moves. */
function Stale({ held, error, onRetry }: { held: Held; error: unknown; onRetry: () => void }) {
  const { today } = usePeriod();
  const at = askedAt(held);
  const start = dayStartAt(today, dayStartOf(dayStartHour()));
  return (
    <div role="status" className="flex items-center gap-2">
      <Footnote icon={<IconWarning className="text-warn-text" />} size="sm">
        {errorMessage(error)}, Stand {at < start ? `${fmtDayDot(isoOf(at))} ` : ''}
        {fmtTime(at)}
      </Footnote>
      <Button variant="ghost" size="sm" onClick={onRetry}>
        Erneut versuchen
      </Button>
    </div>
  );
}

const two = (n: number) => String(n).padStart(2, '0');
const isoOf = (at: number): ISODate => {
  const d = new Date(at);
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
};

function Actions({ history, startHour }: { history: GlucoseHistoryState; startHour: number }) {
  const { openPhone } = useShell();
  const { from, to } = usePeriod();
  const { held, deleteAll } = history;
  const none = held === null || held.first === null;
  const download = () => {
    const rows = glucoseDays(held!, from, to, startHour).flatMap((d) => d.readings);
    if (!rows.length) return notify.error('Keine Werte in diesem Zeitraum');
    const text = toCsv(rows, [
      { header: 'Datum', value: (r) => fmtDate(isoOf(r.at)) },
      { header: 'Uhrzeit', value: (r) => fmtTime(r.at) },
      { header: 'Blutzucker (mmol/l)', value: (r) => r.mmol },
      { header: 'Blutzucker (mg/dl)', value: (r) => r.mgdl },
    ]);
    downloadText(`blutzucker-${from}-${to}.csv`, text);
  };
  return (
    <HeadMenu
      label="Aktionen für Blutzucker"
      items={[
        {
          kind: 'view',
          icon: IconAccess,
          label: 'Zugang',
          onSelect: () => openPhone({ to: '/settings/glucose' }),
        },
        {
          kind: 'view',
          icon: IconDownload,
          label: 'Zeitraum als CSV',
          disabled: none || held.from > dayStartAt(from, startHour),
          onSelect: download,
        },
        {
          kind: 'destructive',
          label: 'Alle Werte löschen',
          disabled: none,
          dialog: (state) => (
            <ConfirmDialog
              {...state}
              title="Alle Blutzuckerwerte löschen?"
              description="Alle Messwerte dieses Kontos werden endgültig vom Server gelöscht. Neue Werte kommen weiter an, solange der Zugang besteht."
              confirmLabel="Endgültig löschen"
              destructive
              onConfirm={async () => {
                await deleteAll();
                notify.success('Blutzuckerwerte gelöscht');
              }}
            />
          ),
        },
      ]}
    />
  );
}
