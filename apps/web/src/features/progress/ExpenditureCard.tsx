import { Badge } from '@/components/ui/badge';
import { Callout } from '@/components/Callout';
import { EmptyPlace } from '@/components/EmptyPlace';
import { Footnote } from '@/components/Footnote';
import {
  addDays,
  bmi,
  bodyProfile,
  currentWeeklyRate,
  EXPENDITURE_FROM_DAYS,
  EXPENDITURE_MIN_DAYS,
  EXPENDITURE_MIN_WEIGH_INS,
  goalForDate,
  targetFromExpenditure,
  tdee,
  type Expenditure,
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
import { holdFooter, holdNote, waterSentence } from '@/features/more/creatine';
import { useExpenditure } from '@/hooks/useExpenditure';
import { useSubmitting } from '@/hooks/useSubmitting';
import { fmt0, fmt2, fmtDate, fmtDayMonthShort, NO_VALUE } from '@/lib/format';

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

/** The grey lines under "Gemessen" while there is no value: what is there of what it takes. */
function missingSub(e: Expenditure): (string | false)[] {
  if (e.reason === 'stale')
    return [
      'Keine neuen Daten',
      `Letzter vollständiger Tag ${fmtDate(e.lastComplete!)}`,
      `Letzte Wiegung ${fmtDate(e.lastWeighIn!)}`,
    ];
  return [
    e.reason === 'implausible' ? 'Daten nicht schlüssig' : 'Noch zu wenig Daten',
    e.elapsedDays < EXPENDITURE_FROM_DAYS &&
      `Tag ${fmt0(Math.max(1, e.elapsedDays))} von ${EXPENDITURE_FROM_DAYS}`,
    e.completeDays < EXPENDITURE_MIN_DAYS
      ? `${fmt0(e.completeDays)} von ${EXPENDITURE_MIN_DAYS} vollständigen Tagen`
      : `${fmt0(e.completeDays)} vollständige Tage`,
    e.weighIns < EXPENDITURE_MIN_WEIGH_INS
      ? `${fmt0(e.weighIns)} von ${EXPENDITURE_MIN_WEIGH_INS} Wiegungen`
      : `${fmt0(e.weighIns)} Wiegungen`,
  ];
}

/**
 * "Bedarf am Tag" on the progress page: the expenditure the weight model has learned from what was eaten and
 * the weigh-ins (`measuredExpenditure`), beside the formula of the profile (`tdee`). The one the app
 * calculates with stands first, big and marked "gilt": the measured one as soon as there is one, else the
 * formula. Under it an optional suggestion for the kcal target that the person applies or puts off for a week
 * (none in the first four weeks or while a creatine phase holds it back); the goal never changes by itself.
 * What went into the measured value is behind "Berechnung".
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
  // The value may come a moment after the page (a year of days is read): its place is there from the start, as high
  // as the card usually is, so the chart below stays where it is.
  if (!state || dismissedUntil === undefined)
    return (
      <Section title="Bedarf am Tag">
        <SectionBody className="min-h-46">{null}</SectionBody>
      </Section>
    );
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
  const showSuggestion =
    suggested !== null && Math.abs(diff) >= SUGGEST_FROM_KCAL && !dismissed && state.maySuggest;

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
                sub={['aus deinen Daten', settings.addExerciseCalories ? 'ohne Training' : 'mit Training']}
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
                sub={missingSub(state)}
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
        ) : suggested !== null && currentAvg !== null && !state.maySuggest ? (
          <Footnote>Vorschlag für dein Ziel ab {fmtDayMonthShort(state.suggestFrom!)}</Footnote>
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
                <KeyValueRow label="Vollständige Tage" value={fmt0(state.completeDays)} />
                <KeyValueRow label="Wiegungen" value={fmt0(state.weighIns)} />
                <KeyValueRow label="Seit" value={fmtDate(state.from!)} />
                <KeyValueRow label="Startwert" value={`${fmt0(est.startKcal)} kcal`} />
              </KeyValueList>
              {state.phases.length > 0 && <Footnote>{waterSentence(state.phases, today)}</Footnote>}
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
