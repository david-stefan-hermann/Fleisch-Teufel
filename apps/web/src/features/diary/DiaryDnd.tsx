/**
 * Drag and drop of diary rows on the day (dnd-kit): into another order inside their meal, and into
 * another meal.
 *
 * Gestures on a row, decided within the first 300 ms:
 *   - hold still (moving less than 8 px) → the row lifts: dropped on its own meal card it takes the
 *     place among the meal's rows (`SortableRows` of `DiarySortable.tsx`, the training card's
 *     building block), dropped on another meal card it moves there
 *   - swipe left right away → SwipeRow (dnd-kit cancels when the finger moves beyond 8 px)
 *   - move vertically right away → normal page scroll
 * While a row is dragged, every SwipeRow in the diary is disabled (`useDiaryDrag`), so the
 * drag movement cannot open a delete button. Mouse and touch sensors (not the pointer sensor): on
 * iOS a vertical pointer move hands the gesture to the browser's scrolling and cancels the drag,
 * the touch sensor prevents that once the drag is active. Keyboard users change the meal of an
 * entry on its detail page instead. While a drag runs, "Mahlzeit hinzufügen" below the last meal is a
 * drop target too: a row dropped there begins a new meal (`moveEntriesToNewDiaryMeal`).
 */
import type { ISODate, NutrientMap } from '@ft/shared';
import {
  closestCenter,
  DndContext,
  DragOverlay,
  MouseSensor,
  pointerWithin,
  TouchSensor,
  useDroppable,
  useSensor,
  useSensors,
  type Announcements,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { restrictToWindowEdges } from '@dnd-kit/modifiers';
import { createContext, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { notify } from '@/lib/notify';
import { useDb } from '@/app/session';
import {
  moveEntriesToDiaryMeal,
  moveEntriesToNewDiaryMeal,
  restoreEntryMeals,
  type DiaryDayMeal,
  type EntryMealPlace,
} from '@/db/diaryMeals';
import { errorMessage } from '@/lib/api';
import { cn } from '@/lib/utils';
import { Section } from '@/components/Page';
import { liftedRowClass, diaryRowClass } from '@/components/tappable';
import { DiaryRowBody } from './MealCard';
import { sortAnnouncements } from './DiarySortable';

/** Long press before a row lifts, and how far the finger may wander meanwhile. */
export const DRAG_ACTIVATION = { delay: 300, tolerance: 8 } as const;

/** What a dragged row carries: the entries it stands for and what the drag preview shows. */
export interface DragRowData {
  ids: string[];
  /** The id of the meal the row stands in. */
  meal: string;
  name: string;
  detail: string;
  nutrients: NutrientMap;
}

/** `overlay`: the lifted row is drawn in `DiaryDnd`'s overlay, the row itself stays as its place. */
const DragState = createContext<{ dragging: boolean; overlay: boolean }>({ dragging: false, overlay: false });

/** Provides the drag state to rows outside `DiaryDnd` (`SortableDndContext`). */
export const DragStateProvider = DragState.Provider;

/** Mouse and touch sensors with the long press (see the top of this file). */
export function useDragSensors() {
  return useSensors(
    useSensor(MouseSensor, { activationConstraint: DRAG_ACTIVATION }),
    useSensor(TouchSensor, { activationConstraint: DRAG_ACTIVATION }),
  );
}

/** Whether a diary row is being dragged right now (false outside the diary). */
export function useDiaryDrag() {
  return useContext(DragState);
}

export function DiaryDnd({
  date,
  meals,
  children,
}: {
  date: ISODate;
  meals: readonly DiaryDayMeal[];
  children: ReactNode;
}) {
  const db = useDb();
  const sensors = useDragSensors();
  const [active, setActive] = useState<DragRowData | null>(null);
  const moving = useRef(false);
  const rowOf = (data: unknown) => data as DragRowData | undefined;
  const mealOf = (data: unknown) => {
    const id = (data as { meal?: string } | undefined)?.meal;
    return meals.find((m) => m.id === id);
  };
  const isNewMeal = (data: unknown) => !!(data as { newMeal?: boolean } | undefined)?.newMeal;

  // Over a meal card (or the new meal's place) by the finger; over the row's own card the row it would
  // take the place of, among that card's rows only.
  const collide: CollisionDetection = (args) => {
    const zones = args.droppableContainers.filter((c) => !c.data.current?.sortable);
    const zone = pointerWithin({ ...args, droppableContainers: zones })[0];
    if (!zone) return [];
    const from = rowOf(args.active.data.current)?.meal;
    if (args.droppableContainers.find((c) => c.id === zone.id)?.data.current?.meal !== from) return [zone];
    const rows = args.droppableContainers.filter(
      (c) => c.data.current?.sortable && (c.data.current as Partial<DragRowData>).meal === from,
    );
    return closestCenter({ ...args, droppableContainers: rows });
  };

  async function onDragEnd(e: DragEndEvent) {
    setActive(null);
    const row = rowOf(e.active.data.current);
    const newMeal = isNewMeal(e.over?.data.current);
    const target = mealOf(e.over?.data.current);
    if (!row || (!newMeal && (!target || target.id === row.meal))) return;
    // One move at a time: a second drop while the first is written is ignored.
    if (moving.current) return;
    moving.current = true;
    const undo = (moved: EntryMealPlace[]) => () => void restoreEntryMeals(db, moved);
    try {
      if (newMeal) {
        const result = await moveEntriesToNewDiaryMeal(db, date, row.ids);
        if (!result) return;
        notify.undo(`„${row.name}“ in neue Mahlzeit „${result.name}“ verschoben`, undo(result.moved));
        return;
      }
      const moved = await moveEntriesToDiaryMeal(db, row.ids, target!);
      if (moved.length === 0) return;
      notify.undo(`„${row.name}“ zu ${target!.name} verschoben`, undo(moved));
    } catch (err) {
      notify.error(errorMessage(err));
    } finally {
      moving.current = false;
    }
  }

  // Screen reader announcements in German (dnd-kit's defaults are English).
  const announcements: Announcements = {
    onDragStart: ({ active }) => `${rowOf(active.data.current)?.name ?? 'Eintrag'} aufgenommen.`,
    onDragOver: ({ active, over }) => {
      const place = sortAnnouncements.over(active, over);
      if (place) return place;
      const name = rowOf(active.data.current)?.name ?? 'Eintrag';
      if (isNewMeal(over?.data.current)) return `${name} ist über „Neue Mahlzeit“.`;
      const m = mealOf(over?.data.current);
      return m ? `${name} ist über ${m.name}.` : `${name} ist über keiner Mahlzeit.`;
    },
    onDragEnd: ({ active, over }) => {
      const place = sortAnnouncements.end(active, over);
      if (place) return place;
      const row = rowOf(active.data.current);
      if (isNewMeal(over?.data.current)) return `${row?.name ?? 'Eintrag'} in eine neue Mahlzeit verschoben.`;
      const m = mealOf(over?.data.current);
      return !m || m.id === row?.meal
        ? `${row?.name ?? 'Eintrag'} nicht verschoben.`
        : `${row?.name ?? 'Eintrag'} zu ${m.name} verschoben.`;
    },
    onDragCancel: ({ active }) =>
      `Verschieben von ${rowOf(active.data.current)?.name ?? 'Eintrag'} abgebrochen.`,
  };

  const state = useMemo(() => ({ dragging: active !== null, overlay: true }), [active]);
  return (
    <DragState.Provider value={state}>
      <DndContext
        sensors={sensors}
        collisionDetection={collide}
        accessibility={{ announcements }}
        onDragStart={(e: DragStartEvent) => {
          setActive(rowOf(e.active.data.current) ?? null);
          navigator.vibrate?.(20);
        }}
        onDragEnd={(e) => void onDragEnd(e)}
        onDragCancel={() => setActive(null)}
      >
        {children}
        <DragOverlay modifiers={[restrictToWindowEdges]} dropAnimation={null}>
          {active && <DragPreview row={active} />}
        </DragOverlay>
      </DndContext>
    </DragState.Provider>
  );
}

function DragPreview({ row }: { row: DragRowData }) {
  return (
    // `data-drag-preview`: the lifted row of `e2e/diary-drag-touch.spec.ts` (opaque, no text to select, still name).
    <div aria-hidden data-drag-preview="" className="select-none [-webkit-touch-callout:none]">
      <Section
        className={cn(liftedRowClass, 'mb-0 cursor-grabbing border-primary/40 ring-1 ring-primary/20')}
      >
        <div className={diaryRowClass}>
          <DiaryRowBody name={row.name} still detail={row.detail} nutrients={row.nutrients} />
        </div>
      </Section>
    </div>
  );
}

/** Drop target state of a meal card. */
export function useMealDropZone(meal: string) {
  const { setNodeRef, isOver, active } = useDroppable({ id: `meal-${meal}`, data: { meal } });
  const from = (active?.data.current as DragRowData | undefined)?.meal;
  return { setDropRef: setNodeRef, isOver: isOver && from !== meal };
}

/** Drop target below the last meal: a row dropped there begins a new meal. */
export function useNewMealDropZone() {
  const { setNodeRef, isOver } = useDroppable({ id: 'meal-new', data: { newMeal: true } });
  const { dragging } = useDiaryDrag();
  return { setDropRef: setNodeRef, isOver, dragging };
}
