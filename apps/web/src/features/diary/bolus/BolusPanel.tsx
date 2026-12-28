import {
  bolusGlucoseRows,
  bolusKindLabel,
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
import { IconBolus, IconCheck, IconDelete } from '@/components/icons';
import { notify } from '@/lib/notify';
import { useDb } from '@/app/session';
import { GlucoseValue } from '@/components/GlucoseValue';
import { KeyValueList, KeyValueRow } from '@/components/KeyValueList';
import { ListHeading } from '@/components/Page';
import { Stat, StatGrid } from '@/components/StatGrid';
import { RowIcon } from '@/components/RowIcon';
import { RowButton } from '@/components/tappable';
import { Button } from '@/components/ui/button';
import { confirmBolus, removeBolus, restoreBolus } from '@/db/bolus';
import { useLiveGlucose } from '@/hooks/useLiveGlucose';
import { useSubmitting } from '@/hooks/useSubmitting';
import { fmt0, fmtTime } from '@/lib/format';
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
 * values above it. While the rows can be tapped, their heading carries the current glucose reading, if there
 * is a fresh one.
 */
export function BolusPanel({ meal, state }: { meal: DayMeal; state: BolusState }) {
  const { advice, frozen, changed } = state;
  // `canConfirm`: today, and no bolus frozen that still fits.
  const live = useLiveGlucose(state.canConfirm);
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
        <StatGrid columns={3} className="pt-3 pb-1">
          <Stat label="Kohlenhydrate" value={fmt0(shown.carbsG)} unit="g" sub="ganze Mahlzeit" />
          <Stat label="Spritzen" value={bolusLead(shown.leadMin)} sub="vor dem Essen" />
          <Stat label="Aufteilung" value={bolusSplit(shown)} sub={bolusSplitDetail(shown)} />
        </StatGrid>
        <ListHeading inset className="pt-3">
          Zucker in mmol/l und Trend
          {live && <GlucoseValue {...live} />}
        </ListHeading>
      </div>
      {confirmable ? (
        <ul className="divide-y divide-border/70">
          {glucoseRows.map((row) => (
            <li key={row.condition}>
              <MarkStartRow
                meal={meal}
                advice={confirmable}
                row={row}
                glucose={row.glucose!}
                onDone={() => state.setOpen(false)}
              />
            </li>
          ))}
        </ul>
      ) : (
        <KeyValueList>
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

const ARROWS_LABEL = { falling: 'fallend', steady: 'gleich oder steigend' } as const;

/** The condition with its Dexcom arrows. */
function Condition({ row }: { row: BolusGlucoseRow }) {
  return (
    <>
      {row.condition}
      {row.arrows && (
        <span role="img" aria-label={ARROWS_LABEL[row.arrows]} className="ml-1.5 text-foreground">
          {row.arrows === 'falling' ? '↓ ↘' : '→ ↗ ↑'}
        </span>
      )}
    </>
  );
}

/** Condition with Dexcom arrows on the left, the action on the right (a row that marks the start). */
function RowText({ row }: { row: BolusGlucoseRow }) {
  return (
    <>
      <span className="text-sm text-muted-foreground">
        <Condition row={row} />
      </span>
      <span className="ml-auto text-right text-sm font-medium">{row.action}</span>
    </>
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
    <RowButton
      aria-label={`Essbeginn bei ${row.condition}${arrows}: ${row.action}`}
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
      <RowText row={row} />
      <RowIcon tone="bolus" filled icon={check} />
    </RowButton>
  );
}
