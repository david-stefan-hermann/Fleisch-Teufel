import {
  addDays,
  averageGoalDay,
  bmi,
  currentWeeklyRate,
  goalForDate,
  SETTINGS_ID,
  targetFromExpenditure,
  type Expenditure,
  type Goal,
  type ISODate,
  type Settings,
} from '@ft/shared';
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { useDb } from '@/app/session';
import { Callout } from '@/components/Callout';
import { EmptyPlace } from '@/components/EmptyPlace';
import { Footnote } from '@/components/Footnote';
import { Button } from '@/components/ui/button';
import { changing } from '@/db/change';
import { useSubmitting } from '@/hooks/useSubmitting';
import { fmt0, fmt2 } from '@/lib/format';
import { notifyChanged } from '@/lib/notifyChanged';
import { applyTargetKcal } from './applyTargetKcal';
import { suggestionWait } from './suggestionWait';

/** A suggestion smaller than this is noise, not a reason to change the goal. */
const SUGGEST_FROM_KCAL = 100;
const DISMISS_KEY = 'expenditure.dismissedUntil';
const DISMISS_DAYS = 7;

/** Until when a suggestion was put off on this device; null: not, undefined while loading. */
export function useSuggestionPause(): string | null | undefined {
  const db = useDb();
  return useLiveQuery(
    async () => ((await db.kv.get(DISMISS_KEY))?.value as string | undefined) ?? null,
    [db],
  );
}

/**
 * Below the measured expenditure: the kcal target it suggests, which the person applies or puts off for a week (none in
 * the first four weeks or while a creatine phase holds it back), or that the goal fits. The goal never changes by itself.
 */
export function TargetSuggestion({
  state,
  today,
  settings,
  goals,
  weightKg,
  dismissedUntil,
  settle,
}: {
  state: Expenditure;
  today: ISODate;
  settings: Settings;
  goals: readonly Goal[];
  weightKg: number | null;
  /** `useSuggestionPause` */
  dismissedUntil: string | null;
  /** Before the target is set; false leaves it (unsaved goals beside it on a computer). */
  settle?: () => Promise<boolean>;
}) {
  const db = useDb();
  const { busy, run } = useSubmitting();
  // The suggestion was answered just now: its place stays until the page is left, nothing below moves.
  const [answered, setAnswered] = useState(false);
  const wait = suggestionWait(state, today);
  const goal = goalForDate(goals, today);
  const currentAvg = goal ? averageGoalDay(goal).kcal : null;
  const rate = currentWeeklyRate(settings, weightKg);
  const suggested = state.estimate
    ? targetFromExpenditure(state.estimate.kcal, rate, {
        sex: settings.sex,
        bmi: weightKg !== null && settings.heightCm !== null ? bmi(weightKg, settings.heightCm) : null,
      })
    : null;
  const diff = suggested !== null && currentAvg !== null ? suggested - currentAvg : 0;
  const dismissed = dismissedUntil !== null && dismissedUntil > today;
  const showSuggestion =
    suggested !== null && Math.abs(diff) >= SUGGEST_FROM_KCAL && !dismissed && state.maySuggest;

  async function apply() {
    if (suggested === null || weightKg === null) return;
    if (settle && !(await settle())) return;
    let from = currentAvg;
    const change = await changing(db, [db.goals, db.settings], async () => {
      // Read here: the question may have saved others just now.
      const stored = await db.goals.filter((g) => !g.deleted).toArray();
      const { macroPlan } = (await db.settings.get(SETTINGS_ID)) ?? settings;
      const now = goalForDate(stored, today);
      if (now) from = averageGoalDay(now).kcal;
      await applyTargetKcal(db, { kcal: suggested, weightKg, settings: { macroPlan }, goals: stored, today });
    });
    setAnswered(true);
    // Nothing is suggested without a goal (`diff` is 0 then).
    notifyChanged(db, 'Ziel', change, {
      message: `Ziel ab heute von ${fmt0(from!)} auf ${fmt0(suggested)}\u00a0kcal geändert`,
      description: 'Makros nach deinem Plan',
    });
  }

  async function later() {
    await db.kv.put({ key: DISMISS_KEY, value: addDays(today, DISMISS_DAYS) });
    setAnswered(true);
  }

  const goalFits = suggested !== null && currentAvg !== null && Math.abs(diff) < SUGGEST_FROM_KCAL;
  const goalNote = currentAvg === null ? null : `Dein Ziel (${fmt0(currentAvg)} kcal)`;

  if (state.hold) return <Footnote>{wait}</Footnote>;
  if (suggested !== null && (showSuggestion || answered))
    return (
      <EmptyPlace note={showSuggestion ? null : goalFits ? `${goalNote} passt dazu` : `${goalNote} bleibt`}>
        <Callout
          icon={null}
          actions={
            <>
              <Button size="sm" disabled={weightKg === null} busy={busy} onClick={() => void run(apply)}>
                Ziel auf {fmt0(suggested)} kcal setzen
              </Button>
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => void later()}>
                Später
              </Button>
            </>
          }
        >
          Mit deinem Tempo ({rate > 0 ? '+' : ''}
          {fmt2(rate)} kg pro Woche) passen <strong className="tabular">{fmt0(suggested)} kcal</strong> am
          Tag. Dein Ziel liegt bei {fmt0(currentAvg!)} kcal.
        </Callout>
      </EmptyPlace>
    );
  if (goalFits) return <Footnote>{goalNote} passt dazu</Footnote>;
  if (suggested !== null && currentAvg !== null && wait) return <Footnote>{wait}</Footnote>;
  return null;
}
