import { kcalFromMacrosEu, N } from '@ft/shared';
import { ComputedValueField } from '@/components/ComputedValueField';
import { HintField } from '@/components/HintField';
import { NumberField } from '@/components/NumberField';
import type { QuickEntryValues } from '@/db/entries';

/** The quick entry form as typed: a text and optional values. */
export interface QuickEntryState {
  text: string;
  /** The calories that count: typed (`kcalOwn`), else computed from the macros (null without any). */
  kcal: number | null;
  /** The calories were typed; until then they follow the macros (plan V9, like an own food). */
  kcalOwn: boolean;
  protein: number | null;
  carbs: number | null;
  fat: number | null;
}

export const emptyQuickEntry = (): QuickEntryState => ({
  text: '',
  kcal: null,
  kcalOwn: false,
  protein: null,
  carbs: null,
  fat: null,
});

/** kcal of the typed macros by the EU label formula (4/4/9), rounded; null while no macro is above 0. */
export function quickEntryMacroKcal(s: Pick<QuickEntryState, 'protein' | 'carbs' | 'fat'>): number | null {
  const kcal = kcalFromMacrosEu({
    [N.protein]: s.protein ?? 0,
    [N.carbs]: s.carbs ?? 0,
    [N.fat]: s.fat ?? 0,
  });
  return kcal > 0 ? Math.round(kcal) : null;
}

/**
 * The form state of a stored entry: its kcal count as typed unless they are what the macros give
 * (then they follow the macros again, as in the custom food editor).
 */
export function quickEntryFrom(values: Omit<QuickEntryState, 'kcalOwn'>): QuickEntryState {
  const computed = quickEntryMacroKcal(values);
  const own = values.kcal !== null && (computed === null || Math.abs(values.kcal - computed) > 0.5);
  return { ...values, kcalOwn: own };
}

/** Whether the form holds something else than `start`; kcal that follow the macros change only with them. */
export const quickEntryChanged = (s: QuickEntryState, start: QuickEntryState) =>
  s.text.trim() !== start.text.trim() ||
  s.protein !== start.protein ||
  s.carbs !== start.carbs ||
  s.fat !== start.fat ||
  ((s.kcalOwn || start.kcalOwn) && s.kcal !== start.kcal);

/** Something was written into the text field. */
export const quickEntryHasText = (s: QuickEntryState) => s.text.trim().length > 0;
/** The values can be logged as they are: calories given and plausible. */
export const quickEntryValid = (s: QuickEntryState) => s.kcal !== null && s.kcal >= 0 && s.kcal < 20_000;
/** Any value typed (they go to the AI as a clue even when the calories are missing). */
export const quickEntryHasValues = (s: QuickEntryState) =>
  [s.kcal, s.protein, s.carbs, s.fat].some((v) => v !== null && v > 0);

/** The state as what gets written into a diary meal; only for a valid form. */
export const quickEntryValues = (s: QuickEntryState, meal: number): QuickEntryValues => ({
  meal,
  text: s.text,
  kcal: s.kcal ?? 0,
  proteinG: s.protein,
  carbsG: s.carbs,
  fatG: s.fat,
});

/**
 * Fields of "Eingeben" (food page) and of editing a quick entry: "Was hast du gegessen?", calories
 * and macros (all optional as fields: the page decides what its buttons need). Values alone are
 * logged as they are, a text alone is analysed, both can do either. There is no meal field: the
 * food page picks the diary meal in its header, an existing entry stays in its meal (it moves by
 * drag and drop in the diary).
 */
export function QuickEntryFields({
  value,
  onChange,
  disabled,
  autoFocus,
}: {
  value: QuickEntryState;
  onChange: (next: QuickEntryState) => void;
  disabled?: boolean;
  autoFocus?: boolean;
}) {
  // Until typed over, the calories follow every change of the macros.
  const set = (patch: Partial<QuickEntryState>) => {
    const next = { ...value, ...patch };
    onChange(next.kcalOwn ? next : { ...next, kcal: quickEntryMacroKcal(next) });
  };
  const computed = quickEntryMacroKcal(value);
  return (
    <div className="grid gap-4">
      <HintField
        id="qe-text"
        label="Was hast du gegessen?"
        value={value.text}
        disabled={disabled}
        autoFocus={autoFocus}
        onChange={(text) => set({ text })}
        placeholder="z. B. „Döner mit allem, kleine Pommes“"
      />
      {/* One plain field with and without macros (logging and editing look the same); without
          macros there is nothing to compute and the field is just a number. */}
      <ComputedValueField
        layout="field"
        label="Kalorien"
        computed={computed}
        own={value.kcalOwn ? (value.kcal ?? Number.NaN) : null}
        onOwnChange={(own) =>
          own === null
            ? set({ kcalOwn: false })
            : set({ kcalOwn: true, kcal: Number.isNaN(own) ? null : own })
        }
        unit="kcal"
        tone="neutral"
        note={computed === null ? undefined : 'aus den Makros berechnet'}
        disabled={disabled}
      />

      <div className="grid grid-cols-3 gap-3">
        <NumberField
          label="Protein"
          unit="g"
          value={value.protein}
          disabled={disabled}
          onValueChange={(protein) => set({ protein })}
        />
        <NumberField
          label="Kohlenh."
          unit="g"
          value={value.carbs}
          disabled={disabled}
          onValueChange={(carbs) => set({ carbs })}
        />
        <NumberField
          label="Fett"
          unit="g"
          value={value.fat}
          disabled={disabled}
          onValueChange={(fat) => set({ fat })}
        />
      </div>
    </div>
  );
}
