import { Scrubber } from '@/components/Scrubber';
import { Button } from '@/components/ui/button';

/** „Größe“ of the photos with the app's slider; `fit` leads back to the size that fits without scrolling. */
export function SizeSlider({
  value,
  min,
  max,
  step = 1,
  text,
  onChange,
  fit,
}: {
  value: number;
  min: number;
  max: number;
  step?: number;
  text: string;
  onChange: (value: number) => void;
  fit?: number;
}) {
  return (
    <div className="flex items-center gap-3">
      <span className="text-sm font-medium" aria-hidden>
        Größe
      </span>
      <Scrubber
        label="Größe der Fotos"
        min={Math.round(min / step)}
        max={Math.round(max / step)}
        value={Math.round(value / step)}
        valueText={text}
        onChange={(v) => onChange(v * step)}
        className="w-36"
      />
      {fit !== undefined && (
        <Button variant="outline" disabled={value === fit} onClick={() => onChange(fit)}>
          Einpassen
        </Button>
      )}
    </div>
  );
}
