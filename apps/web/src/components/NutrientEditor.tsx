import {
  DISPLAY_NUTRIENTS,
  energyBreakdown,
  MACRO_KEYS,
  MICRO_NUTRIENTS,
  microStatus,
  type MacroKey,
  type ResolvedTargets,
} from '@ft/shared';
import type { ReactNode } from 'react';
import catalog from '@ft/shared/nutrients-catalog.json';
import { DisclosureRow, TextLink } from '@/components/tappable';
import { KeyValueList, KeyValueRow } from '@/components/KeyValueList';
import { Label } from '@/components/ui/label';
import { MACRO_BG, TargetBar } from '@/components/MacroBars';
import { EnergySplitBar, MacroShareBar } from '@/components/NutrientBreakdown';
import { NumberField } from '@/components/NumberField';
import { Collapsible, CollapsibleContent } from '@/components/ui/collapsible';
import {
  FORM_CODES,
  FORM_NUTRIENT,
  formNutrients,
  kcalSource,
  type FormCode,
  type NutrientFormState,
} from '@/features/foods/customFoodForm';
import { fmt0, fmtGrams, fmtPercent } from '@/lib/format';
import { cn } from '@/lib/utils';

const MACRO_LABEL: Record<MacroKey, string> = { protein: 'Protein', carbs: 'Kohlenhydrate', fat: 'Fett' };
const MICRO_CODE: Record<(typeof MICRO_NUTRIENTS)[number], FormCode> = {
  FIBT: 'fiber',
  SUGAR: 'sugar',
  FASAT: 'satFat',
  NACL: 'salt',
};
/** "Alle 10 Nährstoffe" in catalog order with the catalog's names and units. */
const ALL = (catalog as { code: string; de: string; unit: string }[])
  .map((c) => ({ ...c, form: FORM_CODES.find((f) => FORM_NUTRIENT[f] === c.code) }))
  .filter((c): c is typeof c & { form: FormCode } => c.form !== undefined);

const MICRO_LABEL = new Map(DISPLAY_NUTRIENTS.map((n) => [n.code, n.de]));

/** Shown precision of computed values (kcal "289", kJ "1208", sodium "80 mg"). */
const DERIVED_DECIMALS: Partial<Record<FormCode, 0 | 1 | 2>> = { kcal: 0, kj: 0, sodium: 0 };

/**
 * The nutrient overview of a custom food with fields instead of numbers: same layout as
 * `NutrientBreakdown` (kcal head, energy split, macros, "Weitere Nährstoffe" with
 * "Alle 10 Nährstoffe"). The page holds the state (`customFoodForm.ts`); bars and percents follow
 * every keystroke. Computed values are grey until typed over.
 */
export function NutrientEditor({
  state,
  onChange,
  onResetKcal,
  targets,
  error,
  defaultMicrosOpen = false,
  highlighted,
  idPrefix = 'nf',
}: {
  state: NutrientFormState;
  onChange: (code: FormCode, value: number | null) => void;
  onResetKcal: () => void;
  targets: Pick<ResolvedTargets, 'micros'>;
  /** Shown instead of the source line under the kcal (e.g. "Kalorien oder Makros angeben"). */
  error?: string | null;
  defaultMicrosOpen?: boolean;
  /** Fields that were just filled from outside (label photo) and flash once. */
  highlighted?: ReadonlySet<FormCode>;
  idPrefix?: string;
}) {
  const { values } = state;
  const b = energyBreakdown(formNutrients(values));
  const source = kcalSource(state);
  const derived: Record<FormCode, boolean> = {
    kcal: source !== 'kcal',
    kj: state.kjAuto,
    sodium: state.sodiumAuto,
    salt: !state.sodiumAuto,
    protein: false,
    carbs: false,
    sugar: false,
    fat: false,
    satFat: false,
    fiber: false,
  };
  const id = (code: FormCode, suffix = '') => `${idPrefix}-${code}${suffix}`;

  const field = (code: FormCode, opts: { suffix?: string; unit?: string; wide?: boolean } = {}) => (
    <NumberField
      id={id(code, opts.suffix)}
      value={values[code]}
      onValueChange={(v) => onChange(code, v)}
      unit={opts.unit ?? 'g'}
      maxDecimals={derived[code] ? (DERIVED_DECIMALS[code] ?? 2) : 2}
      className="shrink-0"
      size="compact"
      width={opts.wide ? 'md' : 'sm'}
      computed={derived[code]}
      highlight={highlighted?.has(code)}
    />
  );

  return (
    <div className="tabular">
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor={id('kcal')} className="text-base font-semibold">
          Kalorien
        </Label>
        <span className="flex items-baseline gap-1">
          <NumberField
            id={id('kcal')}
            value={values.kcal}
            onValueChange={(v) => onChange('kcal', v)}
            maxDecimals={derived.kcal ? 0 : 2}
            aria-required
            aria-invalid={error ? true : undefined}
            aria-describedby={id('kcal', '-note')}
            inputClassName={cn(
              'h-12 w-28 rounded-md bg-input-fill px-2 text-right text-stat-lg font-bold dark:bg-input-fill',
              derived.kcal && values.kcal !== null && 'text-foreground/80',
              highlighted?.has('kcal') && 'field-flash',
            )}
          />
          <span className="text-sm text-muted-foreground">kcal</span>
        </span>
      </div>
      <p
        id={id('kcal', '-note')}
        className={cn('mt-1 text-right text-xs', error ? 'text-destructive' : 'text-muted-foreground')}
        aria-live="polite"
      >
        {error ??
          (source === 'macros' ? (
            'aus den Makros berechnet'
          ) : (
            <>
              {source === 'kj' ? 'aus deinen kJ' : 'eigene Eingabe'} ·{' '}
              <TextLink inline onClick={onResetKcal}>
                aus Makros berechnen
              </TextLink>
            </>
          ))}
      </p>

      <EnergySplitBar breakdown={b} />

      <ul className="grid gap-3">
        {MACRO_KEYS.map((k) => {
          const m = b.macros[k];
          return (
            <li key={k} data-macro={k}>
              <div className="flex items-center justify-between gap-2 text-sm">
                <Label htmlFor={id(k)} className="min-w-0 gap-1.5 font-normal">
                  <span className={cn('size-2 shrink-0 rounded-full', MACRO_BG[k])} aria-hidden />
                  <span className="truncate">{MACRO_LABEL[k]}</span>
                </Label>
                <span className="flex items-center gap-1.5 whitespace-nowrap text-muted-foreground">
                  {field(k)}
                  <span className="min-w-[6.5rem] text-sm">
                    · {fmtPercent(m.percent / 100)} · {fmt0(m.kcal)} kcal
                  </span>
                </span>
              </div>
              <MacroShareBar macro={k} energy={m} />
            </li>
          );
        })}
      </ul>

      <Collapsible defaultOpen={defaultMicrosOpen} className="mt-2 border-t border-border/70 pt-1.5">
        <DisclosureRow>Weitere Nährstoffe</DisclosureRow>
        <CollapsibleContent>
          {/* One grid for all rows (each row a subgrid): the fields stand in one column whatever the
              length of the name or the goal, like the macro fields above. */}
          <ul className="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-x-1.5 gap-y-3 pt-1 pb-1">
            {MICRO_NUTRIENTS.map((code) => {
              const f = MICRO_CODE[code];
              return (
                <MicroFieldRow
                  key={code}
                  code={code}
                  value={values[f] ?? undefined}
                  target={targets.micros[code]}
                  field={field(f)}
                  fieldId={id(f)}
                />
              );
            })}
          </ul>
          <Collapsible className="mt-2">
            <DisclosureRow>Alle 10 Nährstoffe</DisclosureRow>
            <CollapsibleContent>
              <KeyValueList size="xs">
                {ALL.map((c) => (
                  <KeyValueRow
                    key={c.code}
                    className="items-center"
                    label={
                      <>
                        <Label htmlFor={id(c.form, '-all')} className="text-xs font-normal">
                          {c.de}
                        </Label>
                        {c.form === 'kj' && (
                          <small className="block text-micro">
                            {state.kjAuto
                              ? 'wird aus kcal berechnet'
                              : source === 'kj'
                                ? 'eigene Eingabe, kcal daraus berechnet'
                                : 'eigene Eingabe'}
                          </small>
                        )}
                        {c.form === 'sodium' && (
                          <small className="block text-micro">
                            {state.sodiumAuto
                              ? 'wird aus Salz berechnet'
                              : 'eigene Eingabe, Salz daraus berechnet'}
                          </small>
                        )}
                      </>
                    }
                    value={field(c.form, { suffix: '-all', unit: c.unit, wide: true })}
                  />
                ))}
              </KeyValueList>
            </CollapsibleContent>
          </Collapsible>
        </CollapsibleContent>
      </Collapsible>
    </div>
  );
}

/**
 * A micro nutrient of the editor: name, field, the day's goal, and the bar of the breakdown under them
 * (the breakdown's `MicroRow` with a field). A row of the parent's three column grid.
 */
function MicroFieldRow({
  code,
  value,
  target,
  field,
  fieldId,
}: {
  code: (typeof MICRO_NUTRIENTS)[number];
  value: number | undefined;
  target: ResolvedTargets['micros'][(typeof MICRO_NUTRIENTS)[number]];
  field: ReactNode;
  fieldId: string;
}) {
  const label = MICRO_LABEL.get(code)!;
  const v = value ?? 0;
  const status = value === undefined ? null : microStatus(v, target);
  const goal = `${target.kind === 'min' ? 'von mind.' : 'von max.'} ${fmtGrams(target.grams)}`;
  const valueText = value === undefined ? 'keine Angabe' : `${fmtGrams(v)} ${goal}`;
  return (
    <li data-micro={code} className="col-span-3 grid grid-cols-subgrid items-center gap-y-1 text-sm">
      <Label htmlFor={fieldId} className="min-w-0 pr-0.5 leading-snug font-normal">
        {label}
      </Label>
      {field}
      <span className="whitespace-nowrap text-muted-foreground">{goal} pro Tag</span>
      {target.kind === 'max' ? (
        // Maximums stack like the macros: grey up to the maximum, then red, then dark red.
        <TargetBar
          className="col-span-3"
          value={v}
          target={target.grams}
          color="bg-foreground/40"
          label={label}
          valueText={valueText}
          over={status === 'high'}
        />
      ) : (
        <TargetBar
          variant="min"
          className="col-span-3"
          value={v}
          target={target.grams}
          color={status === 'ok' ? 'bg-good' : 'bg-foreground/40'}
          label={label}
          valueText={valueText}
        />
      )}
    </li>
  );
}
