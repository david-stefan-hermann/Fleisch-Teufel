/** The view "Plan" of the page: the units as columns in the order they are trained, their exercises in them. */
import {
  CYCLE_REST,
  exerciseNumbers,
  MAX_CYCLE,
  MAX_PLAN_EXERCISES,
  MAX_PLAN_UNITS,
  type PlanExercise,
  type PlanUnit,
  type TrainingPlan,
} from '@ft/shared';
import { useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { useDb } from '@/app/session';
import { betweenColumns, betweenRows, startDropDrag, staysPut } from '@/components/desktop/dropLine';
import { InlineName } from '@/components/desktop/InlineName';
import { NewName } from '@/components/desktop/NewName';
import { PauseColumn, PlanBoard, PlanColumn, PlanRow } from '@/components/desktop/PlanColumn';
import { HeadMenu } from '@/components/HeadMenu';
import { IconAdd, IconBack, IconDelete, IconForward, IconTrainingPlan } from '@/components/icons';
import { EmptyState } from '@/components/Page';
import { Button } from '@/components/ui/button';
import type { Change } from '@/db/dexie';
import * as tp from '@/db/trainingPlan';
import { useInTurn } from '@/hooks/useInTurn';
import { notifyChanged } from '@/lib/notifyChanged';
import { ExerciseEditor } from './ExerciseEditor';
import { ExercisePick } from './ExercisePick';
import { fromPlan } from './suggestions';

/** A new exercise, before anything is known of it. */
const FRESH = {
  ...{ warmup: 0, sets: 2, from: 8, to: 12, seconds: false, perSide: false, load: 'kg' },
  ...{ superset: false, alt: null, note: '', clip: null },
} as const satisfies Omit<PlanExercise, 'id' | 'name'>;

/** "2 × 8 bis 12 s je Seite + 1 Aufwärmen" */
const asked = (e: PlanExercise) =>
  `${e.sets} × ${e.from} bis ${e.to}${e.seconds ? ' s' : ''}${e.perSide ? ' je Seite' : ''}${e.warmup ? ` + ${e.warmup} Aufwärmen` : ''}`;

interface Column {
  unit: PlanUnit | undefined;
  /** Its place in the order; null for a unit that is not in it. */
  at: number | null;
}

const columnName = (c: Column) => c.unit?.code ?? 'Pause';

export function PlanView({ plan }: { plan: TrainingPlan }) {
  const db = useDb();
  const inTurn = useInTurn();
  const view = useRef<HTMLDivElement>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const [menu, setMenu] = useState<number | null>(null);

  const columns: Column[] = [
    ...plan.cycle.map((id, at) => ({ unit: plan.units.find((u) => u.id === id), at })),
    ...plan.units.filter((u) => !plan.cycle.includes(u.id)).map((unit) => ({ unit, at: null })),
  ];
  const exercises = plan.units.flatMap((u) => u.exercises);
  const edited = exercises.find((e) => e.id === editing);

  const write = (what: string, message: string, run: () => Promise<Change>) =>
    void inTurn(async () => {
      const change = await run();
      if (change.length) notifyChanged(db, what, change, { message });
    });
  const moveColumn = (from: number, before: number) => {
    const cycle = [...plan.cycle];
    const [moved] = cycle.splice(from, 1);
    cycle.splice(before > from ? before - 1 : before, 0, moved!);
    write('Ablauf', 'Ablauf umgestellt', () => tp.setCycle(db, plan.id, cycle));
  };
  /** A unit that is trained twice in a round only loses this turn; else it goes. */
  const remove = ({ unit, at }: Column) => {
    const name = unit ? `„${unit.code}“` : 'Pause';
    const once = !!unit && plan.cycle.filter((id) => id === unit.id).length < 2;
    write(name, `${name} entfernt`, () =>
      once
        ? tp.removeUnit(db, plan.id, unit.id)
        : tp.setCycle(
            db,
            plan.id,
            plan.cycle.filter((_, i) => i !== at),
          ),
    );
  };
  const addUnit = (code: string) => {
    if (plan.units.some((u) => u.code === code)) return 'Gibt es schon';
    write(
      `„${code}“`,
      `„${code}“ im Plan`,
      async () => (await tp.addUnit(db, plan.id, { code, name: 'Neue Einheit' })).change,
    );
    return undefined;
  };
  const addExercise = (unitId: string, exercise: Omit<PlanExercise, 'id'>) => {
    setAdding(null);
    write(
      `„${exercise.name}“`,
      `„${exercise.name}“ im Plan`,
      async () => (await tp.addPlanExercise(db, plan.id, unitId, exercise)).change,
    );
  };

  const boxes = (selector: string, within: Element | null) =>
    [...(within?.querySelectorAll(selector) ?? [])].map((el) => el.getBoundingClientRect());
  const inView = (x: number, y: number) => {
    const r = view.current?.getBoundingClientRect();
    return !!r && x >= r.left - 40 && y >= r.top - 40;
  };
  const dragColumn = (e: PointerEvent, column: Column) => {
    const from = column.at;
    if (from === null) return;
    startDropDrag(e, {
      name: columnName(column),
      area: () => view.current,
      lifted: e.currentTarget.closest<HTMLElement>('[data-plan-column]'),
      locate: (x, y) => {
        const spot = inView(x, y) && betweenColumns(boxes('[data-plan-turn]', view.current), x);
        if (!spot || staysPut(from, spot.at)) return null;
        const next = columns[spot.at];
        return {
          line: spot.line,
          name:
            spot.at >= plan.cycle.length
              ? 'ans Ende'
              : next?.unit
                ? `vor ${next.unit.code}`
                : 'vor die Pause',
          drop: () => moveColumn(from, spot.at),
        };
      },
    });
  };
  const dragExercise = (e: PointerEvent, moved: PlanExercise) =>
    startDropDrag(e, {
      name: moved.name,
      area: () => view.current,
      locate: (x, y) => {
        const column = [...(view.current?.querySelectorAll<HTMLElement>('[data-unit]') ?? [])].find((el) => {
          const r = el.getBoundingClientRect();
          return x >= r.left && x <= r.right && y >= r.top - 20;
        });
        const unit = plan.units.find((u) => u.id === column?.dataset.unit);
        const list = column?.querySelector('ul');
        if (!unit || !list) return null;
        const { at, line } = betweenRows(boxes('[data-plan-row]', list), list.getBoundingClientRect(), y);
        const from = unit.exercises.findIndex((x) => x.id === moved.id);
        const full = from < 0 && unit.exercises.length >= MAX_PLAN_EXERCISES;
        if (full || staysPut(from, at)) return null;
        const before = unit.exercises[at];
        return {
          line,
          name: before ? `${unit.code}, vor ${before.name}` : `ans Ende von ${unit.code}`,
          drop: () =>
            write(`„${moved.name}“`, 'Übung verschoben', () =>
              tp.moveExercise(db, plan.id, moved.id, unit.id, from >= 0 && from < at ? at - 1 : at),
            ),
        };
      },
    });

  const columnMenu = (column: Column, i: number): ReactNode => {
    const { unit, at } = column;
    return (
      <HeadMenu
        label={`Aktionen für ${columnName(column)}`}
        open={menu === i}
        onOpenChange={(open) => setMenu(open ? i : null)}
        items={[
          !!unit && {
            kind: 'edit',
            label: 'Umbenennen',
            toField: true,
            onSelect: () => setRenaming(unit.id),
          },
          at !== null &&
            at > 0 && {
              kind: 'edit',
              label: 'Nach links',
              icon: IconBack,
              onSelect: () => moveColumn(at, at - 1),
            },
          at !== null &&
            at < plan.cycle.length - 1 && {
              kind: 'edit',
              label: 'Nach rechts',
              icon: IconForward,
              onSelect: () => moveColumn(at, at + 2),
            },
          { kind: 'destructive', label: 'Entfernen', icon: IconDelete, onSelect: () => remove(column) },
        ]}
      />
    );
  };

  const newUnit = (
    <NewName
      label="Neue Einheit"
      field="Kurzname, etwa C1"
      maxLength={6}
      className="w-full"
      disabled={plan.units.length >= MAX_PLAN_UNITS}
      onAdd={addUnit}
    />
  );

  if (!columns.length)
    return (
      <EmptyState icon={<IconTrainingPlan />} title="Noch keine Einheit">
        <div className="mx-auto w-56">{newUnit}</div>
      </EmptyState>
    );

  return (
    <>
      <PlanBoard
        ref={view}
        end={
          <>
            {newUnit}
            <Button
              variant="ghost"
              disabled={plan.cycle.length >= MAX_CYCLE}
              onClick={() =>
                write('Ablauf', 'Pause im Plan', () => tp.setCycle(db, plan.id, [...plan.cycle, CYCLE_REST]))
              }
            >
              <IconAdd aria-hidden />
              Pause
            </Button>
          </>
        }
      >
        {columns.map((column, i) => {
          const { unit, at } = column;
          const shared = {
            turn: at !== null,
            menu: columnMenu(column, i),
            onContextMenu: (e: { preventDefault: () => void }) => {
              e.preventDefault();
              setMenu(i);
            },
          };
          if (!unit)
            return <PauseColumn key={`pause-${i}`} {...shared} onGrab={(e) => dragColumn(e, column)} />;
          const numbers = exerciseNumbers(unit.exercises);
          return (
            <PlanColumn
              key={`${unit.id}-${i}`}
              {...shared}
              unitId={unit.id}
              code={unit.code}
              onGrab={renaming === unit.id ? undefined : (e) => dragColumn(e, column)}
              name={unit.name}
              onRename={() => setRenaming(unit.id)}
              field={
                renaming === unit.id ? (
                  <InlineName
                    name={unit.name}
                    label="Name der Einheit"
                    maxLength={60}
                    onSave={(name) =>
                      write(`„${unit.code}“`, 'Einheit umbenannt', () =>
                        tp.changeUnit(db, plan.id, unit.id, { name }),
                      )
                    }
                    onClose={() => setRenaming(null)}
                  />
                ) : undefined
              }
              foot={
                <Button
                  variant="ghost"
                  size="field"
                  className="w-fit max-w-full justify-start"
                  disabled={unit.exercises.length >= MAX_PLAN_EXERCISES}
                  onClick={() => setAdding(unit.id)}
                >
                  <IconAdd aria-hidden />
                  Neue Übung
                </Button>
              }
            >
              {unit.exercises.map((e, n) => (
                <PlanRow
                  key={e.id}
                  nr={numbers[n]!}
                  name={e.name}
                  detail={asked(e)}
                  onGrab={(ev) => dragExercise(ev, e)}
                  onClick={() => setEditing(e.id)}
                />
              ))}
            </PlanColumn>
          );
        })}
      </PlanBoard>
      {edited && (
        <ExerciseEditor
          key={edited.id}
          plan={plan}
          exercise={edited}
          inTurn={inTurn}
          onClose={() => setEditing(null)}
        />
      )}
      {adding && (
        <ExercisePick
          title="Übung hinzufügen"
          onClose={() => setAdding(null)}
          onCatalog={(e) => addExercise(adding, { ...FRESH, name: e.name, clip: e.id })}
          suggestions={(query, catalog) =>
            fromPlan(plan, {}, query, catalog, ({ name, exercise }) => {
              if (!exercise) return addExercise(adding, { ...FRESH, name });
              const { id: _, ...known } = exercise;
              addExercise(adding, { ...known, superset: false });
            })
          }
        />
      )}
    </>
  );
}
