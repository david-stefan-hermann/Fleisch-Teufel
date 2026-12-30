/**
 * Thin uPlot wrapper: responsive width, theme-aware colors (CSS custom properties, re-read on
 * light/dark switches), one y-axis only, a `ChartLegend layout="table"` under the plot that shows the
 * values of the chosen day (the newest without one) and switches series on and off (uPlot's own legend
 * is off), and a visually hidden data table for screen readers.
 *
 * The plot is built once per series structure, height and theme; new data (another period) goes
 * in with `setData`, so switching periods does not flash a fresh chart.
 *
 * The edges: only a chart with bars has half a day of air at both ends, every other one runs from axis to edge.
 * Data outside `xRange` leads a line in from the value before the period (and out to the one after it): it is
 * drawn up to the edge, but it is no day of the chart (cursor, legend and table never get to it).
 *
 * Bars in several colours are one series per colour with `legend: false`; a `kind: 'legend'` series carries the
 * value of all of them into the legend.
 *
 * Regions (days a creatine phase leaves out) are grey areas behind the series, without text; a
 * `kind: 'legend'` series with `swatch: 'region'` names them in the legend with a filled marker.
 */
import { useEffect, useRef, useState } from 'react';
import uPlot, { type AlignedData, type Options, type Series } from 'uplot';
import 'uplot/dist/uPlot.min.css';
import { ChartLegend, type LegendEntry, type LegendSwatch } from '@/components/ChartLegend';
import { useAppearance } from '@/lib/appearance';
import { NO_VALUE } from '@/lib/format';
import { xOf } from '@/lib/time';

export { xOf };

/** The grey of a region ("nicht gewertet"): one place for the area and its legend marker. */
export const CHART_REGION = { color: '--muted-foreground', alpha: 0.15 } as const;

export interface ChartSeries {
  label: string;
  /** CSS custom property name, e.g. `--protein`. */
  color: string;
  /** 'legend': no mark, only a legend entry and value (e.g. of bars in several colours). */
  kind?: 'line' | 'bars' | 'points' | 'step' | 'legend';
  /** false: no legend row, no screen reader column, no cursor point (one colour of the bars). */
  legend?: false;
  opacity?: number;
  dash?: number[];
  width?: number;
  /** Value formatter for legend/tooltip. */
  format?: (v: number) => string;
  /** 'region': a legend-only series whose marker is filled like the regions (values on their own scale). */
  swatch?: 'region';
}

interface ChartProps {
  /** x in seconds (uPlot convention), then one array per series. */
  data: AlignedData;
  series: ChartSeries[];
  height?: number;
  yLabel?: string;
  /** Accessible summary of what the chart shows. */
  title: string;
  yRange?: [number | null, number | null];
  /** Fixed x-range [from, to] as ISO dates (keeps the period visible with few points). */
  xRange?: [string, string];
  /** A word per day of `data` for the screen reader table ("im Ziel"): what a colour says. */
  words?: { label: string; values: readonly (string | null)[] };
  /** Grey areas behind the series, x in the units of the data; each covers its days whole. */
  regions?: { from: number; to: number }[];
}

function cssVar(name: string, el: Element): string {
  // The canvas needs a literal colour: #888 only stands in where a token is missing (no stylesheet, tests).
  return getComputedStyle(el).getPropertyValue(name).trim() || '#888';
}

/** The size of a text token (`--text-micro`, in rem) in CSS px, for the canvas font of the axes. */
function textPx(name: string, el: Element): number {
  const raw = cssVar(name, el);
  const n = parseFloat(raw);
  if (!Number.isFinite(n)) return 11;
  return raw.endsWith('rem') ? n * parseFloat(getComputedStyle(document.documentElement).fontSize) : n;
}

/** The legend mark of a series: the mark it draws. */
function swatchOf(s: ChartSeries): LegendSwatch {
  if (s.swatch === 'region') return 'region';
  if (s.kind === 'points') return 'dot';
  if (s.kind === 'bars' || s.kind === 'legend') return 'point';
  if (s.dash) return 'dash';
  return (s.width ?? 2) >= 2.5 ? 'thickLine' : 'line';
}

const dateFmt = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short' });
const dateLong = new Intl.DateTimeFormat('de-DE', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

export function Chart({ data, series, height = 220, title, yRange, xRange, words, regions }: ChartProps) {
  const wrap = useRef<HTMLDivElement>(null);
  const plot = useRef<uPlot | null>(null);
  // Colors are read from CSS variables: rebuild when the app theme changes.
  const dark = useAppearance().mode === 'dark';
  // Latest props for the long-lived plot (formatters, ranges, data at build time).
  const latest = useRef({ data, series, yRange, xRange, regions });
  useEffect(() => {
    latest.current = { data, series, yRange, xRange, regions };
  });
  // The day the cursor is on (null: none, the legend shows the newest day) and the series switched off.
  const [cursorIdx, setCursorIdx] = useState<number | null>(null);
  const [hidden, setHidden] = useState<ReadonlySet<string>>(() => new Set());
  const hiddenNow = useRef(hidden);
  useEffect(() => {
    hiddenNow.current = hidden;
  });
  // Rebuild only when the series change in shape or style, not for new values or ranges.
  const structure = JSON.stringify(series.map(({ format: _format, ...rest }) => rest));

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const cfgs = latest.current.series;
    const ink = cssVar('--muted-foreground', el);
    const grid = cssVar('--border', el);
    const surface = cssVar('--card', el);
    const font = `${textPx('--text-micro', el)}px ${cssVar('--font-sans', el)}`;
    const s: Series[] = [
      { label: 'Datum', value: (_u, v) => (v == null ? NO_VALUE : dateLong.format(new Date(v * 1000))) },
      ...cfgs.map((cfg, i): Series => {
        const color = cssVar(cfg.color, el);
        const base: Series = {
          label: cfg.label,
          show: !hiddenNow.current.has(cfg.label),
          stroke: color,
          alpha: cfg.opacity ?? 1,
          width: cfg.width ?? 2,
          dash: cfg.dash,
          spanGaps: cfg.kind !== 'bars',
          value: (_u, v) => {
            const format = latest.current.series[i]?.format;
            return v == null ? NO_VALUE : (format?.(v) ?? String(Math.round(v)));
          },
          points: {
            show: cfg.kind === 'points',
            size: 7,
            stroke: color,
            fill: surface,
            width: 2,
          },
        };
        if (cfg.kind === 'bars')
          return {
            ...base,
            fill: color,
            width: 0,
            paths: uPlot.paths.bars!({
              size: [BAR_FACTOR, BAR_MAX],
              radius: 0.25,
              gap: 2,
            }),
            points: { show: false },
          };
        if (cfg.kind === 'points') return { ...base, width: 0, paths: () => null };
        if (cfg.kind === 'legend' && cfg.swatch) {
          const fill = `color-mix(in srgb, ${cssVar(CHART_REGION.color, el)} ${CHART_REGION.alpha * 100}%, transparent)`;
          return { ...base, stroke: fill, fill, scale: 'swatch', paths: () => null, points: { show: false } };
        }
        if (cfg.kind === 'legend') return { ...base, paths: () => null, points: { show: false } };
        if (cfg.kind === 'step') return { ...base, paths: centeredSteps };
        return base;
      }),
    ];
    const opts: Options = {
      width: el.clientWidth,
      height,
      series: s,
      cursor: {
        drag: { x: false, y: false },
        // The cursor line sits on the day whose values the points and legend show, not under the finger.
        move: (u, left, top) => {
          const xs = u.data[0] as number[];
          if (left < 0 || xs.length === 0) return [left, top];
          const x = xs[inside(latest.current, u.posToIdx(left))];
          return [x === undefined ? left : u.valToPos(x, 'x'), top];
        },
        // Filled in the series color with a ring of the card: a hollow point punched a hole into the line.
        points: {
          size: 9,
          width: 2,
          fill: (u, si) => {
            const stroke = u.series[si]?.stroke;
            return typeof stroke === 'function' ? stroke(u, si) : (stroke ?? ink);
          },
          stroke: () => surface,
        },
      },
      // The legend is a `ChartLegend` under the plot (14 px, 44 px buttons to switch a series).
      legend: { show: false },
      hooks: {
        setCursor: [(u) => setCursorIdx(cursorDay(u, latest.current))],
        ready: [
          (u) => {
            // Bars without a legend entry have no cursor point; the legend-only series marks their top instead.
            const pts = u.root.querySelectorAll<HTMLElement>('.u-cursor-pt');
            cfgs.forEach((cfg, i) => {
              if (cfg.legend === false && pts.length === cfgs.length) pts[i]!.style.display = 'none';
            });
          },
        ],
        drawClear: [(u) => drawRegions(u, latest.current.regions, cssVar(CHART_REGION.color, el))],
      },
      scales: {
        x: {
          time: true,
          range: (_u, min, max): [number, number] => {
            return xEdges(latest.current) ?? [min, max];
          },
        },
        swatch: { range: [0, 1] },
        y: {
          range: (u, dataMin, dataMax): [number | null, number | null] => {
            const [min, max] = withEdges(u, dataMin, dataMax);
            const r = latest.current.yRange;
            if (r) return [r[0] ?? min, r[1] ?? max];
            if (min === null || max === null) return [null, null];
            // All values equal (one weigh-in): uPlot would span 50 to 150 kg.
            return max - min < 0.001 ? [min - 2, max + 2] : uPlot.rangeNum(min, max, 0.1, true);
          },
        },
      },
      axes: [
        {
          stroke: ink,
          grid: { show: false },
          ticks: { stroke: grid, size: 4 },
          values: (_u, ticks) => ticks.map((t) => dateFmt.format(new Date(t * 1000))),
          font,
        },
        {
          stroke: ink,
          grid: { stroke: grid, width: 1 },
          ticks: { show: false },
          size: 44,
          font,
          values: (_u, ticks) => ticks.map((t) => t.toLocaleString('de-DE')),
        },
      ],
    };
    plot.current?.destroy();
    const u = new uPlot(opts, latest.current.data, el);
    plot.current = u;
    const stopTouch = scrubByTouch(u);
    const ro = new ResizeObserver(() => plot.current?.setSize({ width: el.clientWidth, height }));
    ro.observe(el);
    return () => {
      ro.disconnect();
      stopTouch();
      plot.current?.destroy();
      plot.current = null;
    };
  }, [structure, height, dark]);

  // New regions only repaint.
  const regionKey = JSON.stringify(regions ?? []);
  useEffect(() => {
    plot.current?.redraw(false);
  }, [regionKey]);

  // New values (another period, a new entry) update the existing plot.
  useEffect(() => {
    const u = plot.current;
    if (!u || u.data === data) return;
    u.setData(data);
    // A day chosen by finger or mouse keeps its values; without one the legend shows the newest day.
    setCursorIdx(cursorDay(u, latest.current));
  }, [data]);

  const xs = data[0] as number[];
  const tableSeries = series.map((s, si) => ({ s, si })).filter(({ s }) => s.legend !== false);
  const [firstDay, lastDay] = days({ data, series, xRange });
  const idx = cursorIdx !== null && cursorIdx <= lastDay ? cursorIdx : lastIndex(data, firstDay, lastDay);
  const shownDays = lastDay - firstDay + 1;
  const toggle = (si: number, label: string) => {
    const next = new Set(hidden);
    if (next.has(label)) next.delete(label);
    else next.add(label);
    setHidden(next);
    plot.current?.setSeries(si + 1, { show: !next.has(label) });
  };
  const legend: LegendEntry[] = tableSeries.map(({ s, si }) => {
    const v = (data[si + 1] as (number | null | undefined)[])[idx];
    return {
      key: s.label,
      swatch: swatchOf(s),
      color: `var(${s.color})`,
      opacity: s.swatch === 'region' ? CHART_REGION.alpha * 2 : undefined,
      label: s.label,
      value: v == null ? NO_VALUE : (s.format?.(v) ?? String(Math.round(v))),
      hidden: hidden.has(s.label),
      // Only a series with a mark of its own can be switched off.
      onToggle: s.kind === 'legend' ? undefined : () => toggle(si, s.label),
    };
  });
  return (
    <figure className="ft-chart">
      <div ref={wrap} role="img" aria-label={title} className="w-full" />
      <ChartLegend
        layout="table"
        items={legend}
        title={xs[idx] !== undefined ? dateLong.format(new Date(xs[idx]! * 1000)) : undefined}
        className="mt-2 px-2"
        data-testid="chart-legend"
      />
      {/* sr-only alone still lets the wide table stretch the page sideways on a small screen. */}
      <div className="relative max-w-full overflow-hidden">
        <table className="sr-only">
          <caption>{tableCaption(title, shownDays)}</caption>
          <thead>
            <tr>
              <th>Datum</th>
              {tableSeries.map(({ s }) => (
                <th key={s.label}>{s.label}</th>
              ))}
              {words && <th>{words.label}</th>}
            </tr>
          </thead>
          <tbody>
            {xs.slice(Math.max(firstDay, lastDay + 1 - TABLE_DAYS), lastDay + 1).map((x, i0) => {
              const i = Math.max(firstDay, lastDay + 1 - TABLE_DAYS) + i0;
              return (
                <tr key={x}>
                  <td>{dateLong.format(new Date(x * 1000))}</td>
                  {tableSeries.map(({ s, si }) => {
                    const v = (data[si + 1] as (number | null)[])[i];
                    return <td key={s.label}>{v == null ? NO_VALUE : (s.format?.(v) ?? Math.round(v))}</td>;
                  })}
                  {words && <td>{words.values[i] ?? NO_VALUE}</td>}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </figure>
  );
}

/** Rows of the screen reader table: the newest days, a long range would be a table nobody reads. */
export const TABLE_DAYS = 60;

/** The caption of the screen reader table: says when it holds only the newest days of the range. */
export function tableCaption(title: string, days: number): string {
  return days > TABLE_DAYS ? `${title}, Tabelle der letzten ${TABLE_DAYS} von ${days} Tagen` : title;
}

/** Half a day in x units (seconds): one day's step reaches from half a day before to half a day after. */
const HALF_DAY = 43_200;

type Drawn = Pick<ChartProps, 'data' | 'series' | 'xRange'>;

/** The x range: the days of `xRange` from edge to edge, with bars (or a single day) half a day more at both ends. */
function xEdges({ series, xRange }: Drawn): [number, number] | null {
  if (!xRange) return null;
  const air = xRange[0] === xRange[1] || series.some((s) => s.kind === 'bars') ? HALF_DAY : 0;
  return [xOf(xRange[0]) - air, xOf(xRange[1]) + air];
}

/** First and last index of `data` inside the x range; what lies outside only leads lines in and out. */
function days(drawn: Drawn): [number, number] {
  const xs = drawn.data[0] as number[];
  const edges = xEdges(drawn);
  const all: [number, number] = [0, xs.length - 1];
  if (!edges) return all;
  const first = xs.findIndex((x) => x >= edges[0]);
  const last = xs.findLastIndex((x) => x <= edges[1]);
  // Nothing inside: a period without values, whose chart is not seen (`EmptyPlace`).
  return first < 0 || last < first ? all : [first, last];
}

const inside = (drawn: Drawn, idx: number): number => {
  const [first, last] = days(drawn);
  return Math.min(last, Math.max(first, idx));
};

function cursorDay(u: uPlot, drawn: Drawn): number | null {
  return u.cursor.idx == null ? null : inside(drawn, u.cursor.idx);
}

/** The y extent of the days inside, and of the lines where they cross the edges. */
function withEdges(u: uPlot, min: number | null, max: number | null): [number | null, number | null] {
  const xs = u.data[0] as number[];
  const { min: x0, max: x1 } = u.scales.x!;
  if (min == null || max == null || x0 == null || x1 == null) return [min, max];
  let [lo, hi] = [min, max];
  u.series.forEach((s, si) => {
    if (si === 0 || !s.show || s.scale !== 'y' || !s.spanGaps) return;
    const ys = u.data[si] as (number | null)[];
    for (const edge of [x0, x1]) {
      const b = ys.findIndex((y, i) => y != null && xs[i]! >= edge);
      const a = ys.findLastIndex((y, i) => y != null && xs[i]! <= edge);
      if (a < 0 || b < 0 || a === b) continue;
      const y = ys[a]! + ((ys[b]! - ys[a]!) * (edge - xs[a]!)) / (xs[b]! - xs[a]!);
      lo = Math.min(lo, y);
      hi = Math.max(hi, y);
    }
  });
  return [lo, hi];
}

/**
 * Step line of a daily value (the budget in the report): every day gets its own segment centred on its
 * bar, from the middle between it and the day before to the middle to the next day, so the last day
 * has one too. Days without a value leave a gap.
 */
const centeredSteps: Series.PathBuilder = (u, si, i0, i1) => {
  const xs = u.data[0] as number[];
  const ys = u.data[si] as (number | null | undefined)[];
  const stroke = new Path2D();
  let drawing = false;
  for (let i = i0; i <= i1; i++) {
    const y = ys[i];
    if (y == null) {
      drawing = false;
      continue;
    }
    const left = u.valToPos(xs[i]! - HALF_DAY, 'x', true);
    const right = u.valToPos(xs[i]! + HALF_DAY, 'x', true);
    const top = u.valToPos(y, 'y', true);
    // The next day starts where the previous one ended: a vertical line joins the two levels.
    if (drawing) stroke.lineTo(left, top);
    else stroke.moveTo(left, top);
    stroke.lineTo(right, top);
    drawing = true;
  }
  return { stroke, flags: 0 };
};

const BAR_FACTOR = 0.6;
const BAR_MAX = 24;

/** The grey areas behind the series, each from half a day before its first to half a day after its last day. */
function drawRegions(u: uPlot, regions: { from: number; to: number }[] | undefined, color: string) {
  if (!regions?.length) return;
  const { left, top, width, height } = u.bbox;
  const ctx = u.ctx;
  ctx.save();
  ctx.beginPath();
  ctx.rect(left, top, width, height);
  ctx.clip();
  ctx.fillStyle = color;
  ctx.globalAlpha = CHART_REGION.alpha;
  for (const r of regions) {
    const x0 = u.valToPos(r.from - HALF_DAY, 'x', true);
    const x1 = u.valToPos(r.to + HALF_DAY, 'x', true);
    ctx.fillRect(x0, top, x1 - x0, height);
  }
  ctx.restore();
}

/** Index of the newest day between `first` and `last` that has at least one non-null value. */
function lastIndex(data: AlignedData, first: number, last: number): number {
  for (let i = last; i >= first; i--) {
    if (data.slice(1).some((s) => (s as (number | null)[])[i] != null)) return i;
  }
  return Math.max(0, last);
}

/** Movement in px before a touch counts as scrubbing (sideways) or scrolling (up or down). */
const SCRUB_THRESHOLD_PX = 8;

/**
 * uPlot listens to mouse events only: a finger sliding sideways over the plot moves the cursor
 * from day to day, a vertical swipe keeps scrolling the page. Mouse and pen stay with uPlot.
 * Returns the cleanup.
 */
function scrubByTouch(u: uPlot): () => void {
  const over = u.over;
  over.style.touchAction = 'pan-y';
  let mode: 'idle' | 'undecided' | 'scrub' | 'scroll' = 'idle';
  let startX = 0;
  let startY = 0;
  const place = (e: PointerEvent) => {
    const rect = over.getBoundingClientRect();
    const left = Math.min(Math.max(e.clientX - rect.left, 0), over.clientWidth);
    u.setCursor({ left, top: e.clientY - rect.top });
  };
  const down = (e: PointerEvent) => {
    if (e.pointerType !== 'touch') return;
    mode = 'undecided';
    startX = e.clientX;
    startY = e.clientY;
  };
  const move = (e: PointerEvent) => {
    if (e.pointerType !== 'touch') return;
    if (mode === 'undecided') {
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      if (Math.hypot(dx, dy) <= SCRUB_THRESHOLD_PX) return;
      if (Math.abs(dx) > Math.abs(dy)) {
        mode = 'scrub';
        over.setPointerCapture(e.pointerId);
      } else {
        mode = 'scroll';
      }
    }
    if (mode === 'scrub') place(e);
  };
  const up = (e: PointerEvent) => {
    if (e.pointerType !== 'touch') return;
    if (mode === 'undecided') place(e);
    mode = 'idle';
  };
  const cancel = (e: PointerEvent) => {
    if (e.pointerType === 'touch') mode = 'idle';
  };
  over.addEventListener('pointerdown', down);
  over.addEventListener('pointermove', move);
  over.addEventListener('pointerup', up);
  over.addEventListener('pointercancel', cancel);
  return () => {
    over.removeEventListener('pointerdown', down);
    over.removeEventListener('pointermove', move);
    over.removeEventListener('pointerup', up);
    over.removeEventListener('pointercancel', cancel);
  };
}
