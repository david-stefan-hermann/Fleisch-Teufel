import { Badge } from '@/components/ui/badge';
import { bodyProfile, tdee, type Goal, type ISODate, type Settings } from '@ft/shared';
import { Section, SectionBody } from '@/components/Page';
import { Stat, StatGrid } from '@/components/StatGrid';
import { missingSub } from '@/features/goals/missingData';
import { NeedCalculation } from '@/features/goals/NeedCalculation';
import { TargetSuggestion, useSuggestionPause } from '@/features/goals/TargetSuggestion';
import { useExpenditure } from '@/hooks/useExpenditure';
import { fmt0, NO_VALUE } from '@/lib/format';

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
  const state = useExpenditure(today);
  const dismissedUntil = useSuggestionPause();
  // The value may come a moment after the page (a year of days is read): its place is there from the start, as high
  // as the card usually is, so the chart below stays where it is.
  if (!state || dismissedUntil === undefined)
    return (
      <Section title="Bedarf am Tag">
        <SectionBody className="min-h-46">{null}</SectionBody>
      </Section>
    );
  const est = state.estimate;
  const profile = bodyProfile(settings, weightKg, today);
  const formula = profile ? Math.round(tdee(profile, settings.activityLevel)) : null;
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
        <TargetSuggestion
          state={state}
          today={today}
          settings={settings}
          goals={goals}
          weightKg={weightKg}
          dismissedUntil={dismissedUntil}
        />
      </SectionBody>
      <NeedCalculation state={state} today={today} />
    </Section>
  );
}
