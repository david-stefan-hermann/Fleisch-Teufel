import { portionKey, samePortion, type Portion } from '@ft/shared';
import { IconAdd } from '@/components/icons';
import { useId, useState } from 'react';
import { NumberField } from '@/components/NumberField';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Wheel } from '@/components/Wheel';
import {
  amountKind,
  convertToRaster,
  type AmountKind,
  isBasePortion,
  maxAmount,
  nearestIndex,
  positiveAmount,
  wheelValues,
} from '@/lib/amounts';
import { fmt0, fmt2, fmtWeight } from '@/lib/format';
import { cn } from '@/lib/utils';

/** An amount: `quantity` pieces of `portion` (the base portion "1 g" / "1 ml" counts grams). */
export interface Amount {
  portion: Portion;
  /** null while the field is empty or invalid. */
  quantity: number | null;
}

/**
 * The one amount input of the app (food page, AI review, meal editor, diary group): a picker wheel
 * with the amount and, next to it, the unit, and below it a field for typing plus, for portions,
 * "= X g".
 *
 * The amount wheel runs on a raster (5 g / 5 ml up to 1.000, half portions up to 10). Wheel and
 * field always show the same amount: one that is off the raster (typed 137 g, a stored 1,25
 * portions) gets its own place on the wheel and keeps it while the wheel turns. Larger amounts are
 * typed. Turning the unit wheel (round 14 D1): an amount the person set by hand (wheel turned, typed)
 * keeps its number in the new unit ("2", then "EL" is 2 EL); any other amount (start value, last
 * eaten, AI, changed from outside) keeps its grams on the new unit's raster (`convertToRaster`).
 * Switching straight back after such a conversion restores the old amount exactly, and an invalid
 * typed amount is never converted (the field turns empty).
 *
 * `onChange` reports the amount under the middle while the wheel turns (show it), `onCommit` the
 * final amount (save it): wheel stopped, typed, unit switched.
 */
export function AmountEditor({
  name,
  unit,
  portions,
  value,
  onChange,
  onCommit,
  onNewPortion,
  label = 'Menge',
  className,
}: {
  /** What is measured, for the wheel's label ("Menge Haferflocken"). */
  name: string;
  unit: 'g' | 'ml';
  /** Units to choose from (see `editorPortions`); with only one there is no unit wheel. */
  portions: readonly Portion[];
  value: Amount;
  onChange: (v: Amount) => void;
  onCommit: (v: Amount) => void;
  /** Offers "Eigene Portion" next to the label. */
  onNewPortion?: () => void;
  label?: string;
  className?: string;
}) {
  const id = useId();
  const [error, setError] = useState<string | null>(null);
  // An amount that is shown but was not committed: more than the maximum (typed, or a unit switch of
  // a large amount: 3 × 3 500 g in grams), or the empty field in a unit the parent did not take yet.
  // The parent got `quantity: null` (nothing to save) until a fitting amount replaces it.
  // `typed`: the person typed it (over the maximum); a unit switch never converts such an amount.
  const [pending, setPending] = useState<(Amount & { typed?: true }) | null>(null);
  // The amount the person set last (wheel or field), exactly as reported. Never reset: a unit switch
  // compares it with the amount shown, so any change from outside makes it stale by itself.
  const [setBy, setSetBy] = useState<Amount | null>(null);
  // The last unit switch that kept the grams, so switching straight back restores the old amount.
  const [converted, setConverted] = useState<{ from: Amount; to: Amount } | null>(null);

  // The amount off the raster that has a place on the wheel. It follows every amount that does not
  // come from the wheel itself (typed, unit switched, changed from outside such as "Gesamtmenge"),
  // and stays while the wheel turns: removing its row mid-turn would shift all rows below it.
  const [extra, setExtra] = useState<number | null>(value.quantity);
  const [seen, setSeen] = useState(value);
  const [own, setOwn] = useState<number | null | undefined>(undefined);
  const sameUnit = samePortion(value.portion, seen.portion);
  if (value.quantity !== seen.quantity || !sameUnit) {
    setSeen(value);
    if (value.quantity !== own || !sameUnit) setExtra(value.quantity);
    // The parent taking the empty amount of the pending unit keeps it; any other amount replaces it.
    if (pending && !(value.quantity === null && samePortion(value.portion, pending.portion)))
      setPending(null);
  }
  const { portion, quantity } = pending ?? value;
  const kind = amountKind(portion);
  const max = maxAmount(kind);
  const unitSymbol = kind === 'base' ? unit : '×';
  const limit = (k: AmountKind) => `Höchstens ${fmt0(maxAmount(k))} ${k === 'base' ? unit : 'Portionen'}`;
  const values = wheelValues(kind, extra);
  const amountText = (v: number) => (kind === 'base' ? fmt0(v) : fmt2(v));

  const fromWheel = (i: number, final: boolean) => {
    const q = values[i];
    if (q === undefined) return;
    setOwn(q);
    setPending(null);
    setError(null);
    setSetBy({ portion, quantity: q });
    (final ? onCommit : onChange)({ portion, quantity: q });
  };

  const unitText = (p: Portion) =>
    isBasePortion(p)
      ? unit === 'ml'
        ? 'Milliliter'
        : 'Gramm'
      : p.grams > 0 && !/\d\s*(g|ml)\b/i.test(p.label)
        ? `${p.label} (${fmtWeight(p.grams, unit)})`
        : p.label;
  const unitIndex = Math.max(
    0,
    portions.findIndex((p) => samePortion(p, portion)),
  );
  const switchUnit = (i: number) => {
    const next = portions[i];
    if (!next || samePortion(next, portion)) return;
    const nextKind = amountKind(next);
    if (pending?.typed) {
      // An amount that was too much stays no amount: converting it would only move the error.
      setPending({ portion: next, quantity: null });
      setError(null);
      setConverted(null);
      return onCommit({ portion: next, quantity: null });
    }
    if (
      converted &&
      samePortion(converted.to.portion, portion) &&
      converted.to.quantity === quantity &&
      samePortion(next, converted.from.portion)
    ) {
      // Straight back after a conversion: the old amount, not its rounding (37 g → 0,25 × 350 g → 37 g).
      setPending(null);
      setError(null);
      setConverted(null);
      return onCommit({ portion: next, quantity: converted.from.quantity });
    }
    const byHand = setBy !== null && samePortion(setBy.portion, portion) && setBy.quantity === quantity;
    if (quantity !== null && (byHand || portionKey(next) === portionKey(portion))) {
      // Set by hand, or the same piece with its changed weight: the number stays, in the new unit.
      setConverted(null);
      const q = positiveAmount(quantity, nextKind);
      if (q > maxAmount(nextKind)) {
        // The person's number: a further switch empties the field instead of converting it.
        setPending({ portion: next, quantity: q, typed: true });
        setError(limit(nextKind));
        return onCommit({ portion: next, quantity: null });
      }
      setPending(null);
      setError(null);
      return onCommit({ portion: next, quantity: q });
    }
    // Otherwise the grams stay, on the raster of the new unit.
    const q = convertToRaster(quantity, portion, next);
    setConverted({ from: { portion, quantity }, to: { portion: next, quantity: q } });
    if (q !== null && q > maxAmount(nextKind)) {
      // Clamping would quietly change the grams: the field shows the amount as an error instead.
      setPending({ portion: next, quantity: q });
      setError(limit(nextKind));
      return onCommit({ portion: next, quantity: null });
    }
    setPending(null);
    setError(null);
    onCommit({ portion: next, quantity: q });
  };

  return (
    <div className={cn('grid grid-cols-[minmax(0,1fr)] gap-2', className)}>
      <div className="flex min-h-9 items-center justify-between gap-2">
        <Label htmlFor={`${id}-q`}>{label}</Label>
        {onNewPortion && (
          <Button type="button" variant="ghost" size="sm" className="-mr-2" onClick={onNewPortion}>
            <IconAdd aria-hidden />
            Eigene Portion
          </Button>
        )}
      </div>
      <div className="relative grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-1">
        {/* The band that marks the choice of both wheels. */}
        <div className="pointer-events-none absolute inset-x-0 top-11 h-11 rounded-md bg-muted" aria-hidden />
        {/* Grams and portions are different wheels: a unit switch builds the amount wheel anew instead
            of swapping 200 gram rows against 20 portion rows under the old scroll position. */}
        <Wheel
          key={kind}
          label={`Menge ${name}`}
          items={values.map(amountText)}
          index={nearestIndex(values, quantity)}
          values={values}
          onChange={(i) => fromWheel(i, false)}
          onSettle={(i) => fromWheel(i, true)}
          className="text-stat"
        />
        {portions.length > 1 ? (
          <Wheel
            label={`Einheit für ${name}`}
            items={portions.map(unitText)}
            index={unitIndex}
            onSettle={switchUnit}
            className="text-lg"
          />
        ) : (
          <div className="relative flex h-11 items-center justify-center self-center truncate px-2 text-lg font-medium">
            <span className="truncate">{unitText(portion)}</span>
          </div>
        )}
      </div>
      <div className="flex items-start gap-2">
        <NumberField
          id={`${id}-q`}
          className="min-w-0 flex-1"
          value={quantity}
          unit={unitSymbol}
          integer={kind === 'base'}
          onValueChange={(q) => {
            if (q === null || !(q > 0)) {
              setError('Bitte eine Menge größer 0 eingeben');
              setPending(pending && { portion, quantity: null });
              return onCommit({ portion, quantity: null });
            }
            if (q > max) {
              // Too much is no amount: the button goes inactive instead of logging the last fitting value.
              setError(limit(kind));
              setPending({ portion, quantity: q, typed: true });
              return onCommit({ portion, quantity: null });
            }
            setPending(null);
            setError(null);
            const amount = { portion, quantity: Math.round(q * 100) / 100 };
            setSetBy(amount);
            onCommit(amount);
          }}
          error={error}
        />
        {kind === 'portion' && portion.grams > 0 && (
          // `output` is a live region: it would read out every row the wheel turns past.
          <output
            htmlFor={`${id}-q`}
            aria-live="off"
            className="tabular flex h-11 min-w-[4.5rem] shrink-0 items-center justify-end text-sm whitespace-nowrap text-muted-foreground"
          >
            = {fmtWeight((quantity ?? 0) * portion.grams, unit)}
          </output>
        )}
      </div>
    </div>
  );
}
