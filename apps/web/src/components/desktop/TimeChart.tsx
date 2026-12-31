import { addDays, diffDays, type ISODate } from '@ft/shared';
import { Fragment, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { ChartFrame } from '@/components/ChartFrame';
import { ChartLegend, type LegendEntry } from '@/components/ChartLegend';
import { ChartSlider } from '@/components/ChartControls';
import { curvePath } from '@/features/progress/forecastChart';
import { axisTicks } from '@/features/progress/verlauf/verlaufChart';
import { useToday } from '@/hooks/data';
import { useChartWidth } from '@/hooks/useChartWidth';
import { fmt0, fmtDate, fmtDayDot, fmtDayLong, fmtMonthShort, NO_VALUE } from '@/lib/format';
import { ChartTooltip, type TooltipRow } from './ChartTooltip';
import { grainSpan, type Grain, type SeriesValues } from './grain';
import { BAR_SHARE, barPath, barWidth, BEFORE_EDGE, BEFORE_FILL, EDGE, niceTicks } from './scale';
import { BEFORE } from './words';

/** An own scale in a panel with series laid over each other. */
export interface SeriesScale {
  /** Series with the same key share the scale. */
  key: string;
  unit: string;
  format?: (v: number) => string;
  domain?: readonly [number, number];
  /** Name above the right axis (“Gewicht”), after the unit. */
  title?: string;
}
export interface TimeSeries {
  key: string;
  label: string;
  /** Colour token: `var(--protein)`. */
  color: string;
  /**
   * `line`, `dash` (target, comparison, forecast), `points` (measurements), `bars`, `band` (area between `lo`
   * and `values`, uncertainty), `step` (budget per day), `versus` (the area between `values`, eaten, and
   * `lo`, budget, in three colours: `color` above `room`, `within` inside it, `under` below), `before` (bars
   * of the period before, wider and pale behind the `bars` of the same panel, which stay unchanged).
   */
  kind: 'line' | 'dash' | 'points' | 'bars' | 'before' | 'band' | 'step' | 'versus';
  values: SeriesValues;
  /** `band`: the lower edge; `versus`: the line compared with. */
  lo?: SeriesValues;
  /** `versus` only: the colours inside the leeway and below it. */
  within?: string;
  under?: string;
  /** `versus` only: the leeway around `lo` as shares of it (0.95 to 1.05). */
  room?: readonly [number, number];
  /** `versus` only: the areas in the legend: above, inside, below. */
  areas?: readonly [string, string, string];
  /** `versus` only: the two words for the distance (“drüber”, “übrig”). */
  words?: readonly [string, string];
  /** `bars` only: an upper limit; what lies above gets the colour for “too much”. */
  limit?: SeriesValues;
  /** What a key stands for (`grain.ts`); a day without it. `grainValues` delivers it. */
  per?: Grain;
  /** Bars with the same name stack, others stand side by side. */
  stack?: string;
  /**
   * Own scale: this lays quantities with different units over each other. Without it the panel's scale
   * counts.
   */
  scale?: SeriesScale;
  /** Own dash pattern of a line (“2 5”): tells apart quantities of one colour family. */
  pattern?: string;
  /** Restrained: thinner and paler (quantities without a visible axis below an emphasised one). */
  quiet?: boolean;
  /** Opacity of the line when many lie over each other. */
  fade?: number;
  /** Emphasised: a stronger line. */
  strong?: boolean;
  /** Lines only: this value is not final yet (the running day); the piece leading to it is dashed. */
  open?: string;
  /** Not in the legend (the title already says it). */
  noLegend?: boolean;
  /** Not shown right now; its place in the legend stays, so nothing jumps when it appears. */
  hidden?: boolean;
  /** Bars with this key are pale (incomplete days, rest days). */
  faint?: (key: string) => boolean;
}
export interface TimePanel {
  key: string;
  title: string;
  unit: string;
  height?: number;
  series: readonly TimeSeries[];
  /** Fixed limits; without them from the values. Bars always start at 0. */
  domain?: readonly [number, number];
  /** Counts for the scale without being drawn: the period before, so that comparing does not change it. */
  room?: SeriesValues;
  format?: (v: number) => string;
  /** At the right of the panel's head: the statement in figures (“Ø 172 von 175 g”). */
  note?: string;
}

const LEFT = 48;
const RIGHT = 4;
const HEAD = 26;
const GAP = 18;
const FOOT = 22;
const OWN = 'feld';

/** A spot on the axis: a day, with hourly series an hour of it. */
interface Spot {
  date: ISODate;
  hour: number | null;
}
/** How many days a spot lasts. */
const UNIT: Record<Grain, number> = { hour: 1 / 24, day: 1, week: 7, month: 30 };
const FINE_FIRST: readonly Grain[] = ['hour', 'day', 'week', 'month'];
/** How far the first or last value may be from the edge for the line to reach it anyway (not weighed). */
const REACH = 3;

/**
 * Quantities over time on ONE time axis with one crosshair and one tooltip. Two forms: one below the other
 * (each quantity its own panel in `panels` with its own scale), or over each other (several series in one
 * panel; series with another unit get `scale`; the first scale stands left, the second right, further ones
 * only in the tooltip). Series per hour, day, week and month may be mixed: with an hourly series the
 * crosshair moves by hours and the days are separated by lines. Click or Enter chooses the day (`onSelect`),
 * arrow keys go one step, with Shift seven days. Everything starts at the left end of the grid lines and ends
 * at the right one: the first bar is flush, a line runs to the edge (with the value before the period, if
 * there is one). With weeks or months the axis starts at their first whole block (`blocksOf`).
 */
export function TimeChart({
  label,
  from: wished,
  to,
  panels,
  regions = [],
  selected = null,
  onSelect,
  legend = true,
  today: given,
}: {
  /** Name for screen readers (“Verlauf”). */
  label: string;
  from: ISODate;
  /** May lie after today (forecast). */
  to: ISODate;
  panels: readonly TimePanel[];
  /** Grey periods behind all panels (holiday, creatine). */
  regions?: readonly { from: ISODate; to: ISODate; label: string; /** In the legend. */ short?: string }[];
  selected?: ISODate | null;
  onSelect?: (date: ISODate) => void;
  /** `'always'`: also with a single series, so the chart is equally high for every period. */
  legend?: boolean | 'always';
  /** The app's day; without it the live one of this device. */
  today?: ISODate;
}) {
  const live = useToday();
  const today = given ?? live;
  const [width, ref] = useChartWidth(640);
  const [hover, setHover] = useState<{ spot: Spot; y: number } | null>(null);
  const all = panels.flatMap((p) => p.series);
  const pers = all.map((s) => s.per ?? 'day');
  const hourly = pers.includes('hour');
  /** The finest grain: the step of the crosshair. */
  const fine = FINE_FIRST.find((g) => pers.includes(g)) ?? 'day';
  const block = all.find((s) => s.per === 'week' || s.per === 'month');
  const from = block ? ([...block.values.keys()].sort()[0] ?? wished) : wished;
  const scalesOf = (p: TimePanel): SeriesScale[] => {
    const out = new Map<string, SeriesScale>();
    for (const s of p.series) {
      const scale = s.scale ?? { key: OWN, unit: p.unit, format: p.format, domain: p.domain };
      if (!out.has(scale.key)) out.set(scale.key, scale);
    }
    return [...out.values()];
  };
  const right = panels.some((p) => scalesOf(p).length > 1) ? LEFT : RIGHT;
  const count = diffDays(from, to) + 1;
  // What is cut off at the edges so that bars are flush and lines start at the edge: the empty room beside
  // the first bar or, without any bars, the half day before the first point.
  const thin = FINE_FIRST.find((g) => all.some((s) => s.kind === 'bars' && (s.per ?? 'day') === g));
  const edge = UNIT[thin ?? fine] * (thin ? (1 - BAR_SHARE) / 2 : 0.5);
  const trim = count > UNIT[thin ?? fine] ? edge : 0;
  const dayW = Math.max(1, width - LEFT - right) / (count - 2 * trim);
  const rim: [number, number] = [LEFT, LEFT + dayW * (count - 2 * trim)];
  /** Days since `from` (with a fraction) to pixels, also outside. */
  const raw = (t: number) => LEFT + (t - trim) * dayW;
  const px = (t: number) => Math.max(rim[0], Math.min(rim[1], raw(t)));
  const start = (key: string, per: Grain) =>
    diffDays(from, key.slice(0, 10)) + (per === 'hour' ? Number(key.slice(11)) / 24 : 0);
  /** The room of a key. */
  const slot: Slot = (key, per) => [raw(start(key, per)), raw(start(key, per) + UNIT[per])];
  const spotKey = (s: Spot, per: Grain): string => {
    if (per === 'hour') return `${s.date}T${String(s.hour ?? 0).padStart(2, '0')}`;
    return per === 'day' ? s.date : addDays(from, Math.floor(diffDays(from, s.date) / UNIT[per]) * UNIT[per]);
  };
  const middle = (s: Spot) => {
    const [a, b] = slot(
      spotKey(s, s.hour === null && fine === 'hour' ? 'day' : fine),
      s.hour === null && fine === 'hour' ? 'day' : fine,
    );
    return Math.max(rim[0], Math.min(rim[1], (a + b) / 2));
  };
  const visible = (key: string, per: Grain) => {
    const [a, b] = grainSpan(key, per);
    return b >= from && a <= to;
  };

  const heights = panels.map((p) => HEAD + (p.height ?? 96) + GAP);
  const laid = panels.map((p, i) => {
    const h = p.height ?? 96;
    const y0 = heights.slice(0, i).reduce((a, b) => a + b, 0) + HEAD;
    const scales = scalesOf(p).map((scale) => {
      const mine = p.series.filter((s) => (s.scale?.key ?? OWN) === scale.key);
      const values = mine.flatMap((s) => inView([s.values, s.lo], (k) => visible(k, s.per ?? 'day')));
      if (scale.key === OWN) values.push(...inView([p.room], () => true));
      for (const name of new Set(mine.flatMap((s) => s.stack ?? []))) {
        const list = mine.filter((s) => s.stack === name);
        const sums = new Map<string, number>();
        for (const s of list)
          for (const [k, v] of s.values)
            if (visible(k, s.per ?? 'day')) sums.set(k, (sums.get(k) ?? 0) + (v ?? 0));
        values.push(...sums.values());
      }
      const hasBars = mine.some((s) => s.kind === 'bars');
      const lo = scale.domain?.[0] ?? Math.min(...values, hasBars ? 0 : Infinity);
      const hi = scale.domain?.[1] ?? Math.max(...values, hasBars ? 1 : -Infinity);
      const { range, ticks } = niceTicks(lo, hi, h > 130 ? 4 : 2);
      const y = (v: number) => y0 + ((range[1] - v) / (range[1] - range[0])) * h;
      return { ...scale, format: scale.format ?? fmt0, y, ticks, base: y(Math.max(0, range[0])) };
    });
    return { panel: p, y0, h, scales };
  });
  const height = heights.reduce((a, b) => a + b, 0) - GAP + FOOT;
  const at = hover?.spot ?? null;
  const shown = at ?? (selected ? { date: selected, hour: hourly ? 12 : null } : null);

  const steps = Math.max(1, Math.round(count / UNIT[fine]));
  const spotAt = (i: number): Spot => {
    const n = Math.max(0, Math.min(steps - 1, i));
    return hourly
      ? { date: addDays(from, Math.floor(n / 24)), hour: n % 24 }
      : { date: addDays(from, n * UNIT[fine]), hour: null };
  };
  const indexOf = (s: Spot) =>
    hourly ? diffDays(from, s.date) * 24 + (s.hour ?? 0) : Math.floor(diffDays(from, s.date) / UNIT[fine]);
  const dayUnder = (e: { clientX: number; currentTarget: Element }) =>
    (e.clientX - e.currentTarget.getBoundingClientRect().left - LEFT) / dayW + trim;
  const spotUnder = (e: { clientX: number; currentTarget: Element }) =>
    spotAt(Math.floor(dayUnder(e) / UNIT[fine] + 1e-6));
  const onMove = (e: PointerEvent<SVGSVGElement>) =>
    setHover({ spot: spotUnder(e), y: e.clientY - e.currentTarget.getBoundingClientRect().top });
  const last = to > today ? indexOf({ date: today, hour: hourly ? 23 : null }) : steps - 1;
  const onKey = (e: KeyboardEvent) => {
    const cur = shown ? indexOf(shown) : last;
    const step = e.shiftKey ? (hourly ? 7 * 24 : 7) : 1;
    let next: number | null = null;
    if (e.key === 'ArrowRight') next = cur + step;
    else if (e.key === 'ArrowLeft') next = cur - step;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = last;
    else if (e.key === 'Enter' && shown) onSelect?.(shown.date);
    else if (e.key === 'Escape' && hover) {
      e.preventDefault();
      setHover(null);
    }
    if (next === null) return;
    e.preventDefault();
    setHover({ spot: spotAt(next), y: 24 });
  };

  const rows: TooltipRow[] = at
    ? laid.flatMap(({ panel, scales }) => {
        const list = panel.series.flatMap((s) => {
          if (s.hidden) return [];
          const scale = scales.find((x) => x.key === (s.scale?.key ?? OWN))!;
          const v = valueAt(s, spotKey(at, s.per ?? 'day'));
          if (v === undefined || (s.stack && !v)) return [];
          const lo = s.lo?.get(spotKey(at, s.per ?? 'day'));
          const f = scale.format;
          const per = s.per ?? 'day';
          if (s.kind === 'versus') {
            if (v === null || lo == null) return [];
            const [over, under] = s.words ?? ['darüber', 'darunter'];
            return {
              v,
              stack: undefined,
              color: undefined,
              dash: false,
              label: v > lo ? over : under,
              value: `${f(Math.abs(v - lo))}\u00a0${scale.unit}`,
              scale,
            };
          }
          return {
            v,
            stack: s.stack,
            color: s.color,
            dash: s.kind === 'dash' || s.kind === 'step',
            label:
              per === fine
                ? s.label
                : per === 'week'
                  ? `${s.label} (Woche)`
                  : per === 'month'
                    ? `${s.label} (Monat)`
                    : hourly && per === 'day'
                      ? `${s.label} (Tag)`
                      : s.label,
            value:
              v === null
                ? NO_VALUE
                : `${s.kind === 'band' && lo != null ? `${f(lo)} bis ` : ''}${f(v)}${scale.unit && `\u00a0${scale.unit}`}`,
            scale,
          };
        });
        const stacked = list.filter((r) => r.stack);
        const sum = stacked.reduce((a, r) => a + (r.v ?? 0), 0);
        const unit = stacked[0]?.scale.unit;
        return [
          ...list,
          ...(stacked.length > 1
            ? [
                {
                  label: 'Summe',
                  value: `${stacked[0]!.scale.format(sum)}${unit && `\u00a0${unit}`}`,
                },
              ]
            : []),
        ];
      })
    : [];
  // What is the same in several panels (target, period before) stands once in the legend.
  const region = at ? regions.find((r) => at.date >= r.from && at.date <= r.to) : undefined;
  const entries: (LegendEntry & { off?: boolean })[] = laid
    .flatMap(({ panel, scales }) =>
      panel.series
        .filter((s) => !s.noLegend)
        .flatMap((s) => {
          if (s.kind === 'versus')
            return [s.color, s.within!, s.under!].map((color, i) => ({
              key: `${panel.key}-${s.key}-${i}`,
              swatch: 'region' as const,
              color,
              opacity: AREA,
              label: s.areas![i]!,
              off: s.hidden,
            }));
          const unit = scales.length > 1 && (s.scale?.unit ?? panel.unit);
          return {
            key: `${panel.key}-${s.key}`,
            ...swatch(s),
            color: s.color,
            label: unit ? `${s.label} (${unit})` : s.label,
          };
        }),
    )
    .filter(
      (e, i, l) =>
        l.findIndex((x) => x.label === e.label && (x.color === e.color || e.label === BEFORE)) === i,
    );
  if (
    all.some(
      (s) => s.limit && [...s.values].some(([k, v]) => v !== null && v > (s.limit!.get(k) ?? Infinity)),
    )
  )
    entries.push({
      key: 'limit',
      swatch: 'region',
      color: 'var(--over)',
      opacity: 1,
      label: 'über dem Höchstwert',
    });
  if (regions.some((r) => r.to >= from && r.from <= to))
    entries.push({
      key: 'region',
      swatch: 'region',
      color: 'var(--muted-foreground)',
      opacity: 0.15,
      label: regions.map((r) => r.short ?? r.label).join(', '),
    });
  const titleOf = (s: Spot) =>
    fine === 'week' || fine === 'month'
      ? grainSpan(spotKey(s, fine), fine)
          .map((d, i) => (i ? fmtDate(d) : fmtDayDot(d)))
          .join(' bis ')
      : `${fmtDayLong(s.date)}${s.hour === null ? '' : `, ${s.hour} bis ${s.hour + 1} Uhr`}`;
  const title = at && titleOf(at);

  return (
    <ChartFrame>
      <div ref={ref} className="relative">
        <ChartSlider
          label={label}
          min={0}
          max={steps - 1}
          now={shown ? indexOf(shown) : steps - 1}
          valueText={title ?? (selected ? fmtDayLong(selected) : 'kein Tag')}
          width={width}
          height={height}
          viewBox={`0 0 ${width} ${height}`}
          onPointerMove={onMove}
          onPointerLeave={() => setHover(null)}
          onKeyDown={onKey}
          onBlur={() => setHover(null)}
          onClick={(e) => {
            const date = addDays(from, Math.max(0, Math.min(count - 1, Math.floor(dayUnder(e)))));
            if (date <= today) onSelect?.(date);
          }}
          className={onSelect && 'cursor-pointer'}
        >
          {regions.map((r) => {
            if (r.to < from || r.from > to) return null;
            const a = px(diffDays(from, r.from));
            return (
              <rect
                key={r.from}
                x={a}
                width={px(diffDays(from, r.to) + 1) - a}
                y={HEAD}
                height={height - FOOT - HEAD}
                fill="var(--muted-foreground)"
                opacity={0.1}
              />
            );
          })}
          {/* Without a legend a period names itself. */}
          {!legend &&
            regions.map((r) => (
              <text
                key={r.from}
                x={px(diffDays(from, r.from < from ? from : r.from)) + 4}
                y={HEAD + 13}
                className="text-micro"
                fill="var(--muted-foreground)"
              >
                {r.label}
              </text>
            ))}
          {laid.map(({ panel, y0, h, scales }) => (
            <Fragment key={panel.key}>
              <text x={4} y={y0 - 11} className="text-xs font-semibold" fill="var(--foreground)">
                {panel.title}
                <tspan dx={6} fontWeight={400} fill="var(--muted-foreground)">
                  {scales.length > 1 ? scales[0]!.unit : panel.unit}
                </tspan>
              </text>
              {(panel.note || scales.length > 1) && (
                <text
                  x={rim[1] + (scales.length > 1 ? LEFT - 4 : 0)}
                  y={y0 - 11}
                  textAnchor="end"
                  className="tabular text-xs"
                  fill="var(--muted-foreground)"
                >
                  {scales.length > 1 ? (
                    <>
                      <tspan fontWeight={600} fill="var(--foreground)">
                        {scales[1]!.title}
                      </tspan>{' '}
                      {scales[1]!.unit}
                    </>
                  ) : (
                    panel.note
                  )}
                </text>
              )}
              {scales.slice(0, 2).map((scale, side) =>
                scale.ticks.map((t) => (
                  <g key={`${scale.key}-${t}`}>
                    {side === 0 && (
                      <line
                        x1={LEFT}
                        x2={width - right}
                        y1={scale.y(t)}
                        y2={scale.y(t)}
                        stroke="var(--border)"
                      />
                    )}
                    <text
                      x={side === 0 ? LEFT - 8 : width - right + 8}
                      y={scale.y(t) + 4}
                      textAnchor={side === 0 ? 'end' : 'start'}
                      className="tabular text-micro"
                      fill="var(--muted-foreground)"
                    >
                      {scale.format(t)}
                    </text>
                  </g>
                )),
              )}
              <svg x={0} y={y0 - 4} width={width} height={h + 8} viewBox={`0 ${y0 - 4} ${width} ${h + 8}`}>
                {/* The period before lies at the very back. */}
                {[
                  ...panel.series.filter((s) => s.kind === 'before'),
                  ...panel.series.filter((s) => s.kind !== 'before' && !s.hidden),
                ].map((s) => {
                  const scale = scales.find((x) => x.key === (s.scale?.key ?? OWN))!;
                  return (
                    <SeriesMarks
                      key={s.key}
                      s={s}
                      all={panel.series}
                      slot={slot}
                      visible={visible}
                      rim={rim}
                      y={scale.y}
                      base={scale.base}
                      hot={at && spotKey(at, s.per ?? 'day')}
                    />
                  );
                })}
              </svg>
            </Fragment>
          ))}
          <TimeAxis
            from={from}
            to={to}
            hours={hourly && count <= 3}
            block={block ? (UNIT[block.per!] as 7 | 30) : null}
            px={px}
            rim={rim}
            y={height - 6}
            dayW={dayW}
          />
          {to > today && (
            <line
              x1={px(diffDays(from, today) + 0.5)}
              x2={px(diffDays(from, today) + 0.5)}
              y1={HEAD}
              y2={height - FOOT}
              stroke="var(--muted-foreground)"
              strokeDasharray="2 3"
            />
          )}
          {selected && selected >= from && selected <= to && count > 1 && (
            <line
              x1={px(diffDays(from, selected) + 0.5)}
              x2={px(diffDays(from, selected) + 0.5)}
              y1={HEAD - 4}
              y2={height - FOOT}
              stroke="var(--primary)"
              strokeWidth={1.5}
            />
          )}
          {at && (
            <line
              x1={middle(at)}
              x2={middle(at)}
              y1={HEAD - 4}
              y2={height - FOOT}
              stroke="var(--muted-foreground)"
            />
          )}
        </ChartSlider>
        {at && hover && (
          <ChartTooltip x={middle(at)} y={hover.y} title={title!} rows={rows} foot={region?.label} />
        )}
      </div>
      {legend === 'always' && !entries.length && <div aria-hidden className="mt-2 h-7" />}
      {legend && entries.length > (legend === 'always' ? 0 : 1) && (
        <div className="mt-2 grid [&>*]:[grid-area:1/1]">
          <ChartLegend layout="inline" items={entries.filter((e) => !e.off)} className="px-2" />
          {/* As high as without comparison, even when the legend is then a line shorter. */}
          {entries.some((e) => e.off) && (
            <div aria-hidden className="invisible">
              <ChartLegend
                layout="inline"
                items={entries.filter((e) => e.label !== BEFORE)}
                className="px-2"
              />
            </div>
          )}
        </div>
      )}
    </ChartFrame>
  );
}

function TimeAxis({
  from,
  to,
  hours,
  block,
  px,
  rim,
  y,
  dayW,
}: {
  from: ISODate;
  to: ISODate;
  /** Up to three days in hours: times instead of only the days. */
  hours: boolean;
  /** Bars per week or month: their period stands below. */
  block: 7 | 30 | null;
  px: (t: number) => number;
  rim: readonly [number, number];
  y: number;
  dayW: number;
}) {
  const count = diffDays(from, to) + 1;
  const every = [3, 6, 12].find((n) => (dayW / 24) * n > 44) ?? 12;
  const blockW = (block ?? 0) * dayW;
  const ticks = hours
    ? Array.from({ length: count * (24 / every) + 1 }, (_, i) => i * every).map((h) => ({
        key: String(h),
        x: px(h / 24),
        text:
          h % 24 === 0 && count > 1 && h < count * 24
            ? fmtDayDot(addDays(from, h / 24))
            : `${String(h % 24).padStart(2, '0')}:00`,
      }))
    : block && blockW > 40
      ? Array.from({ length: Math.round(count / block) }, (_, i) => {
          const [a, b] = [addDays(from, i * block), addDays(from, (i + 1) * block - 1)];
          return {
            key: a,
            x: px((i + 0.5) * block),
            text: blockW > 110 ? `${fmtDayDot(a)} bis ${fmtDayDot(b)}` : `ab ${fmtDayDot(a)}`,
          };
        }).filter((_, i, l) => blockW > 58 || (l.length - 1 - i) % 2 === 0)
      : count <= 14
        ? Array.from({ length: count }, (_, i) => ({
            key: String(i),
            x: px(i + 0.5),
            text: fmtDayDot(addDays(from, i)),
          })).filter((_, i) => dayW > 40 || i % 2 === 0)
        : axisTicks(from, to).map((t) => ({
            key: t.date,
            x: px(diffDays(from, t.date) + 0.5),
            text: t.kind === 'month' ? fmtMonthShort(t.date) : fmtDayDot(t.date),
          }));
  return ticks.map((t) => (
    <text
      key={t.key}
      x={t.x}
      y={y}
      textAnchor={t.x < rim[0] + 12 ? 'start' : t.x > rim[1] - 16 ? 'end' : 'middle'}
      className="tabular text-micro"
      fill="var(--muted-foreground)"
    >
      {t.text}
    </text>
  ));
}

function inView(maps: readonly (SeriesValues | undefined)[], visible: (key: string) => boolean): number[] {
  const out: number[] = [];
  for (const m of maps) if (m) for (const [k, v] of m) if (v !== null && visible(k)) out.push(v);
  return out;
}
/** undefined: the series has nothing to say at this spot (forecast before today, hour without food). */
function valueAt(s: TimeSeries, key: string): number | null | undefined {
  const v = s.values.get(key);
  // Between two measurements a line has the last value.
  if (v === undefined && s.kind === 'line' && (s.per ?? 'day') === 'day')
    for (let i = 1; i <= 6; i++) {
      const old = s.values.get(addDays(key, -i));
      if (old != null) return old;
    }
  return v;
}
function swatch(s: TimeSeries): Pick<LegendEntry, 'swatch' | 'opacity'> {
  if (s.kind === 'dash' || s.kind === 'step') return { swatch: 'dash' };
  if (s.kind === 'points') return { swatch: 'point' };
  if (s.kind === 'band') return { swatch: 'band', opacity: 0.2 };
  if (s.kind === 'bars' || s.kind === 'before') return { swatch: 'region', opacity: 1 };
  return { swatch: 'line' };
}

type Slot = (key: string, per: Grain) => [number, number];
type Point = readonly [x: number, y: number];
/** Opacity of the area between two lines. */
const AREA = 0.3;
const straight = (ps: readonly Point[]) => ps.map(([a, b], i) => `${i ? 'L' : 'M'}${a} ${b}`).join('');
/** A single bar over the whole width would be an area. */
const LONE = 220;

function SeriesMarks({
  s,
  all,
  slot,
  visible,
  rim,
  y,
  base,
  hot,
}: {
  s: TimeSeries;
  /** All series of the panel: bars share their room or stack. */
  all: readonly TimeSeries[];
  slot: Slot;
  visible: (key: string, per: Grain) => boolean;
  /** Left and right edge of the plot. */
  rim: readonly [number, number];
  y: (v: number) => number;
  /** The zero line of the bars. */
  base: number;
  /** The key under the crosshair. */
  hot: string | null;
}) {
  const per = s.per ?? 'day';
  const known = [...s.values].filter(([k, v]) => v !== null && (!s.lo || s.lo.get(k) != null)) as [
    string,
    number,
  ][];
  known.sort((a, b) => a[0].localeCompare(b[0]));
  const list = known.filter(([k]) => visible(k, per));
  const mid = (key: string) => {
    const [a, b] = slot(key, per);
    return (a + b) / 2;
  };
  /**
   * A piece of line as points, extended at the edge of the plot: towards the neighbour outside, else level.
   */
  const line = (run: readonly [string, number][], of: (key: string, v: number) => number): Point[] => {
    const every = run.map(([k, v]) => [mid(k), y(of(k, v))] as const);
    // A day beside the first weekly bar is just outside: the line still starts exactly at the edge.
    const inside = every.filter(([x]) => x >= rim[0] - 0.5 && x <= rim[1] + 0.5);
    const ps = inside.length ? inside : every;
    const first = every.indexOf(ps[0]!);
    const unit = slot(run[0]![0], per)[1] - slot(run[0]![0], per)[0];
    const reach = unit * (per === 'day' ? REACH + 0.51 : 0.51);
    const beyond = (side: 0 | 1) => {
      const p = side ? ps.at(-1)! : ps[0]!;
      // The area ends before the running day, else it would stand for something still open.
      if (side && s.kind === 'versus' && s.open && visible(s.open, per)) return [];
      const away = Math.abs(p[0] - rim[side]);
      if (away < 0.5 || (side ? p[0] > rim[1] : p[0] < rim[0])) return [];
      const i =
        known.findIndex(([k]) => k === run[side ? first + ps.length - 1 : first]![0]) + (side ? 1 : -1);
      const next = known[i];
      if (next && Math.abs(mid(next[0]) - p[0]) < unit * 14) {
        const q = [mid(next[0]), y(of(next[0], next[1]))] as const;
        return [[rim[side], p[1] + ((q[1] - p[1]) * (rim[side] - p[0])) / (q[0] - p[0])] as const];
      }
      return away <= reach ? [[rim[side], p[1]] as const] : [];
    };
    return [...beyond(0), ...ps, ...beyond(1)];
  };
  if (s.kind === 'before')
    return list.map(([k, v]) => {
      const [a, b] = slot(k, per).map((x) => Math.max(rim[0], Math.min(rim[1], x))) as [number, number];
      if (v <= 0 || b <= a) return null;
      return (
        <g key={k}>
          <rect x={a} width={b - a} y={y(v)} height={base - y(v)} fill={BEFORE_FILL} />
          <rect x={a} width={b - a} y={y(v)} height={EDGE} fill={BEFORE_EDGE} />
        </g>
      );
    });
  if (s.kind === 'bars') {
    const columns = [...new Set(all.filter((x) => x.kind === 'bars').map((x) => x.stack ?? x.key))];
    const column = columns.indexOf(s.stack ?? s.key);
    const below = s.stack ? all.slice(0, all.indexOf(s)).filter((x) => x.stack === s.stack) : [];
    const above = s.stack ? all.slice(all.indexOf(s) + 1).filter((x) => x.stack === s.stack) : [];
    return list.map(([k, v]) => {
      if (v === 0) return null;
      const [x0, x1] = slot(k, per);
      const lone = x0 <= rim[0] + 0.5 && x1 >= rim[1] - 0.5;
      const group = lone ? Math.min(LONE, x1 - x0) : barWidth(x1 - x0, per === 'hour' ? 2 : 1);
      const between = columns.length > 1 && group / columns.length > 5 ? 2 : 0;
      const w = (group - between * (columns.length - 1)) / columns.length;
      const left = (lone ? rim[0] : (x0 + x1 - group) / 2) + column * (w + between);
      const from = below.reduce((sum, x) => sum + (x.values.get(k) ?? 0), 0);
      const foot = from ? y(from) - 1 : base;
      const top = !above.some((x) => x.values.get(k));
      const limit = s.limit?.get(k);
      const cut = limit != null && v > limit ? limit : null;
      const opacity = s.faint?.(k) ? 0.35 : k === hot || hot === null ? 1 : 0.8;
      const upper = y(from + v);
      return (
        <g key={k} opacity={opacity}>
          <path
            d={
              v < 0
                ? `M${left},${base}h${w}V${y(v)}h${-w}Z`
                : cut === null
                  ? barPath(left, upper, w, Math.max(0, foot - upper), top ? 3 : 0)
                  : barPath(left, y(cut), w, Math.max(0, foot - y(cut)), 0)
            }
            fill={s.color}
          />
          {cut !== null && <path d={barPath(left, upper, w, y(cut) - upper, 3)} fill="var(--over)" />}
        </g>
      );
    });
  }
  if (s.kind === 'points') {
    const tight = list.length > 0 && slot(list[0]![0], per)[1] - slot(list[0]![0], per)[0] < 5;
    return list
      .filter(([k]) => mid(k) >= rim[0] - 0.5 && mid(k) <= rim[1] + 0.5)
      .map(([k, v]) => (
        <circle
          key={k}
          cx={mid(k)}
          cy={y(v)}
          r={k === hot ? 4 : tight ? 2 : 3}
          fill={s.color}
          opacity={k === hot ? 1 : 0.55}
        />
      ));
  }
  if (list.length === 0) return null;
  if (s.kind === 'band') {
    const up = line(list, (_, v) => v);
    const down = line(list, (k) => s.lo?.get(k) ?? 0).reverse();
    return up.length > 1 ? (
      <path d={`${curvePath(up)}${curvePath(down).replace(/^M/, 'L')}Z`} fill={s.color} opacity={0.18} />
    ) : null;
  }
  if (s.kind === 'versus') {
    const [low, high] = s.room ?? [1, 1];
    const edge = (run: readonly [string, number][], share: number) =>
      line(run, (k) => (s.lo!.get(k) ?? 0) * share);
    const [over, within, under] = runs(
      list.filter(([k]) => k !== s.open),
      per,
    )
      .map((run) =>
        between(
          line(run, (_, v) => v),
          edge(run, 1),
          edge(run, high),
          edge(run, low),
        ),
      )
      .reduce((a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], ['', '', '']);
    return (
      <>
        <path d={over} fill={s.color} opacity={AREA} />
        <path d={within} fill={s.within} opacity={AREA} />
        <path d={under} fill={s.under} opacity={AREA} />
      </>
    );
  }
  if (s.kind === 'step') {
    let d = '';
    let end = -1;
    for (const [k, v] of list) {
      const [a, b] = slot(k, per).map((x) => Math.max(rim[0], Math.min(rim[1], x))) as [number, number];
      d += `${Math.abs(a - end) < 0.5 ? 'L' : 'M'}${a.toFixed(1)},${y(v).toFixed(1)}H${b.toFixed(1)}`;
      end = b;
    }
    return (
      <path
        d={d}
        fill="none"
        stroke={s.color}
        strokeWidth={s.strong ? 2.5 : 1.5}
        strokeDasharray="6 4"
        opacity={s.fade ?? 1}
      />
    );
  }
  // Means and overlaid quantities are joined straight: a curve would overshoot the values.
  const path = per === 'day' && !s.quiet && !s.strong ? curvePath : straight;
  const value = hot ? s.values.get(hot) : null;
  return (
    <>
      {runs(list, per).map((run) => {
        const ps = line(run, (_, v) => v);
        const [a, b] = slot(run[0]![0], per);
        const from = s.open && run.length > 1 && run.at(-1)![0] === s.open ? mid(run.at(-2)![0]) : null;
        const [firm, open] =
          from === null ? [ps, []] : [ps.filter(([x]) => x <= from), ps.filter(([x]) => x >= from)];
        return (
          <Fragment key={run[0]![0]}>
            {open.length > 1 && (
              <path
                d={straight(open)}
                fill="none"
                stroke={s.color}
                strokeWidth={1.75}
                strokeDasharray="2 4"
              />
            )}
            <path
              // A single value is a line across its room, else it could not be seen.
              d={firm.length === 1 ? `M${a} ${firm[0]![1]}H${b}` : path(firm)}
              fill="none"
              stroke={s.color}
              strokeWidth={s.strong ? 2.5 : s.quiet ? 1.75 : 2}
              opacity={s.fade ?? 1}
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray={s.pattern ?? (s.kind === 'dash' ? '6 4' : undefined)}
            />
          </Fragment>
        );
      })}
      {hot && s.kind === 'line' && value != null && (
        <circle
          cx={Math.max(rim[0], Math.min(rim[1], mid(hot)))}
          cy={y(value)}
          r={4.5}
          fill={s.color}
          stroke="var(--card)"
          strokeWidth={2}
        />
      )}
    </>
  );
}
/**
 * The area between two lines with the same spots, split into “first above `high`”, “between `high` and `low`”
 * and “below `low`”. Where the first crosses a limit the colour changes exactly there.
 */
function between(
  a: readonly Point[],
  b: readonly Point[],
  high: readonly Point[],
  low: readonly Point[],
): [string, string, string] {
  const out: [string, string, string] = ['', '', ''];
  const mix = (l: readonly Point[], i: number, t: number) => l[i - 1]![1] + (l[i]![1] - l[i - 1]![1]) * t;
  for (let i = 1; i < a.length; i++) {
    const x = (t: number) => a[i - 1]![0] + (a[i]![0] - a[i - 1]![0]) * t;
    // Distance to the limit at the start and the end of the piece; a change of sign means a cut in between.
    const cuts = [high, low].flatMap((edge) => {
      const [d0, d1] = [mix(edge, i, 0) - mix(a, i, 0), mix(edge, i, 1) - mix(a, i, 1)];
      return d0 * d1 < 0 ? [d0 / (d0 - d1)] : [];
    });
    const stops = [0, ...cuts.sort((p, q) => p - q), 1];
    for (let n = 1; n < stops.length; n++) {
      const [s, e] = [stops[n - 1]!, stops[n]!];
      const m = (s + e) / 2;
      const zone = mix(a, i, m) < mix(high, i, m) ? 0 : mix(a, i, m) <= mix(low, i, m) ? 1 : 2;
      out[zone] +=
        `M${x(s)} ${mix(a, i, s)}L${x(e)} ${mix(a, i, e)}L${x(e)} ${mix(b, i, e)}L${x(s)} ${mix(b, i, s)}Z`;
    }
  }
  return out;
}
/** A line breaks where nothing was measured for longer: missing days stay visible. */
function runs(list: readonly [string, number][], per: Grain): [string, number][][] {
  const most = { hour: 1, day: 14, week: 7, month: 31 }[per];
  const out: [string, number][][] = [];
  for (const p of list) {
    const run = out.at(-1);
    if (run && diffDays(run.at(-1)![0].slice(0, 10), p[0].slice(0, 10)) <= most) run.push(p);
    else out.push([p]);
  }
  return out;
}

/** A series from day rows: `dayValues(rows, (r) => r.steps)`. */
export function dayValues<R extends { date: ISODate }>(
  rows: readonly R[],
  value: (r: R) => number | null,
): SeriesValues {
  return new Map(rows.map((r) => [r.date, value(r)]));
}
