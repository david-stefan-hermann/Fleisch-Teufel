import {
  BOLUS_ARROWS,
  BOLUS_NO_ROW_TEXT,
  bolusGlucoseRows,
  bolusKindLabel,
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
import { IconBolus, IconCheck, IconDelete } from '@/components/icons';
import { notify } from '@/lib/notify';
import { useDb } from '@/app/session';
import { Footnote } from '@/components/Footnote';
import { GlucoseValue } from '@/components/GlucoseValue';
import { KeyValueList, KeyValueRow } from '@/components/KeyValueList';
import { Stat, StatGrid } from '@/components/StatGrid';
import { RowIcon } from '@/components/RowIcon';
import { RowButton } from '@/components/tappable';
import { Button } from '@/components/ui/button';
import { confirmBolus, removeBolus, restoreBolus } from '@/db/bolus';
import { useLiveGlucose } from '@/hooks/useLiveGlucose';
import { useSubmitting } from '@/hooks/useSubmitting';
import { fmt0, fmtMinutesAgo, fmtTime, NO_VALUE } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { BolusState } from './useBolusAdvice';

/** The check of the glucose row that marked the meal's start (`RowIcon filled`). */
const check = <IconCheck aria-hidden />;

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
      // Opens and closes the panel under the entries: a disclosure, so it reports `aria-expanded`
      // (`aria-pressed` would be read as "ausgewählt").
      aria-expanded={state.open}
      aria-controls={state.open ? bolusPanelId(mealId) : undefined}
      aria-label={`Bolus-Empfehlung für ${mealName}`}
      className="aria-expanded:bg-accent"
      // A sign of the meal's state beside the head menu, never inside it (plan 2026-12-koepfe-ein-menue H1).
      data-head-indicator=""
      onClick={() => state.setOpen(!state.open)}
    >
      <IconBolus className={`${iconClassName} text-bolus`} aria-hidden />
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
 * values above it. While the rows can be tapped, the third figure is the current glucose value, and the row that
 * fits it is highlighted (rules from version 8). That is a suggestion: only the tap marks a row.
 */
export function BolusPanel({ meal, state }: { meal: DayMeal; state: BolusState }) {
  const { advice, frozen, changed } = state;
  // `canConfirm`: today, and no bolus frozen that still fits.
  const current = state.canConfirm && state.rules.vorwahl ? state.rules : null;
  const live = useLiveGlucose(current);
  const showFrozen = frozen !== null && (!changed || advice === null);
  const shown: (BolusAdvice | DiaryMealBolus) | null = showFrozen ? frozen : advice;
  if (!shown) return null;
  const trigger = 'trigger' in shown ? shown.trigger : frozenTrigger(shown);
  const confirmable = state.canConfirm && advice !== null && !showFrozen ? advice : null;
  const marked = showFrozen ? frozen.glucose : null;
  const rows = bolusGlucoseRows(shown, state.rules);
  const glucoseRows = rows.filter((r) => r.glucose !== null);
  const noteRows = rows.filter((r) => r.glucose === null);
  return (
    <div id={bolusPanelId(meal.id)} className="border-t border-border/70 pt-3">
      <div className="px-4">
        {frozen && !showFrozen && (
          <p className="tabular mb-2 text-xs text-muted-foreground">Gespeichert: {bolusShort(frozen)}</p>
        )}
        <div className="font-medium">{bolusKindLabel(shown)}</div>
        <div className="tabular text-xs text-muted-foreground">{bolusTriggerText(trigger)}</div>
        <StatGrid columns={current ? 3 : 2} className={current ? 'pt-3 pb-1' : 'py-3'}>
          <Stat label="Kohlenhydrate" value={fmt0(shown.carbsG)} unit="g" sub="ganze Mahlzeit" />
          <Stat label="Aufteilung" value={bolusSplit(shown)} sub={bolusSplitDetail(shown)} />
          {current && (
            <Stat
              label="Blutzucker"
              value={
                live?.value ? <GlucoseValue mmol={live.value.mmol} trend={live.value.trend} /> : NO_VALUE
              }
              sub={live?.value && fmtMinutesAgo(live.value.minutes)}
            />
          )}
        </StatGrid>
        {current && (
          // Its line is always there: the rows must not move under the finger when the text comes or goes.
          <Footnote role="status" className="min-h-5 pb-1 text-center">
            {live?.reason && BOLUS_NO_ROW_TEXT[live.reason]}
          </Footnote>
        )}
      </div>
      {confirmable ? (
        <ul aria-label={ROWS_LABEL} className="divide-y divide-border/70 border-t border-border/70">
          {glucoseRows.map((row) => (
            <li key={row.condition}>
              <MarkStartRow
                meal={meal}
                advice={confirmable}
                row={row}
                glucose={row.glucose!}
                suggested={live?.row === row.glucose}
                onDone={() => state.setOpen(false)}
              />
            </li>
          ))}
        </ul>
      ) : (
        <KeyValueList aria-label={ROWS_LABEL} className="border-t border-border/70">
          {glucoseRows.map((row) => (
            <KeyValueRow
              key={row.condition}
              label={<Condition row={row} />}
              value={row.action}
              trailing={
                marked &&
                (row.glucose === marked ? (
                  <RowIcon tone="bolus" filled icon={check} label="Essbeginn" />
                ) : (
                  <RowIcon tone="bolus" empty />
                ))
              }
            />
          ))}
        </KeyValueList>
      )}
      {noteRows.length > 0 && (
        <KeyValueList className="border-t border-border/70">
          {noteRows.map((row) => (
            <KeyValueRow key={row.condition} label={<Condition row={row} />} value={row.action} />
          ))}
        </KeyValueList>
      )}
      {frozen && (
        <div className="border-t border-border/70">
          <RemoveBolusRow meal={meal} state={state} />
        </div>
      )}
    </div>
  );
}

/** The visible second way to the swipe on the bolus row: "Bolus entfernen", with undo. */
function RemoveBolusRow({ meal, state }: { meal: DayMeal; state: BolusState }) {
  const db = useDb();
  return (
    <RowButton
      onClick={() =>
        void (async () => {
          state.setOpen(false);
          const removed = await removeBolus(db, meal.id);
          notify.undo('Bolus gelöscht', () => void restoreBolus(db, meal, { bolus: removed }));
        })()
      }
      className="font-medium"
    >
      <IconDelete className="size-5 shrink-0 text-destructive" aria-hidden />
      Bolus entfernen
    </RowButton>
  );
}

const ROWS_LABEL = 'Nach Blutzucker und Trend';
const ARROWS_LABEL = { falling: 'fallend', steady: 'gleich oder steigend' } as const;

/** The condition with its trend arrows. */
function Condition({ row }: { row: BolusGlucoseRow }) {
  return (
    <>
      {row.condition}
      {row.arrows && (
        <span role="img" aria-label={ARROWS_LABEL[row.arrows]} className="ml-1.5 text-foreground">
          {BOLUS_ARROWS[row.arrows]}
        </span>
      )}
    </>
  );
}

/** Condition with trend arrows on the left, the action on the right (a row that marks the start). */
function RowText({ row, suggested }: { row: BolusGlucoseRow; suggested: boolean }) {
  return (
    <>
      <span className={cn('text-sm', suggested ? 'font-medium text-foreground' : 'text-muted-foreground')}>
        <Condition row={row} />
      </span>
      <span className={cn('ml-auto text-right text-sm', suggested ? 'font-bold' : 'font-medium')}>
        {row.action}
      </span>
    </>
  );
}

/**
 * A glucose row as the mark of the meal's start: freezes the advice with this row and sets the meal's
 * time to now; undo puts both back. Tapped at the first bite, not at the bolus. `suggested`: the row that fits the
 * current value; it is as untapped as the others.
 */
function MarkStartRow({
  meal,
  advice,
  row,
  glucose,
  suggested,
  onDone,
}: {
  meal: DayMeal;
  advice: BolusAdvice;
  row: BolusGlucoseRow;
  glucose: BolusGlucose;
  suggested: boolean;
  onDone: () => void;
}) {
  const db = useDb();
  const { run, busy } = useSubmitting();
  const arrows = row.arrows ? ` ${ARROWS_LABEL[row.arrows]}` : '';
  return (
    <RowButton
      suggested={suggested}
      aria-label={`Essbeginn bei ${row.condition}${arrows}: ${row.action}${suggested ? ', passt zum aktuellen Wert' : ''}`}
      disabled={busy}
      onClick={() =>
        void run(async () => {
          const now = Date.now();
          const undo = await confirmBolus(db, meal, advice, glucose, now);
          onDone();
          notify.undo(`Bolus eingetragen, ${fmtTime(now)}`, () => void restoreBolus(db, meal, undo));
        })
      }
      className="select-none disabled:opacity-50"
    >
      <RowText row={row} suggested={suggested} />
      <RowIcon tone="bolus" filled icon={check} />
    </RowButton>
  );
}
