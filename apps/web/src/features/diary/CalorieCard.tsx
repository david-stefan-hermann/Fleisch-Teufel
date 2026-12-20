import { get, N, type DaySummary } from '@ft/shared';
import { useState } from 'react';
import { FooterRow, RowButton, TextLink } from '@/components/tappable';
import { Section, SectionBody } from '@/components/Page';
import { CalorieRing } from '@/components/CalorieRing';
import { KeyValueList, KeyValueRow } from '@/components/KeyValueList';
import { MacroBars } from '@/components/MacroBars';
import { Badge } from '@/components/ui/badge';
import { NutrientBreakdown } from '@/components/NutrientBreakdown';
import { fmt0 } from '@/lib/format';

export function CalorieCard({
  summary,
  exerciseCredited,
}: {
  summary: DaySummary;
  exerciseCredited: boolean;
}) {
  const t = summary.targets;
  const [open, setOpenState] = useState(readOpen);
  const [sources, setSources] = useState(false);
  const setOpen = (o: boolean) => {
    setOpenState(o);
    writeOpen(o);
  };
  return (
    <Section aria-label="Kalorienübersicht des Tages">
      {/* The whole overview is the tap target that opens or closes the details (closed: the three target
          bars, open: the nutrient overview replaces them); the foot row is the same switch in words. */}
      <RowButton
        aria-expanded={open}
        aria-controls="day-details"
        onClick={() => setOpen(!open)}
        className="block p-4"
      >
        <CalorieOverview summary={summary} exerciseCredited={exerciseCredited} bars={!open} />
      </RowButton>
      {open && (
        <SectionBody id="day-details" divided className="gap-3">
          <NutrientBreakdown
            variant="day"
            nutrients={summary.food}
            targets={t}
            kcalBudget={summary.budgetKcal}
            showMicroSources={sources}
            defaultMicrosOpen
          />
          <TextLink tone="quiet" onClick={() => setSources(!sources)}>
            {sources ? 'Quellen ausblenden' : 'Woher kommen die Zielwerte?'}
          </TextLink>
        </SectionBody>
      )}
      <FooterRow icon="down" aria-expanded={open} aria-controls="day-details" onClick={() => setOpen(!open)}>
        {open ? 'Weniger' : 'Nährstoffe'}
      </FooterRow>
    </Section>
  );
}

/**
 * Ring, the rows Ziel/Essen/Training/Übrig and (with `bars`) the three macro target bars. Static
 * markup, also used by the shared day image.
 */
export function CalorieOverview({
  summary,
  exerciseCredited,
  bars = true,
}: {
  summary: DaySummary;
  exerciseCredited: boolean;
  bars?: boolean;
}) {
  const eaten = get(summary.food, N.kcal);
  const t = summary.targets;
  const over = summary.remainingKcal < 0;
  // Steps can count while trainings do not (and the other way round): the row shows what is credited.
  const nothingCredited = !exerciseCredited && summary.creditedKcal === 0;
  return (
    <>
      <div className="flex items-center gap-4">
        <CalorieRing eaten={eaten} budget={summary.budgetKcal} />
        <KeyValueList dense className="min-w-0 flex-1">
          <KeyValueRow label="Ziel" value={fmt0(t.kcal)} />
          <KeyValueRow label="Essen" value={`− ${fmt0(eaten)}`} />
          <KeyValueRow
            label={
              nothingCredited ? (
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  Training <Badge variant="muted">nicht angerechnet</Badge>
                </span>
              ) : (
                'Training'
              )
            }
            value={`+ ${fmt0(summary.creditedKcal)}`}
            tone={nothingCredited ? 'muted' : undefined}
          />
          <KeyValueRow
            label={over ? 'Zu viel' : 'Übrig'}
            value={fmt0(Math.abs(summary.remainingKcal))}
            strong
            tone={over ? 'over' : undefined}
          />
        </KeyValueList>
      </div>
      {bars && (
        <MacroBars
          className="mt-4"
          macros={[
            { key: 'protein', label: 'Protein', value: get(summary.food, N.protein), target: t.proteinG },
            { key: 'carbs', label: 'Kohlenhydrate', value: get(summary.food, N.carbs), target: t.carbsG },
            { key: 'fat', label: 'Fett', value: get(summary.food, N.fat), target: t.fatG },
          ]}
        />
      )}
    </>
  );
}

const OPEN_KEY = 'ft.diary.detailsOpen';

/** Per-device preference; storage may be unavailable (private mode), then it stays closed. */
function readOpen(): boolean {
  try {
    return localStorage.getItem(OPEN_KEY) === '1';
  } catch {
    return false;
  }
}

function writeOpen(open: boolean) {
  try {
    localStorage.setItem(OPEN_KEY, open ? '1' : '0');
  } catch {
    // ignore
  }
}
