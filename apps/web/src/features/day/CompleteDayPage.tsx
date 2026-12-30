import { Callout } from '@/components/Callout';
import {
  bodyProfile,
  currentWeeklyRate,
  dailyDeltaForWeeklyRate,
  fiveWeekForecast,
  get,
  N,
  round,
  sameMealName,
  tdee,
  weightOn,
} from '@ft/shared';
import { Link, useNavigate, useParams, useRouter } from '@tanstack/react-router';
import { IconDone, IconTrendDown, IconTrendUp } from '@/components/icons';
import { notify } from '@/lib/notify';
import { useDb } from '@/app/session';
import { Page, PageMeta, Section, SectionBody } from '@/components/Page';
import { Stat, StatGrid } from '@/components/StatGrid';
import { TextLink } from '@/components/tappable';
import { Button } from '@/components/ui/button';
import { completeDays, reopenDays } from '@/db/notes';
import {
  useCurrentWeight,
  useDayMeals,
  useDayNote,
  useDaySummary,
  useMealChoice,
  useSettings,
} from '@/hooks/data';
import { useExpenditure } from '@/hooks/useExpenditure';
import { useSubmitting } from '@/hooks/useSubmitting';
import { fmt0, fmt1, fmtDayLong } from '@/lib/format';
import { goBackOr } from '@/lib/history';
import { useTrend } from '@/features/progress/photos/hooks';

/** "Tag abschließen" (feature #10): 5-week forecast if every day were like this one. */
export function CompleteDayPage() {
  const { date } = useParams({ from: '/authed/day/$date/complete' });
  const db = useDb();
  const navigate = useNavigate();
  const router = useRouter();
  const { run, busy } = useSubmitting();
  const summary = useDaySummary(date);
  const settings = useSettings();
  const note = useDayNote(date);
  const weight = useCurrentWeight(date);
  // The forecast goes on from the trend as it was known on that day, as the one on "Fortschritt" does.
  const trend = weightOn(useTrend() ?? [], date) ?? weight;
  const expenditure = useExpenditure(date);
  const meals = useDayMeals(date);
  const next = useMealChoice(date, 0, 'new')?.next;
  // The measured expenditure may take longer (a year of days): only the forecast at the end waits for it.
  if (!summary || !settings || note === undefined || !meals || !next)
    return (
      <Page title="Tag abschließen" back withTabBar={false}>
        {null}
      </Page>
    );

  const eaten = get(summary.food, N.kcal);
  const credited = summary.creditedKcal;
  const net = eaten - credited;
  // Maintenance from the person's own data when there is enough of it, else from the profile and
  // this day's weight. Only without a complete profile the goal minus the planned daily delta stands
  // in (wrong once the goal was clamped or edited by hand). Both sides share one basis: training that
  // is not credited stays out of `net` and inside the measured maintenance (`measuredExpenditure`).
  const profile = bodyProfile(settings, weight, date);
  const fromData = expenditure?.estimate?.kcal ?? null;
  const maintenance =
    fromData ??
    (profile
      ? Math.round(tdee(profile, settings.activityLevel))
      : summary.targets.kcal - dailyDeltaForWeeklyRate(currentWeeklyRate(settings, weight)));
  // A standard meal the day does not have while it is far under budget: most likely not logged, not
  // skipped. An old day may still carry the name a standard meal had before it was renamed.
  const emptyMeals = settings.mealNames.filter(
    (name, i) =>
      !meals.some((m) => {
        if (m.entries.length === 0) return false;
        const legacy = settings.legacyMealNames?.[i];
        return sameMealName(m.name, name) || (!!legacy && sameMealName(m.name, legacy));
      }),
  );
  const maybeMissing =
    summary.entryCount > 0 && emptyMeals.length > 0 && eaten < summary.budgetKcal * 0.6 ? emptyMeals : [];
  const forecast =
    trend !== undefined
      ? fiveWeekForecast({ currentWeightKg: trend, netKcal: net, maintenanceKcal: maintenance })
      : null;
  const empty = summary.entryCount === 0;

  // Back to the diary the page was opened from, not a second diary on top of it.
  const leave = () =>
    goBackOr(router.history, 1, () => void navigate({ to: '/', search: { date }, replace: true }));

  async function complete() {
    // Nothing to take back when another device closed the day meanwhile. The toast outlives the page.
    const closed = await completeDays(db, [date]);
    if (closed.length > 0) notify.undo('Tag abgeschlossen', () => void reopenDays(db, closed));
    leave();
  }

  async function reopen() {
    await reopenDays(db, [date]);
    leave();
  }

  return (
    <Page
      title="Tag abschließen"
      back
      footer={
        note?.completedAt ? (
          <Button variant="outline" size="lg" busy={busy} onClick={() => void run(reopen)}>
            Tag wieder öffnen
          </Button>
        ) : (
          <Button size="lg" busy={busy} onClick={() => void run(complete)}>
            <IconDone aria-hidden /> Tag abschließen
          </Button>
        )
      }
    >
      <PageMeta>{fmtDayLong(date)}</PageMeta>
      <Section>
        <SectionBody>
          <StatGrid columns={3}>
            <Stat label="Gegessen" value={fmt0(eaten)} />
            <Stat label="Training" value={`${Math.round(credited) > 0 ? '−' : ''}${fmt0(credited)}`} />
            <Stat label="Ziel" value={fmt0(summary.targets.kcal)} />
          </StatGrid>
        </SectionBody>
      </Section>

      {maybeMissing.length > 0 && (
        // As compact as one line: the state, and the way to fill it in as a text link (44 px area).
        <Section>
          <SectionBody className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 text-sm">
            <p className="text-pretty">
              {maybeMissing.length === 1
                ? `${maybeMissing[0]} ist leer.`
                : `${maybeMissing.join(', ')} sind leer.`}
            </p>
            <TextLink tone="primary" asChild>
              <Link to="/photo" search={{ date, meal: next.slot, dm: 'new', form: true }}>
                Schnell schätzen
              </Link>
            </TextLink>
          </SectionBody>
        </Section>
      )}
      {empty ? (
        <Callout className="mb-4">
          An diesem Tag ist noch nichts eingetragen, die Prognose wäre nicht aussagekräftig.
        </Callout>
      ) : !expenditure ? null : forecast ? (
        <Section>
          <SectionBody className="justify-items-center gap-2 text-center">
            {forecast.deltaKg <= 0 ? (
              <IconTrendDown className="size-8 text-good" aria-hidden />
            ) : (
              <IconTrendUp className="size-8 text-warn" aria-hidden />
            )}
            <p className="text-sm text-muted-foreground text-balance">
              Wenn jeder Tag so wäre wie dieser, würdest du in 5 Wochen etwa so viel wiegen:
            </p>
            <p className="tabular text-stat-xl font-bold">{fmt1(forecast.kg)} kg</p>
            <p className="tabular text-sm text-muted-foreground">
              {round(forecast.deltaKg, 1) > 0 ? '+' : ''}
              {fmt1(round(forecast.deltaKg, 1))} kg gegenüber {fmt1(trend!)} kg
            </p>
            <p className="mt-2 text-xs text-muted-foreground text-pretty">
              Grob gerechnet: (netto {fmt0(net)} − Bedarf {fmt0(maintenance)} kcal) × 35 Tage ÷ 7700 kcal/kg.
              Wasser und Verdauung lassen die Waage täglich schwanken.
              {fromData !== null
                ? ' Der Bedarf stammt aus deinen eigenen Daten (Essen und Wiegungen).'
                : !profile
                  ? ' Der Bedarf ist aus dem Ziel geschätzt; genauer wird es mit vollständigem Profil.'
                  : ''}
            </p>
          </SectionBody>
        </Section>
      ) : (
        <Callout
          className="mb-4"
          actions={
            <Button variant="outline" asChild>
              <Link to="/progress" search={{ log: true }}>
                Gewicht eintragen
              </Link>
            </Button>
          }
        >
          Für die Prognose fehlt dein Gewicht.
        </Callout>
      )}
    </Page>
  );
}
