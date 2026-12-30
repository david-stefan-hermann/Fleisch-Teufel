import { Badge } from '@/components/ui/badge';
import { Callout } from '@/components/Callout';
import { EmptyPlace } from '@/components/EmptyPlace';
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
import { useState } from 'react';
import { notifyChanged } from '@/lib/notifyChanged';
import { useDb } from '@/app/session';
import { changing } from '@/db/change';
import { KeyValueList, KeyValueRow } from '@/components/KeyValueList';
import { Section, SectionBody } from '@/components/Page';
import { Stat, StatGrid } from '@/components/StatGrid';
import { DisclosureRow, FooterRow } from '@/components/tappable';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent } from '@/components/ui/collapsible';
import { applyTargetKcal } from '@/features/goals/applyTargetKcal';
import { excludedSentence, holdFooter, holdNote, holdStand } from '@/features/more/creatine';
import { useExpenditure } from '@/hooks/useExpenditure';
import { useSubmitting } from '@/hooks/useSubmitting';
import { fmt0, fmt2, fmtDate, NO_VALUE } from '@/lib/format';

/** A suggestion smaller than this is noise, not a reason to change the goal. */
const SUGGEST_FROM_KCAL = 100;
const DISMISS_KEY = 'expenditure.dismissedUntil';
const DISMISS_DAYS = 7;

/** The name of one of the two values, both on one line whether marked or not. */
function ValueName({ applies = false, children }: { applies?: boolean; children: string }) {
  return (
    <span className="flex min-h-6 items-center gap-1.5">
      {children}
      {applies && <Badge variant="secondary">gilt</Badge>}
    </span>
  );
}

/**
 * "Bedarf am Tag" on the progress page: the expenditure measured from what was eaten and how the weight
 * trend moved (`estimateExpenditure`), beside the formula of the profile (`tdee`). The one the app
 * calculates with stands first, big and marked "gilt": the measured one as soon as there is one (also held
 * by a creatine phase, then with its day), else the formula. Under it an optional suggestion for the
 * kcal target that the person applies or puts off for a week; the goal never changes by itself. What
 * the measured value rests on is behind "Berechnung".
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
  // The suggestion was answered just now: its place stays until the page is left, nothing below moves.
  const [answered, setAnswered] = useState(false);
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

  async function apply() {
    if (suggested === null || weightKg === null) return;
    const change = await changing(db, [db.goals], () =>
      applyTargetKcal(db, { kcal: suggested, weightKg, settings, goals, today }),
    );
    setAnswered(true);
    // The card suggests nothing without a goal (`diff` is 0 then).
    notifyChanged(db, 'Ziel', change, {
      message: `Ziel ab heute von ${fmt0(currentAvg!)} auf ${fmt0(suggested)}\u00a0kcal geändert`,
      description: 'Makros nach deinem Plan',
    });
  }

  async function later() {
    await db.kv.put({ key: DISMISS_KEY, value: addDays(today, DISMISS_DAYS) });
    setAnswered(true);
  }

  const goalFits = suggested !== null && currentAvg !== null && Math.abs(diff) < SUGGEST_FROM_KCAL;
  const goalNote = currentAvg === null ? null : `Dein Ziel (${fmt0(currentAvg)} kcal)`;

  const formulaSub = ['geschätzt nach Profil', 'ohne Training'];

  return (
    <Section title="Bedarf am Tag">
      <SectionBody className="gap-3">
        {/* The value that applies is the first and big one; the columns follow their contents. */}
        <StatGrid columns={2} className="grid-cols-[auto_auto] justify-between">
          {est ? (
            <>
              <Stat
                size="lg"
                align="start"
                label={<ValueName applies>Gemessen</ValueName>}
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
                sub={[
                  'aus deinen Daten',
                  settings.addExerciseCalories ? 'ohne Training' : 'mit Training',
                  hold && holdStand(state.asOf),
                ]}
              />
              {formula !== null && (
                <Stat
                  align="start"
                  label={<ValueName>Formel</ValueName>}
                  value={<span className="text-muted-foreground">{fmt0(formula)}</span>}
                  unit="kcal"
                  sub={formulaSub}
                />
              )}
            </>
          ) : (
            <>
              {formula !== null && (
                <Stat
                  size="lg"
                  align="start"
                  label={<ValueName applies>Formel</ValueName>}
                  value={fmt0(formula)}
                  unit="kcal"
                  sub={formulaSub}
                />
              )}
              <Stat
                align="start"
                label={<ValueName>Gemessen</ValueName>}
                value={<span className="text-muted-foreground">{NO_VALUE}</span>}
                sub={[
                  state.reason === 'implausible' ? 'Daten nicht schlüssig' : 'Noch zu wenig Daten',
                  state.completeDays < EXPENDITURE_MIN_DAYS
                    ? `${fmt0(state.completeDays)} von ${EXPENDITURE_MIN_DAYS} vollständigen Tagen`
                    : `${fmt0(state.completeDays)} vollständige Tage`,
                  state.weighIns < EXPENDITURE_MIN_WEIGH_INS
                    ? `${fmt0(state.weighIns)} von ${EXPENDITURE_MIN_WEIGH_INS} Wiegungen`
                    : `${fmt0(state.weighIns)} Wiegungen`,
                ]}
              />
            </>
          )}
        </StatGrid>
        {hold ? (
          <Footnote>{holdNote(hold, today)}</Footnote>
        ) : suggested !== null && (showSuggestion || answered) ? (
          <EmptyPlace
            note={showSuggestion ? null : goalFits ? `${goalNote} passt dazu` : `${goalNote} bleibt`}
          >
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
        ) : goalFits ? (
          <Footnote>{goalNote} passt dazu</Footnote>
        ) : null}
      </SectionBody>
      {est && (
        <Collapsible className="border-t border-border/70">
          <DisclosureRow className="px-4">Berechnung</DisclosureRow>
          <CollapsibleContent>
            <SectionBody className="gap-2 pt-0">
              <KeyValueList dense>
                <KeyValueRow label="Gegessen" value={`Ø ${fmt0(est.intakeAvg)} kcal`} />
                {est.exerciseAvg > 0 && (
                  <KeyValueRow label="Training" value={`Ø ${fmt0(est.exerciseAvg)} kcal`} />
                )}
                <KeyValueRow
                  label="Gewichtstrend"
                  value={`${est.weeklyTrendKg > 0 ? '+' : ''}${fmt2(est.weeklyTrendKg)} kg pro Woche`}
                />
                <KeyValueRow label="Vollständige Tage" value={fmt0(est.days)} />
                <KeyValueRow label="Wiegungen" value={fmt0(est.weighIns)} />
                <KeyValueRow label="Seit" value={fmtDate(est.from)} />
              </KeyValueList>
              {state.excluded.length > 0 && <Footnote>{excludedSentence(state.excluded)}</Footnote>}
            </SectionBody>
          </CollapsibleContent>
        </Collapsible>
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
