import { TextLink } from '@/components/tappable';
import { ChoiceList } from '@/components/ChoiceList';
import {
  ACTIVITY_LABELS_DE,
  ageOn,
  calorieGoal,
  EXPENDITURE_WINDOW_DAYS,
  GOAL_KINDS,
  GOAL_LABELS_DE,
  GOALS,
  goalKindOf,
  macrosForPlan,
  kcalFromMacros,
  planFromPreset,
  weeklyRateForGoal,
  weightOn,
  type ActivityLevel,
  type GoalKind,
  type MacroPlan,
  type Settings,
  type Sex,
} from '@ft/shared';
import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { notify } from '@/lib/notify';
import { notifyChanged } from '@/lib/notifyChanged';
import { notifyWeightReplaced } from '@/lib/notifyWeight';
import { useDb } from '@/app/session';
import { Footnote } from '@/components/Footnote';
import { KeyValueList, KeyValueRow } from '@/components/KeyValueList';
import { Stat, StatGrid } from '@/components/StatGrid';
import { MacroPlanPicker } from '@/components/MacroPlanPicker';
import { NumberField } from '@/components/NumberField';
import { Page, Section, SectionBody } from '@/components/Page';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DateField } from '@/components/DateField';
import { Field } from '@/components/Field';
import { Stepper } from '@/components/Stepper';
import { RangeSwitch } from '@/components/RangeSwitch';
import { initialPlan, SEX_OPTIONS } from './goalPlan';
import { saveOnboarding } from './saveOnboarding';
import { useSettings, useWeights } from '@/hooks/data';
import { useExpenditure } from '@/hooks/useExpenditure';
import { useSubmitting } from '@/hooks/useSubmitting';
import { today as todayOf } from '@/lib/day';
import { fmt0, fmt1, fmt2, NO_VALUE } from '@/lib/format';
import { LIMITS, rangeError } from '@/lib/limits';
import { dayTargetErrors, firstDayTargetError } from './dayTargetErrors';

const STEPS = ['Profil', 'Aktivität', 'Ziel', 'Ergebnis'] as const;

/** Onboarding/TDEE (feature #5): profile → activity → goal → computed targets (editable). */
export function OnboardingPage() {
  const settings = useSettings();
  const weights = useWeights();
  const expenditure = useExpenditure(todayOf());
  if (!settings || !weights || !expenditure) return null;
  return (
    <OnboardingForm
      settings={settings}
      weight={weightOn(weights, todayOf()) ?? null}
      expenditureKcal={expenditure.estimate?.kcal ?? null}
    />
  );
}

/** "−0,4" / "+0,08" / "±0" (U+2212 for the minus). */
function signed(n: number, fmt: (n: number) => string): string {
  return n === 0 ? '±0' : `${n < 0 ? '\u2212' : '+'}${fmt(Math.abs(n))}`;
}

function OnboardingForm({
  settings,
  weight: initialWeight,
  expenditureKcal,
}: {
  settings: Settings;
  weight: number | null;
  /** Expenditure from the person's own data (`useExpenditure`), null without an estimate. */
  expenditureKcal: number | null;
}) {
  const db = useDb();
  const navigate = useNavigate();
  const { run, busy } = useSubmitting();
  const today = todayOf();
  // Prefilled from an existing profile when the calculator is run again.
  const known = settings.updatedAt > 0;
  const [step, setStep] = useState(0);
  const [sex, setSex] = useState<Sex | null>(settings.sex);
  const [birthDate, setBirthDate] = useState(settings.birthDate ?? '');
  const [height, setHeight] = useState<number | null>(settings.heightCm);
  const [weight, setWeight] = useState<number | null>(initialWeight);
  const [activity, setActivity] = useState<ActivityLevel>(known ? settings.activityLevel : 'light');
  const [targetWeight, setTargetWeight] = useState<number | null>(settings.targetWeightKg);
  const [goalKind, setGoalKind] = useState<GoalKind>(known ? goalKindOf(settings) : 'lose');
  const [kcal, setKcal] = useState<number | null>(null);
  const [protein, setProtein] = useState<number | null>(null);
  const [fat, setFat] = useState<number | null>(null);
  const [carbs, setCarbs] = useState<number | null>(null);
  const [plan, setPlanState] = useState<MacroPlan>(() => initialPlan(settings, goalKind, known));
  // False while a field of the own macro split holds a value it refuses (the plan keeps the last valid one).
  const [planValid, setPlanValid] = useState(true);

  const age = birthDate ? ageOn(birthDate, today) : null;
  const heightError = rangeError(height, LIMITS.heightCm, 'cm');
  const weightError = rangeError(weight, LIMITS.weightKg, 'kg');
  const profileValid =
    sex !== null &&
    age !== null &&
    age >= 14 &&
    age <= 110 &&
    height !== null &&
    heightError === null &&
    weight !== null &&
    weightError === null;
  const profile = profileValid ? { sex: sex!, ageYears: age!, heightCm: height!, weightKg: weight! } : null;
  const rateOf = (kind: GoalKind) => (weight !== null ? weeklyRateForGoal(kind, weight) : 0);
  const goalFor = (kind: GoalKind) =>
    profile ? calorieGoal(profile, activity, rateOf(kind), { expenditureKcal }) : null;
  const rate = rateOf(goalKind);
  const goal = goalFor(goalKind);
  const formulaTdee = profile && expenditureKcal !== null ? calorieGoal(profile, activity, 0).tdee : null;

  function chooseGoal(kind: GoalKind) {
    setGoalKind(kind);
    setPlanState(planFromPreset(GOALS[kind].preset));
    setPlanValid(true);
  }

  function applyMacros(kcalTarget: number, p: MacroPlan) {
    if (weight === null) return;
    const m = macrosForPlan(kcalTarget, weight, p);
    setKcal(m.kcal);
    setProtein(m.proteinG);
    setFat(m.fatG);
    setCarbs(m.carbsG);
  }

  function computeTargets() {
    if (goal) applyMacros(goal.kcal, plan);
  }

  function setPlan(p: MacroPlan) {
    setPlanState(p);
    if (kcal !== null) applyMacros(kcal, p);
  }

  const targetErrors = dayTargetErrors({ kcal, proteinG: protein, fatG: fat, carbsG: carbs });
  const target =
    kcal !== null && protein !== null && fat !== null && carbs !== null
      ? { kcal, proteinG: protein, fatG: fat, carbsG: carbs }
      : null;
  const targetValid = target !== null && firstDayTargetError(target) === null;

  async function finish() {
    if (!profileValid || target === null) return;
    const { weight: written, change } = await saveOnboarding(db, {
      profile: {
        sex,
        birthDate,
        heightCm: height,
        activityLevel: activity,
        targetWeightKg: targetWeight,
        goalKind,
        macroPlan: plan,
      },
      weightKg: weight!,
      target,
      today,
    });
    if (change)
      notifyChanged(db, 'Ziele', change, {
        // The way back takes a weight of today back, too: it is named.
        message: written ? 'Ziele und Gewicht geändert' : 'Ziele geändert',
      });
    else {
      notify.success('Ziele gespeichert');
      if (written) notifyWeightReplaced(db, written);
    }
    // Never back into the finished form.
    await navigate({ to: '/', replace: true });
  }

  const next = () => {
    if (step === 2) computeTargets();
    setStep(step + 1);
  };
  const targetWeightError = rangeError(targetWeight, LIMITS.targetWeightKg, 'kg');
  const canNext = step === 0 ? profileValid : step === 2 ? targetWeightError === null : true;
  // Weeks to the target only when the goal points towards it (losing with a target above = never).
  const toGo = targetWeight !== null && weight !== null ? targetWeight - weight : null;
  const weeks = toGo !== null && rate !== 0 && Math.sign(toGo) === Math.sign(rate) ? toGo / rate : null;
  // Each mistake stands under its field.
  const ageError = age !== null && (age < 14 || age > 110) ? 'Der Rechner gilt für 14 bis 110 Jahre' : null;

  return (
    <Page
      title="Ziele einrichten"
      back
      footer={
        <div className="flex gap-3">
          {step > 0 && (
            <Button
              variant="outline"
              size="lg"
              disabled={busy}
              onClick={() => {
                // The picker mounts anew with the plan's (valid) values when this step shows again.
                setPlanValid(true);
                setStep(step - 1);
              }}
            >
              Zurück
            </Button>
          )}
          {step < 3 ? (
            <Button size="lg" className="flex-1" disabled={!canNext} onClick={next}>
              Weiter
            </Button>
          ) : (
            <Button
              size="lg"
              className="flex-1"
              disabled={!planValid || !targetValid}
              busy={busy}
              onClick={() => void run(finish)}
            >
              Ziele speichern
            </Button>
          )}
        </div>
      }
    >
      <Stepper steps={STEPS} current={step} className="mb-4" />

      {step === 0 && (
        <Section>
          <SectionBody>
            <Field label="Geschlecht (für die Grundumsatz-Formel)">
              {(labelId) => (
                <RangeSwitch aria-labelledby={labelId} options={SEX_OPTIONS} value={sex} onChange={setSex} />
              )}
            </Field>
            <DateField
              label="Geburtsdatum"
              autoComplete="bday"
              clearable
              value={birthDate}
              error={ageError}
              onChange={(v) => setBirthDate(v ?? '')}
              hint={age !== null ? `${age} Jahre` : undefined}
            />
            <div className="grid grid-cols-2 items-start gap-3">
              <NumberField
                label="Größe"
                unit="cm"
                value={height}
                onValueChange={setHeight}
                error={heightError}
                deferError
                integer
              />
              <NumberField
                label="Aktuelles Gewicht"
                unit="kg"
                value={weight}
                onValueChange={setWeight}
                error={weightError}
                deferError
              />
            </div>
          </SectionBody>
        </Section>
      )}

      {step === 1 && (
        <Section title="Wie aktiv ist dein Alltag, ohne Sport?">
          <ChoiceList
            label="Aktivität"
            value={activity}
            onChange={setActivity}
            options={(Object.keys(ACTIVITY_LABELS_DE) as ActivityLevel[]).map((a) => ({
              value: a,
              title: ACTIVITY_LABELS_DE[a].title,
              hint: ACTIVITY_LABELS_DE[a].hint,
            }))}
          />
        </Section>
      )}

      {step === 2 && (
        <>
          <Section>
            <ChoiceList
              label="Ziel"
              value={goalKind}
              onChange={chooseGoal}
              options={GOAL_KINDS.map((k) => {
                const g = goalFor(k);
                return {
                  value: k,
                  title: GOAL_LABELS_DE[k].title,
                  hint: GOAL_LABELS_DE[k].hint,
                  trailing:
                    k === 'maintain' ? (
                      '±0'
                    ) : (
                      <>
                        <span className="block">{signed(rateOf(k), fmt2)} kg pro Woche</span>
                        {g && <span className="block">{signed(g.kcal - g.tdee, fmt0)} kcal</span>}
                      </>
                    ),
                };
              })}
            />
          </Section>
          <Section>
            <SectionBody className="gap-2">
              <NumberField
                label="Zielgewicht (optional)"
                unit="kg"
                value={targetWeight}
                onValueChange={setTargetWeight}
                error={targetWeightError}
                deferError
              />
              {toGo !== null && Math.abs(toGo) >= 0.1 && (
                <KeyValueList dense>
                  <KeyValueRow
                    label="Dauer"
                    value={
                      weeks !== null && weeks < 300
                        ? `frühestens in ${fmt0(Math.max(1, Math.ceil(weeks)))} Wochen`
                        : NO_VALUE
                    }
                  />
                </KeyValueList>
              )}
            </SectionBody>
          </Section>
        </>
      )}

      {step === 3 && goal && (
        <>
          <Section>
            <SectionBody>
              <StatGrid columns={3}>
                <Stat label="Grundumsatz" value={fmt0(goal.bmr)} />
                <Stat
                  label="Gesamtumsatz"
                  value={fmt0(goal.tdee)}
                  sub={goal.source === 'data' && <Badge variant="secondary">aus deinen Daten</Badge>}
                />
                <Stat
                  label="Ziel"
                  value={fmt0(goal.kcal)}
                  tone="primary"
                  sub={
                    goal.clamped && (
                      <Badge variant="warn">
                        {goal.clamped === 'deficit' ? 'Defizit begrenzt' : 'Untergrenze'}
                      </Badge>
                    )
                  }
                />
              </StatGrid>
            </SectionBody>
            <Footnote className="px-4 pb-4">
              {formulaTdee !== null
                ? `Aus Essen und Gewichtstrend der letzten ${EXPENDITURE_WINDOW_DAYS} Tage · Formel ${fmt0(formulaTdee)} kcal`
                : 'Mifflin-St Jeor × Aktivitätsfaktor, plus/minus 7700 kcal je kg Wochenziel'}
            </Footnote>
          </Section>
          <Section title="Makro-Verteilung">
            <MacroPlanPicker
              plan={plan}
              onChange={setPlan}
              onValidChange={setPlanValid}
              kcal={kcal ?? goal.kcal}
              weightKg={weight}
            />
          </Section>
          <Section title="Tagesziele (anpassbar)">
            <SectionBody>
              <NumberField
                label="Kalorien"
                unit="kcal"
                value={kcal}
                onValueChange={setKcal}
                error={targetErrors.kcal}
                deferError
                integer
              />
              <div className="grid grid-cols-3 gap-3">
                <NumberField
                  label="Protein"
                  unit="g"
                  value={protein}
                  onValueChange={setProtein}
                  error={targetErrors.proteinG}
                  deferError
                  integer
                />
                <NumberField
                  label="Kohlenh."
                  unit="g"
                  value={carbs}
                  onValueChange={setCarbs}
                  error={targetErrors.carbsG}
                  deferError
                  integer
                />
                <NumberField
                  label="Fett"
                  unit="g"
                  value={fat}
                  onValueChange={setFat}
                  error={targetErrors.fatG}
                  deferError
                  integer
                />
              </div>
              {kcal !== null &&
                protein !== null &&
                fat !== null &&
                carbs !== null &&
                Math.abs(kcalFromMacros({ proteinG: protein, fatG: fat, carbsG: carbs }) - kcal) > 50 && (
                  <p className="text-xs text-warn-text">
                    Makros ergeben {fmt0(kcalFromMacros({ proteinG: protein, fatG: fat, carbsG: carbs }))}{' '}
                    kcal{' '}
                    <TextLink
                      inline
                      onClick={() =>
                        setKcal(Math.round(kcalFromMacros({ proteinG: protein, fatG: fat, carbsG: carbs })))
                      }
                    >
                      Kalorien anpassen
                    </TextLink>
                  </p>
                )}
              <Footnote>
                Das sind {fmt1(protein && weight ? protein / weight : 0)} g Eiweiß pro kg Körpergewicht
              </Footnote>
            </SectionBody>
          </Section>
        </>
      )}
    </Page>
  );
}
