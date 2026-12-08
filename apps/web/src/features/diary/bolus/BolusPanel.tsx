import {
  BOLUS_KIND_LABEL,
  bolusGlucoseRows,
  bolusLead,
  bolusShort,
  bolusSplit,
  bolusSplitDetail,
  bolusTriggerText,
  type BolusAdvice,
  type BolusGlucose,
  type BolusGlucoseRow,
  type BolusTrigger,
  type DayMeal,
  type DiaryMealBolus,
} from '@ft/shared';
import { Check, Syringe } from 'lucide-react';
import { toast } from 'sonner';
import { useDb } from '@/app/session';
import { rowClass } from '@/components/tappable';
import { Button } from '@/components/ui/button';
import { confirmBolus, restoreBolus } from '@/db/bolus';
import { useSubmitting } from '@/hooks/useSubmitting';
import { fmt0, fmtTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { BolusState } from './useBolusAdvice';

export const bolusPanelId = (mealId: string) => `bolus-${mealId}`;

/** The syringe in a meal's header (before ⋯): opens and closes the advice. */
export function BolusSyringeButton({
  state,
  mealId,
  mealName,
  iconClassName = 'size-5',
}: {
  state: BolusState;
  mealId: string;
  mealName: string;
  /** 20 px in a card header; page headers pass '' and get their 24 px. */
  iconClassName?: string;
}) {
  if (!state.syringe) return null;
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-expanded={state.open}
      aria-controls={state.open ? bolusPanelId(mealId) : undefined}
      aria-label={`Bolus-Empfehlung für ${mealName}`}
      className="aria-expanded:bg-accent"
      onClick={() => state.setOpen(!state.open)}
    >
      <Syringe className={`${iconClassName} text-bolus`} aria-hidden />
    </Button>
  );
}

/** The trigger of a frozen bolus: its values say it (the foods that decided are not kept). */
function frozenTrigger(b: DiaryMealBolus): BolusTrigger {
  return b.kind === 'fast' && b.drink
    ? { by: 'drink', fatG: b.fatG }
    : { by: 'fatProtein', fatG: b.fatG, proteinG: b.proteinG };
}

/**
 * The advice of a meal under its entries: class with what decided it, carbs, lead and split like the
 * "Letzte Woche" card, and the rows by glucose and trend. On the app's today each glucose row carries a
 * check: a tap marks the meal's start with that row. A confirmed and unchanged bolus shows its frozen
 * values with the check at the row it was marked with; a changed one the new advice with the frozen
 * values above it.
 */
export function BolusPanel({ meal, state }: { meal: DayMeal; state: BolusState }) {
  const { advice, frozen, changed } = state;
  const showFrozen = frozen !== null && (!changed || advice === null);
  const shown: (BolusAdvice | DiaryMealBolus) | null = showFrozen ? frozen : advice;
  if (!shown) return null;
  const trigger = 'trigger' in shown ? shown.trigger : frozenTrigger(shown);
  const confirmable = state.canConfirm && advice !== null && !showFrozen ? advice : null;
  const marked = showFrozen ? frozen.glucose : null;
  return (
    <div id={bolusPanelId(meal.id)} className="border-t border-border/70 px-4 pt-3 pb-3">
      {frozen && !showFrozen && (
        <p className="tabular mb-2 text-xs text-muted-foreground">Gespeichert: {bolusShort(frozen)}</p>
      )}
      <div className="font-medium">{BOLUS_KIND_LABEL[shown.kind]}</div>
      <div className="tabular text-xs text-muted-foreground">{bolusTriggerText(trigger)}</div>
      <dl className="tabular grid grid-cols-3 gap-2 pt-3 pb-1 text-center">
        <div>
          <dt className="text-xs text-muted-foreground">Kohlenhydrate</dt>
          <dd className="text-lg font-semibold">{fmt0(shown.carbsG)} g</dd>
          <dd className="text-[11px] text-muted-foreground">ganze Mahlzeit</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Spritzen</dt>
          <dd className="text-lg font-semibold">{bolusLead(shown.leadMin)}</dd>
          <dd className="text-[11px] text-muted-foreground">vor dem Essen</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Aufteilung</dt>
          <dd className="text-lg font-semibold">{bolusSplit(shown)}</dd>
          <dd className="text-[11px] text-muted-foreground">{bolusSplitDetail(shown)}</dd>
        </div>
      </dl>
      <p className="mt-2 text-xs text-muted-foreground">Zucker in mmol/l und Trend</p>
      <ul className="tabular mt-1 divide-y divide-border/50 text-sm">
        {bolusGlucoseRows(shown, state.rules).map((row) => (
          <li key={row.condition} className={cn(confirmable && row.glucose && '-mx-4')}>
            {confirmable && row.glucose ? (
              <MarkStartRow
                meal={meal}
                advice={confirmable}
                row={row}
                glucose={row.glucose}
                onDone={() => state.setOpen(false)}
              />
            ) : (
              <div className="flex min-h-9 items-center justify-between gap-3 py-1.5">
                <RowText row={row} />
                {marked &&
                  row.glucose &&
                  (row.glucose === marked ? <CheckMark label="Essbeginn" /> : <CheckMark empty />)}
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

const ARROWS_LABEL = { falling: 'fallend', steady: 'gleich oder steigend' } as const;

/** Condition with Dexcom arrows on the left, the action on the right. */
function RowText({ row }: { row: BolusGlucoseRow }) {
  return (
    <>
      <span className="text-muted-foreground">
        {row.condition}
        {row.arrows && (
          <span role="img" aria-label={ARROWS_LABEL[row.arrows]} className="ml-1.5 text-foreground">
            {row.arrows === 'falling' ? '↓ ↘' : '→ ↗ ↑'}
          </span>
        )}
      </span>
      <span className="ml-auto text-right font-medium">{row.action}</span>
    </>
  );
}

/**
 * The round check in `--bolus` (32 px). `label` names it as an image (the marked row of a confirmed
 * bolus); `empty` keeps its place in the rows not marked, so the actions stay aligned.
 */
function CheckMark({ label, empty }: { label?: string; empty?: boolean }) {
  if (empty) return <span className="size-8 shrink-0" aria-hidden />;
  return (
    <span
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
      className="flex size-8 shrink-0 items-center justify-center rounded-full bg-bolus text-bolus-foreground"
    >
      <Check className="size-[18px]" aria-hidden />
    </span>
  );
}

/**
 * A glucose row as the mark of the meal's start: freezes the advice with this row and sets the meal's
 * time to now; undo puts both back. Tapped at the first bite, not at the bolus.
 */
function MarkStartRow({
  meal,
  advice,
  row,
  glucose,
  onDone,
}: {
  meal: DayMeal;
  advice: BolusAdvice;
  row: BolusGlucoseRow;
  glucose: BolusGlucose;
  onDone: () => void;
}) {
  const db = useDb();
  const { run, busy } = useSubmitting();
  const arrows = row.arrows ? ` ${ARROWS_LABEL[row.arrows]}` : '';
  return (
    <button
      type="button"
      aria-label={`Essbeginn bei ${row.condition}${arrows}: ${row.action}`}
      disabled={busy}
      onClick={() =>
        void run(async () => {
          const now = Date.now();
          const undo = await confirmBolus(db, meal, advice, glucose, now);
          onDone();
          toast(`Bolus eingetragen, ${fmtTime(now)}`, {
            action: { label: 'Rückgängig', onClick: () => void restoreBolus(db, meal, undo) },
          });
        })
      }
      className={cn(rowClass, 'w-full text-left select-none disabled:opacity-50')}
    >
      <RowText row={row} />
      <CheckMark />
    </button>
  );
}
