import type { Settings } from '@ft/shared';
import { useDb } from '@/app/session';
import { NumberField } from '@/components/NumberField';
import { LIMITS, rangeError, type Limits } from '@/lib/limits';
import { USUAL_HIGH, USUAL_LOW } from '../glucose/readings';
import { useDraft } from '../shared/useDraft';

type Range = Pick<Settings, 'glucoseLowMmol' | 'glucoseHighMmol'>;
const UNIT = 'mmol/l';
const tenth = (v: number) => Math.round(v * 10) / 10;

/** The range of the glucose page. Each limit applies by itself once its field is left, and ends before the other one. */
export function GlucoseRangeFields({
  settings,
  onSave,
}: {
  settings: Range;
  onSave: (patch: Partial<Range>) => Promise<boolean>;
}) {
  const low = settings.glucoseLowMmol ?? USUAL_LOW;
  const high = settings.glucoseHighMmol ?? USUAL_HIGH;
  const { glucoseLowMmol: lowest, glucoseHighMmol: highest } = LIMITS;
  return (
    <div className="grid grid-cols-2 items-start gap-3">
      <LimitField
        label="Von"
        name="glucoseLowMmol"
        stored={low}
        usual={USUAL_LOW}
        limits={{ min: lowest.min, max: Math.min(lowest.max, tenth(high - 0.1)) }}
        onSave={(glucoseLowMmol) => onSave({ glucoseLowMmol })}
      />
      <LimitField
        label="Bis"
        name="glucoseHighMmol"
        stored={high}
        usual={USUAL_HIGH}
        limits={{ min: Math.max(highest.min, tenth(low + 0.1)), max: highest.max }}
        onSave={(glucoseHighMmol) => onSave({ glucoseHighMmol })}
      />
    </div>
  );
}

/** Emptied it is the usual limit again, which is stored as null. */
function LimitField({
  label,
  name,
  stored,
  usual,
  limits,
  onSave,
}: {
  label: string;
  name: string;
  stored: number;
  usual: number;
  limits: Limits;
  onSave: (v: number | null) => Promise<boolean>;
}) {
  const error = (v: number | null) => rangeError(v, limits, UNIT);
  const { value, typed, change, commit, cancel } = useDraft<number | null>(
    `ft.draft.${useDb().name}.${name}`,
    stored,
    (v) => error(v) === null,
    async (v) => {
      const next = v === null ? usual : tenth(v);
      // Nothing to save: the answer "not saved" brings the stored value back into the field.
      return next !== stored && onSave(next === usual ? null : next);
    },
  );
  return (
    <NumberField
      label={label}
      unit={UNIT}
      decimals={1}
      value={typed ? value : (value ?? usual)}
      onValueChange={change}
      error={error(value)}
      deferError
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !e.nativeEvent.isComposing) commit();
        if (e.key !== 'Escape' || !typed) return;
        e.preventDefault();
        cancel();
      }}
    />
  );
}
