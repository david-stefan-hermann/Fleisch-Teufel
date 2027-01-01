import { diffDays, WEEKDAYS_LONG_DE, WEEKDAYS_SHORT_DE, weekdayIndex, type ISODate } from '@ft/shared';
import { DashBody, DashCard } from '@/components/desktop/DashGrid';
import { usePeriod } from '@/components/desktop/period';
import { RowBox } from '@/components/desktop/RowBox';
import { EmptyState } from '@/components/Page';
import { fmtFixed, fmtKcal, NO_VALUE } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useDesk, type DeskData } from '../data/deskData';
import { byWeekday, patternSpan } from '../shared/findings';
import { goalOf, meanOf, signedUnit, valueOf, withUnit, type Measure } from '../shared/measures';
import { Fields } from './Fields';
import { byScale, type Fact, type FieldDef } from './fieldDef';
import { before, dash, goalWord, overWord, spanNote, strong } from './words';

/** Monday is 0. */
const isWeekend = (date: ISODate) => weekdayIndex(date) >= 5;

/**
 * The weight per weekday as the distance to the mean of its week: so losing weight itself drops out. A weigh-in
 * without another one in its week has nothing to be compared with and counts for no day.
 */
function weightByWeekday(weights: DeskData['weights'], from: ISODate, to: ISODate): (number | null)[] {
  const list = weights
    .filter((w) => w.date >= from && w.date <= to)
    .flatMap((w) => {
      const week = weights.filter((o) => Math.abs(diffDays(w.date, o.date)) <= 3).map((o) => o.kg);
      return week.length > 1 ? [{ day: weekdayIndex(w.date), by: w.kg - meanOf(week)! }] : [];
    });
  return WEEKDAYS_LONG_DE.map((_, i) => meanOf(list.filter((w) => w.day === i).map((w) => w.by)));
}

export function Weekdays({ list }: { list: readonly Measure[] }) {
  const desk = useDesk();
  const { from, to, prev, compare } = usePeriod();
  const span = patternSpan(from, to);
  const old = span.from === from ? prev : null;
  const field = (group: readonly Measure[]): FieldDef => {
    const [m] = group as [Measure];
    if (m.key === 'weight') {
      const means = weightByWeekday(desk.weights, span.from, span.to);
      const top = means.indexOf(Math.max(...means.map((v) => v ?? -Infinity)));
      const low = means.indexOf(Math.min(...means.map((v) => v ?? Infinity)));
      // A highest and a lowest day only where two days differ (by what the unit shows).
      const differ = fmtFixed(means[top] ?? 0, 1) !== fmtFixed(means[low] ?? 0, 1);
      const fact = (label: string, i: number): Fact =>
        !differ || means[i] == null
          ? { label, value: NO_VALUE }
          : { label, value: WEEKDAYS_LONG_DE[i], sub: `${signedUnit(m, means[i])} zum Ø der Woche` };
      return {
        key: m.key,
        measures: group,
        fit: true,
        facts: [fact('Gewicht, am höchsten', top), fact('Am niedrigsten', low)],
        columns: WEEKDAYS_LONG_DE.map((w, i) => ({
          key: w,
          label: w,
          short: WEEKDAYS_SHORT_DE[i],
          bars: [{ label: 'zum Ø der Woche', color: 'var(--bar-neutral)', value: means[i]! }],
        })),
      };
    }
    const data = group.map((x) => {
      const rows = desk.rowsIn(span.from, span.to).filter((r) => valueOf(desk, x, r) !== null);
      const goal = goalOf(desk, x);
      return {
        m: x,
        rows,
        means: byWeekday(rows, (r) => valueOf(desk, x, r)),
        goals: goal && byWeekday(rows, goal.of),
        max: goal?.kind === 'max',
        old: old && byWeekday(desk.rowsIn(old.from, old.to), (r) => valueOf(desk, x, r)),
      };
    });
    const isKcal = m.key === 'kcal';
    const { means, goals, rows } = data[0]!;
    const over = isKcal
      ? means.flatMap((v, i) => (v !== null && desk.verdictOf(v, goals![i]!) === 'over' ? [i] : []))
      : [];
    const sorted = means.flatMap((v, i) => (v === null ? [] : [{ v, i }])).sort((a, b) => b.v - a.v);
    const day = (x: { v: number; i: number } | undefined, label: string): Fact => ({
      label,
      value: x ? WEEKDAYS_LONG_DE[x.i] : NO_VALUE,
      sub: x && withUnit(m, x.v),
    });
    const part = (label: string, weekend: boolean): Fact => {
      const v = meanOf(rows.filter((r) => isWeekend(r.date) === weekend).map((r) => valueOf(desk, m, r)!));
      return { label, value: v === null ? NO_VALUE : withUnit(m, v) };
    };
    const excess = meanOf(over.map((i) => means[i]! - goals![i]!));
    // Several measures in one field: the day and the measure furthest off their target.
    const off = data
      .flatMap((d) =>
        d.means.flatMap((v, i) =>
          v === null || !d.goals ? [] : [{ m: d.m, i, by: v - d.goals[i]!, of: d.goals[i]! }],
        ),
      )
      .sort((a, b) => Math.abs(b.by / b.of) - Math.abs(a.by / a.of))[0];
    const facts: Fact[] =
      group.length > 1 && off
        ? [
            {
              label: 'Am weitesten neben dem Ziel',
              value: `${off.m.label} am ${WEEKDAYS_LONG_DE[off.i]}`,
              sub: signedUnit(off.m, off.by),
            },
            ...data.map(({ m: x, means: v }) => {
              const i = v.indexOf(Math.max(...v.map((y) => y ?? 0)));
              return {
                label: `${x.label}, am meisten`,
                value: WEEKDAYS_LONG_DE[i],
                sub: withUnit(x, v[i] ?? 0),
              };
            }),
          ]
        : isKcal
          ? [
              {
                label: 'Kalorien über dem Ziel',
                value: !rows.length
                  ? NO_VALUE
                  : over.length === 7
                    ? 'Jeden Tag'
                    : over.map((i) => WEEKDAYS_SHORT_DE[i]).join(', ') || 'Nie',
                sub: excess === null ? undefined : `Ø ${fmtKcal(excess)} über dem Budget`,
              },
              day(sorted[0], 'Am meisten'),
              part('Montag bis Freitag', false),
              part('Samstag und Sonntag', true),
            ]
          : [
              day(sorted[0], `${m.label}, am meisten`),
              day(sorted.at(-1), 'Am wenigsten'),
              part('Montag bis Freitag', false),
              part('Samstag und Sonntag', true),
            ];
    return {
      key: m.scale,
      measures: group,
      facts,
      targetLabel: goalWord(group),
      showBefore: compare,
      columns: WEEKDAYS_LONG_DE.map((w, i) => ({
        key: w,
        label: w,
        short: WEEKDAYS_SHORT_DE[i],
        bars: data.map((d) => ({
          label: d.m.label,
          color: d.m.color,
          value: d.means[i] ?? null,
          target: d.goals?.[i],
          limit: d.max && (!isKcal || over.includes(i)) ? d.goals?.[i] : null,
          before: d.old?.[i],
        })),
      })),
      legend: [
        ...(data.some((d) => d.goals) ? [dash(goalWord(group))] : []),
        ...(data.some((d) =>
          isKcal ? over.length > 0 : d.max && d.means.some((v, i) => v !== null && v > d.goals![i]!),
        )
          ? [strong('var(--over)', overWord(group))]
          : []),
        ...(old && compare ? [before] : []),
      ],
    };
  };
  return (
    <DashCard span={12} title="Wann in der Woche?" subtitle={spanNote(from, span)}>
      <DashBody>
        {/* One height for one field and for several, also with nothing to show. */}
        <RowBox rows={10} className={cn('grid grid-cols-1', list.length > 0 && 'content-start')}>
          {list.length ? (
            <Fields fields={byScale(list).map(field)} />
          ) : (
            <EmptyState title="Keine Größe gewählt" />
          )}
        </RowBox>
      </DashBody>
    </DashCard>
  );
}
