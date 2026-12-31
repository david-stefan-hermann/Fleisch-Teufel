import {
  DEFAULT_WEIGHT_KG,
  trainingKcal,
  type CustomExerciseType,
  type ExerciseEntry,
  type ISODate,
} from '@ft/shared';
import { useLiveQuery } from 'dexie-react-hooks';
import { useState, type KeyboardEvent } from 'react';
import { useDb } from '@/app/session';
import { DashCard } from '@/components/desktop/DashGrid';
import { DataTable, type TableColumn } from '@/components/desktop/DataTable';
import { pickedOf } from '@/components/desktop/pick';
import { RowBox } from '@/components/desktop/RowBox';
import { SelectionMenu } from '@/components/desktop/SelectionMenu';
import type { HeadMenuItem } from '@/components/HeadMenu';
import { IconAdd } from '@/components/icons';
import { RowTitle } from '@/components/RowTitle';
import { Button } from '@/components/ui/button';
import type { SportPaste } from '@/db/clipboard';
import { pinKey } from '@/db/pins';
import { currentTrainings, deleteSport } from '@/db/sports';
import { startNewTraining } from '@/db/trainingDraft';
import { deleteRecord, restoreRecord } from '@/db/write';
import { CustomTypeDialog, deleteSportWithUndo } from '@/features/exercise/TrainingFields';
import { DEFAULT_SPORT_VALUES, ownTypeOption, useTypeOptions } from '@/features/exercise/training';
import { useListPaste } from '@/features/more/useListPaste';
import { useTrainingWeight } from '@/hooks/data';
import { usePinIndex, usePinSnapshot } from '@/hooks/usePins';
import { useRowSwipe, type RowSwipe } from '@/hooks/useRowSwipe';
import { useSubmitting } from '@/hooks/useSubmitting';
import { compareByName, fmt0, fmt2, NO_VALUE } from '@/lib/format';
import { notify } from '@/lib/notify';
import { useDesk } from '../data/deskData';
import { useShell } from '../frame/shellContext';
import { dayText, savedTotals, usesBy, type LoggedTraining, type Use } from './logged';

/** A row of one of the two collections: a saved training or an own sport. */
interface Kept {
  id: string;
  name: string;
  /** Minutes or MET. */
  amount: number;
  kcal: number;
  count: number;
  last: ISODate | null;
  swipe: RowSwipe;
}

const UNUSED: Use = { count: 0, last: null };

/** 8.10 and 8.11: the same table, the pinned on top, only the measures differ. */
function Collection({
  title,
  amount,
  kcal,
  add,
  onAdd,
  addBusy,
  empty,
  rows,
  first,
  paste,
  onOpen,
  onLog,
  onRemove,
}: {
  title: string;
  amount: { label: string; unit?: string; format: (v: number) => string };
  kcal: { label: string; unit: string };
  add: string;
  onAdd: () => void;
  addBusy?: boolean;
  empty: string;
  rows: readonly Kept[] | undefined;
  first: (r: Kept) => boolean;
  /** Pasting what was copied, always in the tile's menu. */
  paste: HeadMenuItem | null;
  onOpen: (id: string) => void;
  onLog: (id: string) => void;
  onRemove: (rows: readonly Kept[]) => void;
}) {
  const desk = useDesk();
  const [marked, setMarked] = useState<ReadonlySet<string>>(new Set());
  const [chosen, setChosen] = useState<string | null>(null);
  const list = rows ?? [];
  const shownMarks = new Set(list.filter((r) => marked.has(r.id)).map((r) => r.id));
  const picked = list.filter((r) => pickedOf(shownMarks, chosen).has(r.id));
  const one = picked.length === 1 ? picked[0]! : null;
  const remove = (gone: readonly Kept[]) => {
    if (!gone.length) return;
    onRemove(gone);
    setMarked(new Set());
    setChosen(null);
  };
  const keyDown = (e: KeyboardEvent) => {
    // Once per press: a key held down deletes one.
    if (e.key !== 'Delete' || e.repeat) return;
    const id = (e.target as Element).closest('[data-pick]')?.getAttribute('data-pick');
    if (!id) return;
    e.preventDefault();
    remove(list.filter((r) => (shownMarks.size ? shownMarks.has(r.id) : r.id === id)));
  };
  const columns: TableColumn<Kept>[] = [
    {
      key: 'name',
      label: 'Name',
      sort: (r) => r.name,
      cell: (r) => <RowTitle text={r.name} pinned={r.swipe.pinned} className="font-medium" />,
    },
    {
      key: 'amount',
      label: amount.label,
      unit: amount.unit,
      align: 'right',
      width: '5.75rem',
      sort: (r) => r.amount,
      cell: (r) => amount.format(r.amount),
    },
    {
      key: 'kcal',
      ...kcal,
      align: 'right',
      width: '7rem',
      hideBelow: '2xl',
      sort: (r) => r.kcal,
      cell: (r) => fmt0(r.kcal),
    },
    {
      key: 'count',
      label: 'Eingetragen',
      align: 'right',
      width: '6.5rem',
      sort: (r) => r.count,
      cell: (r) => `${fmt0(r.count)}×`,
    },
    {
      key: 'last',
      label: 'Zuletzt',
      align: 'right',
      width: '6.5rem',
      sort: (r) => r.last,
      cell: (r) => (r.last ? dayText(r.last, desk.today) : NO_VALUE),
    },
  ];
  const acts: (HeadMenuItem | false | null | undefined)[] = [
    one && { kind: 'add', label: 'Eintragen', onSelect: () => onLog(one.id) },
    one?.swipe.onCopy && { kind: 'copy', label: 'Kopieren', onSelect: one.swipe.onCopy },
    one?.swipe.pin && { kind: 'pin', pin: one.swipe.pin },
    { kind: 'destructive', label: 'Löschen', onSelect: () => remove(picked) },
  ];
  return (
    <DashCard
      span={12}
      title={title}
      subtitle={rows && fmt0(rows.length)}
      action={
        <>
          <SelectionMenu
            count={shownMarks.size}
            single={!!one}
            onClear={() => setMarked(new Set())}
            items={acts}
            tile={paste ? { label: `Aktionen für ${title}`, items: [paste] } : undefined}
          />
          <Button variant="ghost" size="sm" busy={addBusy} onClick={onAdd}>
            <IconAdd aria-hidden /> {add}
          </Button>
        </>
      }
    >
      <RowBox rows={2} onKeyDown={keyDown}>
        <DataTable
          label={title}
          columns={columns}
          rows={list}
          rowKey={(r) => r.id}
          rowLabel={(r) => r.name}
          initialSort={{ key: 'count', dir: 'desc' }}
          first={first}
          onOpen={(r) => {
            setChosen(r.id);
            onOpen(r.id);
          }}
          selected={chosen}
          selection={{ keys: shownMarks, onChange: setMarked }}
          swipe={(r) => ({
            onCopy: r.swipe.onCopy,
            pin: r.swipe.pin,
            onDelete: () => remove([r]),
            deleteLabel: `„${r.name}“ löschen`,
          })}
          empty={rows ? empty : ''}
        />
      </RowBox>
    </DashCard>
  );
}

const pasteItem = (from: ReturnType<typeof useListPaste>): HeadMenuItem | null =>
  from && { kind: 'paste', label: from.label, onSelect: from.paste };

const deletedText = (gone: readonly Kept[], many: string) =>
  gone.length === 1 ? `„${gone[0]!.name}“ gelöscht` : `${fmt0(gone.length)} ${many} gelöscht`;

/**
 * The saved trainings and the own sports: all that "Trainings" and "Eigene Sportarten" of the phone's app do. A saved
 * training opens in the phone's editor, a sport in its dialog.
 */
export function KeptTiles({
  log,
  trainings,
}: {
  log: readonly ExerciseEntry[];
  trainings: readonly LoggedTraining[];
}) {
  const desk = useDesk();
  const db = useDb();
  const { openPhone } = useShell();
  const { busy, run } = useSubmitting();
  const options = useTypeOptions();
  const weight = useTrainingWeight(desk.today)?.kg ?? DEFAULT_WEIGHT_KG;
  const pinIndex = usePinIndex();
  const swipe = useRowSwipe(pinIndex, { weightKg: weight });
  // As on the phone: the order settles when the page opens, a row pinned now moves on the next visit.
  const atShow = usePinSnapshot(pinIndex, 'mount');
  /** The sport whose dialog is open, null for a new one, undefined while it is closed. */
  const [editing, setEditing] = useState<CustomExerciseType | null | undefined>(undefined);
  const [pasted, setPasted] = useState<SportPaste | null>(null);
  const newSport = (start: SportPaste | null) => {
    setPasted(start);
    setEditing(null);
  };
  const saved = useLiveQuery(
    async () =>
      (await currentTrainings(db, await db.exerciseTemplates.filter((t) => !t.deleted).toArray())).sort(
        compareByName,
      ),
    [db],
  );
  const sports = useLiveQuery(
    async () => (await db.exerciseTypes.filter((t) => !t.deleted).toArray()).sort(compareByName),
    [db],
  );
  const trainingPaste = useListPaste('trainings', openPhone);
  const sportPasteItem = useListPaste('sports', openPhone, newSport);

  const loggedSaved = usesBy(trainings, (t) => t.templateId);
  const loggedSports = usesBy(log, (e) => e.typeKey);
  const first = (kind: 'training' | 'sport') => (r: Kept) => !!atShow?.keys.has(pinKey({ kind, ref: r.id }));
  const trainingRows = saved?.map((t): Kept => {
    const { minutes, kcal } = savedTotals(t, options, weight);
    return {
      id: t.id,
      name: t.name,
      amount: minutes,
      kcal,
      ...(loggedSaved.get(t.id) ?? UNUSED),
      swipe: swipe.training(t, options),
    };
  });
  const sportRows = sports?.map((s): Kept => ({
    id: s.id,
    name: s.name,
    amount: s.met,
    kcal: trainingKcal(s.met, weight, 60),
    ...(loggedSports.get(s.id) ?? UNUSED),
    swipe: swipe.sport(ownTypeOption(s), DEFAULT_SPORT_VALUES),
  }));

  const removeTrainings = async (gone: readonly Kept[]) => {
    await db.transaction('rw', [db.exerciseTemplates, db.outbox], async () => {
      for (const r of gone) await deleteRecord(db, 'exerciseTemplates', r.id);
    });
    notify.undo(
      deletedText(gone, 'Trainings'),
      () => void Promise.all(gone.map((r) => restoreRecord(db, 'exerciseTemplates', r.id))),
    );
  };
  const removeSports = async (gone: readonly Kept[]) => {
    if (gone.length === 1) return deleteSportWithUndo(db, gone[0]!);
    for (const r of gone) await deleteSport(db, r.id);
    notify.undo(
      deletedText(gone, 'Sportarten'),
      () => void Promise.all(gone.map((r) => restoreRecord(db, 'exerciseTypes', r.id))),
    );
  };
  return (
    <div className="col-span-12 grid grid-cols-12 gap-[var(--page-gap)] @min-[60rem]:col-span-5">
      <Collection
        title="Trainings"
        amount={{ label: 'Dauer', unit: 'Min.', format: fmt0 }}
        kcal={{ label: 'Verbrauch', unit: 'kcal' }}
        add="Neues Training"
        addBusy={busy}
        onAdd={() =>
          void run(async () => {
            const templateId = await startNewTraining(db);
            openPhone({ to: '/trainings/$templateId', params: { templateId } });
          })
        }
        empty="Noch keine Trainings"
        rows={trainingRows}
        first={first('training')}
        paste={pasteItem(trainingPaste)}
        onOpen={(templateId) => openPhone({ to: '/trainings/$templateId', params: { templateId } })}
        onLog={(templateId) =>
          openPhone({ to: '/trainings/$templateId', params: { templateId }, search: { date: desk.today } })
        }
        onRemove={(gone) => void removeTrainings(gone)}
      />
      <Collection
        title="Eigene Sportarten"
        amount={{ label: 'MET', format: fmt2 }}
        kcal={{ label: 'kcal', unit: 'je Std.' }}
        add="Neue Sportart"
        onAdd={() => newSport(null)}
        empty="Noch keine eigenen Sportarten"
        rows={sportRows}
        first={first('sport')}
        paste={pasteItem(sportPasteItem)}
        onOpen={(id) => setEditing(sports!.find((s) => s.id === id)!)}
        onLog={(typeKey) =>
          openPhone({ to: '/sport/$typeKey', params: { typeKey }, search: { date: desk.today } })
        }
        onRemove={(gone) => void removeSports(gone)}
      />
      <CustomTypeDialog
        open={editing !== undefined}
        onOpenChange={(o) => !o && setEditing(undefined)}
        sport={editing}
        defaultName={pasted?.name}
        defaultMet={pasted?.met}
        onCreated={(_id, name) => notify.success(`„${name}“ gespeichert`)}
      />
    </div>
  );
}
