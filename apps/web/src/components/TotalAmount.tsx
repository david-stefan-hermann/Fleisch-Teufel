import { useState } from 'react';
import { NumberField } from '@/components/NumberField';
import { ScalePresets } from '@/components/ScalePresets';
import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import { SCALE_MAX, SCALE_MIN } from '@/lib/amounts';
import { fmt0, fmtPercent } from '@/lib/format';
import { cn } from '@/lib/utils';

/** Largest total that can be typed, in grams (like the amount editor's base unit). */
const MAX_TOTAL_GRAMS = 9999;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * "Gesamtmenge" of the AI review, the meal editor and the diary group editor (round 14 C3): the factor
 * as a percentage, a slider (25 % to 300 %), quick factors and the total in grams. Typing grams sets
 * any factor, also outside the slider's range: the slider then sits greyed at its end and the
 * percentage shows the real factor. The page owns the factor and the draft; this only reports.
 */
export function TotalAmount({
  id,
  scale,
  baseGrams,
  label,
  onChange,
  onCommit,
}: {
  /** Id of the slider (`result-scale`, `meal-scale`, `group-scale`). */
  id: string;
  scale: number;
  /** Grams of the reference the factor applies to (the last manual change); no field when 0. */
  baseGrams: number;
  /** Label of the grams field: "Gegessen gesamt" (review, group), "Menge gesamt" (saved meal). */
  label: string;
  /** The slider moves: only the screen follows. */
  onChange: (factor: number) => void;
  /** A final factor (slider let go, quick factor, typed grams): the page writes its draft. */
  onCommit: (factor: number) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const outside = scale < SCALE_MIN || scale > SCALE_MAX;
  const fieldId = `${id}-grams`;
  return (
    <div className="grid gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <Label htmlFor={id}>Gesamtmenge</Label>
        <output htmlFor={id} className="tabular text-lg font-semibold">
          {fmtPercent(scale)}
        </output>
      </div>
      <Slider
        id={id}
        aria-label="Gesamtmenge skalieren"
        aria-valuetext={fmtPercent(scale)}
        min={SCALE_MIN}
        max={SCALE_MAX}
        step={0.05}
        // Radix does not clamp: a factor outside would put the thumb beside the track.
        value={[clamp(scale, SCALE_MIN, SCALE_MAX)]}
        className={cn(outside && 'opacity-50')}
        onValueChange={([v]) => {
          if (v === undefined) return;
          setError(null);
          onChange(v);
        }}
        // From the commit value, not the scale of this render (keyboard steps change and commit at once).
        onValueCommit={([v]) => onCommit(v ?? scale)}
      />
      <ScalePresets
        value={scale}
        onPick={(f) => {
          setError(null);
          onCommit(f);
        }}
      />
      {baseGrams > 0 && (
        <div className="flex items-start justify-between gap-3">
          <Label htmlFor={fieldId} className="mt-3 text-sm font-normal text-muted-foreground">
            {label}
          </Label>
          <NumberField
            id={fieldId}
            unit="g"
            integer
            inputClassName="w-[108px]"
            className="justify-items-end"
            value={Math.round(baseGrams * scale)}
            error={error}
            onValueChange={(g) => {
              if (g === null || g <= 0) setError('Bitte eine Menge größer 0 eingeben.');
              else if (g > MAX_TOTAL_GRAMS) setError(`Höchstens ${fmt0(MAX_TOTAL_GRAMS)} g.`);
              else {
                setError(null);
                onCommit(g / baseGrams);
              }
            }}
          />
        </div>
      )}
    </div>
  );
}
