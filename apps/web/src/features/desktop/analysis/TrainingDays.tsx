import type { DailyRow } from '@ft/shared';
import { DashBody, DashCard } from '@/components/desktop/DashGrid';
import { usePeriod } from '@/components/desktop/period';
import { RowBox } from '@/components/desktop/RowBox';
import { EmptyState } from '@/components/Page';
import { fmt0 } from '@/lib/format';
import { useDesk } from '../data/deskData';
import { patternSpan } from '../shared/findings';
import { goalOf, meanOf, measureOf, signedUnit, valueOf, withUnit, type Measure } from '../shared/measures';
import { Fields } from './Fields';
import { byScale, type Fact, type FieldDef } from './fieldDef';
import { dash, goalWord, overWord, spanNote, strong } from './words';

/** What differs on training days: the chosen measures; those that say nothing there (weight, training) give way to kcal. */
export function TrainingDays({ list }: { list: readonly Measure[] }) {
  const desk = useDesk();
  const { from, to } = usePeriod();
  const span = patternSpan(from, to);
  const fitting = list.filter((m) => m.key !== 'weight' && m.key !== 'training');
  const shown = fitting.length ? fitting : [measureOf('kcal')];
  const days = desk.rowsIn(span.from, span.to);
  const of = (on: boolean) => (r: DailyRow) => r.exerciseMinutes > 0 === on;
  const count = (on: boolean) => days.filter((r) => r.date !== desk.today && of(on)(r)).length;
  const kinds = [
    { key: 't', label: `Trainingstage (${fmt0(count(true))})`, short: 'Training', on: true },
    { key: 'r', label: `Ruhetage (${fmt0(count(false))})`, short: 'Ruhe', on: false },
  ];
  const mean = (value: (r: DailyRow) => number | null, m: Measure, on: boolean) =>
    meanOf(days.filter((r) => of(on)(r) && valueOf(desk, m, r) !== null).flatMap((r) => value(r) ?? []));
  const field = (group: readonly Measure[]): FieldDef => {
    const goals = group.map((m) => goalOf(desk, m));
    /** Over the maximum; kcal only over the target, as in the calendar. */
    const over = (m: Measure, i: number, on: boolean) => {
      if (goals[i]?.kind !== 'max') return false;
      const [is, most] = [mean((r) => valueOf(desk, m, r), m, on), mean(goals[i].of, m, on)];
      return (
        is !== null && most !== null && (m.key === 'kcal' ? desk.verdictOf(is, most) === 'over' : is > most)
      );
    };
    const red = kinds.some((k) => group.some((m, i) => over(m, i, k.on)));
    const facts = group.flatMap((m, i): Fact[] => {
      const diff = (v: (r: DailyRow) => number | null) => {
        const [a, b] = [mean(v, m, true), mean(v, m, false)];
        return a === null || b === null ? null : a - b;
      };
      const d = diff((r) => valueOf(desk, m, r));
      const g = goals[i] && diff(goals[i].of);
      if (d === null) return [];
      return [
        {
          label: `${m.label} an Trainingstagen`,
          value:
            m.format(Math.abs(d)) === m.format(0)
              ? 'gleich viel'
              : `${withUnit(m, Math.abs(d))} ${d > 0 ? 'mehr' : 'weniger'}`,
          sub: m.key === 'kcal' && g != null ? `Budget ${signedUnit(m, g)}` : undefined,
        },
      ];
    });
    return {
      key: group[0]!.scale,
      measures: group,
      facts,
      targetLabel: goalWord(group),
      columns: kinds.map((k) => ({
        key: k.key,
        label: k.label,
        short: k.short,
        bars: group.map((m, i) => ({
          label: m.label,
          color: m.color,
          value: mean((r) => valueOf(desk, m, r), m, k.on),
          target: goals[i] && mean(goals[i].of, m, k.on),
          limit: over(m, i, k.on) ? mean(goals[i]!.of, m, k.on) : null,
        })),
      })),
      legend: [
        ...(goals.some(Boolean) ? [dash(goalWord(group))] : []),
        ...(red ? [strong('var(--over)', overWord(group))] : []),
      ],
    };
  };
  const both = kinds.every((k) => shown.some((m) => mean((r) => valueOf(desk, m, r), m, k.on) !== null));
  const fields = byScale(shown).map(field);
  return (
    <DashCard span={5} title="Trainingstage und Ruhetage" subtitle={spanNote(from, span)}>
      <DashBody>
        <RowBox rows={11} className="grid grid-cols-1 content-start gap-4">
          {both ? (
            <Fields fields={fields} height={fields.length > 2 ? 150 : 250} narrow />
          ) : (
            <EmptyState
              title={count(true) ? 'Kein Ruhetag im Zeitraum' : 'Kein Training im Zeitraum'}
              className="min-h-96 place-content-center"
            />
          )}
        </RowBox>
      </DashBody>
    </DashCard>
  );
}
