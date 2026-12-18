import {
  addDays,
  bmi,
  dayId,
  DEFAULT_WEIGHT_RANGE,
  DEFAULT_WEIGHT_STEP,
  exponentialTrend,
  dateRange,
  isBlocked,
  phaseAdjustedTrend,
  phaseSpan,
  movingAverage,
  round,
  type WeightEntry,
} from '@ft/shared';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { CalendarDays, Monitor, Plus, Scale } from 'lucide-react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { DisclosureRow, rowClass } from '@/components/tappable';
import { useDb } from '@/app/session';
import { Chart, CHART_REGION, xOf, type ChartSeries } from '@/components/Chart';
import { NumberField } from '@/components/NumberField';
import { EmptyState, Page, Section } from '@/components/Page';
import { SwipeToDelete } from '@/components/SwipeToDelete';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Collapsible, CollapsibleContent } from '@/components/ui/collapsible';
import { TapeMeasure } from '@/components/TapeMeasure';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { deleteRecord, restoreRecord, saveRecord } from '@/db/write';
import { useGoals, useSettings, useToday, useWeights } from '@/hooks/data';
import { useMediaQuery, WIDE_QUERY } from '@/hooks/useMediaQuery';
import { useWeightModel } from '@/hooks/useWeightModel';
import { useSubmitting } from '@/hooks/useSubmitting';
import { ExpenditureCard } from './ExpenditureCard';
import { useForecastPref } from './forecastPref';
import { aheadDaysFor, forecastChartModel } from './forecastChart';
import { ForecastChart } from './ForecastChart';
import { ProgressPhotosSection } from './photos/ProgressPhotosSection';
import { fmt1, fmt2, fmtDate, fmtFixed, fmtRelativeDay, NO_VALUE } from '@/lib/format';
import { cn } from '@/lib/utils';

const RANGES = [
  { id: '7', label: '7 T', days: 7 },
  { id: '30', label: '30 T', days: 30 },
  { id: '90', label: '90 T', days: 90 },
  { id: 'all', label: 'Alle', days: null },
] as const;

const kg = (v: number) => `${fmt2(v)} kg`;
/** Weight entries shown without opening "Ältere Einträge". */
const RECENT_ENTRIES = 7;

export function ProgressPage() {
  const search = useSearch({ from: '/authed/progress' });
  const navigate = useNavigate({ from: '/progress' });
  const today = useToday();
  const db = useDb();
  const weights = useWeights();
  const settings = useSettings();
  const goals = useGoals();
  const range = RANGES.find((r) => r.id === search.range) ?? RANGES[1];
  const wide = useMediaQuery(WIDE_QUERY);
  const [editing, setEditing] = useState<WeightEntry | null>(null);
  // The list shows the newest entries; older ones come in pages (every entry stays editable).
  const [shown, setShown] = useState(60);
  async function removeWeight(w: WeightEntry) {
    await deleteRecord(db, 'weightEntries', w.id);
    toast('Gewicht gelöscht', {
      action: { label: 'Rückgängig', onClick: () => void restoreRecord(db, 'weightEntries', w.id) },
    });
  }
  const logOpen = search.log === true || editing !== null;
  const setLogOpen = (open: boolean) => {
    if (!open) setEditing(null);
    void navigate({ search: (s) => ({ ...s, log: open ? true : undefined }), replace: true });
  };

  const from = range.days ? addDays(today, -range.days + 1) : (weights?.[0]?.date ?? today);
  const visible = useMemo(() => (weights ?? []).filter((w) => w.date >= from), [weights, from]);
  const latest = weights?.at(-1);
  // The headline is the smoothed trend (Hacker's Diet), not the last measurement: a kilo of water
  // moves the scale, not the trend.
  const trend = useMemo(() => exponentialTrend(weights ?? []).at(-1), [weights]);
  const avg = useMemo(() => movingAverage(weights ?? [], 7), [weights]);
  const phases = settings?.waterPhases ?? null;
  const trend30 = useMemo(
    () =>
      phaseAdjustedTrend(
        (weights ?? []).filter((w) => w.date >= addDays(today, -29)),
        phases ?? [],
      ),
    [weights, today, phases],
  );
  // The 30 days hold a day a creatine phase leaves out: the subline says so.
  const trend30Phase = dateRange(addDays(today, -29), today).some((d) => isBlocked(phases ?? [], d));
  const target = settings?.targetWeightKg ?? null;

  const [forecastsOn, setForecastsOn] = useForecastPref();
  const weightModel = useWeightModel(forecastsOn);
  const { data, series, yRange, regions } = useMemo(() => {
    const xs = visible.map((w) => xOf(w.date));
    const avgByDate = new Map(avg.map((p) => [p.date, p.kg]));
    const s: ChartSeries[] = [
      { label: 'Gewicht', color: '--muted-foreground', kind: 'points', format: kg },
      { label: '7-Tage-Mittel', color: '--primary', kind: 'line', width: 2.5, format: kg },
    ];
    const d: (number | null)[][] = [
      visible.map((w) => w.kg),
      visible.map((w) => round(avgByDate.get(w.date) ?? w.kg, 2)),
    ];
    if (target !== null) {
      s.push({ label: 'Ziel', color: '--good', kind: 'line', dash: [6, 6], width: 1.5, format: kg });
      d.push(visible.map(() => target));
    }
    // All values equal (one weigh-in): uPlot would span 50 to 150 kg; ±2 kg around the value instead.
    const values = d.flat().filter((v): v is number => v !== null);
    const flat = values.length > 0 && Math.max(...values) - Math.min(...values) < 0.001;
    const yRange: [number, number] | undefined = flat ? [values[0]! - 2, values[0]! + 2] : undefined;
    // Days a creatine phase leaves out: grey areas, named by a legend-only series.
    const regions = (phases ?? [])
      .map(phaseSpan)
      .filter((span) => span.from <= today && span.to >= from)
      .map((span) => ({
        from: xOf(span.from < from ? from : span.from),
        to: xOf(span.to > today ? today : span.to),
      }));
    if (regions.length > 0) {
      s.push({
        label: 'Kreatin-Phase',
        color: CHART_REGION.color,
        kind: 'legend',
        swatch: 'region',
        format: () => 'nicht gewertet',
      });
      d.push(visible.map((w) => (isBlocked(phases ?? [], w.date) ? 1 : null)));
    }
    return { data: [xs, ...d] as [number[], ...(number | null)[][]], series: s, yRange, regions };
  }, [visible, avg, target, phases, from, today]);
  const forecastModel = useMemo(
    () =>
      forecastsOn && weightModel
        ? forecastChartModel({
            models: weightModel.models,
            days: weightModel.days,
            from,
            today,
            aheadDays: aheadDaysFor(range.days ?? Infinity),
            phases: phases ?? [],
          })
        : null,
    [forecastsOn, weightModel, from, today, range.days, phases],
  );
  // The day whose forecast the chart shows, for the period it was chosen in (else today).
  const [chosen, setChosen] = useState<{ range: string; date: string } | null>(null);
  const selectedIndex = forecastModel
    ? chosen?.range === range.id && forecastModel.dates.includes(chosen.date)
      ? Math.max(forecastModel.firstChoice, forecastModel.dates.indexOf(chosen.date))
      : forecastModel.dates.length - 1
    : 0;
  const chartTitle = range.days
    ? `Gewicht der letzten ${range.days} Tage mit 7-Tage-Mittel`
    : 'Gewicht gesamt mit 7-Tage-Mittel';

  const change = (days: number) => {
    if (!weights || weights.length < 2 || !latest) return null;
    const ref = [...weights].reverse().find((w) => w.date <= addDays(latest.date, -days));
    return ref ? round(latest.kg - ref.kg, 2) : null;
  };
  const weekly = trend30 ? round(trend30.slopePerDay * 7, 2) : null;

  // Newest first; the row shows the change against the entry before it.
  const newest = [...(weights ?? [])].reverse();
  const entryRow = (w: WeightEntry, index: number) => {
    const prev = newest[index + 1];
    const diff = prev ? round(w.kg - prev.kg, 2) : null;
    return (
      <li key={w.id}>
        <SwipeToDelete label={`Eintrag vom ${fmtDate(w.date)} löschen`} onDelete={() => void removeWeight(w)}>
          <button
            type="button"
            onClick={() => setEditing(w)}
            className={cn(rowClass, 'tabular min-h-12 w-full justify-between text-left')}
          >
            <span>{fmtDate(w.date)}</span>
            <span>
              <span className="font-semibold">{kg(w.kg)}</span>
              {diff !== null && diff !== 0 && (
                <span className="ml-2 text-xs text-muted-foreground">
                  {diff > 0 ? '+' : ''}
                  {fmt2(diff)}
                </span>
              )}
            </span>
          </button>
        </SwipeToDelete>
      </li>
    );
  };

  return (
    <Page
      title="Fortschritt"
      actions={
        <>
          {wide && (
            <Button variant="ghost" size="icon" asChild>
              <Link to="/progress/verlauf" aria-label="Großansicht">
                <Monitor aria-hidden />
              </Link>
            </Button>
          )}
          <Button variant="ghost" size="icon" onClick={() => setLogOpen(true)} aria-label="Gewicht eintragen">
            <Plus aria-hidden />
          </Button>
        </>
      }
    >
      {weights && weights.length === 0 ? (
        <EmptyState icon={<Scale />} title="Noch kein Gewicht eingetragen">
          <Button className="mt-2" onClick={() => setLogOpen(true)}>
            Gewicht eintragen
          </Button>
        </EmptyState>
      ) : null}
      {weights && weights.length === 0 && <ProgressPhotosSection />}
      {weights && weights.length > 0 && (
        <>
          <Section>
            <dl className="tabular grid grid-cols-3 gap-2 p-4 text-center">
              <div>
                <dt className="text-xs text-muted-foreground">Trend</dt>
                <dd className="text-xl font-bold">{trend ? kg(trend.kg) : NO_VALUE}</dd>
                {latest && (
                  <dd className="truncate text-[11px] text-muted-foreground">
                    {kg(latest.kg)} am {fmtDate(latest.date)}
                  </dd>
                )}
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Trend / Woche</dt>
                <dd className="text-xl font-bold">
                  {weekly === null ? NO_VALUE : `${weekly > 0 ? '+' : ''}${fmt2(weekly)} kg`}
                </dd>
                <dd className="text-[11px] text-muted-foreground">
                  {trend30Phase ? '30 Tage, ohne Kreatin-Phase' : 'letzte 30 Tage'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">
                  {target !== null ? 'Bis zum Ziel' : '30 Tage'}
                </dt>
                <dd className="text-xl font-bold">
                  {target !== null && latest
                    ? kg(round(Math.abs(latest.kg - target), 2))
                    : change(30) === null
                      ? NO_VALUE
                      : `${change(30)! > 0 ? '+' : ''}${fmt2(change(30)!)} kg`}
                </dd>
                {target !== null && <dd className="text-[11px] text-muted-foreground">Ziel {kg(target)}</dd>}
              </div>
            </dl>
            {settings?.heightCm && latest && (
              <p className="px-4 pb-3 text-center text-xs text-muted-foreground">
                BMI {fmt1(bmi(latest.kg, settings.heightCm))}
              </p>
            )}
          </Section>

          {settings && goals && (
            <ExpenditureCard today={today} settings={settings} goals={goals} weightKg={latest?.kg ?? null} />
          )}

          <Section
            title="Gewichtsverlauf"
            action={
              <ToggleGroup
                type="single"
                size="sm"
                variant="outline"
                value={range.id}
                onValueChange={(v) =>
                  v && void navigate({ search: (s) => ({ ...s, range: v }), replace: true })
                }
              >
                {RANGES.map((r) => (
                  <ToggleGroupItem key={r.id} value={r.id} className="px-2 text-xs">
                    {r.label}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            }
          >
            <div className="px-2 pb-3">
              {visible.length > 0 ? (
                <>
                  <Chart
                    xRange={[from, today]}
                    data={data}
                    series={series}
                    yRange={yRange}
                    regions={regions}
                    title={chartTitle}
                  />
                  <Collapsible
                    open={forecastsOn}
                    onOpenChange={setForecastsOn}
                    className="-mx-2 mt-2 border-t border-border/70"
                  >
                    <DisclosureRow className="px-4">Prognose</DisclosureRow>
                    <CollapsibleContent className="px-2 pt-1">
                      {forecastModel ? (
                        <ForecastChart
                          model={forecastModel}
                          selected={selectedIndex}
                          onSelect={(i) => setChosen({ range: range.id, date: forecastModel.dates[i]! })}
                          title={`Niveau des Gewichts und Prognose eines Tages`}
                        />
                      ) : (
                        weightModel && (
                          <p className="pb-2 text-sm text-muted-foreground">
                            Zu wenig Daten für eine Prognose.
                          </p>
                        )
                      )}
                    </CollapsibleContent>
                  </Collapsible>
                </>
              ) : (
                <p className="p-4 text-sm text-muted-foreground">Keine Werte in diesem Zeitraum.</p>
              )}
            </div>
          </Section>

          <Section title="Einträge">
            <ul className="divide-y divide-border/70 pb-1">
              {newest.slice(0, RECENT_ENTRIES).map((w, k) => entryRow(w, k))}
            </ul>
            {newest.length > RECENT_ENTRIES && (
              <Collapsible className="border-t border-border/70">
                <DisclosureRow className="px-4">
                  Ältere Einträge ({newest.length - RECENT_ENTRIES})
                </DisclosureRow>
                <CollapsibleContent>
                  <ul className="divide-y divide-border/70 border-t border-border/70 pb-1">
                    {newest
                      .slice(RECENT_ENTRIES, RECENT_ENTRIES + shown)
                      .map((w, k) => entryRow(w, RECENT_ENTRIES + k))}
                  </ul>
                  {newest.length > RECENT_ENTRIES + shown && (
                    <div className="px-4 pb-4">
                      <Button variant="outline" className="w-full" onClick={() => setShown((n) => n + 60)}>
                        Ältere Einträge laden ({newest.length - RECENT_ENTRIES - shown})
                      </Button>
                    </div>
                  )}
                </CollapsibleContent>
              </Collapsible>
            )}
          </Section>

          <ProgressPhotosSection />
        </>
      )}
      <WeightDialog
        open={logOpen}
        onOpenChange={setLogOpen}
        today={today}
        entry={editing}
        last={latest?.kg ?? null}
        weights={weights}
        onDelete={editing ? () => void removeWeight(editing) : undefined}
      />
    </Page>
  );
}

function WeightDialog({
  open,
  onOpenChange,
  today,
  entry,
  last,
  weights,
  onDelete,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  /** Editing an entry: deletes it (same undo toast as the swipe), for keyboard and screen reader users. */
  onDelete?: () => void;
  today: string;
  entry: WeightEntry | null;
  last: number | null;
  /** All weights: a new entry replaces the one of its day, so the dialog shows that value. */
  weights: WeightEntry[] | undefined;
}) {
  const db = useDb();
  const [date, setDate] = useState(entry?.date ?? today);
  const [dateOpen, setDateOpen] = useState(false);
  const [value, setValue] = useState<number | null>(entry?.kg ?? last);
  const [prevKey, setPrevKey] = useState('');
  // Re-initialize when opened, when editing another entry, or once the last weight has loaded.
  const key = `${open}-${entry?.id ?? ''}-${last ?? ''}`;
  if (key !== prevKey) {
    setPrevKey(key);
    setDate(entry?.date ?? today);
    setDateOpen(false);
    setValue(entry?.kg ?? last);
  }
  const valid = value !== null && value >= 20 && value <= 400;
  // One weight per day: a new entry overwrites the day's existing one.
  const replaced = entry ? undefined : weights?.find((w) => w.date === date);
  // The tape starts at the last weight; "Genauer Wert" takes anything from 20 to 400 kg.
  const base = entry?.kg ?? last ?? 80;
  // Raster and visible range of the tape are personal settings (Mehr → Profil → Gewichtseingabe).
  const settings = useSettings();
  const step = settings?.weightStepKg ?? DEFAULT_WEIGHT_STEP;
  const range = settings?.weightRangeKg ?? DEFAULT_WEIGHT_RANGE;
  const { run, busy } = useSubmitting();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{entry ? 'Gewicht ändern' : 'Gewicht eintragen'}</DialogTitle>
        </DialogHeader>
        <DialogBody>
          <div className="tabular text-center">
            <output className="text-4xl font-bold">{value === null ? NO_VALUE : fmtFixed(value, 2)}</output>
            <span className="ml-1 text-lg text-muted-foreground">kg</span>
          </div>
          <TapeMeasure
            value={valid ? value : base}
            onChange={setValue}
            step={step}
            visibleRange={range}
            label="Gewicht in Kilogramm"
          />
          <NumberField
            label="Genauer Wert"
            decimals={2}
            unit="kg"
            value={value}
            onValueChange={setValue}
            error={value !== null && !valid ? 'Zwischen 20 und 400 kg.' : null}
          />
          {/* The date stays collapsed: almost every entry is for today. */}
          {entry || !dateOpen ? (
            <div className="flex items-center justify-between gap-2 text-sm">
              <span className="flex items-center gap-2 text-muted-foreground">
                <CalendarDays className="size-4" aria-hidden />
                {fmtRelativeDay(date, today)}
                {replaced && <span className="tabular">· bisher {fmt2(replaced.kg)} kg</span>}
              </span>
              {!entry && (
                <Button variant="ghost" size="sm" onClick={() => setDateOpen(true)}>
                  Datum ändern
                </Button>
              )}
            </div>
          ) : (
            <div className="grid gap-1.5">
              <Label htmlFor="w-date">Datum</Label>
              <Input
                id="w-date"
                type="date"
                value={date}
                max={today}
                onChange={(e) => e.target.value && setDate(e.target.value)}
              />
              {replaced && (
                <p className="tabular text-sm text-muted-foreground">bisher {fmt2(replaced.kg)} kg</p>
              )}
            </div>
          )}
        </DialogBody>
        <DialogFooter>
          {entry && onDelete && (
            <Button
              variant="ghost"
              className="text-destructive sm:mr-auto"
              onClick={() => {
                onDelete();
                onOpenChange(false);
              }}
            >
              Löschen
            </Button>
          )}
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Abbrechen
          </Button>
          <Button
            disabled={!valid || busy}
            onClick={() =>
              void run(async () => {
                await saveRecord(db, 'weightEntries', { id: dayId.weight(date), date, kg: round(value!, 2) });
                toast.success(`${fmt2(value!)} kg eingetragen`);
                onOpenChange(false);
              })
            }
          >
            {entry ? 'Änderungen übernehmen' : 'Eintragen'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
