import { ageOn, type Settings } from '@ft/shared';
import { useState } from 'react';
import { notifyChanged } from '@/lib/notifyChanged';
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
import { useSettings, useToday } from '@/hooks/data';
import { useSettingsForm } from '@/hooks/useSettingsForm';
import { useSubmitting } from '@/hooks/useSubmitting';
import { LIMITS, rangeError } from '@/lib/limits';
import { WeightInputFields } from './WeightInputFields';

export function ProfilePage() {
  const settings = useSettings();
  if (!settings) return null;
  return <ProfileForm settings={settings} />;
}

/** The fields this page owns; only these are saved (meal names or the plan changed elsewhere stay). */
const profileFields = (s: Settings) => ({
  sex: s.sex,
  birthDate: s.birthDate,
  heightCm: s.heightCm,
  weightStepKg: s.weightStepKg,
  weightRangeKg: s.weightRangeKg,
});

type ProfileFields = ReturnType<typeof profileFields>;

function ProfileForm({ settings }: { settings: Settings }) {
  const db = useDb();
  // Only what the person chose or typed; every other field follows the stored settings and is never written.
  const [edits, setEdits] = useState<Partial<ProfileFields>>({});
  const stored = profileFields(settings);
  const s = { ...stored, ...edits };
  const set = (patch: Partial<ProfileFields>) => setEdits((e) => ({ ...e, ...patch }));
  const patch: Partial<ProfileFields> = Object.fromEntries(
    Object.entries(edits).filter(([key, value]) => value !== stored[key as keyof ProfileFields]),
  );
  const today = useToday();
  const { run, busy } = useSubmitting();
  const age = s.birthDate ? ageOn(s.birthDate, today) : null;
  const dirty = Object.keys(patch).length > 0;
  const { blocker, close } = useSettingsForm(dirty, '/more');
  const heightError = rangeError(s.heightCm, LIMITS.heightCm, 'cm');
  const valid = heightError === null;

  async function save() {
    const change = await changing(db, [db.settings], () => saveSettings(db, patch));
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
      <Section title="Gewichtseingabe">
        <SectionBody>
          <WeightInputFields value={s} onChange={set} />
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
