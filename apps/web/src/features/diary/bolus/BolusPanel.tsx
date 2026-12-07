import {
  BOLUS_KIND_LABEL,
  bolusGlucoseRows,
  bolusLead,
  bolusShort,
  bolusSplit,
  bolusSplitDetail,
  bolusTriggerText,
  type BolusAdvice,
  type BolusTrigger,
  type DayMeal,
  type DiaryMealBolus,
} from '@ft/shared';
import { Check, Syringe } from 'lucide-react';
import { toast } from 'sonner';
import { useDb } from '@/app/session';
import { Button } from '@/components/ui/button';
import { confirmBolus, restoreBolus } from '@/db/bolus';
import { useSubmitting } from '@/hooks/useSubmitting';
import { fmt0, fmtTime } from '@/lib/format';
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
 * "Letzte Woche" card, the rows by glucose and trend, and the check "Ich esse jetzt" on the app's today.
 * A confirmed and unchanged bolus shows its frozen values without the check; a changed one the new
 * advice with the frozen values above it.
 */
export function BolusPanel({ meal, state }: { meal: DayMeal; state: BolusState }) {
  const { advice, frozen, changed } = state;
  const showFrozen = frozen !== null && (!changed || advice === null);
  const shown: (BolusAdvice | DiaryMealBolus) | null = showFrozen ? frozen : advice;
  if (!shown) return null;
  const trigger = 'trigger' in shown ? shown.trigger : frozenTrigger(shown);
  return (
    <div id={bolusPanelId(meal.id)} className="border-t border-border/70 px-4 pt-3 pb-3">
      {frozen && !showFrozen && (
        <p className="tabular mb-2 text-xs text-muted-foreground">Gespeichert: {bolusShort(frozen)}</p>
      )}
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="font-medium">{BOLUS_KIND_LABEL[shown.kind]}</div>
          <div className="tabular text-xs text-muted-foreground">{bolusTriggerText(trigger)}</div>
        </div>
        {state.canConfirm && advice && !showFrozen && (
          <ConfirmCheck meal={meal} advice={advice} onDone={() => state.setOpen(false)} />
        )}
      </div>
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
          <li key={row.condition} className="flex items-baseline justify-between gap-3 py-1.5">
            <span className="text-muted-foreground">
              {row.condition}
              {row.arrows && (
                <span
                  role="img"
                  aria-label={row.arrows === 'falling' ? 'fallend' : 'gleich oder steigend'}
                  className="ml-1.5 text-foreground"
                >
                  {row.arrows === 'falling' ? '↓ ↘' : '→ ↗ ↑'}
                </span>
              )}
            </span>
            <span className="text-right font-medium">{row.action}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** "Ich esse jetzt": freezes the advice and sets the meal's time to now; undo puts both back. */
function ConfirmCheck({ meal, advice, onDone }: { meal: DayMeal; advice: BolusAdvice; onDone: () => void }) {
  const db = useDb();
  const { run, busy } = useSubmitting();
  return (
    <button
      type="button"
      aria-label="Ich esse jetzt"
      disabled={busy}
      onClick={() =>
        void run(async () => {
          const now = Date.now();
          const undo = await confirmBolus(db, meal, advice, now);
          onDone();
          toast(`Bolus eingetragen, ${fmtTime(now)}`, {
            action: { label: 'Rückgängig', onClick: () => void restoreBolus(db, meal, undo) },
          });
        })
      }
      className="relative flex size-8 shrink-0 items-center justify-center rounded-full bg-bolus text-bolus-foreground transition-opacity after:absolute after:-inset-1.5 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none disabled:opacity-50"
    >
      <Check className="size-[18px]" aria-hidden />
    </button>
  );
}
