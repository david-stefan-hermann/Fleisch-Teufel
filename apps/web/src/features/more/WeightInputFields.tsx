import {
  DEFAULT_WEIGHT_RANGE,
  DEFAULT_WEIGHT_STEP,
  WEIGHT_RANGES,
  WEIGHT_STEPS,
  type Settings,
} from '@ft/shared';
import { Field } from '@/components/Field';
import { RangeSwitch } from '@/components/RangeSwitch';
import { fmtFixed } from '@/lib/format';

/** How a weight is entered on the tape: its steps and how much of it shows. */
export function WeightInputFields({
  value,
  onChange,
}: {
  value: Pick<Settings, 'weightStepKg' | 'weightRangeKg'>;
  onChange: (patch: Partial<Pick<Settings, 'weightStepKg' | 'weightRangeKg'>>) => void;
}) {
  return (
    <>
      <Field label="Raster">
        {(labelId) => (
          <RangeSwitch
            aria-labelledby={labelId}
            options={WEIGHT_STEPS.map((w) => ({ value: String(w), label: `${fmtFixed(w, 2)} kg` }))}
            value={String(value.weightStepKg ?? DEFAULT_WEIGHT_STEP)}
            onChange={(v) => onChange({ weightStepKg: Number(v) as Settings['weightStepKg'] })}
          />
        )}
      </Field>
      <Field label="Sichtbarer Bereich">
        {(labelId) => (
          <RangeSwitch
            aria-labelledby={labelId}
            options={WEIGHT_RANGES.map((w) => ({ value: String(w), label: `±${fmtFixed(w, 1)} kg` }))}
            value={String(value.weightRangeKg ?? DEFAULT_WEIGHT_RANGE)}
            onChange={(v) => onChange({ weightRangeKg: Number(v) as Settings['weightRangeKg'] })}
          />
        )}
      </Field>
    </>
  );
}
