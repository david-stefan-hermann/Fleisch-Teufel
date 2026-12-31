import { get, isBaseUnit, sumNutrients, type FoodEntry } from '@ft/shared';
import { memo, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react';
import { AmountField } from '@/components/desktop/AmountField';
import { FoldButton, PickRow, pickRowContent } from '@/components/desktop/PickTable';
import { RowTitle } from '@/components/RowTitle';
import { SavedPicture } from '@/components/SavedPicture';
import { SwipeRow, type SwipePin } from '@/components/SwipeRow';
import { entryAmountLabel, MealGroupIcon } from '@/features/diary/MealCard';
import { fmt2, fmtIngredients, NO_VALUE } from '@/lib/format';
import { cn } from '@/lib/utils';
import { amountOf, unitOf } from './actions';
import { COLUMN_COUNT, COLUMNS, ROW_GRID } from './columns';
import { sameLine, type Line } from './lines';

/** What happens on a row; the same object for all rows and for as long as the table lives. */
export interface RowHandlers {
  press: (e: PointerEvent<HTMLTableRowElement>, line: Line) => void;
  click: (e: MouseEvent<HTMLTableRowElement>, line: Line) => void;
  key: (e: KeyboardEvent<HTMLTableRowElement>, line: Line) => void;
  fold: (line: Line) => void;
  copy: (line: Line) => void;
  remove: (line: Line) => void;
  /** The amount being typed; null for none. */
  type: (line: Line, grams: number | null) => void;
  amount: (line: Line, grams: number) => Promise<boolean>;
}

interface EntryRowProps {
  line: Line;
  /** The entries as they would be with the amount being typed. */
  preview: readonly FoodEntry[] | null;
  open: boolean;
  marked: boolean;
  shown: boolean;
  /** A selection runs: the row is not swiped. */
  still: boolean;
  first: boolean;
  pin: SwipePin | undefined;
  on: RowHandlers;
}

/** What stands small beside the name: the ingredients of a group, the portion of an entry. */
function detailOf({ group, entries }: Line): string | null {
  if (group) return fmtIngredients(entries.length);
  const e = entries[0]!;
  if (e.source === 'quick') return entryAmountLabel(e);
  if (!e.portionLabel || isBaseUnit({ label: e.portionLabel })) return null;
  return `${fmt2(e.quantity)} × ${e.portionLabel}`;
}

/** A row of the diary's table: an entry, a group that unfolds, or an ingredient of an opened one. */
export const EntryRow = memo(
  function EntryRow({ line, preview, open, marked, shown, still, first, pin, on }: EntryRowProps) {
    const { name, group, part, entries } = line;
    const values = sumNutrients((preview ?? entries).map((e) => e.nutrients));
    const amount = amountOf(entries);
    const detail = detailOf(line);
    return (
      <PickRow
        pick={line.key}
        parts={entries.map((e) => e.id)}
        part={part}
        label={name}
        chosen={shown && !still}
        marked={marked}
        expanded={group ? open : undefined}
        tabbable={first}
        columns={COLUMN_COUNT}
        onPointerDown={(e) => on.press(e, line)}
        onClick={(e) => on.click(e, line)}
        onKeyDown={(e) => on.key(e, line)}
      >
        <SwipeRow
          onCopy={() => on.copy(line)}
          copyLabel={`„${name}“ kopieren`}
          pin={pin}
          onDelete={() => on.remove(line)}
          deleteLabel={`„${name}“ löschen`}
          disabled={still}
          contentClassName={cn(pickRowContent, ROW_GRID)}
        >
          <span
            className={cn(
              'flex min-w-0 items-center gap-1.5 pr-2 pl-4',
              part && 'pl-8 text-muted-foreground',
            )}
          >
            {group && <FoldButton label={`Zutaten von ${name}`} open={open} onFold={() => on.fold(line)} />}
            {group?.photo ? (
              <SavedPicture kind="meal" size="tile" photoId={group.photo} alt="" className="size-7" />
            ) : (
              group && !group.saved && <MealGroupIcon fromPhoto={entries.some((e) => e.source === 'ai')} />
            )}
            <span
              className="min-w-0 [&_[data-row-title]>span]:line-clamp-2"
              title={[name, !group && entries[0]!.brand].filter(Boolean).join(', ')}
            >
              <RowTitle text={name} pinned={pin?.pinned} lines className="py-1" />
            </span>
            {detail && (
              <span className="shrink-0 text-xs text-muted-foreground max-2xl:hidden">{detail}</span>
            )}
          </span>
          <span className="pr-1 text-right">
            {amount === null ? (
              <span className="pr-2 text-muted-foreground">{NO_VALUE}</span>
            ) : (
              <AmountField
                label={`Menge, ${name}`}
                value={amount}
                unit={unitOf(entries)}
                onType={(g) => on.type(line, g)}
                onCommit={(g) => on.amount(line, g)}
              />
            )}
          </span>
          {COLUMNS.map((c) => (
            <span key={c.code} className={cn('px-1.5 text-right', part && 'text-muted-foreground')}>
              {c.format(get(values, c.code))}
            </span>
          ))}
        </SwipeRow>
      </PickRow>
    );
  },
  (a, b) =>
    sameLine(a.line, b.line) &&
    a.preview === b.preview &&
    a.open === b.open &&
    a.marked === b.marked &&
    a.shown === b.shown &&
    a.still === b.still &&
    a.first === b.first &&
    a.on === b.on &&
    a.pin?.pinned === b.pin?.pinned &&
    a.pin?.label === b.pin?.label,
);
