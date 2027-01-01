import { DashBody, DashCard } from '@/components/desktop/DashGrid';
import { usePeriod } from '@/components/desktop/period';
import { AVG_DAY } from '@/components/desktop/words';
import { RowBox } from '@/components/desktop/RowBox';
import { EmptyState } from '@/components/Page';
import { fmt0, fmtTime, NO_VALUE } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useDesk } from '../data/deskData';
import { clockOf } from '../shared/findings';
import { sumOf, withUnit, type Measure } from '../shared/measures';
import { Fields } from './Fields';
import { byScale, type Fact, type FieldDef } from './fieldDef';
import { before, names } from './words';

const EVENING = 18;
const blockName = (i: number) => `${i * 2} bis ${i * 2 + 2}`;
const clockText = (minutes: number | null) =>
  minutes === null
    ? NO_VALUE
    : fmtTime(new Date(2026, 0, 1, Math.floor(minutes / 60), Math.round(minutes % 60)).getTime());

export function Hours({ list }: { list: readonly Measure[] }) {
  const desk = useDesk();
  const { from, to, prev, compare } = usePeriod();
  // Two hours each: wide columns, and the meal times stay visible. The course "je Stunde" is finer.
  const blocks = (l: readonly number[]) => Array.from({ length: 12 }, (_, i) => l[i * 2]! + l[i * 2 + 1]!);
  const timed = list.filter((m) => m.hours);
  const field = (group: readonly Measure[]): FieldDef => {
    const [m] = group as [Measure];
    const data = group.map((x) => {
      const clock = clockOf(desk, x, from, to);
      return {
        m: x,
        clock,
        two: blocks(clock.hours),
        old: prev ? blocks(clockOf(desk, x, prev.from, prev.to).hours) : null,
      };
    });
    const peak = ({ m: x, two }: (typeof data)[number]): Fact => {
      const top = sumOf(two) ? two.indexOf(Math.max(...two)) : null;
      return {
        label: `${x.label}, am meisten`,
        value: top === null ? NO_VALUE : `${blockName(top)} Uhr`,
        sub: top === null ? undefined : withUnit(x, two[top]!),
      };
    };
    const { hours, first, last } = data[0]!.clock;
    const evening = sumOf(hours.slice(EVENING));
    const total = sumOf(hours);
    // Before six o'clock only when something was there.
    const shown = Array.from({ length: 12 }, (_, i) => i).filter(
      (i) => i >= 3 || data.some((d) => d.two[i]! > 0),
    );
    return {
      key: m.scale,
      measures: group,
      facts: [
        ...data.map(peak),
        ...(group.length === 1
          ? [
              {
                label: `Ab ${EVENING} Uhr`,
                value: total ? `${fmt0((evening / total) * 100)}\u00a0%` : NO_VALUE,
                sub: total ? withUnit(m, evening) : undefined,
              },
              { label: m.intake ? 'Erste Mahlzeit' : 'Erstes Training', value: clockText(first) },
              { label: m.intake ? 'Letzte Mahlzeit' : 'Letztes Training', value: clockText(last) },
            ]
          : []),
      ],
      columns: shown.map((i) => ({
        key: String(i),
        label: blockName(i),
        short: String(i * 2),
        bars: data.map((d) => ({
          label: d.m.label,
          color: d.m.color,
          value: d.two[i]!,
          before: d.old?.[i],
        })),
      })),
      legend: compare ? [before] : [],
      showBefore: compare,
    };
  };
  return (
    <DashCard span={12} title="Wann am Tag?" subtitle={from === to ? undefined : AVG_DAY}>
      <DashBody>
        {/* One height for one field and for several, also with nothing to show. */}
        <RowBox rows={10} className={cn('grid grid-cols-1', timed.length > 0 && 'content-start')}>
          {timed.length ? (
            <Fields fields={byScale(timed).map(field)} />
          ) : (
            <EmptyState title={list.length ? `${names(list)}: keine Uhrzeit` : 'Keine Größe gewählt'} />
          )}
        </RowBox>
      </DashBody>
    </DashCard>
  );
}
