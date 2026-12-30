import { addDays, BAND_Z, type Calibration } from '@ft/shared';
import { useId, useMemo, useRef, useState, type PointerEvent } from 'react';
import { fmt0, fmt1, fmt2, fmtDayMonthShort, fmtDayShort, fmtKcal, fmtPercent, NO_VALUE } from '@/lib/format';
import { CHART_REGION } from '@/components/Chart';
import { ChartLegend } from '@/components/ChartLegend';
import { Footnote } from '@/components/Footnote';
import { KeyValueList, KeyValueRow } from '@/components/KeyValueList';
import { DisclosureRow } from '@/components/tappable';
import { Collapsible, CollapsibleContent } from '@/components/ui/collapsible';
import { ChartSlider } from '@/components/ChartControls';
import { useChartWidth } from '@/hooks/useChartWidth';
import { BUDGET_LEGEND, BUDGET_LINE, KCAL_COLOR, KCAL_OPACITY, kcalLegend, stepPath } from '@/lib/kcalChart';
import { FORECAST_BAND_ALPHA, FORECAST_COLOR, FORECAST_DASH, TREND_COLOR } from '@/lib/weightChart';
import { curvePath, dayView, tickStep, type ForecastChartModel } from './forecastChart';

const HEIGHT = 220;
const KCAL_HEIGHT = 120;
const PAD = { left: 36, right: 10, top: 10, bottom: 24 };
/** The trend after the chosen day; weigh-ins after it are a little stronger. */
const LATER_OPACITY = 0.3;
const LATER_WEIGH_OPACITY = 0.35;
const LATER_BAR_OPACITY = 0.4;

const kg1 = (v: number) => `${fmt1(v)} kg`;
const range = ([lo, hi]: readonly [number, number]) => `${fmt1(lo)} bis ${kg1(hi)}`;
/** How often the trend came true inside the band. */
const cases = (share: number | null) => (share === null ? NO_VALUE : `${fmt0(share * 10)} von 10 Fällen`);

/** What the check against the own past did to the width of the band. */
function widened({ factor }: Calibration): string {
  const by = Math.round((factor / BAND_Z - 1) * 100);
  return by === 0 ? 'unverändert' : `${fmt0(Math.abs(by))} % ${by > 0 ? 'breiter' : 'schmaler'}`;
}

/**
 * The forecast chart (mockup v9): weigh-ins, the trend, and the forecast of the chosen day, which goes on from the
 * trend line up to the right edge in its band. Below it the calories against the budget, then the forecast in figures.
 * How good it is stands behind "Genauigkeit"; the comparison without calories is drawn only while that is open. A day is chosen by touching the chart (horizontal moves scrub, vertical
 * ones scroll the page) or with the arrow keys. Drawn as SVG: uPlot has no touch scrubbing.
 */
export function ForecastChart({
  model,
  selected,
  onSelect,
  title,
  hasGoal,
  creditsTraining,
  targetKg,
}: {
  model: ForecastChartModel;
  /** Training raises the budget; if not, the learned need holds it already (as "mit Training" in "Bedarf am Tag"). */
  creditsTraining: boolean;
  /** The target weight: a line where the chart reaches it, always a figure. */
  targetKg: number | null;
  /** The person has a calorie goal: a day without a verdict is then an incomplete one. */
  hasGoal: boolean;
  /** Index into `model.dates`. */
  selected: number;
  onSelect: (index: number) => void;
  title: string;
}) {
  const [width, measure] = useChartWidth(358);
  const clipId = useId();
  const [accuracyOpen, setAccuracyOpen] = useState(false);

  const last = model.dates.length - 1;
  const span = Math.max(1, last + model.aheadDays);
  const plotW = width - PAD.left - PAD.right;
  const [y0, y1] = model.yRange;
  const [k0, k1] = model.kcalRange;
  // Half a day of air on both ends for the kcal bars below, which share the axis; the lines run through it to the
  // edges.
  const sx = (i: number) => PAD.left + ((i + 0.5) / (span + 1)) * plotW;
  const sy = (v: number) => PAD.top + ((y1 - v) / (y1 - y0)) * (HEIGHT - PAD.top - PAD.bottom);
  const ky = (v: number) => PAD.top + ((k1 - v) / (k1 - k0)) * (KCAL_HEIGHT - PAD.top - PAD.bottom);
  const curve = <T extends { i: number }>(pts: readonly T[], y: (p: T) => number, ys = sy) =>
    curvePath(pts.map((p) => [sx(p.i), ys(y(p))] as const));
  const area = (pts: readonly { i: number; lo: number; hi: number }[]) =>
    pts.length < 2
      ? ''
      : curvePath(pts.map((p) => [sx(p.i), sy(p.hi)] as const)) +
        curvePath([...pts].reverse().map((p) => [sx(p.i), sy(p.lo)] as const)).replace(/^M/, 'L') +
        'Z';

  const view = dayView(model, selected);
  const sel = view.index;
  const targetDrawn = targetKg !== null && targetKg >= y0 && targetKg <= y1;

  const yTicks: number[] = [];
  const step = tickStep(y1 - y0);
  for (let v = y0; v <= y1 + 1e-9; v += step) yTicks.push(Math.round(v * 10) / 10);
  const kTicks: number[] = [];
  for (let v = k0; v <= k1; v += model.kcalStep) kTicks.push(v);
  const dayStep = span <= 16 ? 3 : span <= 30 ? 7 : span <= 60 ? 14 : span <= 120 ? 30 : 60;
  const xTicks: number[] = [];
  for (let i = last; i >= 0; i -= dayStep) xTicks.push(i);
  for (let i = last + dayStep; i <= span; i += dayStep) xTicks.push(i);
  const xLabels = (h: number) =>
    xTicks.map((i) => {
      const x = sx(i);
      // A label would reach into the y labels: left out.
      if (x < PAD.left + 18) return null;
      const anchor = x > width - PAD.right - 22 ? 'end' : 'middle';
      return (
        <text
          key={i}
          x={anchor === 'end' ? width - 2 : x}
          y={h - 6}
          textAnchor={anchor}
          className="text-micro"
          fill="var(--muted-foreground)"
        >
          {fmtDayMonthShort(addDays(model.dates[0]!, i))}
        </text>
      );
    });
  const dayLine = (h: number) => (
    <line
      x1={sx(sel)}
      x2={sx(sel)}
      y1={PAD.top}
      y2={h - PAD.bottom}
      stroke="var(--muted-foreground)"
      strokeDasharray="3 3"
    />
  );
  const todayLine = (h: number) => (
    <line x1={sx(last)} x2={sx(last)} y1={PAD.top} y2={h - PAD.bottom} stroke="var(--border)" />
  );

  const dragging = useRef(false);
  const choose = (i: number) => {
    const next = Math.max(model.firstChoice, Math.min(last, i));
    if (next !== sel) onSelect(next);
  };
  const pick = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * width;
    choose(Math.round(((x - PAD.left) / plotW) * (span + 1) - 0.5));
  };

  const isToday = sel === last;
  const bar = Math.max(1.5, (plotW / (span + 1)) * 0.7);
  const cal = model.calibration;
  const trendCal = model.trendCalibration;
  return (
    <figure className="ft-chart" ref={measure}>
      {/* The chart itself chooses the day: touch or drag it, or the arrow keys once focused. */}
      <ChartSlider
        label="Tag der Prognose"
        min={model.firstChoice}
        max={last}
        now={sel}
        valueText={fmtDayShort(view.date)}
        width={width}
        height={HEIGHT}
        viewBox={`0 0 ${width} ${HEIGHT}`}
        onKeyDown={(e) => {
          const next =
            e.key === 'ArrowLeft'
              ? sel - 1
              : e.key === 'ArrowRight'
                ? sel + 1
                : e.key === 'Home'
                  ? model.firstChoice
                  : e.key === 'End'
                    ? last
                    : null;
          if (next === null) return;
          e.preventDefault();
          choose(next);
        }}
        onPointerDown={(e) => {
          dragging.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          pick(e);
        }}
        onPointerMove={(e) => dragging.current && pick(e)}
        onPointerUp={() => (dragging.current = false)}
        onPointerCancel={() => (dragging.current = false)}
      >
        <defs>
          <clipPath id={`${clipId}-w`}>
            <rect x={PAD.left} y={PAD.top} width={plotW} height={HEIGHT - PAD.top - PAD.bottom} />
          </clipPath>
        </defs>
        {yTicks.map((v) => (
          <g key={v}>
            <line x1={PAD.left} x2={width - PAD.right} y1={sy(v)} y2={sy(v)} stroke="var(--border)" />
            <text
              x={PAD.left - 6}
              y={sy(v) + 4}
              textAnchor="end"
              className="text-micro"
              fill="var(--muted-foreground)"
            >
              {v.toLocaleString('de-DE')}
            </text>
          </g>
        ))}
        {xLabels(HEIGHT)}
        {todayLine(HEIGHT)}
        <g clipPath={`url(#${clipId}-w)`}>
          {model.regions.map((r) => (
            <rect
              key={r.from}
              x={sx(r.from - 0.5)}
              y={PAD.top}
              width={sx(r.to + 0.5) - sx(r.from - 0.5)}
              height={HEIGHT - PAD.top - PAD.bottom}
              fill={`var(${CHART_REGION.color})`}
              fillOpacity={CHART_REGION.alpha}
            />
          ))}
          <path d={area(view.curve)} fill={`var(${FORECAST_COLOR})`} fillOpacity={FORECAST_BAND_ALPHA} />
          <g fill="none" strokeLinejoin="round" strokeLinecap="round">
            {targetDrawn && (
              <line
                x1={PAD.left}
                x2={width - PAD.right}
                y1={sy(targetKg)}
                y2={sy(targetKg)}
                stroke="var(--good)"
                strokeWidth={1.5}
                strokeDasharray="6 6"
              />
            )}
            {accuracyOpen && view.plain.length > 1 && (
              <path
                d={curve(view.plain, (p) => p.trend)}
                stroke="var(--muted-foreground)"
                strokeWidth={1.3}
                strokeDasharray="4 3"
              />
            )}
            <path
              d={curve(view.after, (p) => p.kg)}
              stroke={`var(${TREND_COLOR})`}
              strokeWidth={2.5}
              opacity={LATER_OPACITY}
            />
            <path
              d={curve(view.before, (p) => p.kg)}
              stroke={`var(${TREND_COLOR})`}
              strokeWidth={2.5}
              data-testid="forecast-trend"
            />
            {view.curve.length > 1 && (
              <path
                d={curve(view.curve, (p) => p.trend)}
                stroke={`var(${FORECAST_COLOR})`}
                strokeWidth={2}
                strokeDasharray={FORECAST_DASH}
              />
            )}
          </g>
          {model.weights.map((w) => (
            <circle
              key={w.i}
              cx={sx(w.i)}
              cy={sy(w.kg)}
              r={3}
              fill="var(--card)"
              stroke="var(--muted-foreground)"
              strokeWidth={1.8}
              opacity={w.i > sel ? LATER_WEIGH_OPACITY : 1}
            />
          ))}
        </g>
        {dayLine(HEIGHT)}
        {view.trend !== null && (
          <circle
            cx={sx(sel)}
            cy={sy(view.trend)}
            r={4.5}
            fill="var(--primary)"
            stroke="var(--card)"
            strokeWidth={2}
          />
        )}
      </ChartSlider>
      <ChartLegend
        layout="inline"
        className="mt-1 mb-2 px-2"
        items={[
          { key: 'weighed', swatch: 'dot', color: 'var(--muted-foreground)', label: 'Gewicht' },
          { key: 'trend', swatch: 'thickLine', color: `var(${TREND_COLOR})`, label: 'Trend' },
          ...(model.regions.length > 0
            ? [
                {
                  key: 'phase',
                  swatch: 'region' as const,
                  color: `var(${CHART_REGION.color})`,
                  opacity: CHART_REGION.alpha * 2,
                  label: 'Kreatin-Phase',
                },
              ]
            : []),
        ]}
      />
      {/* The calories: eaten against the budget, learned maintenance, assumed eating after the chosen day. */}
      <svg
        aria-hidden
        width={width}
        height={KCAL_HEIGHT}
        viewBox={`0 0 ${width} ${KCAL_HEIGHT}`}
        className="block select-none"
        data-testid="forecast-kcal"
      >
        <defs>
          <clipPath id={`${clipId}-k`}>
            <rect x={PAD.left} y={PAD.top} width={plotW} height={KCAL_HEIGHT - PAD.top - PAD.bottom} />
          </clipPath>
        </defs>
        {kTicks.map((v) => (
          <g key={v}>
            <line x1={PAD.left} x2={width - PAD.right} y1={ky(v)} y2={ky(v)} stroke="var(--border)" />
            <text
              x={PAD.left - 6}
              y={ky(v) + 4}
              textAnchor="end"
              className="text-micro"
              fill="var(--muted-foreground)"
            >
              {v.toLocaleString('de-DE')}
            </text>
          </g>
        ))}
        {xLabels(KCAL_HEIGHT)}
        {todayLine(KCAL_HEIGHT)}
        <g clipPath={`url(#${clipId}-k)`}>
          {model.kcal.map((k) => (
            <rect
              key={k.i}
              x={sx(k.i) - bar / 2}
              y={ky(k.kcal)}
              width={bar}
              height={Math.max(0, ky(k0) - ky(k.kcal))}
              fill={`var(${KCAL_COLOR[k.verdict]})`}
              opacity={KCAL_OPACITY[k.verdict] * (k.i > sel ? LATER_BAR_OPACITY : 1)}
              data-day={addDays(model.dates[0]!, k.i)}
              data-verdict={k.verdict}
            />
          ))}
          <path
            d={stepPath(model.budget.map((b) => ({ x0: sx(b.i - 0.5), x1: sx(b.i + 0.5), y: ky(b.kcal) })))}
            fill="none"
            stroke={`var(${BUDGET_LINE.color})`}
            strokeWidth={BUDGET_LINE.width}
            data-testid="budget-line"
          />
          <g fill="none">
            <path
              d={curve(
                model.maintenance.filter((m) => m.i <= sel),
                (p) => p.kcal,
                ky,
              )}
              stroke={`var(${FORECAST_COLOR})`}
              strokeWidth={2}
            />
            {view.maintenance !== null && (
              <line
                x1={sx(sel)}
                x2={width - PAD.right}
                y1={ky(view.maintenance)}
                y2={ky(view.maintenance)}
                stroke={`var(${FORECAST_COLOR})`}
                strokeWidth={1.5}
                opacity={0.5}
              />
            )}
            {view.eaten !== null && (
              <line
                x1={sx(sel)}
                x2={width - PAD.right}
                y1={ky(view.eaten)}
                y2={ky(view.eaten)}
                stroke={`var(${FORECAST_COLOR})`}
                strokeWidth={1.5}
                strokeDasharray="4 3"
              />
            )}
          </g>
        </g>
        {dayLine(KCAL_HEIGHT)}
      </svg>
      <ChartLegend
        layout="inline"
        className="mt-1 px-2"
        aria-label="Legende der Kalorien"
        data-testid="forecast-kcal-legend"
        items={[
          ...kcalLegend(hasGoal),
          BUDGET_LEGEND,
          {
            key: 'maintenance',
            swatch: 'thickLine',
            color: `var(${FORECAST_COLOR})`,
            // Its number stands in the card "Bedarf am Tag" and only there. The line holds the training like the
            // bars and the budget.
            label:
              !creditsTraining || model.training.some((t) => t > 0)
                ? 'Bedarf am Tag mit Training'
                : 'Bedarf am Tag',
          },
          { key: 'eat', swatch: 'dash', color: `var(${FORECAST_COLOR})`, label: 'Gegessen, Ø 28 Tage' },
        ]}
      />
      <figcaption className="tabular mt-3 text-sm" data-testid="forecast-legend">
        <ChartLegend
          layout="rows"
          className="px-2"
          title={isToday ? `Heute, ${fmtDayShort(view.date)}` : fmtDayShort(view.date)}
          items={[
            {
              key: 'forecast',
              swatch: 'dash',
              color: `var(${FORECAST_COLOR})`,
              label: `Prognose ${fmtDayMonthShort(view.end?.date ?? addDays(model.dates[last]!, model.aheadDays))}`,
              value: view.end ? kg1(view.end.trend) : NO_VALUE,
            },
            {
              key: 'band',
              swatch: 'band',
              color: `var(${FORECAST_COLOR})`,
              opacity: FORECAST_BAND_ALPHA,
              label: 'Spanne',
              value: view.end ? range(view.end.band) : NO_VALUE,
            },
            ...(targetKg !== null
              ? [
                  {
                    key: 'target',
                    swatch: targetDrawn ? ('dash' as const) : undefined,
                    color: 'var(--good)',
                    label: 'Zielgewicht',
                    value: `${fmt2(targetKg)} kg`,
                  },
                ]
              : []),
          ]}
        />
        <Collapsible
          open={accuracyOpen}
          onOpenChange={setAccuracyOpen}
          className="-mx-2 mt-2 border-t border-border/70"
        >
          <DisclosureRow className="px-4">Genauigkeit</DisclosureRow>
          <CollapsibleContent className="px-4 pt-1" data-testid="forecast-accuracy">
            <KeyValueList dense>
              <KeyValueRow label="Trend lag in der Spanne" value={cases(cal.hits)} />
              <KeyValueRow label="Geprüfte Fälle" value={fmt0(cal.checks)} />
              <KeyValueRow label="Spanne danach angepasst" value={widened(cal)} />
              <KeyValueRow
                label="Gegessen, Ø 28 Tage"
                value={view.eaten !== null ? fmtKcal(Math.round(view.eaten / 10) * 10) : NO_VALUE}
              />
            </KeyValueList>
            <Footnote size="sm" className="mt-3">
              In der Spanne nach Tagen
            </Footnote>
            <div className="mt-1 grid h-11 grid-cols-14 gap-0.5" data-testid="forecast-hits">
              {cal.hitsByDays.slice(1).map((c, k) => (
                <span
                  key={k}
                  className="flex items-end bg-muted"
                  title={c !== null ? fmtPercent(c) : undefined}
                >
                  <i
                    className="block w-full bg-muted-foreground/70"
                    style={{ height: `${(c ?? 0) * 100}%` }}
                  />
                </span>
              ))}
            </div>
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>1 Tag</span>
              <span>7 Tage</span>
              <span>14 Tage</span>
            </div>
            {trendCal && (
              <>
                <ChartLegend
                  layout="rows"
                  className="mt-3"
                  aria-label="Ohne Kalorien"
                  items={[
                    {
                      key: 'plain',
                      swatch: 'dash',
                      color: 'var(--muted-foreground)',
                      label: 'Prognose ohne Kalorien',
                      value: view.plainEnd !== null ? kg1(view.plainEnd) : NO_VALUE,
                    },
                  ]}
                />
                <KeyValueList dense>
                  <KeyValueRow label="Trend lag in ihrer Spanne" value={cases(trendCal.hits)} />
                </KeyValueList>
              </>
            )}
          </CollapsibleContent>
        </Collapsible>
      </figcaption>
      <ScreenReaderTable model={model} title={title} />
    </figure>
  );
}

/** The last 60 days as a table for screen readers. */
function ScreenReaderTable({ model, title }: { model: ForecastChartModel; title: string }) {
  const first = Math.max(model.firstChoice, model.dates.length - 60);
  // Each row runs a forecast: computed once per model, not on every scrub.
  const rows = useMemo(
    () => model.dates.slice(first).map((d, k) => ({ d, view: dayView(model, first + k) })),
    [model, first],
  );
  return (
    // sr-only alone still lets the wide table stretch the page sideways on a small screen.
    <div className="relative max-w-full overflow-hidden">
      <table className="sr-only">
        <caption>{title}</caption>
        <thead>
          <tr>
            <th>Datum</th>
            <th>Trend</th>
            <th>Prognose</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ d, view: { trend, end } }) => (
            <tr key={d}>
              <td>{fmtDayShort(d)}</td>
              <td>{trend !== null ? kg1(trend) : NO_VALUE}</td>
              <td>{end ? `${kg1(end.trend)} für ${fmtDayMonthShort(end.date)}` : NO_VALUE}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
