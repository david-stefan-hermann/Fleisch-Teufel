import { useId, useState } from 'react';
import { ChoiceChips } from '@/components/ChoiceChips';
import { NumberField } from '@/components/NumberField';
import { fmt0, fmtPercent } from '@/lib/format';

/** Largest total that can be typed, in grams (like the amount editor's base unit). */
const MAX_TOTAL_GRAMS = 9999;

/** Common factors (half a plate left, a double portion), one tap instead of typing. */
const PRESETS = [0.5, 0.75, 1, 1.5, 2];
const PRESET_OPTIONS = PRESETS.map((f) => ({ value: f, label: fmtPercent(f) }));

/**
 * "Gesamtmenge" of the AI review, the meal editor, the diary group editor and logging a saved meal
 * (design system E4): the factor as a percentage, quick factors and the total in grams, which sets
 * any factor. No slider. The page owns the factor and the draft; this only reports.
 */
export function TotalAmount({
  id,
  scale,
  baseGrams,
  label,
  hint,
  onCommit,
}: {
  /** Id of the percentage output (`result-scale`, `meal-scale`, `group-scale`); the field is `<id>-grams`. */
  id: string;
  scale: number;
  /** Grams of the reference the factor applies to (the last manual change); no field when 0. */
  baseGrams: number;
  /** Label of the grams field: "Gegessen gesamt" (review, group), "Menge gesamt" (saved meal). */
  label: string;
  /** A line about the data under the field ("Ganzes Rezept 800 g gekocht"). */
  hint?: string;
  /** A new factor (quick factor, typed grams): the page writes its draft. */
  onCommit: (factor: number) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const fieldId = `${id}-grams`;
  const labelId = `${useId()}-label`;
  return (
    // A group named "Gesamtmenge" (what `Field` does), with the percentage beside the label: the
    // percentage is named by it and silent (`output` is a live region that would speak every change).
    <div role="group" aria-labelledby={labelId} className="grid gap-3">
      <div className="flex items-baseline justify-between gap-2">
        <span id={labelId} className="text-sm leading-none font-medium">
          Gesamtmenge
        </span>
        <output id={id} aria-labelledby={labelId} aria-live="off" className="tabular text-lg font-semibold">
          {fmtPercent(scale)}
        </output>
      </div>
      <ChoiceChips
        label="Gesamtmenge schnell wählen"
        options={PRESET_OPTIONS}
        value={PRESETS.find((f) => Math.abs(scale - f) < 0.001) ?? null}
        onChange={(f) => {
          if (f === null) return;
          setError(null);
          onCommit(f);
        }}
      />
      {baseGrams > 0 && (
        // Label above, the field at full width (as logging a recipe was before the library).
        <NumberField
          id={fieldId}
          label={label}
          unit="g"
          integer
          value={Math.round(baseGrams * scale)}
          hint={hint}
          error={error}
          deferError
          onValueChange={(g) => {
            if (g === null || g <= 0) setError('Bitte eine Menge größer 0 eingeben');
            else if (g > MAX_TOTAL_GRAMS) setError(`Höchstens ${fmt0(MAX_TOTAL_GRAMS)} g`);
            else {
              setError(null);
              onCommit(g / baseGrams);
            }
          }}
        />
      )}
    </div>
  );
}
