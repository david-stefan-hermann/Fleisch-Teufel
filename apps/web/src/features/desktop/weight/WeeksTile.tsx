import { addDays, type ISODate } from '@ft/shared';
import { memo, type ReactNode } from 'react';
import { DashCard } from '@/components/desktop/DashGrid';
import { DataTable, type TableColumn } from '@/components/desktop/DataTable';
import { withEarlier } from '@/components/desktop/earlier';
import { ofAvg } from '@/components/desktop/words';
import { fmt0, fmtDayDot, fmtFixed, NO_VALUE } from '@/lib/format';
import { blocksOf, useDesk } from '../data/deskData';
import { weekOf, type Week } from './weeks';

const WEEKS_SHOWN = 9;
/** Seven days a row (`blocksOf`), the newest on top. */
export const WeeksTile = memo(function WeeksTile({ from, to }: { from: ISODate; to: ISODate }) {
  const desk = useDesk();
  const blocks = blocksOf(from, to);
  const start = blocks[0]!.from;
  const list = blocks.map((b) => weekOf(desk, b.from, b.to)).reverse();
  // With few weeks in the period the earlier ones stand below: the tile is never half empty.
  const earlier = Array.from({ length: Math.max(0, WEEKS_SHOWN - list.length) }, (_, i) =>
    addDays(start, -7 * (i + 1)),
  )
    .filter((d) => d >= desk.firstDay)
    .map((d) => weekOf(desk, d, addDays(d, 6)));
  const num = (v: number | null, f: (n: number) => string) => (v === null ? NO_VALUE : f(v));
  const kg = (v: number) => fmtFixed(v, 2);
  const change = (v: number) => `${v > 0 ? '+' : ''}${kg(v)}`;
  const balance = (v: number | null) =>
    v !== null && v < 0 ? (
      <span className="text-over">
        <span className="text-xs">Überschuss </span>
        {fmt0(-v)}
      </span>
    ) : (
      num(v, fmt0)
    );
  // The sum row is for the whole weeks above; with a single week it would repeat that one.
  const all = list.length > 1 ? weekOf(desk, list.at(-1)!.from, to) : null;
  const sum = (v: ReactNode) => (all ? v : undefined);
  const columns: TableColumn<Week>[] = [
    {
      key: 'w',
      label: 'Woche',
      width: '10rem',
      cell: (r) => `${fmtDayDot(r.from)} bis ${fmtDayDot(r.to)}`,
      sort: (r) => r.to,
      foot: sum(`${list.length} Wochen`),
    },
    {
      key: 'eaten',
      label: 'Gegessen',
      unit: 'kcal',
      align: 'right',
      cell: (r) => num(r.eaten, fmt0),
      sort: (r) => r.eaten,
      foot: sum(num(all?.eaten ?? null, fmt0)),
    },
    {
      key: 'need',
      label: 'Bedarf',
      unit: 'kcal',
      align: 'right',
      cell: (r) => num(r.need, fmt0),
      sort: (r) => r.need,
      foot: sum(num(all?.need ?? null, fmt0)),
    },
    {
      key: 'deficit',
      label: 'Defizit',
      unit: 'kcal',
      align: 'right',
      cell: (r) => <span className="font-medium">{balance(r.deficit)}</span>,
      sort: (r) => r.deficit,
      foot: sum(balance(all?.deficit ?? null)),
    },
    {
      key: 'expected',
      label: 'Erwartet',
      unit: 'kg',
      align: 'right',
      cell: (r) => num(r.expected, change),
      sort: (r) => r.expected,
      foot: sum(num(all?.expected ?? null, change)),
    },
    {
      key: 'delta',
      label: 'Verändert',
      unit: 'kg',
      align: 'right',
      cell: (r) => <span className="font-medium">{num(r.delta, change)}</span>,
      sort: (r) => r.delta,
      foot: sum(num(all?.delta ?? null, change)),
    },
    {
      key: 'kg',
      label: 'Gewicht',
      unit: 'kg',
      align: 'right',
      cell: (r) => num(r.kg, kg),
      sort: (r) => r.kg,
      foot: sum(num(all?.kg ?? null, kg)),
    },
  ];
  return (
    <DashCard span={8} title="Wochen" subtitle={ofAvg('Kalorien')} className="@max-[60rem]:col-span-12">
      <DataTable
        label="Wochen"
        {...withEarlier({
          rows: [...list, ...earlier],
          dateOf: (r) => r.from,
          from: start,
          least: WEEKS_SHOWN,
          columns,
        })}
        rowKey={(r) => r.to}
        rowLabel={(r) => `${fmtDayDot(r.from)} bis ${fmtDayDot(r.to)}`}
        maxHeight="18rem"
        steady
      />
    </DashCard>
  );
});
