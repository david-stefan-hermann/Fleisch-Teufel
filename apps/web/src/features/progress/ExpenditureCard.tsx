import { Callout } from '@/components/Callout';
import { Footnote } from '@/components/Footnote';
import {
  addDays,
  bmi,
  bodyProfile,
  currentWeeklyRate,
  EXPENDITURE_MIN_DAYS,
  EXPENDITURE_MIN_WEIGH_INS,
  goalForDate,
  targetFromExpenditure,
  tdee,
  type Goal,
  type ISODate,
  type Settings,
} from '@ft/shared';
import { Link } from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { notifyChanged } from '@/lib/notifyChanged';
import { useDb } from '@/app/session';
import { changing } from '@/db/change';
import { EmptyState, Section, SectionBody } from '@/components/Page';
import { Stat, StatGrid } from '@/components/StatGrid';
import { FooterRow } from '@/components/tappable';
import { Button } from '@/components/ui/button';
import { applyTargetKcal } from '@/features/goals/applyTargetKcal';
import { excludedSentence, holdFooter, holdNote, holdStand } from '@/features/more/creatine';
import { useExpenditure } from '@/hooks/useExpenditure';
import { useSubmitting } from '@/hooks/useSubmitting';
import { fmt0, fmt2, fmtDate } from '@/lib/format';

/** A suggestion smaller than this is noise, not a reason to change the goal. */
const SUGGEST_FROM_KCAL = 100;
const DISMISS_KEY = 'expenditure.dismissedUntil';
const DISMISS_DAYS = 7;

/**
 * "Bedarf aus deinen Daten" on the progress page: the expenditure estimated from what was eaten
 * and how the weight trend moved (`estimateExpenditure`), next to the formula value, and an
 * optional suggestion for the kcal target that the person applies or puts off for a week. The
 * goal never changes by itself. While a creatine phase holds the estimate the card shows the state
 * before the phase, no suggestion, and a row to the creatine page.
 */
export function ExpenditureCard({
  today,
  settings,
  goals,
  weightKg,
}: {
  today: ISODate;
  settings: Settings;
  goals: Goal[];
  weightKg: number | null;
}) {
  const db = useDb();
  const state = useExpenditure(today);
  const dismissedUntil = useLiveQuery(
    async () => ((await db.kv.get(DISMISS_KEY))?.value as string | undefined) ?? null,
    [db],
  );
  const { busy, run } = useSubmitting();
  if (!state || dismissedUntil === undefined) return null;
  const est = state.estimate;
  const hold = state.hold;
  const profile = bodyProfile(settings, weightKg, today);
  const formula = profile ? Math.round(tdee(profile, settings.activityLevel)) : null;
  const goal = goalForDate(goals, today);
  const currentAvg = goal ? Math.round(goal.days.reduce((s, d) => s + d.kcal, 0) / goal.days.length) : null;
  const rate = currentWeeklyRate(settings, weightKg);
  const suggested = est
    ? targetFromExpenditure(est.kcal, rate, {
        sex: settings.sex,
        bmi: weightKg !== null && settings.heightCm !== null ? bmi(weightKg, settings.heightCm) : null,
      })
    : null;
  const diff = suggested !== null && currentAvg !== null ? suggested - currentAvg : 0;
  const dismissed = dismissedUntil !== null && dismissedUntil > today;
  const showSuggestion = suggested !== null && Math.abs(diff) >= SUGGEST_FROM_KCAL && !dismissed && !hold;
  const holdLine = hold && <Footnote>{holdNote(hold, today)}</Footnote>;

  async function apply() {
    if (suggested === null || weightKg === null) return;
    const change = await changing(db, [db.goals], () =>
      applyTargetKcal(db, { kcal: suggested, weightKg, settings, goals, today }),
    );
    // The card suggests nothing without a goal (`diff` is 0 then).
    notifyChanged(db, 'Ziel', change, {
      message: `Ziel ab heute von ${fmt0(currentAvg!)} auf ${fmt0(suggested)}\u00a0kcal geändert`,
      description: 'Makros nach deinem Plan',
    });
  }

  async function later() {
    await db.kv.put({ key: DISMISS_KEY, value: addDays(today, DISMISS_DAYS) });
  }

  return (
    <Section title="Bedarf aus deinen Daten">
      {est ? (
        <SectionBody className="gap-2">
          {/* The figure with its tolerance is the wider one: the columns follow their contents. */}
          <StatGrid columns={2} className="grid-cols-[auto_auto] justify-between">
            <Stat
              size="lg"
              align="start"
              label={`Am Tag, ${settings.addExerciseCalories ? 'ohne' : 'mit'} Training`}
              value={
                <>
                  {fmt0(est.kcal)}
                  {est.uncertaintyKcal > 0 && (
                    <span className="text-stat font-semibold text-muted-foreground">
                      {` ±\u00a0${fmt0(est.uncertaintyKcal)}`}
                    </span>
                  )}
                </>
              }
              unit="kcal"
            />
            {formula !== null && <Stat align="start" label="Formel" value={fmt0(formula)} unit="kcal" />}
          </StatGrid>
          <Footnote>
            {hold && `${holdStand(state.asOf)}: `}
            Aus Ø {fmt0(est.intakeAvg)} kcal gegessen
            {est.exerciseAvg > 0 ? ` und Ø ${fmt0(est.exerciseAvg)} kcal Training` : ''}, Gewichtstrend{' '}
            {est.weeklyTrendKg > 0 ? '+' : ''}
            {fmt2(est.weeklyTrendKg)} kg pro Woche, {fmt0(est.days)} vollständige Tage und{' '}
            {fmt0(est.weighIns)} Wiegungen seit {fmtDate(est.from)}
            {state.excluded.length > 0 && `. ${excludedSentence(state.excluded)}`}
          </Footnote>
          {hold ? (
            holdLine
          ) : showSuggestion ? (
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
          ) : suggested !== null && currentAvg !== null && Math.abs(diff) < SUGGEST_FROM_KCAL ? (
            <Footnote>Dein Ziel ({fmt0(currentAvg)} kcal) passt dazu</Footnote>
          ) : null}
        </SectionBody>
      ) : (
        <>
          <EmptyState
            compact
            className="pt-0"
            title={state.reason === 'implausible' ? 'Daten nicht schlüssig' : 'Noch zu wenig Daten'}
          >
            <p className="tabular text-xs">
              {state.reason === 'implausible'
                ? `Bisher: ${fmt0(state.completeDays)} vollständige Tage, ${fmt0(state.weighIns)} Wiegungen`
                : `Bisher: ${fmt0(state.completeDays)} von ${EXPENDITURE_MIN_DAYS} vollständigen Tagen, ${fmt0(state.weighIns)} von ${EXPENDITURE_MIN_WEIGH_INS} Wiegungen`}
            </p>
          </EmptyState>
          {holdLine && <SectionBody>{holdLine}</SectionBody>}
        </>
      )}
      {hold && (
        <FooterRow icon="right" asChild>
          <Link to="/settings/creatine">
            <span>{holdFooter(hold, today)}</span>
          </Link>
        </FooterRow>
      )}
    </Section>
  );
}
