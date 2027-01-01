import { ageOn, type Settings } from '@ft/shared';
import { useState } from 'react';
import { useDb, useFeatures } from '@/app/session';
import { DateField } from '@/components/DateField';
import { PartsCard } from '@/components/desktop/PartsCard';
import { Field } from '@/components/Field';
import { ItemList } from '@/components/ItemRow';
import { Section, SectionBody } from '@/components/Page';
import { RangeSwitch } from '@/components/RangeSwitch';
import { SwitchRow } from '@/components/tappable';
import { SEX_OPTIONS } from '@/features/goals/goalPlan';
import { WeightInputFields } from '@/features/more/WeightInputFields';
import { useSettings, useToday } from '@/hooks/data';
import { useSent } from '../goals/useSent';
import { useDraft } from '../shared/useDraft';
import { useSaveSetting } from '../shared/useSaveSetting';
import { GlucoseRangeFields } from './GlucoseRangeFields';

/** Sex and birth date, each applies at once. Height, activity and goal stand on "Bedarf und Ziele". */
export function ProfileCard() {
  const s = useSettings();
  const save = useSaveSetting();
  return (
    <PartsCard title="Profil">
      {s && (
        <Section aria-label="Angaben zur Person">
          <SectionBody>
            <Field label="Geschlecht">
              {(labelId) => (
                <SexSwitch labelId={labelId} stored={s.sex} onSave={(sex) => save('Geschlecht', { sex })} />
              )}
            </Field>
            <BirthDate stored={s.birthDate} onSave={(birthDate) => save('Geburtsdatum', { birthDate })} />
          </SectionBody>
        </Section>
      )}
    </PartsCard>
  );
}

function SexSwitch({
  labelId,
  stored,
  onSave,
}: {
  labelId: string;
  stored: Settings['sex'];
  onSave: (v: Settings['sex']) => Promise<boolean>;
}) {
  const [sex, send] = useSent(stored);
  return (
    <RangeSwitch
      aria-labelledby={labelId}
      options={SEX_OPTIONS}
      value={sex}
      onChange={(v) => send(v, onSave)}
    />
  );
}

const OLDEST = 130;

/** Applies once the field is left or with Enter: on the way to a year every digit is a date of its own. */
function BirthDate({
  stored,
  onSave,
}: {
  stored: string | null;
  onSave: (v: string | null) => Promise<boolean>;
}) {
  const today = useToday();
  // An emptied date is one, a half typed one is not.
  const [unfinished, setUnfinished] = useState(false);
  const fits = (v: string | null) => (v === null ? !unfinished : ageOn(v, today) <= OLDEST);
  const { value, typed, change, commit, cancel } = useDraft(
    `ft.draft.${useDb().name}.birthDate`,
    stored,
    fits,
    onSave,
  );
  const [left, setLeft] = useState(false);
  const leave = () => {
    setLeft(true);
    commit();
  };
  const age = value && fits(value) ? ageOn(value, today) : null;
  return (
    <DateField
      label="Geburtsdatum"
      autoComplete="bday"
      clearable
      value={value ?? ''}
      onChange={(v, half) => {
        setLeft(false);
        setUnfinished(half);
        change(v);
      }}
      onBlur={leave}
      onKeyDown={(e) => {
        if (e.key === 'Enter') leave();
        if (e.key !== 'Escape' || !typed) return;
        e.preventDefault();
        setUnfinished(false);
        cancel();
      }}
      error={left && !fits(value) ? 'Bitte das ganze Datum eingeben' : null}
      hint={age === null ? undefined : `${age} Jahre`}
    />
  );
}

/**
 * What counts toward the day's goal (on the phone two switches of "Mehr"), how a weight is entered, and the range of the
 * glucose page for an account that has it.
 */
export function CreditCard() {
  const s = useSettings();
  const save = useSaveSetting();
  const { bolus } = useFeatures();
  const credit = (patch: Partial<Settings>) => save('Anrechnung', patch);
  return (
    <PartsCard title="Anrechnung">
      {s && (
        <>
          <Section>
            <ItemList label="Anrechnung">
              <li>
                <CreditSwitch
                  label="Training aufs Ziel anrechnen"
                  stored={s.addExerciseCalories}
                  onSave={(addExerciseCalories) => credit({ addExerciseCalories })}
                />
              </li>
              <li>
                <CreditSwitch
                  label="Schritte aufs Ziel anrechnen"
                  stored={s.addStepsCalories !== false}
                  onSave={(addStepsCalories) => credit({ addStepsCalories })}
                />
              </li>
            </ItemList>
          </Section>
          <Section title="Gewichtseingabe (Maßband)">
            <SectionBody>
              <WeightInputFields value={s} onChange={(patch) => void save('Gewichtseingabe', patch)} />
            </SectionBody>
          </Section>
          {bolus && (
            <Section title="Zielbereich Blutzucker">
              <SectionBody>
                <GlucoseRangeFields settings={s} onSave={(patch) => save('Zielbereich', patch)} />
              </SectionBody>
            </Section>
          )}
        </>
      )}
    </PartsCard>
  );
}

function CreditSwitch({
  label,
  stored,
  onSave,
}: {
  label: string;
  stored: boolean;
  onSave: (v: boolean) => Promise<boolean>;
}) {
  const [on, send] = useSent(stored);
  return <SwitchRow label={label} checked={on} onCheckedChange={(v) => send(v, onSave)} />;
}
