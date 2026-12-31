import { INTENSITY_LABELS_DE, shortSportName } from '@ft/shared';
import { useState, type KeyboardEvent } from 'react';
import { useDb } from '@/app/session';
import { DashCard } from '@/components/desktop/DashGrid';
import { DataTable, type TableColumn } from '@/components/desktop/DataTable';
import { withEarlier } from '@/components/desktop/earlier';
import { usePeriod } from '@/components/desktop/period';
import { pickedOf } from '@/components/desktop/pick';
import { RowBox } from '@/components/desktop/RowBox';
import { SelectionMenu } from '@/components/desktop/SelectionMenu';
import { copyTrainingToClipboard } from '@/db/clipboard';
import { removeTrainingsWithUndo } from '@/features/diary/ExerciseCard';
import { errorMessage } from '@/lib/api';
import { fmt0 } from '@/lib/format';
import { notify, notifyCopied } from '@/lib/notify';
import { useDesk } from '../data/deskData';
import { useShell } from '../frame/shellContext';
import { sumOf } from '../shared/measures';
import { dayText, type LoggedTraining } from './logged';

const intensities = (t: LoggedTraining) =>
  [...new Set(t.parts.map((p) => INTENSITY_LABELS_DE[p.intensity]))].join(', ');

/**
 * 8.9: what is logged. A row opens the page of the phone's app (the entry, a package), pulled aside it is copied or
 * deleted as in the diary.
 */
export function LoggedTile({ trainings }: { trainings: readonly LoggedTraining[] }) {
  const desk = useDesk();
  const db = useDb();
  const { openPhone } = useShell();
  const { from, to } = usePeriod();
  const [marked, setMarked] = useState<ReadonlySet<string>>(new Set());
  const [chosen, setChosen] = useState<string | null>(null);
  const list = trainings.filter((t) => t.date >= from && t.date <= to);
  const columns: TableColumn<LoggedTraining>[] = [
    {
      key: 'date',
      label: 'Tag',
      width: '7rem',
      sort: (t) => t.date,
      cell: (t) => dayText(t.date, desk.today),
    },
    {
      key: 'name',
      label: 'Training',
      sort: (t) => t.name,
      cell: (t) => <span className="font-medium">{t.name}</span>,
      foot: `${fmt0(list.length)} ${list.length === 1 ? 'Training' : 'Trainings'}`,
    },
    {
      key: 'parts',
      label: 'Aktivitäten',
      hideBelow: 'xl',
      cell: (t) => (
        <span className="text-muted-foreground">{t.parts.map((p) => shortSportName(p.name)).join(', ')}</span>
      ),
    },
    {
      key: 'intensity',
      label: 'Intensität',
      width: '8rem',
      hideBelow: '2xl',
      cell: (t) => <span className="text-muted-foreground">{intensities(t)}</span>,
    },
    {
      key: 'minutes',
      label: 'Dauer',
      unit: 'Min.',
      align: 'right',
      width: '6rem',
      sort: (t) => t.minutes,
      cell: (t) => fmt0(t.minutes),
      foot: fmt0(sumOf(list.map((t) => t.minutes))),
    },
    {
      key: 'kcal',
      label: 'Verbrauch',
      unit: 'kcal',
      align: 'right',
      width: '7rem',
      sort: (t) => t.kcal,
      cell: (t) => fmt0(t.kcal),
      foot: fmt0(sumOf(list.map((t) => t.kcal))),
    },
  ];
  const table = withEarlier({
    rows: trainings.filter((t) => t.date <= to),
    dateOf: (t) => t.date,
    from,
    least: 16,
    columns,
  });
  // What the table does not show is neither marked nor chosen.
  const shownMarks = new Set(table.rows.filter((t) => marked.has(t.key)).map((t) => t.key));
  const picked = table.rows.filter((t) => pickedOf(shownMarks, chosen).has(t.key));

  const open = (t: LoggedTraining) => {
    setChosen(t.key);
    openPhone(
      t.groupId
        ? { to: '/diary-training/$groupId', params: { groupId: t.groupId }, search: { date: t.date } }
        : { to: '/exercise-entry/$entryId', params: { entryId: t.parts[0]!.id } },
    );
  };
  const copy = (t: LoggedTraining) =>
    void copyTrainingToClipboard(db, t.name, t.parts).then(
      () => notifyCopied(t.name),
      (e: unknown) => notify.error(errorMessage(e)),
    );
  const remove = (rows: readonly LoggedTraining[]) => {
    if (!rows.length) return;
    const title = rows.length === 1 ? `„${rows[0]!.name}“` : `${fmt0(rows.length)} Trainings`;
    void removeTrainingsWithUndo(
      db,
      rows.flatMap((t) => t.parts),
      title,
    );
    setMarked(new Set());
    setChosen(null);
  };
  const keyDown = (e: KeyboardEvent) => {
    // Once per press: a key held down deletes one.
    if (e.key !== 'Delete' || e.repeat) return;
    const key = (e.target as Element).closest('[data-pick]')?.getAttribute('data-pick');
    if (!key) return;
    e.preventDefault();
    remove(table.rows.filter((t) => (shownMarks.size ? shownMarks.has(t.key) : t.key === key)));
  };

  return (
    <DashCard
      span={7}
      title="Eingetragen"
      subtitle={`${fmt0(list.length)} im Zeitraum`}
      action={
        <SelectionMenu
          count={shownMarks.size}
          single={picked.length === 1}
          onClear={() => setMarked(new Set())}
          items={[
            picked.length === 1 && { kind: 'copy', label: 'Kopieren', onSelect: () => copy(picked[0]!) },
            { kind: 'destructive', label: 'Löschen', onSelect: () => remove(picked) },
          ]}
        />
      }
    >
      {/* As high as the two tiles beside it; the rest scrolls. */}
      <RowBox rows={12} fill onKeyDown={keyDown}>
        <DataTable
          label="Eingetragene Trainings"
          className="h-full"
          {...table}
          rowKey={(t) => t.key}
          rowLabel={(t) => `${t.name}, ${dayText(t.date, desk.today)}`}
          maxHeight="100%"
          steady
          onOpen={open}
          selected={chosen}
          selection={{ keys: shownMarks, onChange: setMarked }}
          swipe={(t) => ({
            onCopy: () => copy(t),
            onDelete: () => remove([t]),
            deleteLabel: `„${t.name}“ löschen`,
          })}
          empty="Keine Trainings"
        />
      </RowBox>
    </DashCard>
  );
}
