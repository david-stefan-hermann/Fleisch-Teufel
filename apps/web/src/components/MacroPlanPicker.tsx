import {
  KCAL_PER_G,
  MACRO_PRESETS,
  macrosExceedKcal,
  macrosForPlan,
  planFromPreset,
  round,
  type MacroPlan,
} from '@ft/shared';
import { useState, type ReactNode } from 'react';
import { ChoiceList, type Choice } from '@/components/ChoiceList';
import { NumberField } from '@/components/NumberField';
import { Stat, StatGrid } from '@/components/StatGrid';
import { Badge } from '@/components/ui/badge';
import { fmt0, NO_VALUE } from '@/lib/format';

const CUSTOM = 'custom';

/**
 * Macro templates (protein per kg body weight + fat or carb share) and "Eigene" with two number
 * fields (design system: no sliders). Shows the resulting grams for the given calories and weight;
 * the parent decides what to do with them (its button goes into `children`, under the result). Goes
 * edge to edge in a `Section`.
 */
export function MacroPlanPicker({
  plan,
  onChange,
  kcal,
  weightKg,
  onValidChange,
  children,
}: {
  plan: MacroPlan;
  onChange: (plan: MacroPlan) => void;
  /**
   * Whether every field holds a value it accepts. While not, `plan` keeps the last valid value: the
   * page must block its save button, or it would store a value the fields do not show.
   */
  onValidChange?: (valid: boolean) => void;
  kcal: number;
  weightKg: number | null;
  children?: ReactNode;
}) {
  const [proteinError, setProteinError] = useState<string | null>(null);
  const [fatError, setFatError] = useState<string | null>(null);
  const m = weightKg ? macrosForPlan(kcal, weightKg, plan) : null;
  const pct = (g: number, perG: number) => (kcal > 0 ? Math.round(((g * perG) / kcal) * 100) : 0);
  const custom = plan.preset === CUSTOM;
  function report(protein: string | null, fat: string | null) {
    setProteinError(protein);
    setFatError(fat);
    onValidChange?.(protein === null && fat === null);
  }
  const options: Choice<string>[] = [
    ...MACRO_PRESETS.map((p) => ({ value: p.id, title: p.label, hint: p.hint })),
    { value: CUSTOM, title: 'Eigene', hint: 'Eiweiß pro kg und Fettanteil selbst einstellen' },
  ];
  return (
    <div className="grid gap-3">
      <ChoiceList
        label="Makro-Verteilung"
        value={plan.preset}
        options={options}
        onChange={(id) => {
          if (id === plan.preset) return;
          // Another choice starts from valid values: the custom fields mount anew with the plan.
          report(null, null);
          onChange(
            id === CUSTOM
              ? {
                  preset: 'custom',
                  proteinPerKg: plan.proteinPerKg,
                  fatPct: plan.fatPct ?? 30,
                  carbsPct: null,
                }
              : planFromPreset(id as Exclude<MacroPlan['preset'], 'custom'>),
          );
        }}
      />
      <div className="grid gap-3 px-4 pb-4">
        {custom && (
          <div className="grid grid-cols-2 gap-3">
            <NumberField
              label="Eiweiß"
              unit="g/kg"
              maxDecimals={1}
              value={plan.proteinPerKg}
              error={proteinError}
              deferError
              onValueChange={(v) => {
                if (v === null || v < 0.8 || v > 3) return report('0,8 bis 3,0\u00a0g/kg', fatError);
                report(null, fatError);
                onChange({ ...plan, proteinPerKg: round(v, 1) });
              }}
            />
            <NumberField
              label="Fett"
              unit="%"
              integer
              value={plan.fatPct ?? 30}
              error={fatError}
              deferError
              onValueChange={(v) => {
                if (v === null || v < 20 || v > 40) return report(proteinError, '20 bis 40\u00a0%');
                report(proteinError, null);
                onChange({ ...plan, fatPct: Math.round(v), carbsPct: null });
              }}
            />
          </div>
        )}
        {m ? (
          <div className="grid gap-2 rounded-lg border p-3" aria-live="polite">
            <StatGrid columns={3}>
              <Stat
                label={`Eiweiß · ${pct(m.proteinG, KCAL_PER_G.protein)}\u00a0%`}
                value={fmt0(m.proteinG)}
                unit="g"
              />
              <Stat
                label={`Kohlenh. · ${pct(m.carbsG, KCAL_PER_G.carbs)}\u00a0%`}
                value={fmt0(m.carbsG)}
                unit="g"
              />
              <Stat label={`Fett · ${pct(m.fatG, KCAL_PER_G.fat)}\u00a0%`} value={fmt0(m.fatG)} unit="g" />
            </StatGrid>
            {weightKg && macrosExceedKcal(kcal, weightKg, plan) && (
              <Badge variant="warn" className="justify-self-center">
                Kalorienziel zu niedrig
              </Badge>
            )}
          </div>
        ) : (
          // Protein is set per kg body weight: without a weight there are no grams to show.
          <div className="flex items-center justify-between gap-2 rounded-lg border border-dashed p-3 text-sm text-muted-foreground">
            <span className="tabular">
              Eiweiß {NO_VALUE} · Kohlenh. {NO_VALUE} · Fett {NO_VALUE}
            </span>
            <Badge variant="outline">Gewicht fehlt</Badge>
          </div>
        )}
        {children}
      </div>
    </div>
  );
}
