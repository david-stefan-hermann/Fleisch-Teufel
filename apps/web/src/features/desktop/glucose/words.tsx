import type { LegendEntry } from '@/components/ChartLegend';
import type { TableColumn } from '@/components/desktop/DataTable';
import { fmt0, fmtFixed, fmtPercent, fmtTime, fmtWeekdayDot, NO_VALUE } from '@/lib/format';
import type { MealCurve } from './meals';
import type { GlucoseRange } from './readings';

/** One decimal, as every glucose value of the app; the sign for a missing value without one. */
export const mmol = (v: number | null | undefined): string => (v == null ? NO_VALUE : fmtFixed(v, 1));
export const withMmol = (v: number | null): string => (v === null ? NO_VALUE : `${mmol(v)}\u00a0mmol/l`);
export const grams = (v: number | null): string => (v === null ? NO_VALUE : fmt0(v));
export const rangeText = ({ mmol: [low, high] }: GlucoseRange): string =>
  `${mmol(low)}\u00a0bis\u00a0${mmol(high)}\u00a0mmol/l`;
/** Minutes since the hour the day begins at as a time on the clock. */
export const wallClock = (startHour: number) => (min: number) => {
  const m = (Math.round(min) + startHour * 60) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};
/** Every `hours` on the clock, as minutes since the hour the day begins at. */
export const wallTicks = (startHour: number, hours: number): number[] =>
  Array.from({ length: 24 / hours }, (_, i) => (((i * hours - startHour) * 60 + 1440) % 1440) as number).sort(
    (a, b) => a - b,
  );

export const LEGEND = {
  curve: { key: 'curve', swatch: 'line', color: 'var(--bolus)', label: 'Blutzucker' },
  range: (range: GlucoseRange): LegendEntry => ({
    key: 'range',
    swatch: 'region',
    color: 'var(--muted-foreground)',
    opacity: 0.2,
    label: `Bereich ${rangeText(range)}`,
  }),
  carbs: {
    key: 'carbs',
    swatch: 'region',
    color: 'var(--carbs)',
    opacity: 1,
    label: 'Kohlenhydrate der Mahlzeit',
  },
  training: { key: 'training', swatch: 'line', color: 'var(--exercise)', label: 'Training eingetragen' },
} satisfies Record<string, LegendEntry | ((range: GlucoseRange) => LegendEntry)>;

/** The columns of a table of meals: of one day (`day`) with the name, else with the date. */
export const mealColumns = (of: 'day' | 'name'): TableColumn<MealCurve>[] => [
  ...(of === 'name'
    ? [
        {
          key: 'date',
          label: 'Tag',
          width: '6.5rem',
          sort: (m: MealCurve) => m.at,
          cell: (m: MealCurve) => fmtWeekdayDot(m.date),
        },
      ]
    : []),
  {
    key: 'time',
    label: 'Uhrzeit',
    width: '5.5rem',
    // By the clock: of many days the times of day stand together.
    sort: of === 'name' ? (m) => fmtTime(m.at) : (m) => m.at,
    cell: (m) => fmtTime(m.at),
  },
  ...(of === 'day'
    ? [
        {
          key: 'name',
          label: 'Mahlzeit',
          width: '9rem',
          sort: (m: MealCurve) => m.name,
          cell: (m: MealCurve) => (
            <span className="font-medium" title={m.name}>
              {m.name}
            </span>
          ),
        },
      ]
    : []),
  {
    key: 'foods',
    label: 'Gegessen',
    hideBelow: of === 'name' ? 'xl' : undefined,
    cell: (m) => (
      <span className="text-muted-foreground" title={m.foods}>
        {m.foods}
      </span>
    ),
  },
  {
    key: 'carbs',
    label: 'KH',
    unit: 'g',
    align: 'right',
    width: '5rem',
    sort: (m) => m.carbs,
    cell: (m) => grams(m.carbs),
  },
  {
    key: 'start',
    label: 'Zu Beginn',
    unit: 'mmol/l',
    align: 'right',
    width: '8.5rem',
    sort: (m) => m.start,
    cell: (m) => mmol(m.start),
  },
  {
    key: 'peak',
    label: 'Höchster danach',
    unit: 'mmol/l',
    align: 'right',
    width: '11rem',
    sort: (m) => m.peak?.mmol ?? null,
    cell: (m) => mmol(m.peak?.mmol),
  },
  {
    key: 'after',
    label: 'nach',
    unit: 'Min.',
    align: 'right',
    width: '5.5rem',
    sort: (m) => m.peak?.min ?? null,
    cell: (m) => (m.peak ? fmt0(m.peak.min) : NO_VALUE),
  },
];

/** A share of the time: a rare low is never rounded to "0 %", and with one there is no "100 %". */
export const share = (v: number) =>
  v > 0 && v < 0.005 ? '<\u00a01\u00a0%' : v < 1 && v >= 0.995 ? '>\u00a099\u00a0%' : fmtPercent(v);
