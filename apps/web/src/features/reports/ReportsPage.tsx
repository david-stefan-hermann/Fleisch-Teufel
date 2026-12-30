import {
  addDays,
  averageMicroTargets,
  dailyRows,
  DEFAULT_MEAL_NAMES,
  endOfMonth,
  exponentialTrend,
  isBlocked,
  isLosing,
  LOSING_FROM_PERCENT,
  TARGET_TO_PERCENT,
  mealsOfEntries,
  periodStats,
  SETTINGS_ID,
  startOfMonth,
  startOfWeek,
  type DailyRow,
  type FoodEntry,
  type ISODate,
} from '@ft/shared';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { IconDownload } from '@/components/icons';
import { useMemo, useState } from 'react';
import { notify } from '@/lib/notify';
import { useDb } from '@/app/session';
import { ChartFrame } from '@/components/ChartFrame';
import { EmptyPlace } from '@/components/EmptyPlace';
import { Footnote } from '@/components/Footnote';
import { Chart } from '@/components/Chart';
import { ChartLegend } from '@/components/ChartLegend';
import { PeriodNav, RangeSwitch } from '@/components/RangeSwitch';
import { mealRecordsFor } from '@/db/diaryMeals';
import { earliestDate } from '@/db/earliest';
import { NutrientBreakdown } from '@/components/NutrientBreakdown';
import { Stat, StatGrid } from '@/components/StatGrid';
import { Field } from '@/components/Field';
import { Page, Section, SectionBody } from '@/components/Page';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useGoals, useSettings, useToday } from '@/hooks/data';
import { useSubmitting } from '@/hooks/useSubmitting';
import { kcalLegend, kcalWord } from '@/lib/kcalChart';
import { fmt0, fmt2, fmtDate, fmtMonth, NO_VALUE } from '@/lib/format';
import { buildChart, METRICS, placeholderRows, type Metric } from './chartData';
import { dailyCsv, shareOrDownloadText, entriesCsv, exerciseCsv, weightsCsv } from './export';

type Range = 'week' | 'month' | '90';
const RANGES: { value: Range; label: string }[] = [
  { value: 'week', label: 'Woche' },
  { value: 'month', label: 'Monat' },
  { value: '90', label: '90 Tage' },
];

function period(
  range: Range,
  end: string,
): { from: string; to: string; label: string; prev: string; next: string } {
  if (range === 'week') {
    const from = startOfWeek(end);
    const to = addDays(from, 6);
    return {
      from,
      to,
      label: `${fmtDate(from)} bis ${fmtDate(to)}`,
      prev: addDays(from, -1),
      next: addDays(to, 7),
    };
  }
  if (range === 'month') {
    const from = startOfMonth(end);
    const to = endOfMonth(end);
    return { from, to, label: fmtMonth(from), prev: addDays(from, -1), next: endOfMonth(addDays(to, 1)) };
  }
  const from = addDays(end, -89);
  return {
    from,
    to: end,
    label: `${fmtDate(from)} bis ${fmtDate(end)}`,
    prev: addDays(end, -90),
    next: addDays(end, 90),
  };
}

const k = (v: number) => `${fmt0(v)} kcal`;
const Y_FROM_ZERO: [number, null] = [0, null];
/** Diary data without anything in it, for a single day. */
const EMPTY_DIARY = { entries: [], diaryMeals: [], exercises: [], weights: [] };
const xRange = (s: { from: string; to: string }): [string, string] => [s.from, s.to];

export function ReportsPage() {
  const search = useSearch({ from: '/authed/reports' });
  const navigate = useNavigate({ from: '/reports' });
  const today = useToday();
  const db = useDb();
  const goals = useGoals();
  const settings = useSettings();
  const range = (['week', 'month', '90'].includes(search.range ?? '') ? search.range : 'week') as Range;
  const metric = (METRICS.some((m) => m.id === search.metric) ? search.metric : 'kcal') as Metric;
  const p = period(range, search.end ?? today);
  const isCurrent = p.to >= today;

  // The result names its period: while another period loads, the old one stays on screen (chart and
  // stats) instead of being recomputed with the wrong entries for a moment.
  const data = useLiveQuery(async () => {
    const [entries, exercises, weights, notes] = await Promise.all([
      db.foodEntries
        .where('date')
        .between(p.from, p.to, true, true)
        .filter((e) => !e.deleted)
        .toArray(),
      db.exerciseEntries
        .where('date')
        .between(p.from, p.to, true, true)
        .filter((e) => !e.deleted)
        .toArray(),
      db.weightEntries.filter((w) => !w.deleted).toArray(),
      db.dayNotes
        .where('date')
        .between(p.from, p.to, true, true)
        .filter((n) => !n.deleted)
        .toArray(),
    ]);
    const diaryMeals = await mealRecordsFor(db, p.from, p.to, entries);
    // The nearest days with food outside the period lead the lines of the chart in and out.
    const [before, after] = await Promise.all([
      db.foodEntries
        .where('date')
        .below(p.from)
        .filter((e) => !e.deleted)
        .last(),
      db.foodEntries
        .where('date')
        .above(p.to)
        .filter((e) => !e.deleted)
        .first(),
    ]);
    const entriesOn = async (e: FoodEntry | undefined) =>
      e ? (await db.foodEntries.where('date').equals(e.date).toArray()).filter((x) => !x.deleted) : [];
    const outside = { before: await entriesOn(before), after: await entriesOn(after) };
    return { from: p.from, to: p.to, entries, diaryMeals, exercises, weights, notes, outside };
  }, [db, p.from, p.to]);
  const shown = data ? { from: data.from, to: data.to } : null;

  const rows: DailyRow[] | null = useMemo(() => {
    if (!data || !goals) return null;
    // Only up to today: future days would count as "not logged".
    const to = data.to > today ? today : data.to;
    if (to < data.from) return [];
    return dailyRows({
      from: data.from,
      to,
      entries: data.entries,
      diaryMeals: data.diaryMeals,
      exercises: data.exercises,
      weights: data.weights,
      goals,
      notes: data.notes,
    });
  }, [data, goals, today]);
  const credit = settings?.addExerciseCalories ?? true;
  const creditSteps = settings?.addStepsCalories !== false;
  const losing = useMemo(() => isLosing(settings), [settings]);
  const edges = useMemo(() => (data ? edgeRows(data.outside) : {}), [data]);
  const trend = useMemo(() => exponentialTrend(data?.weights ?? []), [data]);
  const stats = rows
    ? periodStats(rows, {
        creditExercise: credit,
        creditSteps,
        losing,
        today,
        phases: settings?.waterPhases ?? [],
        weights: data?.weights,
      })
    : null;

  const phaseLeftOut = !!rows?.some((r) => isBlocked(settings?.waterPhases ?? [], r.date));

  const chart = useMemo(() => {
    if (!rows) return null;
    const opts = { creditExercise: credit, creditSteps, losing, today };
    const built = buildChart(rows, metric, opts, { ...edges, trend });
    // Nothing to draw: the unseen chart keeps its height with sample values (`EmptyPlace`).
    if (built.hasData) return built;
    const sample = placeholderRows(rows);
    const level = sample.slice(0, 1).map((r) => ({ date: r.date, kg: r.weightKg! }));
    return { ...buildChart(sample, metric, opts, { trend: level }), hasData: false };
  }, [rows, metric, credit, creditSteps, losing, today, edges, trend]);
  const hasGoal = (goals ?? []).length > 0;
  // Choices live in the URL; the page keeps its scroll position (no "reload" feeling).
  const set = (patch: Partial<{ range: string; end: string; metric: string }>) =>
    void navigate({ search: (s) => ({ ...s, ...patch }), replace: true, resetScroll: false });

  return (
    <Page title="Berichte">
      <div className="mb-4 grid gap-2">
        <RangeSwitch
          label="Zeitraum"
          options={RANGES}
          value={range}
          onChange={(v) => set({ range: v, end: undefined as never })}
        />
        <PeriodNav
          label={p.label}
          onPrev={() => set({ end: p.prev })}
          onNext={() => set({ end: p.next > today ? today : p.next })}
          nextDisabled={isCurrent}
        />
      </div>

      {/* Nothing while the device database is read; another period keeps the old content until then. */}
      {settings && rows && stats && chart && shown && (
        <>
          <Section>
            <SectionBody>
              <StatGrid columns={2}>
                <Stat
                  label="Ø kcal"
                  value={stats.loggedDays ? fmt0(stats.avg.kcal) : NO_VALUE}
                  sub={`Budget Ø ${stats.loggedDays ? fmt0(stats.avgBudgetKcal) : NO_VALUE}`}
                />
                <Stat
                  label="Vollständige Tage"
                  value={`${stats.completeDays}/${stats.days}`}
                  sub={`${stats.daysOnTarget} im Ziel (${losing ? `${LOSING_FROM_PERCENT} bis ${TARGET_TO_PERCENT}` : '±5'} %)`}
                />
                <Stat
                  label="Veränderung"
                  value={
                    stats.weightTrendKg === null
                      ? NO_VALUE
                      : `${stats.weightTrendKg > 0 ? '+' : ''}${fmt2(stats.weightTrendKg)}`
                  }
                  unit={stats.weightTrendKg === null ? undefined : 'kg'}
                  sub={[
                    stats.weightEnd !== null ? `zuletzt ${fmt2(stats.weightEnd)} kg` : 'nicht gewogen',
                    phaseLeftOut && 'ohne Kreatin',
                  ]}
                />
                <Stat
                  label="Training"
                  value={fmt0(stats.trainingMinutes)}
                  unit="Min."
                  sub={[
                    `${fmt0(stats.trainings)} ${stats.trainings === 1 ? 'Training' : 'Trainings'} · ${k(stats.trainingKcal)}`,
                    // No training, but part of the budget. Always there: the page keeps its height.
                    `Schritte ${k(stats.stepsKcal)}`,
                  ]}
                />
              </StatGrid>
            </SectionBody>
            <EmptyPlace note={stats.loggedDays > 0 ? null : 'Keine Einträge in diesem Zeitraum'}>
              <SectionBody divided>
                <NutrientBreakdown
                  variant="day"
                  title="Ø pro Tag"
                  nutrients={stats.avgNutrients}
                  targets={{
                    ...stats.avgTargets,
                    // The budget of the same days, as in "Budget Ø" above.
                    kcal: stats.avgBudgetKcal,
                    micros: averageMicroTargets(
                      goals ?? [],
                      stats.basisDates.length ? stats.basisDates : [shown.to],
                    ),
                  }}
                  kcalOver={stats.avgVerdict === 'over'}
                />
              </SectionBody>
              <Footnote className="px-4 pb-4">
                {/* Without a logged day the line is unseen and only keeps its place, in its usual length. */}
                {stats.basis === 'complete' || stats.loggedDays === 0
                  ? `Ø über ${fmt0(stats.completeDays)} ${stats.completeDays === 1 ? 'vollständigen Tag' : 'vollständige Tage'}${losing ? '' : ' (abgeschlossen oder ab 2 Mahlzeiten)'}`
                  : `Ø über ${fmt0(stats.loggedDays)} ${stats.loggedDays === 1 ? 'Tag' : 'Tage'} mit Einträgen, kein vollständiger Tag`}
              </Footnote>
            </EmptyPlace>
          </Section>

          <Section title="Verlauf">
            <SectionBody>
              <Field label="Kennzahl">
                {(labelId) => (
                  <Select value={metric} onValueChange={(v) => set({ metric: v })}>
                    <SelectTrigger id="metric" className="w-full" aria-labelledby={labelId}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {METRICS.map((m) => (
                        <SelectItem key={m.id} value={m.id}>
                          {m.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </Field>
            </SectionBody>
            <ChartFrame>
              <EmptyPlace note={chart.hasData ? null : 'Keine Daten in diesem Zeitraum'}>
                <Chart
                  xRange={xRange(shown)}
                  data={chart.data}
                  series={chart.series}
                  title={`${METRICS.find((m) => m.id === metric)!.label} ${p.label}`}
                  // Bars and grams from 0, the weight around its values as on "Fortschritt".
                  yRange={metric === 'weight' ? undefined : (chart.kcal?.range ?? Y_FROM_ZERO)}
                  words={
                    chart.kcal && {
                      label: 'Urteil',
                      values: chart.kcal.verdicts.map((v) => v && kcalWord(v, hasGoal)),
                    }
                  }
                />
                {/* "Budget" stands in the legend of the chart with its value. */}
                {chart.kcal && (
                  <ChartLegend
                    layout="inline"
                    aria-label="Farben"
                    className="mt-1 px-2"
                    items={kcalLegend(hasGoal)}
                  />
                )}
              </EmptyPlace>
            </ChartFrame>
          </Section>

          <ExportSection from={p.from} to={p.to > today ? today : p.to} today={today} rows={rows} />
        </>
      )}
    </Page>
  );
}

/** The nearest days with food before and after the period, which lead the lines in and out (`buildChart`). */
function edgeRows({ before, after }: { before: FoodEntry[]; after: FoodEntry[] }): {
  before?: DailyRow;
  after?: DailyRow;
} {
  const row = (entries: FoodEntry[]) => {
    const date = entries[0]?.date;
    return date ? dailyRows({ ...EMPTY_DIARY, goals: [], entries, from: date, to: date })[0] : undefined;
  };
  return { before: row(before), after: row(after) };
}

function ExportSection({
  from,
  to,
  today,
  rows,
}: {
  from: string;
  to: string;
  today: ISODate;
  rows: DailyRow[];
}) {
  const db = useDb();
  const [scope, setScope] = useState<'period' | 'all'>('period');
  const [dialect, setDialect] = useState<'excel-de' | 'standard'>('excel-de');
  const suffix = scope === 'all' ? 'gesamt' : `${from}_${to}`;
  const { busy, run, active } = useSubmitting();
  type Kind = 'entries' | 'daily' | 'weights' | 'exercise';
  const exportButton = (kind: Kind, label: string) => (
    <Button
      variant="outline"
      disabled={busy}
      busy={active === kind}
      onClick={() => void run(() => exportCsv(kind), kind)}
    >
      <IconDownload aria-hidden /> {label}
    </Button>
  );

  async function exportCsv(kind: Kind) {
    const inDates = <T extends { date: string }>(list: T[]) =>
      list.filter((x) => scope === 'all' || (x.date >= from && x.date <= to));
    const inRange = <T extends { date: string; deleted: boolean }>(list: T[]) =>
      inDates(list).filter((x) => !x.deleted);
    let csv: string;
    if (kind === 'entries') {
      const [entries, records, settings] = await Promise.all([
        db.foodEntries.toArray().then(inDates),
        // All days: an entry can name a meal of another day (moved by an older app).
        db.diaryMeals.toArray(),
        db.settings.get(SETTINGS_ID),
      ]);
      // The meals as the diary shows them: old days keep the names they had before a rename.
      const meals = mealsOfEntries({
        entries,
        records,
        names: settings?.legacyMealNames ?? settings?.mealNames ?? DEFAULT_MEAL_NAMES,
      });
      csv = entriesCsv(inRange(entries), (e) => meals.get(e.id), dialect);
    } else if (kind === 'weights') csv = weightsCsv(inRange(await db.weightEntries.toArray()), dialect);
    else if (kind === 'exercise')
      csv = exerciseCsv(
        inRange(await db.exerciseEntries.toArray()),
        dialect,
        new Map((await db.exerciseTemplates.toArray()).map((t) => [t.id, t.name])),
      );
    else {
      let r = rows;
      if (scope === 'all') {
        // Everything: from the first record of any kind up to today, whatever period is shown.
        const first = (await earliestDate(db)) ?? today;
        r = dailyRows({
          from: first < today ? first : today,
          to: today,
          entries: await db.foodEntries.filter((e) => !e.deleted).toArray(),
          diaryMeals: await db.diaryMeals.toArray(),
          exercises: await db.exerciseEntries.filter((e) => !e.deleted).toArray(),
          weights: await db.weightEntries.filter((w) => !w.deleted).toArray(),
          goals: await db.goals.filter((x) => !x.deleted).toArray(),
          notes: await db.dayNotes.filter((n) => !n.deleted).toArray(),
        });
      }
      const settings = await db.settings.get(SETTINGS_ID);
      csv = dailyCsv(r, dialect, {
        creditExercise: settings?.addExerciseCalories ?? true,
        creditSteps: settings?.addStepsCalories !== false,
        losing: isLosing(settings),
        today,
      });
    }
    const name = { entries: 'eintraege', daily: 'tage', weights: 'gewicht', exercise: 'training' }[kind];
    if (await shareOrDownloadText(`fleisch-teufel_${name}_${suffix}.csv`, csv))
      notify.success('CSV erstellt');
  }

  return (
    <Section title="Export (CSV)">
      <SectionBody>
        <Field label="Umfang">
          {(labelId) => (
            <RangeSwitch
              aria-labelledby={labelId}
              options={[
                { value: 'period', label: 'Zeitraum' },
                { value: 'all', label: 'Alles' },
              ]}
              value={scope}
              onChange={setScope}
            />
          )}
        </Field>
        <Field
          label="Format"
          hint={dialect === 'excel-de' ? 'Semikolon, Dezimalkomma' : 'Komma, Dezimalpunkt'}
        >
          {(labelId) => (
            <RangeSwitch
              aria-labelledby={labelId}
              options={[
                { value: 'excel-de', label: 'Excel' },
                { value: 'standard', label: 'Standard' },
              ]}
              value={dialect}
              onChange={setDialect}
            />
          )}
        </Field>
        <div className="grid grid-cols-2 gap-2">
          {exportButton('entries', 'Einträge')}
          {exportButton('daily', 'Tageswerte')}
          {exportButton('weights', 'Gewicht')}
          {exportButton('exercise', 'Training')}
        </div>
      </SectionBody>
    </Section>
  );
}
