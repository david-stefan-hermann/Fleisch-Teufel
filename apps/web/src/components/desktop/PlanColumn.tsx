/**
 * The units of a plan beside each other (view "Plan" of the training plan): each a column with its exercises, a day
 * without training a narrow dashed one. Columns are dragged by their head, exercises by their row (`dropLine.ts`).
 */
import type { MouseEvent, PointerEvent, ReactNode, Ref } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/** The columns; they scroll sideways. What follows the last one is `end`. */
export function PlanBoard({
  ref,
  children,
  end,
}: {
  ref: Ref<HTMLDivElement>;
  children: ReactNode;
  end: ReactNode;
}) {
  return (
    <div ref={ref} data-plan-view="" className="flex items-start gap-3 overflow-x-auto pb-2">
      {children}
      <div className="flex w-56 shrink-0 flex-col items-start gap-1">{end}</div>
    </div>
  );
}

interface ColumnProps {
  /** It is part of the order of the units: columns are dragged among these. */
  turn: boolean;
  menu: ReactNode;
  /** The head is taken for dragging. */
  onGrab?: (e: PointerEvent) => void;
  /** A right click on the head opens the menu. */
  onContextMenu: (e: MouseEvent) => void;
}

export function PlanColumn({
  unitId,
  code,
  name,
  onRename,
  field,
  turn,
  menu,
  onGrab,
  onContextMenu,
  children,
  foot,
}: ColumnProps & {
  unitId: string;
  code: string;
  name: string;
  /** A double click on the name. */
  onRename: () => void;
  /** Stands in place of the name while it is renamed (`InlineName`). */
  field?: ReactNode;
  /** `PlanRow`s. */
  children: ReactNode;
  foot: ReactNode;
}) {
  return (
    <section
      aria-label={code}
      data-unit={unitId}
      data-plan-column=""
      data-plan-turn={turn ? '' : undefined}
      className="w-56 shrink-0 rounded-lg border border-border bg-card shadow-card"
    >
      <header
        onContextMenu={onContextMenu}
        className="flex h-14 items-center gap-2 border-b border-border px-3"
      >
        <div data-plan-grip="" className="min-w-0 flex-1 cursor-grab" onPointerDown={onGrab}>
          {field ?? (
            <h2 className="truncate text-sm font-semibold" onDoubleClick={onRename}>
              {name || code}
            </h2>
          )}
          {/* The field of a rename is as high as both lines. */}
          <p className={cn('truncate text-xs text-muted-foreground', field && 'invisible')}>Einheit {code}</p>
        </div>
        {menu}
      </header>
      <ul className="p-1">{children}</ul>
      <div className="px-2 pb-1">{foot}</div>
    </section>
  );
}

export function PauseColumn({ turn, menu, onGrab, onContextMenu }: ColumnProps) {
  return (
    <section
      aria-label="Pause"
      data-plan-column=""
      data-plan-turn={turn ? '' : undefined}
      onContextMenu={onContextMenu}
      className="flex w-16 shrink-0 flex-col items-center gap-1 rounded-lg border border-dashed border-border py-2 text-sm text-muted-foreground"
    >
      <span data-plan-grip="" className="cursor-grab" onPointerDown={onGrab}>
        Pause
      </span>
      {menu}
    </section>
  );
}

/** One exercise: its number, its name, which may wrap, and what is asked of it. */
export function PlanRow({
  nr,
  name,
  detail,
  onGrab,
  onClick,
}: {
  nr: string;
  name: string;
  detail: string;
  onGrab?: (e: PointerEvent) => void;
  onClick?: () => void;
}) {
  return (
    <li data-plan-row="" data-name={name}>
      <Button
        variant="ghost"
        className="flex h-auto w-full items-start justify-start gap-2 px-2 py-1 text-left font-normal"
        onPointerDown={onGrab}
        onClick={onClick}
      >
        <span className="tabular w-6 shrink-0 text-xs leading-5 text-muted-foreground">{nr}</span>
        <span className="min-w-0">
          <span
            data-plan-name=""
            className="block text-sm leading-5 font-medium break-words whitespace-normal"
          >
            {name}
          </span>
          <span className="tabular block text-xs whitespace-normal text-muted-foreground">{detail}</span>
        </span>
      </Button>
    </li>
  );
}
