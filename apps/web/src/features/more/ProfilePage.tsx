import { ChoiceList } from '@/components/ChoiceList';
import {
  ACTIVITY_LABELS_DE,
  ageOn,
  DEFAULT_WEIGHT_RANGE,
  DEFAULT_WEIGHT_STEP,
  GOAL_KINDS,
  goalKindOf,
  weeklyRateForGoal,
  WEIGHT_RANGES,
  WEIGHT_STEPS,
  type ActivityLevel,
  type GoalKind,
  type Settings,
} from '@ft/shared';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { notifyChanged } from '@/lib/notifyChanged';
import { FooterRow } from '@/components/tappable';
import { useDb } from '@/app/session';
import { DiscardDialog } from '@/components/DiscardDialog';
import { NumberField } from '@/components/NumberField';
import { Page, Section, SectionBody } from '@/components/Page';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/Field';
import { DateField } from '@/components/DateField';
import { RangeSwitch } from '@/components/RangeSwitch';
import { SEX_OPTIONS } from '@/features/goals/goalPlan';
import { changing } from '@/db/change';
import { saveSettings } from '@/db/settings';
import { useCurrentWeight, useSettings, useToday } from '@/hooks/data';
import { useSettingsForm } from '@/hooks/useSettingsForm';
import { useSubmitting } from '@/hooks/useSubmitting';
import { fmtFixed } from '@/lib/format';
import { LIMITS, rangeError } from '@/lib/limits';

export function ProfilePage() {
  const settings = useSettings();
  const today = useToday();
  const weight = useCurrentWeight(today);
  if (!settings) return null;
  return <ProfileForm initial={settings} weightKg={weight ?? null} />;
}

const GOAL_OPTIONS: Record<GoalKind, string> = {
  lose: 'Abnehmen',
  maintain: 'Gewicht halten',
  gain_beginner: 'Muskeln aufbauen · unter 2 Jahre',
  gain_advanced: 'Muskeln aufbauen · ab 2 Jahren',
};

/** The fields this page owns; only these are saved (meal names or the plan changed elsewhere stay). */
const profileFields = (s: Settings) => ({
  sex: s.sex,
  birthDate: s.birthDate,
  heightCm: s.heightCm,
  activityLevel: s.activityLevel,
  targetWeightKg: s.targetWeightKg,
  weeklyRateKg: s.weeklyRateKg,
  goalKind: s.goalKind,
  weightStepKg: s.weightStepKg,
  weightRangeKg: s.weightRangeKg,
});

function ProfileForm({ initial, weightKg }: { initial: Settings; weightKg: number | null }) {
  const db = useDb();
  const [s, setS] = useState<Settings>(initial);
  const set = (patch: Partial<Settings>) => setS({ ...s, ...patch });
  const today = useToday();
  const { run, busy } = useSubmitting();
  const age = s.birthDate ? ageOn(s.birthDate, today) : null;
  const dirty = JSON.stringify(profileFields(s)) !== JSON.stringify(profileFields(initial));
  const { blocker, close } = useSettingsForm(dirty, '/more');
  const heightError = rangeError(s.heightCm, LIMITS.heightCm, 'cm');
  const targetWeightError = rangeError(s.targetWeightKg, LIMITS.targetWeightKg, 'kg');
  const valid = heightError === null && targetWeightError === null;

  async function save() {
    const change = await changing(db, [db.settings], () => saveSettings(db, profileFields(s)));
    notifyChanged(db, 'Profil', change);
  }

  return (
    <Page
      title="Profil"
      back="/more"
      withTabBar={false}
      footer={
        <Button
          size="lg"
          disabled={!dirty || !valid}
          busy={busy}
          onClick={() =>
            void run(async () => {
              await save();
              close();
            })
          }
        >
          Speichern
        </Button>
      }
    >
      <Section>
        <SectionBody>
          <Field label="Geschlecht">
            {(labelId) => (
              <RangeSwitch
                aria-labelledby={labelId}
                options={SEX_OPTIONS}
                value={s.sex}
                onChange={(sex) => set({ sex })}
              />
            )}
          </Field>
          <div className="grid grid-cols-2 items-start gap-3">
            <DateField
              label="Geburtsdatum"
              autoComplete="bday"
              clearable
              value={s.birthDate ?? ''}
              onChange={(v) => set({ birthDate: v })}
              hint={age !== null ? `${age} Jahre` : undefined}
            />
            <NumberField
              label="Größe"
              unit="cm"
              value={s.heightCm}
              onValueChange={(v) => set({ heightCm: v })}
              error={heightError}
              deferError
              integer
            />
          </div>
        </SectionBody>
      </Section>
      <Section title="Aktivität im Alltag">
        <ChoiceList
          label="Aktivität im Alltag"
          value={s.activityLevel}
          onChange={(activityLevel) => set({ activityLevel })}
          options={(Object.keys(ACTIVITY_LABELS_DE) as ActivityLevel[]).map((a) => ({
            value: a,
            title: ACTIVITY_LABELS_DE[a].title,
            hint: ACTIVITY_LABELS_DE[a].hint,
          }))}
        />
      </Section>
      <Section title="Ziel">
        {/* Set up before the goals: shows the goal the stored rate means, saved only when changed. */}
        <ChoiceList
          label="Ziel"
          value={s.goalKind ?? goalKindOf(s)}
          onChange={(goalKind) =>
            set({
              goalKind,
              weeklyRateKg: weightKg !== null ? weeklyRateForGoal(goalKind, weightKg) : s.weeklyRateKg,
            })
          }
          options={GOAL_KINDS.map((k) => ({ value: k, title: GOAL_OPTIONS[k] }))}
        />
        <SectionBody divided>
          <div className="grid grid-cols-2 items-start gap-3">
            <NumberField
              label="Zielgewicht"
              unit="kg"
              value={s.targetWeightKg}
              onValueChange={(v) => set({ targetWeightKg: v })}
              error={targetWeightError}
              deferError
            />
          </div>
        </SectionBody>
        <FooterRow icon="right" asChild>
          <Link to="/onboarding">Ziele neu berechnen</Link>
        </FooterRow>
      </Section>
      <Section title="Gewichtseingabe">
        <SectionBody>
          <Field label="Raster">
            {(labelId) => (
              <RangeSwitch
                aria-labelledby={labelId}
                options={WEIGHT_STEPS.map((w) => ({ value: String(w), label: `${fmtFixed(w, 2)} kg` }))}
                value={String(s.weightStepKg ?? DEFAULT_WEIGHT_STEP)}
                onChange={(v) => set({ weightStepKg: Number(v) as Settings['weightStepKg'] })}
              />
            )}
          </Field>
          <Field label="Sichtbarer Bereich">
            {(labelId) => (
              <RangeSwitch
                aria-labelledby={labelId}
                options={WEIGHT_RANGES.map((w) => ({ value: String(w), label: `±${fmtFixed(w, 1)} kg` }))}
                value={String(s.weightRangeKg ?? DEFAULT_WEIGHT_RANGE)}
                onChange={(v) => set({ weightRangeKg: Number(v) as Settings['weightRangeKg'] })}
              />
            )}
          </Field>
        </SectionBody>
      </Section>
      <DiscardDialog
        open={blocker.status === 'blocked'}
        name="das Profil"
        onKeepEditing={() => blocker.reset?.()}
        onDiscard={() => blocker.proceed?.()}
        canSave={valid}
        onSave={async () => {
          await save();
          blocker.proceed?.();
        }}
      />
    </Page>
  );
}
