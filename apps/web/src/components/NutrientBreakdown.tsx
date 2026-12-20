import {
  DISPLAY_NUTRIENTS,
  energyBreakdown,
  MACRO_KEYS,
  MICRO_DEFAULTS,
  MICRO_NUTRIENTS,
  microStatus,
  N,
  type MacroKey,
  type NutrientInfo,
  type NutrientMap,
  type ResolvedTargets,
} from '@ft/shared';
import catalog from '@ft/shared/nutrients-catalog.json';
import { useId, useState, type ReactNode } from 'react';
import { DisclosureRow } from '@/components/tappable';
import { isOverTarget, MACRO_BG, OVER_TEXT, overToneOf, TargetBar } from '@/components/MacroBars';
import { KeyValueList, KeyValueRow } from '@/components/KeyValueList';
import { Collapsible, CollapsibleContent } from '@/components/ui/collapsible';
import { fmt0, fmtGrams, fmtPercent, NO_VALUE } from '@/lib/format';
import { cn } from '@/lib/utils';

const CATALOG = catalog as NutrientInfo[];
const LABEL = new Map(DISPLAY_NUTRIENTS.map((n) => [n.code, n.de]));
const MACRO_CODE: Record<MacroKey, string> = { protein: N.protein, carbs: N.carbs, fat: N.fat };
const TARGET_G: Record<MacroKey, 'proteinG' | 'carbsG' | 'fatG'> = {
  protein: 'proteinG',
  carbs: 'carbsG',
  fat: 'fatG',
};

export interface NutrientBreakdownProps {
  /** Absolute values of what is shown (portion, diary meal, saved meal, day, average day). */
  nutrients: NutrientMap;
  /** Shown left of the kcal number, e.g. "Summe". */
  title?: ReactNode;
  /**
   * Targets of the day (kcal, macro grams, micros). Micros always show "von mind./max."; the day
   * mode measures the macros against them.
   */
  targets: Pick<ResolvedTargets, 'kcal' | 'proteinG' | 'carbsG' | 'fatG' | 'micros'>;
  /**
   * 'item' (default): a food, meal or analysis. Tapping the kcal number switches to the day mode
   * (share of the daily target) and back. 'day': day overview and reports; no switch, the head
   * reads "1.640 / 1.700 kcal" and the macro bars measure against the target.
   */
  variant?: 'item' | 'day';
  /**
   * 'day' only: kcal the day may reach (target plus credited training). Above it the kcal number
   * turns red, like the calorie ring. Defaults to the kcal target.
   */
  kcalBudget?: number;
  /** Adds where each micro target comes from (DGE source or "Eigener Zielwert"). */
  showMicroSources?: boolean;
  defaultMicrosOpen?: boolean;
  /** Controlled state of "Weitere Nährstoffe" (with `onMicrosOpenChange`). */
  microsOpen?: boolean;
  onMicrosOpenChange?: (open: boolean) => void;
  className?: string;
}

/**
 * The one nutrient overview of the app (food page, saved meal, AI review, diary meal page, day
 * overview, reports): energy, the macro energy split as one bar, the three macros, and the micros
 * with their daily targets behind "Weitere Nährstoffe". The split bar is full, except in the day
 * mode of the item variant: there it fills only the share of the daily kcal target (capped at
 * full). Text uses ink tokens; macro colors only appear in dots and bars.
 */
export function NutrientBreakdown({
  nutrients,
  title,
  targets,
  variant = 'item',
  kcalBudget,
  showMicroSources = false,
  defaultMicrosOpen = false,
  microsOpen,
  onMicrosOpenChange,
  className,
}: NutrientBreakdownProps) {
  const id = useId();
  const [dayModeOn, setDayMode] = useState(false);
  const dayMode = variant === 'item' && dayModeOn;
  /** Macro bars measure against the daily target (day mode, or the day itself). */
  const relative = variant === 'day' || dayMode;
  const b = energyBreakdown(nutrients);
  const kcalOver = variant === 'day' && isOverTarget(b.kcal, kcalBudget ?? targets.kcal);
  const catalogRows = CATALOG.filter((c) => nutrients[c.code] !== undefined);

  const kcalText = (
    <>
      {/* Flex items drop their leading spaces (kept for the text content); `gap-1` spaces them. */}
      <span className={cn(kcalOver && 'text-over')}>{fmt0(b.kcal)}</span>
      {relative && <span className="text-lg font-medium text-muted-foreground"> / {fmt0(targets.kcal)}</span>}
      <span className="text-sm font-normal text-muted-foreground"> kcal</span>
    </>
  );

  return (
    <div className={cn('tabular', className)}>
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-semibold">{title}</span>
        <div className="text-right">
          {variant === 'item' ? (
            <button
              type="button"
              aria-pressed={dayMode}
              aria-describedby={dayMode ? `${id}-mode` : undefined}
              aria-label={`${fmt0(b.kcal)} kcal, Anteil am Tagesziel anzeigen`}
              onClick={() => setDayMode(!dayMode)}
              // 42 px to see; the `after:` area makes it 50 px to hit (design system E37).
              className="relative -mx-1.5 -my-0.5 inline-flex items-baseline gap-1 rounded-md bg-muted px-1.5 py-0.5 text-stat-lg leading-tight font-bold transition-colors hover:bg-foreground/10 focus-visible:ring-[3px] focus-visible:ring-focus-ring focus-visible:outline-none after:absolute after:inset-x-0 after:-inset-y-1 after:content-['']"
            >
              {kcalText}
            </button>
          ) : (
            <span className="inline-flex items-baseline gap-1 text-stat-lg leading-tight font-bold">
              {kcalText}
            </span>
          )}
          {dayMode && (
            <div id={`${id}-mode`} className="mt-0.5 text-xs text-muted-foreground">
              Anteil am Tagesziel
            </div>
          )}
        </div>
      </div>

      <EnergySplitBar breakdown={b} fill={dayMode && targets.kcal > 0 ? b.kcal / targets.kcal : undefined} />

      <ul className="grid gap-3">
        {MACRO_KEYS.map((k) => {
          const m = b.macros[k];
          const label = LABEL.get(MACRO_CODE[k])!;
          const target = targets[TARGET_G[k]];
          const over = relative && isOverTarget(m.grams, target);
          const tone = overToneOf(k);
          const grams = (
            <span className={cn('font-semibold', over ? OVER_TEXT[tone] : 'text-foreground')}>
              {fmtGrams(m.grams)}
            </span>
          );
          // The energy share is also in the split bar above: in a row with a target it is the part that
          // gives way on a narrow card (`@max-sm`), so label and values keep one line at 375 px.
          const parts: { text: string; narrow?: boolean }[] = dayMode
            ? [{ text: `/ ${fmtGrams(target)}` }, { text: fmtPercent(target > 0 ? m.grams / target : 0) }]
            : relative
              ? [
                  { text: `/ ${fmtGrams(target)}` },
                  { text: fmtPercent(m.percent / 100), narrow: true },
                  { text: `${fmt0(m.kcal)} kcal` },
                ]
              : [{ text: fmtPercent(m.percent / 100) }, { text: `${fmt0(m.kcal)} kcal` }];
          return (
            <li key={k} data-macro={k} className="@container">
              <div className="flex items-baseline justify-between gap-2 text-sm">
                {/* The label is never cut ("Kohlenhydrate" is the longest). */}
                <span className="flex shrink-0 items-center gap-1.5">
                  <span className={cn('size-2 shrink-0 rounded-full', MACRO_BG[k])} aria-hidden />
                  <span>{label}</span>
                </span>
                {/* On a narrow screen the line breaks between the parts, never inside one. */}
                <span className="min-w-0 text-right text-muted-foreground">
                  <span className="whitespace-nowrap">{grams}</span>
                  {parts.map((part, i) => (
                    <span key={i} className={cn(part.narrow && '@max-sm:hidden')}>
                      {i === 0 && (dayMode || relative) ? ' ' : ' · '}
                      <span className="whitespace-nowrap">{part.text}</span>
                    </span>
                  ))}
                </span>
              </div>
              {relative ? (
                <TargetBar
                  className="mt-1"
                  value={m.grams}
                  target={target}
                  color={MACRO_BG[k]}
                  overTone={tone}
                  label={label}
                  valueText={`${fmtGrams(m.grams)} von ${fmtGrams(target)}`}
                />
              ) : (
                <MacroShareBar macro={k} energy={m} />
              )}
            </li>
          );
        })}
      </ul>

      <Collapsible
        open={microsOpen}
        defaultOpen={defaultMicrosOpen}
        onOpenChange={onMicrosOpenChange}
        className="mt-2 border-t border-border/70 pt-1.5"
      >
        <DisclosureRow>Weitere Nährstoffe</DisclosureRow>
        <CollapsibleContent>
          <ul className="grid gap-3 pt-1 pb-1">
            {MICRO_NUTRIENTS.map((code) => (
              <MicroRow
                key={code}
                code={code}
                value={nutrients[code]}
                target={targets.micros[code]}
                showSource={showMicroSources}
              />
            ))}
          </ul>
          {catalogRows.length > DISPLAY_NUTRIENTS.length && (
            <Collapsible className="mt-2">
              <DisclosureRow>Alle {catalogRows.length} Nährstoffe</DisclosureRow>
              <CollapsibleContent>
                <KeyValueList size="xs">
                  {catalogRows.map((c) => (
                    <KeyValueRow key={c.code} label={c.de} value={fmtGrams(nutrients[c.code]!, c.unit)} />
                  ))}
                </KeyValueList>
              </CollapsibleContent>
            </Collapsible>
          )}
        </CollapsibleContent>
      </Collapsible>
    </div>
  );
}

/** Thin bar of one macro's share of the energy (item variant, custom food editor). */
export function MacroShareBar({
  macro,
  energy: m,
}: {
  macro: MacroKey;
  energy: ReturnType<typeof energyBreakdown>['macros'][MacroKey];
}) {
  return (
    <div
      className="relative mt-1 h-1.5 overflow-hidden rounded-full bg-muted"
      role="meter"
      aria-label={LABEL.get(MACRO_CODE[macro])}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={m.percent}
      aria-valuetext={`${fmtPercent(m.percent / 100)} der Energie, ${fmt0(m.kcal)} kcal`}
    >
      <div className={cn('h-full rounded-full', MACRO_BG[macro])} style={{ width: `${m.share * 100}%` }} />
    </div>
  );
}

/**
 * Stacked bar of the macro energy split. Without `fill` it is full when there are macros; `fill`
 * (share of the daily kcal target, day mode) fills only that part of the width, capped at full,
 * while the label names the real share.
 */
export function EnergySplitBar({
  breakdown: b,
  fill,
  className,
}: {
  breakdown: ReturnType<typeof energyBreakdown>;
  fill?: number;
  className?: string;
}) {
  const has = MACRO_KEYS.some((k) => b.macros[k].share > 0);
  const split = MACRO_KEYS.map(
    (k) => `${LABEL.get(MACRO_CODE[k])} ${fmtPercent(b.macros[k].percent / 100)}`,
  ).join(', ');
  const head =
    fill === undefined ? 'Energieverteilung' : `Energieverteilung, ${fmtPercent(fill)} des Tagesziels`;
  const label = has ? `${head}: ${split}` : `${head}: keine Makronährstoffe`;
  const part = fill === undefined ? 1 : Math.min(1, Math.max(0, fill));
  return (
    <div
      role="img"
      aria-label={label}
      className={cn('mt-2.5 mb-3.5 flex h-2 w-full overflow-hidden rounded-full bg-muted', className)}
    >
      <div
        data-part="fill"
        className="flex h-full overflow-hidden rounded-full"
        style={{ width: `${part * 100}%` }}
      >
        {has &&
          MACRO_KEYS.map((k) => (
            <div
              key={k}
              className={cn('h-full', MACRO_BG[k])}
              style={{ width: `${b.macros[k].share * 100}%` }}
            />
          ))}
      </div>
    </div>
  );
}

/** One micro with its daily target and bar (the custom food editor has its own `MicroFieldRow`). */
export function MicroRow({
  code,
  value,
  target,
  showSource = false,
}: {
  code: (typeof MICRO_NUTRIENTS)[number];
  value: number | undefined;
  target: ResolvedTargets['micros'][(typeof MICRO_NUTRIENTS)[number]];
  showSource?: boolean;
}) {
  const label = LABEL.get(code)!;
  const v = value ?? 0;
  const status = value === undefined ? null : microStatus(v, target);
  const goal = `${target.kind === 'min' ? 'von mind.' : 'von max.'} ${fmtGrams(target.grams)}`;
  const valueText = value === undefined ? 'keine Angabe' : `${fmtGrams(v)} ${goal}`;
  return (
    <li>
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="min-w-0">{label}</span>
        <span className="text-right whitespace-nowrap text-muted-foreground">
          <span className={cn('font-semibold', status === 'high' ? 'text-over' : 'text-foreground')}>
            {value === undefined ? NO_VALUE : fmtGrams(v)}
          </span>{' '}
          {goal}
        </span>
      </div>
      {target.kind === 'max' ? (
        // Maximums stack like the macros: grey up to the maximum, then red, then dark red.
        <TargetBar
          className="mt-1"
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
          className="mt-1"
          value={v}
          target={target.grams}
          color={status === 'ok' ? 'bg-good' : 'bg-foreground/40'}
          label={label}
          valueText={valueText}
        />
      )}
      {showSource && (
        <p className="mt-1 text-xs text-muted-foreground">
          {target.custom ? 'Eigener Zielwert' : MICRO_DEFAULTS[code].source}
        </p>
      )}
    </li>
  );
}
