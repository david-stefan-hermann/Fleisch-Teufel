import {
  addDays,
  bmi,
  DEFAULT_WEIGHT_RANGE,
  DEFAULT_WEIGHT_STEP,
  earlierWeights,
  exponentialTrend,
  dateRange,
  isBlocked,
  phaseSpan,
  movingAverage,
  round,
  toISODate,
  weeklyTrend,
  weightOn,
  type WeightEntry,
} from '@ft/shared';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { IconAdd, IconDelete, IconWeight } from '@/components/icons';
import { useMemo, useState } from 'react';
import { notify } from '@/lib/notify';
import { DisclosureRow, FooterRow } from '@/components/tappable';
import { ItemList, ItemRow, RowAction } from '@/components/ItemRow';
import { useDb } from '@/app/session';
import { ChartFrame } from '@/components/ChartFrame';
import { Chart, CHART_REGION, xOf, type ChartSeries } from '@/components/Chart';
import { NumberField } from '@/components/NumberField';
import { EmptyPlace } from '@/components/EmptyPlace';
import { EmptyState, ListHeading, Page, Section, SectionBody } from '@/components/Page';
import { Stat, StatGrid } from '@/components/StatGrid';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { DateField } from '@/components/DateField';
import { dayNoteText } from '@/components/DayNote';
import { KeyValueList, KeyValueRow } from '@/components/KeyValueList';
import { Collapsible, CollapsibleContent } from '@/components/ui/collapsible';
import { TapeMeasure } from '@/components/TapeMeasure';
import { RangeSwitch } from '@/components/RangeSwitch';
import { writeWeight } from '@/db/weights';
import { deleteRecord, restoreRecord } from '@/db/write';
import { useGoals, useSettings, useToday, useWeights } from '@/hooks/data';
import { useMediaQuery, WIDE_QUERY } from '@/hooks/useMediaQuery';
import { useDiaryDays, useKcalOf } from '@/hooks/diaryDays';
import { useWeightModel } from '@/hooks/useWeightModel';
import { useSubmitting } from '@/hooks/useSubmitting';
import { LIMITS, rangeError } from '@/lib/limits';
import { notifyWeightReplaced } from '@/lib/notifyWeight';
import { ExpenditureCard } from './ExpenditureCard';
import { useForecastPref } from './forecastPref';
import { aheadDaysFor, forecastChartModel } from './forecastChart';
import { ForecastChart } from './ForecastChart';
import { ProgressPhotosSection } from './photos/ProgressPhotosSection';
import { weightDelta } from './weightRow';
import { fmt1, fmt2, fmtDate, fmtDayDotYear, fmtFixed, fmtTime, NO_VALUE } from '@/lib/format';

const RANGES = [
  { id: '7', label: '7 T', days: 7 },
  { id: '30', label: '30 T', days: 30 },
  { id: '90', label: '90 T', days: 90 },
  { id: 'all', label: 'Alle', days: null },
] as const;

const kg = (v: number) => `${fmt2(v)} kg`;
/** Weight entries shown without opening "Ältere Einträge". */
const RECENT_ENTRIES = 7;

/**
 * The grey lines under "Trend / Woche". Each stays whole in a third of a 375 px screen (about 95 px
 * at 11 px), so the creatine line says "ohne Kreatin" (a "Kreatin-Phase" was cut off).
 */
export function trendWeekSub(phaseLeftOut: boolean): string[] {
  return phaseLeftOut ? ['letzte 30 Tage', 'ohne Kreatin'] : ['letzte 30 Tage'];
}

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
    notify.undo('Gewicht gelöscht', () => void restoreRecord(db, 'weightEntries', w.id));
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
  const trends = useMemo(() => exponentialTrend(weights ?? []), [weights]);
  const trend = trends.at(-1);
  const avg = useMemo(() => movingAverage(weights ?? [], 7), [weights]);
  const phases = settings?.waterPhases ?? null;
  const weekly = useMemo(() => weeklyTrend(weights ?? [], today, phases ?? []), [weights, today, phases]);
  // The 30 days hold a day a creatine phase leaves out: the subline says so.
  const trend30Phase = dateRange(addDays(today, -29), today).some((d) => isBlocked(phases ?? [], d));
  const target = settings?.targetWeightKg ?? null;

  const [forecastsOn, setForecastsOn] = useForecastPref();
  const weightModel = useWeightModel(forecastsOn);
  // A period without a weigh-in: the unseen chart keeps its height with the newest one (`EmptyPlace`).
  const drawn = useMemo(() => (visible.length > 0 ? visible : (weights ?? []).slice(-1)), [visible, weights]);
  const { data, series, yRange, regions } = useMemo(() => {
    // Just outside the period: the line comes in from the weigh-in before it and holds its value up to today.
    const before = (weights ?? []).findLast((w) => w.date < from);
    const last = drawn.at(-1);
    const week = (weights ?? []).filter((w) => w.date > addDays(today, -7));
    const held =
      last && last.date < today && week.length > 0
        ? week.reduce((sum, w) => sum + w.kg, 0) / week.length
        : null;
    const framed = <T,>(head: T, days: T[], tail: T) => [head, ...days, tail];
    const xs = framed(
      before ? xOf(before.date) : xOf(from) - 1,
      drawn.map((w) => xOf(w.date)),
      xOf(today) + 1,
    );
    const avgByDate = new Map(avg.map((p) => [p.date, p.kg]));
    const s: ChartSeries[] = [
      { label: 'Gewicht', color: '--muted-foreground', kind: 'points', format: kg },
      { label: '7-Tage-Mittel', color: '--primary', kind: 'line', width: 2.5, format: kg },
    ];
    const d: (number | null)[][] = [
      framed(
        null,
        drawn.map((w) => w.kg),
        null,
      ),
      framed(
        before ? (avgByDate.get(before.date) ?? before.kg) : null,
        drawn.map((w) => round(avgByDate.get(w.date) ?? w.kg, 2)),
        held,
      ),
    ];
    if (target !== null) {
      s.push({ label: 'Ziel', color: '--good', kind: 'line', dash: [6, 6], width: 1.5, format: kg });
      d.push(xs.map(() => target));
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
      d.push(
        framed(
          null,
          drawn.map((w) => (isBlocked(phases ?? [], w.date) ? 1 : null)),
          null,
        ),
      );
    }
    return { data: [xs, ...d] as [number[], ...(number | null)[][]], series: s, yRange, regions };
  }, [weights, drawn, avg, target, phases, from, today]);
  // The days of the kcal strip: those of the forecast chart, which begins with the model.
  const modelFrom = weightModel?.models?.kcal.dates[0];
  const strip = useDiaryDays(modelFrom && (modelFrom > from ? modelFrom : from), today);
  const stripKcal = useKcalOf(strip?.rows, today);
  const forecastModel = useMemo(
    () =>
      forecastsOn && weightModel && stripKcal
        ? forecastChartModel({
            models: weightModel.models,
            days: weightModel.days,
            from,
            today,
            aheadDays: aheadDaysFor(range.days ?? Infinity),
            phases: phases ?? [],
            trend: trends,
            kcal: stripKcal,
          })
        : null,
    [forecastsOn, weightModel, stripKcal, trends, from, today, range.days, phases],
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

  // Both from the trend like the figures beside them, not from the last weigh-in.
  const monthAgo = weightOn(trends, addDays(today, -29));
  const third =
    !trend || (target === null && monthAgo === undefined)
      ? null
      : round(target !== null ? Math.abs(trend.kg - target) : trend.kg - monthAgo!, 2);

  // Newest first; the row shows the change against the entry before it.
  const newest = [...(weights ?? [])].reverse();
  const entryRow = (w: WeightEntry, index: number) => {
    const prev = newest[index + 1];
    const diff = prev ? round(w.kg - prev.kg, 2) : null;
    return (
      <ItemRow
        key={w.id}
        title={fmtDate(w.date)}
        onOpen={() => setEditing(w)}
        value={{ value: fmt2(w.kg), unit: 'kg', delta: weightDelta(diff) }}
        deleteLabel={`Eintrag vom ${fmtDate(w.date)} löschen`}
        onDelete={() => void removeWeight(w)}
      />
    );
  };

  return (
    <Page
      title="Fortschritt"
      actions={
        <Button variant="ghost" size="icon" onClick={() => setLogOpen(true)} aria-label="Gewicht eintragen">
          <IconAdd aria-hidden />
        </Button>
      }
    >
      {weights && weights.length === 0 ? (
        <EmptyState icon={<IconWeight />} title="Noch kein Gewicht eingetragen">
          <Button onClick={() => setLogOpen(true)}>Gewicht eintragen</Button>
        </EmptyState>
      ) : null}
      {weights && weights.length === 0 && <ProgressPhotosSection />}
      {weights && weights.length > 0 && (
        <>
          <Section>
            <SectionBody>
              <StatGrid columns={3}>
                <Stat
                  label="Trend"
                  value={trend ? fmt2(trend.kg) : NO_VALUE}
                  unit={trend ? 'kg' : undefined}
                  sub={[
                    latest && `${kg(latest.kg)} am ${fmtDayDotYear(latest.date, today)}`,
                    settings?.heightCm && latest && `BMI ${fmt1(bmi(latest.kg, settings.heightCm))}`,
                  ]}
                />
                <Stat
                  label="Trend / Woche"
                  value={weekly === null ? NO_VALUE : `${weekly > 0 ? '+' : ''}${fmt2(weekly)}`}
                  unit={weekly === null ? undefined : 'kg'}
                  sub={trendWeekSub(trend30Phase)}
                />
                <Stat
                  label={target !== null ? 'Bis zum Ziel' : '30 Tage'}
                  value={
                    third === null ? NO_VALUE : `${target === null && third > 0 ? '+' : ''}${fmt2(third)}`
                  }
                  unit={third === null ? undefined : 'kg'}
                  sub={[target !== null && `Ziel ${kg(target)}`]}
                />
              </StatGrid>
            </SectionBody>
          </Section>

          {settings && goals && (
            <ExpenditureCard today={today} settings={settings} goals={goals} weightKg={latest?.kg ?? null} />
          )}

          <Section title="Gewichtsverlauf">
            <SectionBody>
              <RangeSwitch
                label="Zeitraum"
                options={RANGES.map((r) => ({ value: r.id, label: r.label }))}
                value={range.id}
                onChange={(v) =>
                  void navigate({ search: (s) => ({ ...s, range: v }), replace: true, resetScroll: false })
                }
              />
            </SectionBody>
            <ChartFrame>
              <EmptyPlace note={visible.length > 0 ? null : 'Keine Werte in diesem Zeitraum'}>
                <Chart
                  xRange={[from, today]}
                  data={data}
                  series={series}
                  yRange={yRange}
                  regions={regions}
                  title={chartTitle}
                />
              </EmptyPlace>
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
                      title="Trend des Gewichts und Prognose eines Tages"
                      hasGoal={(goals ?? []).length > 0}
                    />
                  ) : (
                    weightModel &&
                    (!weightModel.models || stripKcal) && (
                      <EmptyState compact title="Zu wenig Daten für eine Prognose" />
                    )
                  )}
                </CollapsibleContent>
              </Collapsible>
            </ChartFrame>
            {/* The big history view (wide screens): a row at the foot, so the head keeps its "+" alone. */}
            {wide && (
              <FooterRow icon="right" asChild>
                <Link to="/progress/verlauf">Großansicht</Link>
              </FooterRow>
            )}
          </Section>

          <Section title="Einträge">
            <ItemList label="Einträge">
              {newest.slice(0, RECENT_ENTRIES).map((w, k) => entryRow(w, k))}
            </ItemList>
            {newest.length > RECENT_ENTRIES && (
              <Collapsible className="border-t border-border/70">
                <DisclosureRow className="px-4">
                  Ältere Einträge ({newest.length - RECENT_ENTRIES})
                </DisclosureRow>
                <CollapsibleContent>
                  <ItemList
                    label="Ältere Einträge"
                    className="border-t border-border/70"
                    more={
                      newest.length > RECENT_ENTRIES + shown
                        ? {
                            label: `Ältere Einträge laden (${newest.length - RECENT_ENTRIES - shown})`,
                            onClick: () => setShown((n) => n + 60),
                          }
                        : undefined
                    }
                  >
                    {newest
                      .slice(RECENT_ENTRIES, RECENT_ENTRIES + shown)
                      .map((w, k) => entryRow(w, RECENT_ENTRIES + k))}
                  </ItemList>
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
  const [value, setValue] = useState<number | null>(entry?.kg ?? last);
  const [prevKey, setPrevKey] = useState('');
  // Re-initialize when opened, when editing another entry, or once the last weight has loaded.
  const key = `${open}-${entry?.id ?? ''}-${last ?? ''}`;
  if (key !== prevKey) {
    setPrevKey(key);
    setDate(entry?.date ?? today);
    setValue(entry?.kg ?? last);
  }
  const error = rangeError(value, LIMITS.weightKg, 'kg');
  const valid = value !== null && error === null;
  // One weight per day: a new entry overwrites the day's existing one.
  const replaced = entry ? undefined : weights?.find((w) => w.date === date);
  // The tape starts at the last weight; "Genauer Wert" takes anything within `LIMITS.weightKg`.
  const base = entry?.kg ?? last ?? 80;
  // Raster and visible range of the tape are personal settings (Mehr → Profil → Gewichtseingabe).
  const settings = useSettings();
  const step = settings?.weightStepKg ?? DEFAULT_WEIGHT_STEP;
  const range = settings?.weightRangeKg ?? DEFAULT_WEIGHT_RANGE;
  const { run, busy, active } = useSubmitting();
  // As stored now: a pull may bring more while the dialog is open.
  const earlier = entry ? earlierWeights(weights?.find((w) => w.id === entry.id) ?? entry) : [];
  async function write(kg: number, fallback: string) {
    const written = await writeWeight(db, date, kg);
    if (!notifyWeightReplaced(db, written)) notify.success(fallback);
    onOpenChange(false);
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent aria-describedby={undefined}>
        <DialogHeader
          action={
            entry &&
            onDelete && (
              <Button
                variant="ghost-destructive"
                size="icon"
                aria-label="Gewicht löschen"
                onClick={() => {
                  onDelete();
                  onOpenChange(false);
                }}
              >
                <IconDelete className="size-5" aria-hidden />
              </Button>
            )
          }
        >
          <DialogTitle>{entry ? 'Gewicht ändern' : 'Gewicht eintragen'}</DialogTitle>
        </DialogHeader>
        <DialogBody>
          <StatGrid columns={1}>
            <Stat
              // The dialog's title already says what the figure is: the label is only for screen readers.
              label={<span className="sr-only">Gewicht</span>}
              value={<output>{value === null ? NO_VALUE : fmtFixed(value, 2)}</output>}
              unit="kg"
              size="xl"
            />
          </StatGrid>
          <TapeMeasure
            value={valid ? value : base}
            min={LIMITS.weightKg.min}
            max={LIMITS.weightKg.max}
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
            error={error}
          />
          {entry ? (
            // An entry keeps its day (its id is the day): a value to read, not a field.
            <KeyValueList dense>
              <KeyValueRow label="Datum" value={dayNoteText(date, today)} />
            </KeyValueList>
          ) : (
            <DateField label="Datum" value={date} onChange={(v) => v && setDate(v)}>
              {replaced && (
                <p className="tabular text-sm text-muted-foreground">bisher {fmt2(replaced.kg)} kg</p>
              )}
            </DateField>
          )}
          {earlier.length > 0 && (
            <div>
              <ListHeading inset>Frühere Werte</ListHeading>
              <ItemList label="Frühere Werte" className="-mx-4">
                {earlier.map((e) => (
                  <ItemRow
                    key={e.kg}
                    title={<span className="tabular">{fmt2(e.kg)}&nbsp;kg</span>}
                    subtitle={
                      <span className="tabular block whitespace-normal">
                        ersetzt am&nbsp;{fmtDayDotYear(toISODate(new Date(e.replacedAt)), today)},{' '}
                        {fmtTime(e.replacedAt)}
                      </span>
                    }
                    trailing={
                      <RowAction
                        disabled={busy}
                        busy={active === String(e.kg)}
                        aria-label={`${fmt2(e.kg)} kg wiederherstellen`}
                        onClick={() => void run(() => write(e.kg, 'Änderungen übernommen'), String(e.kg))}
                      >
                        Wiederherstellen
                      </RowAction>
                    }
                  />
                ))}
              </ItemList>
            </div>
          )}
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Abbrechen
          </Button>
          <Button
            disabled={!valid || busy}
            busy={active === 'save'}
            onClick={() =>
              void run(
                () => write(value!, entry ? 'Änderungen übernommen' : `${fmt2(value!)} kg eingetragen`),
                'save',
              )
            }
          >
            {entry ? 'Änderungen übernehmen' : 'Eintragen'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
