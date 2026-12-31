/**
 * From chosen measures the panels of a `TimeChart`. Each measure has the form it is read by: kcal and budget as two lines
 * on one axis, the area between them says over or left; macros and other nutrients as columns against their target, a
 * panel each; weight as a line. Only weight and movement lie over each other, because there both are wanted in one place.
 * With training chosen, training days are strong and rest days pale.
 */
import {
  addDays,
  diffDays,
  eatenAtOf,
  isNightOf,
  LOSING_FROM_PERCENT,
  TARGET_FROM_PERCENT,
  TARGET_TO_PERCENT,
  type DailyRow,
  type ISODate,
} from '@ft/shared';
import { fmt1 } from '@/lib/format';
import {
  grainBefore,
  grainValues,
  runningHours,
  type Grain,
  type GrainSource,
  type SeriesValues,
} from '@/components/desktop/grain';
import { BEFORE_FILL } from '@/components/desktop/scale';
import type { TimePanel, TimeSeries } from '@/components/desktop/TimeChart';
import { AVG_DAY, avgDays, BEFORE, ofAvg } from '@/components/desktop/words';
import type { DeskData } from '../data/buildDeskData';
import {
  goalOf,
  meanOf,
  measureOf,
  MEASURES,
  signedUnit,
  smooth,
  smooth7,
  sourceOf,
  valueOf,
  valuesIn,
  withUnit,
  type Measure,
} from './measures';

export interface Course {
  from: ISODate;
  to: ISODate;
  grain: Grain;
  /** The period before, if there is one. It always counts for the scale. */
  prev?: { from: ISODate; to: ISODate } | null;
  /** "Vergleichen" is on: the period before is shown. */
  compare: boolean;
}
/** From so many days on "je Tag" shows the mean of 7 days: nobody reads the spikes from day to day then. */
const CALM = { line: 21, bars: 45 } as const;
const isCalm = (m: Measure, c: Course) =>
  c.grain === 'day' && diffDays(c.from, c.to) + 1 > CALM[m.key === 'kcal' ? 'line' : 'bars'];
/** From so many days on columns per day were hairs: the line stands alone. */
export const HAIR_DAYS = 120;
const isFar = (m: Measure, c: Course) => isCalm(m, c) && diffDays(c.from, c.to) + 1 > HAIR_DAYS;
const isLong = (c: Course) => c.grain === 'week' || c.grain === 'month';
const beforeStyle = {
  key: 'before',
  label: BEFORE,
  // Pale and never red: the period before stands behind this one.
  color: 'color-mix(in oklab, var(--foreground) 34%, var(--card))',
  kind: 'line',
  quiet: true,
} as const;

/** `runningHours` until now; after midnight the running day is over by the clock. */
const stateOfDay = (desk: DeskData, values: SeriesValues, { from, to }: Course): SeriesValues =>
  runningHours(values, from, to, {
    today: desk.today,
    now: isNightOf(desk.today, desk.now) ? eatenAtOf(desk.today, 23, 59) : desk.now,
  });

/** The target in the same step as the measure. */
function goalValues(desk: DeskData, m: Measure, c: Course): SeriesValues | null {
  const goal = goalOf(desk, m);
  if (!goal) return null;
  if (isCalm(m, c))
    return smooth7(desk, c.from, c.to, (r) => (valueOf(desk, m, r) === null ? null : goal.of(r)));
  return grainValues(
    c.grain === 'hour' ? 'day' : c.grain,
    c.from,
    c.to,
    { of: goal.of, onlyComplete: m.intake },
    desk,
  ).values;
}
/** "Ø 172 von 175 g": mean and target of the days that count; compared, also the mean before. */
export function noteOf(desk: DeskData, m: Measure, c: Course): string {
  const one = c.from === c.to;
  if (m.kind === 'level') {
    const list = desk.rowsIn(c.from, c.to).flatMap((r) => m.of(desk, r) ?? []);
    if (!list.length) return '';
    if (one) return withUnit(m, list[0]!);
    const old =
      c.compare && c.prev ? desk.rowsIn(c.prev.from, c.prev.to).flatMap((r) => m.of(desk, r) ?? []) : [];
    const was = old.length ? `, ${BEFORE} ${signedUnit(m, old.at(-1)! - old[0]!)}` : '';
    return `${signedUnit(m, list.at(-1)! - list[0]!)} im Zeitraum${was}`;
  }
  const mean = meanOf(valuesIn(desk, m, c.from, c.to, true));
  if (mean === null) return '';
  const old = `, ${BEFORE}`;
  const before = c.compare && c.prev && meanOf(valuesIn(desk, m, c.prev.from, c.prev.to));
  if (m.key === 'training') {
    const k = one ? 1 : 7;
    const was = typeof before !== 'number' ? '' : `${old} ${m.format(before * k)}`;
    return `${one ? '' : 'Ø '}${withUnit(m, mean * k)}${one ? '' : ' je Woche'}${was}`;
  }
  const goal = goalOf(desk, m);
  const days = desk.rowsIn(c.from, c.to).filter((r) => (one ? m.of(desk, r) : valueOf(desk, m, r)) !== null);
  const target = goal && meanOf(days.flatMap((r) => goal.of(r) ?? []));
  const text =
    target === null
      ? withUnit(m, mean)
      : `${m.format(mean)}${goal!.kind === 'goal' || m.key === 'kcal' ? ' von' : goal!.kind === 'max' ? ', höchstens' : ', mindestens'} ${withUnit(m, target)}`;
  return `${one ? '' : 'Ø '}${text}${typeof before !== 'number' ? '' : `${old} ${m.format(before)}`}`;
}

/**
 * The period before on the places of this one: pale columns behind columns, a pale line for what is a line (kcal, the mean
 * of 7 days). There is none per hour.
 */
function beforeOf(desk: DeskData, m: Measure, c: Course): TimeSeries | null {
  if (!c.prev || c.grain === 'hour') return null;
  const { from, to, prev } = c;
  const sum = m.key === 'training';
  if (isCalm(m, c) && (!sum || isFar(m, c))) {
    const old = smooth7(desk, prev.from, prev.to, (r) => valueOf(desk, m, r));
    const ahead = diffDays(prev.from, from);
    const times = sum ? 7 : 1;
    const values = new Map([...old].map(([k, v]) => [addDays(k, ahead), v === null ? null : v * times]));
    return { ...beforeStyle, values };
  }
  const source: GrainSource = { ...sourceOf(desk, m), sum, of: (r) => valueOf(desk, m, r) };
  const line = m.key === 'kcal' || m.kind === 'level';
  return {
    ...beforeStyle,
    ...(line ? {} : { kind: 'before', color: BEFORE_FILL }),
    ...grainBefore(c.grain, { from, to, prev }, source, desk),
  };
}
/** The series before as far as it is shown, and the room it always has in the scale. */
const past = (desk: DeskData, m: Measure, c: Course) => {
  const before = beforeOf(desk, m, c);
  return { shown: before && c.compare ? [before] : [], room: before?.values };
};

/**
 * Kcal against the budget: two lines on one axis, the area between them red (over the target), green (in it) or grey (below),
 * with the limits of `kcalVerdict`. Compared, the area is left out: three lines can be read at a glance, three lines and
 * three areas cannot.
 */
export function kcalPanel(desk: DeskData, c: Course, height: number): TimePanel {
  const m = measureOf('kcal');
  const words = ['drüber', 'übrig'] as const;
  const base = {
    key: 'kcal',
    title: 'Kalorien',
    unit: 'kcal',
    height,
    format: m.format,
    note: noteOf(desk, m, c),
  };
  const eaten = { key: 'eaten', label: 'Gegessen', color: m.ink!, kind: 'line', strong: true } as const;
  const budget = { key: 'budget', label: 'Budget', color: 'var(--muted-foreground)', quiet: true } as const;
  const area = {
    key: 'area',
    label: '',
    color: 'var(--over)',
    within: 'var(--good)',
    under: 'var(--bar-neutral)',
    words,
    room: [(desk.options.losing ? LOSING_FROM_PERCENT : TARGET_FROM_PERCENT) / 100, TARGET_TO_PERCENT / 100],
    areas: ['drüber', 'im Ziel', 'darunter'],
    kind: 'versus',
  } as const;
  if (c.grain === 'hour') {
    // Per hour the state of the day: it rises towards the budget instead of lying far below as a small column.
    const values = stateOfDay(desk, m.hours!(desk)(c.from, c.to), c);
    const lo = new Map(
      [...values.keys()].map((k) => {
        const row = desk.rowByDate.get(k.slice(0, 10));
        return [k, row ? desk.budgetOf(row) : null];
      }),
    );
    return {
      ...base,
      title: 'Kalorien, Stand des Tages',
      series: [
        { ...area, per: 'hour', values, lo },
        { ...budget, kind: 'step', values: goalValues(desk, m, c)! },
        { ...eaten, per: 'hour', values },
      ],
    };
  }
  const lo = goalValues(desk, m, c)!;
  if (isCalm(m, c)) base.title = ofAvg('Kalorien', avgDays(7));
  const today = c.grain === 'day' && !isCalm(m, c) && c.to === desk.today ? desk.today : undefined;
  const { per, values } = isCalm(m, c)
    ? { per: 'day' as const, values: smooth7(desk, c.from, c.to, (r) => valueOf(desk, m, r)) }
    : grainValues(
        c.grain,
        c.from,
        c.to,
        {
          ...sourceOf(desk, m),
          // The running day is drawn, its piece dashed; days that do not count are not.
          of: (r) => (r.date === today ? m.of(desk, r) : valueOf(desk, m, r)),
        },
        desk,
      );
  // Small distances should look small: the axis spans 600 kcal at least.
  const { shown, room } = past(desk, m, c);
  const all = [...values.values(), ...lo.values(), ...(room?.values() ?? [])].filter(
    (v): v is number => v !== null,
  );
  const [min, max] = [Math.min(...all), Math.max(...all)];
  const air = Math.max(0, 600 - (max - min)) / 2;
  return {
    ...base,
    domain: all.length ? [min - air, max + air] : undefined,
    series: [
      { ...area, per, values, lo, open: today, hidden: c.compare },
      ...shown,
      { ...budget, kind: 'dash', per, values: lo },
      { ...eaten, per, values, open: today },
    ],
  };
}

/** An amount per day, week or month as columns against its target. `split`: training days strong, rest days pale. */
export function barsPanel(desk: DeskData, m: Measure, c: Course, height: number, split = false): TimePanel {
  const goal = goalOf(desk, m);
  const target = goalValues(desk, m, c);
  const calm = isCalm(m, c);
  const long = isLong(c);
  const sum = m.key === 'training';
  const base = {
    key: m.key,
    title: m.label,
    unit: m.unit,
    height,
    format: m.format,
    note: noteOf(desk, m, c),
  };
  const dash: TimeSeries[] = target
    ? [
        {
          key: 'goal',
          label: goal!.kind === 'max' ? 'Höchstwert' : goal!.kind === 'min' ? 'Mindestwert' : 'Ziel',
          color: 'var(--foreground)',
          kind: 'step',
          per: long ? c.grain : 'day',
          values: target,
        },
      ]
    : [];
  const main = { key: 'v', label: m.label, color: m.color, noLegend: true } as const;
  if (c.grain === 'hour' && m.intake && m.hours) {
    const values = stateOfDay(desk, m.hours(desk)(c.from, c.to), c);
    return {
      ...base,
      title: `${m.label}, Stand des Tages`,
      series: [...dash, { ...main, kind: 'line', strong: true, per: 'hour', values }],
    };
  }
  if (split && (calm || long))
    return { ...base, ...splitLines(desk, m, c), note: splitNote(desk, m, c) ?? base.note };
  const { per, values } = grainValues(c.grain, c.from, c.to, { ...sourceOf(desk, m), sum }, desk);
  const limit = goal?.kind === 'max' && target && !calm && per !== 'hour' ? target : undefined;
  const bars = { ...main, kind: 'bars', per } as const;
  const trained = (k: string) => !!desk.rowByDate.get(k)?.exerciseMinutes;
  const counts = (k: string) => {
    const row = desk.rowByDate.get(k);
    return !!row && desk.isComplete(row);
  };
  const only = (on: boolean) => new Map([...values].filter(([k]) => trained(k) === on));
  const { shown, room } = past(desk, m, c);
  const main7 = smooth7(desk, c.from, c.to, (r) => valueOf(desk, m, r));
  if (isFar(m, c)) {
    const week = new Map([...main7].map(([k, v]) => [k, v === null ? null : v * (sum ? 7 : 1)]));
    return {
      ...base,
      title: `${m.label}, ${sum ? 'Summe aus 7 Tagen' : avgDays(7)}`,
      room,
      series: [...dash, ...shown, { ...main, kind: 'line', strong: true, values: week }],
    };
  }
  const days = split && per === 'day' ? splitNote(desk, m, c) : null;
  return {
    ...base,
    title: long ? `${m.label}, ${sum ? 'Summe' : AVG_DAY}` : m.label,
    note: days ?? base.note,
    room,
    series: [
      ...(split && per === 'day'
        ? [
            {
              ...bars,
              key: 'on',
              label: 'an Trainingstagen',
              noLegend: false,
              stack: 'v',
              values: only(true),
            },
            {
              ...bars,
              key: 'off',
              label: 'an Ruhetagen',
              noLegend: false,
              stack: 'v',
              color: `color-mix(in oklab, ${m.color} 38%, var(--card))`,
              values: only(false),
            },
          ]
        : [
            {
              ...bars,
              values,
              limit,
              // Behind the line of 7 days the single days step back.
              faint: (k: string) =>
                per === 'day' && ((calm && m.key !== 'training') || (m.intake && !counts(k))),
            },
          ]),
      ...dash,
      ...shown,
      ...(calm && m.key !== 'training' && !split
        ? [
            {
              key: 'mean',
              label: avgDays(7),
              color: m.color,
              kind: 'line' as const,
              strong: true,
              noLegend: false,
              values: main7,
            },
          ]
        : []),
    ],
  };
}
/**
 * Over many weeks: a line for training days and one for rest days against the same target. Columns per week would lose just
 * what "Training" beside a measure asks: whether more is eaten on training days.
 */
function splitLines(desk: DeskData, m: Measure, c: Course): Pick<TimePanel, 'title' | 'series'> {
  const long = isLong(c);
  const line = (on: boolean) => {
    const of = (r: DailyRow) => (r.exerciseMinutes > 0 === on ? valueOf(desk, m, r) : null);
    return long
      ? grainValues(c.grain, c.from, c.to, { of }, desk)
      : { per: 'day' as const, values: smooth(desk, c.from, c.to, of, 28) };
  };
  const goal = goalOf(desk, m);
  const target = goalValues(desk, m, c);
  const base = { kind: 'line', strong: true } as const;
  return {
    title: ofAvg(m.label, long ? AVG_DAY : avgDays(28)),
    series: [
      ...(target
        ? [
            {
              key: 'goal',
              label: goal!.kind === 'max' ? 'Höchstwert' : goal!.kind === 'min' ? 'Mindestwert' : 'Ziel',
              color: 'var(--foreground)',
              kind: 'step' as const,
              per: long ? c.grain : ('day' as const),
              values: target,
            },
          ]
        : []),
      {
        ...base,
        key: 'off',
        label: 'an Ruhetagen',
        color: `color-mix(in oklab, ${m.color} 45%, var(--card))`,
        ...line(false),
      },
      { ...base, key: 'on', label: 'an Trainingstagen', color: m.color, ...line(true) },
    ],
  };
}
/** "Trainingstage Ø 182, Ruhetage Ø 171 g". */
function splitNote(desk: DeskData, m: Measure, c: Course): string | null {
  const of = (on: boolean) =>
    meanOf(
      desk
        .rowsIn(c.from, c.to)
        .filter((r) => r.exerciseMinutes > 0 === on)
        .flatMap((r) => valueOf(desk, m, r) ?? []),
    );
  const [on, off] = [of(true), of(false)];
  return on === null || off === null
    ? null
    : `Trainingstage Ø ${m.format(on)}, Ruhetage Ø ${withUnit(m, off)}`;
}

const trendLine = (desk: DeskData): TimeSeries => ({
  key: 'trend',
  label: 'Trend',
  color: 'var(--foreground)',
  kind: 'line',
  strong: true,
  values: new Map(desk.trend.map((p) => [p.date, p.kg])),
});
const weighed = (desk: DeskData): TimeSeries => ({
  key: 'points',
  label: 'Gewogen',
  color: 'var(--muted-foreground)',
  kind: 'points',
  values: new Map(desk.weights.map((w) => [w.date, w.kg])),
});
/** Weight: every weigh-in a point, the trend a line; small moves look small (2 kg high at least). */
export function weightPanel(desk: DeskData, c: Course, height: number): TimePanel {
  const m = measureOf('weight');
  return {
    key: 'weight',
    title: 'Gewicht',
    unit: 'kg',
    height,
    format: fmt1,
    domain: weightRange(desk, c),
    note: noteOf(desk, m, c),
    series: [weighed(desk), trendLine(desk)],
  };
}
function weightRange(desk: DeskData, c: Course): [number, number] | undefined {
  const kg = [...desk.weights, ...desk.trend]
    .filter((w) => w.date >= c.from && w.date <= c.to)
    .map((w) => w.kg);
  if (!kg.length) return undefined;
  const [lo, hi] = [Math.min(...kg), Math.max(...kg)];
  const air = Math.max(0, 2 - (hi - lo)) / 2;
  return [lo - air, hi + air];
}
/** Movement as pale columns, the weight as a line over them with an axis of its own on the right. */
function weightOver(desk: DeskData, m: Measure, c: Course, height: number): TimePanel {
  const bars = barsPanel(desk, m, c, height);
  return {
    ...bars,
    key: `${m.key}-weight`,
    title: `${bars.title}${bars.note ? ` (${bars.note})` : ''}`,
    unit: bars.unit,
    note: undefined,
    series: [
      ...bars.series
        .filter((s) => s.kind === 'bars' || s.kind === 'before')
        .map((s) =>
          s.kind === 'before'
            ? s
            : {
                ...s,
                noLegend: false,
                color: `color-mix(in oklab, ${m.color} 45%, var(--card))`,
                faint: undefined,
              },
        ),
      {
        ...trendLine(desk),
        label: 'Gewicht',
        scale: { key: 'kg', unit: 'kg', title: 'Gewicht', format: fmt1, domain: weightRange(desk, c) },
      },
    ],
  };
}

/** Height of all panels together: the tile stays as high for every smaller choice. */
const TOTAL = 560;
const HEAD = 36;
/** The panels of a choice, always in the same order from top to bottom. */
export function coursePanels(desk: DeskData, keys: readonly string[], c: Course): TimePanel[] {
  const list = MEASURES.filter((m) => keys.includes(m.key));
  const other = list.find((m) => m.group === 'Bewegung');
  if (list.length === 2 && other && list.some((m) => m.key === 'weight'))
    return [weightOver(desk, other, c, TOTAL - HEAD)];
  const height = Math.max(92, Math.floor(TOTAL / Math.max(1, list.length)) - HEAD);
  const split = list.some((m) => m.key === 'training') && c.grain !== 'hour';
  return list.map((m) =>
    m.key === 'weight'
      ? weightPanel(desk, c, height)
      : m.key === 'kcal'
        ? kcalPanel(desk, c, height)
        : barsPanel(desk, m, c, height, split && m.intake),
  );
}
