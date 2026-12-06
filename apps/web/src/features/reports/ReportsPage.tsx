import {
  addDays,
  dailyRows,
  DEFAULT_MEAL_NAMES,
  endOfMonth,
  mealsOfEntries,
  periodStats,
  SETTINGS_ID,
  startOfMonth,
  startOfWeek,
  targetsForDate,
  type DailyRow,
  type ISODate,
} from '@ft/shared';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronLeft, ChevronRight, Download } from 'lucide-react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { useDb } from '@/app/session';
import { Chart } from '@/components/Chart';
import { mealRecordsFor } from '@/db/diaryMeals';
import { earliestDate } from '@/db/earliest';
import { NutrientBreakdown } from '@/components/NutrientBreakdown';
import { Page, Section } from '@/components/Page';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { useGoals, useSettings, useToday } from '@/hooks/data';
import { fmt0, fmt2, fmtDate, fmtMonth, NO_VALUE } from '@/lib/format';
import { buildChart, METRICS, type Metric } from './chartData';
import { dailyCsv, shareOrDownloadText, entriesCsv, exerciseCsv, weightsCsv } from './export';

type Range = 'week' | 'month' | '90';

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
    return { from: p.from, to: p.to, entries, diaryMeals, exercises, weights, notes };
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
  const stats = rows
    ? periodStats(rows, { creditExercise: credit, creditSteps, today, phases: settings?.waterPhases ?? [] })
    : null;

  const chart = useMemo(
    () => (rows ? buildChart(rows, metric, credit, creditSteps, today) : null),
    [rows, metric, credit, creditSteps, today],
  );
  // Choices live in the URL; the page keeps its scroll position (no "reload" feeling).
  const set = (patch: Partial<{ range: string; end: string; metric: string }>) =>
    void navigate({ search: (s) => ({ ...s, ...patch }), replace: true, resetScroll: false });

  return (
    <Page title="Berichte">
      <div className="mb-4 grid gap-3">
        <ToggleGroup
          type="single"
          variant="outline"
          value={range}
          onValueChange={(v) => v && set({ range: v, end: undefined as never })}
          className="w-full"
        >
          <ToggleGroupItem value="week" className="flex-1">
            Woche
          </ToggleGroupItem>
          <ToggleGroupItem value="month" className="flex-1">
            Monat
          </ToggleGroupItem>
          <ToggleGroupItem value="90" className="flex-1">
            90 Tage
          </ToggleGroupItem>
        </ToggleGroup>
        <div className="flex items-center justify-between">
          <Button
            variant="ghost"
            size="icon"
            aria-label="Vorheriger Zeitraum"
            onClick={() => set({ end: p.prev })}
          >
            <ChevronLeft aria-hidden />
          </Button>
          <span className="font-medium">{p.label}</span>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Nächster Zeitraum"
            disabled={isCurrent}
            onClick={() => set({ end: p.next > today ? today : p.next })}
          >
            <ChevronRight aria-hidden />
          </Button>
        </div>
      </div>

      {stats && (
        <Section>
          <dl className="tabular grid grid-cols-2 gap-x-2 gap-y-4 p-4 pb-3.5 text-center">
            <Stat
              label="Ø kcal"
              value={stats.loggedDays ? fmt0(stats.avg.kcal) : NO_VALUE}
              sub={`Budget Ø ${stats.loggedDays ? fmt0(stats.avgBudgetKcal) : NO_VALUE}`}
            />
            <Stat
              label="Vollständige Tage"
              value={`${stats.completeDays}/${stats.days}`}
              sub={`${stats.daysOnTarget} im Ziel (±10 %)`}
            />
            <Stat
              label="Trend"
              value={
                stats.weightTrendKg === null
                  ? NO_VALUE
                  : `${stats.weightTrendKg > 0 ? '+' : ''}${fmt2(stats.weightTrendKg)} kg`
              }
              sub={stats.weightEnd !== null ? `${fmt2(stats.weightEnd)} kg` : 'keine Werte'}
            />
            <Stat
              label="Training"
              value={`${fmt0(stats.totalExerciseMinutes)} Min.`}
              sub={k(stats.totalExerciseKcal)}
            />
          </dl>
          {stats.loggedDays > 0 && (
            <NutrientBreakdown
              variant="day"
              className="mx-4 border-t border-border/70 pt-3.5"
              title="Ø pro Tag"
              nutrients={stats.avgNutrients}
              targets={{ ...stats.avgTargets, micros: targetsForDate(goals ?? [], p.to).micros }}
            />
          )}
          <p className="px-4 pt-2.5 pb-3 text-xs text-muted-foreground text-pretty">
            {stats.basis === 'complete'
              ? `Durchschnitte über vollständige Tage (abgeschlossen oder mindestens zwei Mahlzeiten).${
                  stats.loggedDays > stats.completeDays
                    ? ` ${stats.loggedDays - stats.completeDays} ${stats.loggedDays - stats.completeDays === 1 ? 'Tag' : 'Tage'} nur zum Teil erfasst, ${stats.loggedDays - stats.completeDays === 1 ? 'zählt' : 'zählen'} nicht mit.`
                    : ''
                }`
              : 'Noch kein vollständiger Tag im Zeitraum (zwei Mahlzeiten oder „Tag abschließen“): Durchschnitte über alle Tage mit Einträgen.'}
          </p>
        </Section>
      )}

      <Section
        title={
          <div className="grid gap-1.5">
            <Label htmlFor="metric" className="sr-only">
              Kennzahl
            </Label>
            <Select value={metric} onValueChange={(v) => set({ metric: v })}>
              <SelectTrigger id="metric" className="w-56">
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
          </div>
        }
      >
        <div className="px-2 pb-3">
          {chart && chart.hasData && shown ? (
            <Chart
              xRange={xRange(shown)}
              data={chart.data}
              series={chart.series}
              title={`${METRICS.find((m) => m.id === metric)!.label} ${p.label}`}
              yRange={Y_FROM_ZERO}
            />
          ) : (
            <p className="p-4 text-sm text-muted-foreground">Keine Daten in diesem Zeitraum.</p>
          )}
        </div>
      </Section>

      <ExportSection from={p.from} to={p.to > today ? today : p.to} today={today} rows={rows} />
    </Page>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="truncate text-lg font-semibold">{value}</dd>
      {sub && <dd className="truncate text-[11px] text-muted-foreground">{sub}</dd>}
    </div>
  );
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
  rows: DailyRow[] | null;
}) {
  const db = useDb();
  const [scope, setScope] = useState<'period' | 'all'>('period');
  const [dialect, setDialect] = useState<'excel-de' | 'standard'>('excel-de');
  const suffix = scope === 'all' ? 'gesamt' : `${from}_${to}`;

  async function run(kind: 'entries' | 'daily' | 'weights' | 'exercise') {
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
      let r = rows ?? [];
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
      csv = dailyCsv(r, dialect, today);
    }
    const name = { entries: 'eintraege', daily: 'tage', weights: 'gewicht', exercise: 'training' }[kind];
    if (await shareOrDownloadText(`fleisch-teufel_${name}_${suffix}.csv`, csv)) toast.success('CSV erstellt');
  }

  return (
    <Section title="Export (CSV)">
      <div className="grid gap-3 px-4 pb-4">
        <div className="grid grid-cols-2 gap-3">
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            value={scope}
            onValueChange={(v) => v && setScope(v as typeof scope)}
          >
            <ToggleGroupItem value="period" className="flex-1">
              Zeitraum
            </ToggleGroupItem>
            <ToggleGroupItem value="all" className="flex-1">
              Alles
            </ToggleGroupItem>
          </ToggleGroup>
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            value={dialect}
            onValueChange={(v) => v && setDialect(v as typeof dialect)}
          >
            <ToggleGroupItem value="excel-de" className="flex-1" title="Semikolon, Dezimalkomma">
              Excel
            </ToggleGroupItem>
            <ToggleGroupItem value="standard" className="flex-1" title="Komma, Dezimalpunkt">
              Standard
            </ToggleGroupItem>
          </ToggleGroup>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="outline" onClick={() => void run('entries')}>
            <Download aria-hidden /> Einträge
          </Button>
          <Button variant="outline" onClick={() => void run('daily')}>
            <Download aria-hidden /> Tageswerte
          </Button>
          <Button variant="outline" onClick={() => void run('weights')}>
            <Download aria-hidden /> Gewicht
          </Button>
          <Button variant="outline" onClick={() => void run('exercise')}>
            <Download aria-hidden /> Training
          </Button>
        </div>
      </div>
    </Section>
  );
}
