/**
 * Drag and drop of diary rows between the meals of a day (dnd-kit).
 *
 * Gestures on a row, decided within the first 300 ms:
 *   - hold still (moving less than 8 px) → the row lifts and can be dropped on another meal card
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
  DndContext,
  DragOverlay,
  MouseSensor,
  pointerWithin,
  TouchSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type Announcements,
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
import { namesHeld } from '@/components/MarqueeText';
import { liftedRowClass, rowClass } from '@/components/tappable';
import { DiaryRowBody } from './MealCard';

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

const DragState = createContext<{ dragging: boolean }>({ dragging: false });

/** Provides the drag state to rows outside `DiaryDnd` (the sortable training rows). */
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
      const name = rowOf(active.data.current)?.name ?? 'Eintrag';
      if (isNewMeal(over?.data.current)) return `${name} ist über „Neue Mahlzeit“.`;
      const m = mealOf(over?.data.current);
      return m ? `${name} ist über ${m.name}.` : `${name} ist über keiner Mahlzeit.`;
    },
    onDragEnd: ({ active, over }) => {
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

  const state = useMemo(() => ({ dragging: active !== null }), [active]);
  return (
    <DragState.Provider value={state}>
      <DndContext
        sensors={sensors}
        collisionDetection={pointerWithin}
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
        <div className={rowClass}>
          <DiaryRowBody name={row.name} still detail={row.detail} nutrients={row.nutrients} />
        </div>
      </Section>
    </div>
  );
}

/**
 * A diary row that can be picked up with a long press. Only the listeners are attached (no
 * role/tabIndex): the row content keeps its own link or button semantics.
 */
export function DraggableRow({ id, data, children }: { id: string; data: DragRowData; children: ReactNode }) {
  const { setNodeRef, listeners, isDragging } = useDraggable({ id, data });
  return (
    <div
      ref={setNodeRef}
      {...listeners}
      data-dragging={isDragging || undefined}
      // No iOS link preview / text selection on the long press.
      className={cn('[-webkit-touch-callout:none] select-none', isDragging && 'opacity-40')}
    >
      {/* The row left behind keeps its name still (and resting after the drop): no running copy. */}
      <namesHeld.Provider value={isDragging}>{children}</namesHeld.Provider>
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
