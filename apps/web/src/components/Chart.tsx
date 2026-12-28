/**
 * Thin uPlot wrapper: responsive width, theme-aware colors (CSS custom properties, re-read on
 * light/dark switches), one y-axis only, a `ChartLegend layout="table"` under the plot that shows the
 * values of the chosen day (the newest without one) and switches series on and off (uPlot's own legend
 * is off), and a visually hidden data table for screen readers.
 *
 * The plot is built once per series structure, height and theme; new data (another period) goes
 * in with `setData`, so switching periods does not flash a fresh chart.
 *
 * Stacked bars: uPlot does not stack, so the caller passes cumulative series, highest first, all
 * drawn from 0 (the lower ones cover the higher ones). Inner segments set `gapAbove` for the 2 px
 * surface gap and square tops; segment series usually set `legend: false`, and a `kind: 'legend'`
 * series carries the real value into the legend.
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
  /** 'legend': no mark, only a legend entry and value (e.g. the total of stacked bars). */
  kind?: 'line' | 'bars' | 'points' | 'step' | 'legend';
  /** false: no legend row, no screen reader column, no cursor point (stack segments). */
  legend?: false;
  /** Bars only: inner stack segment with a square top and a 2 px surface gap above it. */
  gapAbove?: boolean;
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

export function Chart({ data, series, height = 220, title, yRange, xRange, regions }: ChartProps) {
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
  const hasYRange = yRange !== undefined;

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
              radius: cfg.gapAbove ? 0 : 0.25,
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
          const x = xs[u.posToIdx(left)];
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
        setCursor: [(u) => setCursorIdx(u.cursor.idx ?? null)],
        ready: [
          (u) => {
            // Stack segments have no legend entry and no cursor point; the legend-only total marks the
            // top of the stack instead.
            const pts = u.root.querySelectorAll<HTMLElement>('.u-cursor-pt');
            cfgs.forEach((cfg, i) => {
              if (cfg.legend === false && pts.length === cfgs.length) pts[i]!.style.display = 'none';
            });
          },
        ],
        drawClear: [(u) => drawRegions(u, latest.current.regions, cssVar(CHART_REGION.color, el))],
        drawSeries: [(u, si) => cfgs[si - 1]?.gapAbove && drawGapAbove(u, si, surface)],
      },
      scales: {
        x: {
          time: true,
          range: (_u, min, max): [number, number] => {
            const r = latest.current.xRange;
            return r ? [xOf(r[0]) - 43_200, xOf(r[1]) + 43_200] : [min, max];
          },
        },
        swatch: { range: [0, 1] },
        y: hasYRange
          ? {
              range: (_u, min, max): [number, number] => {
                const r = latest.current.yRange;
                return [r?.[0] ?? min, r?.[1] ?? max];
              },
            }
          : {},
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
  }, [structure, height, dark, hasYRange]);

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
    setCursorIdx(u.cursor.idx ?? null);
  }, [data]);

  const xs = data[0] as number[];
  const tableSeries = series.map((s, si) => ({ s, si })).filter(({ s }) => s.legend !== false);
  const idx = cursorIdx !== null && cursorIdx < xs.length ? cursorIdx : lastIndex(data);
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
          <caption>{tableCaption(title, xs.length)}</caption>
          <thead>
            <tr>
              <th>Datum</th>
              {tableSeries.map(({ s }) => (
                <th key={s.label}>{s.label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {xs.slice(-TABLE_DAYS).map((x, i0) => {
              const i = xs.length - Math.min(TABLE_DAYS, xs.length) + i0;
              return (
                <tr key={x}>
                  <td>{dateLong.format(new Date(x * 1000))}</td>
                  {tableSeries.map(({ s, si }) => {
                    const v = (data[si + 1] as (number | null)[])[i];
                    return <td key={s.label}>{v == null ? NO_VALUE : (s.format?.(v) ?? Math.round(v))}</td>;
                  })}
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

/**
 * Step line of a daily value (the target in the report): every day gets its own segment centred on its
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
/** Height of the surface gap between stacked bar segments (CSS px). */
const STACK_GAP = 2;

/** Paints the surface gap on top of every bar of a stack segment (after the segment is drawn). */
function drawGapAbove(u: uPlot, si: number, surface: string) {
  const xs = u.data[0] as number[];
  const ys = u.data[si] as (number | null)[];
  const ratio = window.devicePixelRatio || 1;
  const step =
    xs.length > 1 ? Math.abs(u.valToPos(xs[1]!, 'x', true) - u.valToPos(xs[0]!, 'x', true)) : u.bbox.width;
  // A touch wider than the bar: the overhang lands on the card and is invisible.
  const w = Math.min(BAR_MAX * ratio, step * BAR_FACTOR) + 2 * ratio;
  const ctx = u.ctx;
  ctx.save();
  ctx.fillStyle = surface;
  ys.forEach((v, i) => {
    if (v == null || v <= 0) return;
    const x = u.valToPos(xs[i]!, 'x', true);
    const y = u.valToPos(v, 'y', true);
    ctx.fillRect(x - w / 2, y - (STACK_GAP * ratio) / 2, w, STACK_GAP * ratio);
  });
  ctx.restore();
}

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

/** Index of the newest x that has at least one non-null value. */
function lastIndex(data: AlignedData): number {
  const n = (data[0] as number[]).length;
  for (let i = n - 1; i >= 0; i--) {
    if (data.slice(1).some((s) => (s as (number | null)[])[i] != null)) return i;
  }
  return Math.max(0, n - 1);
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
