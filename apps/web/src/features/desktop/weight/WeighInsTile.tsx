import type { ISODate } from '@ft/shared';
import { memo, useState } from 'react';
import { useDb } from '@/app/session';
import { DashCard } from '@/components/desktop/DashGrid';
import { DataTable, type TableColumn } from '@/components/desktop/DataTable';
import { withEarlier } from '@/components/desktop/earlier';
import { SelectionMenu } from '@/components/desktop/SelectionMenu';
import { deleteWeights, restoreWeights } from '@/db/weights';
import { removeWeightWithUndo } from '@/features/progress/removeWeight';
import { fmt0, fmt2, fmtDayDot, fmtWeekdayDot } from '@/lib/format';
import { notify } from '@/lib/notify';
import { useDesk } from '../data/deskData';
import type { WeighIn } from '../shared/weighIns';

export const WeighInsTile = memo(function WeighInsTile({
  from,
  to,
  onOpen,
}: {
  from: ISODate;
  to: ISODate;
  onOpen: (w: WeighIn) => void;
}) {
  const desk = useDesk();
  const db = useDb();
  const { weights } = desk;
  const idOf = (date: ISODate) => desk.weightEntries.find((w) => w.date === date)!.id;
  const [keys, setKeys] = useState<ReadonlySet<string>>(new Set());
  const list = weights.filter((w) => w.date >= from && w.date <= to).reverse();
  const columns: TableColumn<WeighIn>[] = [
    { key: 'date', label: 'Tag', cell: (w) => fmtWeekdayDot(w.date), sort: (w) => w.date },
    {
      key: 'kg',
      label: 'Gewogen',
      unit: 'kg',
      align: 'right',
      width: '6.5rem',
      cell: (w) => fmt2(w.kg),
      sort: (w) => w.kg,
    },
    {
      key: 'trend',
      label: 'Geglättet',
      unit: 'kg',
      align: 'right',
      width: '6rem',
      sort: (w) => desk.trendOn(w.date),
      cell: (w) => <span className="text-muted-foreground">{fmt2(desk.trendOn(w.date)!)}</span>,
    },
  ];
  const table = withEarlier({
    rows: weights.filter((w) => w.date <= to).reverse(),
    dateOf: (w) => w.date,
    from,
    least: 12,
    columns,
  });
  // What the table does not show is not chosen: another period may have left marks behind.
  const chosen = table.rows.filter((w) => keys.has(w.date));
  const drop = (w: WeighIn) => void removeWeightWithUndo(db, { id: idOf(w.date) });
  const dropChosen = async () => {
    if (chosen.length === 1) drop(chosen[0]!);
    else {
      const ids = chosen.map((w) => idOf(w.date));
      await deleteWeights(db, ids);
      notify.undo(`${fmt0(ids.length)} Messungen gelöscht`, () => void restoreWeights(db, ids));
    }
    setKeys(new Set());
  };
  return (
    <DashCard
      span={4}
      title="Messungen"
      subtitle={`${fmt0(list.length)} im Zeitraum`}
      action={
        <SelectionMenu
          count={chosen.length}
          onClear={() => setKeys(new Set())}
          items={[{ kind: 'destructive', label: 'Ausgewählte löschen', onSelect: () => void dropChosen() }]}
        />
      }
      className="@max-[60rem]:col-span-12"
    >
      <DataTable
        label="Messungen"
        {...table}
        rowKey={(w) => w.date}
        rowLabel={(w) => `Gewicht ändern, ${fmtWeekdayDot(w.date)}`}
        onOpen={onOpen}
        selection={{ keys: new Set(chosen.map((w) => w.date)), onChange: setKeys }}
        swipe={(w) => ({
          onDelete: () => drop(w),
          deleteLabel: `Gewicht vom ${fmtDayDot(w.date)} löschen`,
        })}
        maxHeight="18rem"
        steady
        empty="Nichts gewogen"
      />
    </DashCard>
  );
});
