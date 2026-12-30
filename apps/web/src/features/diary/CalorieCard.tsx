import { get, N, type DaySummary } from '@ft/shared';
import { useState } from 'react';
import { DisclosureRow, RowButton, TextLink } from '@/components/tappable';
import { Collapsible, CollapsibleContent } from '@/components/ui/collapsible';
import { Section, SectionBody } from '@/components/Page';
import { CalorieRing } from '@/components/CalorieRing';
import { KeyValueList, KeyValueRow } from '@/components/KeyValueList';
import { MacroBars } from '@/components/MacroBars';
import { NutrientBreakdown } from '@/components/NutrientBreakdown';
import { fmt0 } from '@/lib/format';

export function CalorieCard({
  summary,
  exerciseCredited,
}: {
  summary: DaySummary;
  exerciseCredited: boolean;
}) {
  const [open, setOpenState] = useState(readOpen);
  const [microsOpen, setMicrosOpen] = useState(true);
  const [sources, setSources] = useState(false);
  const setOpen = (o: boolean) => {
    setOpenState(o);
    writeOpen(o);
  };
  return (
    <Section aria-label="Kalorienübersicht des Tages">
      <Collapsible open={open} onOpenChange={setOpen}>
        {/* The whole overview is the tap target that opens or closes the details (the three target bars stay
            in both states, so the row never moves); the "Nährstoffe" row under it is the same
            switch in words and keeps its place above what it opens, like "Weitere Nährstoffe". */}
        <RowButton
          aria-expanded={open}
          aria-controls="day-details"
          onClick={() => setOpen(!open)}
          className="block p-4"
        >
          <CalorieOverview summary={summary} exerciseCredited={exerciseCredited} />
        </RowButton>
        <DisclosureRow className="border-t border-border/70 px-4">Nährstoffe</DisclosureRow>
        <CollapsibleContent>
          <SectionBody id="day-details" className="gap-3 pt-1">
            <NutrientBreakdown
              variant="day"
              nutrients={summary.food}
              // The kcal are measured and coloured at the budget, like the ring above and "Ø pro Tag" of the reports.
              targets={{ ...summary.targets, kcal: summary.budgetKcal }}
              kcalOver={summary.over}
              showMicroSources={sources}
              microsOpen={microsOpen}
              onMicrosOpenChange={setMicrosOpen}
            />
            {/* Belongs to the micro targets: only while "Weitere Nährstoffe" is open, right under them. */}
            {microsOpen && (
              <TextLink tone="quiet" onClick={() => setSources(!sources)}>
                {sources ? 'Quellen ausblenden' : 'Woher kommen die Zielwerte?'}
              </TextLink>
            )}
          </SectionBody>
        </CollapsibleContent>
      </Collapsible>
    </Section>
  );
}

/**
 * Ring, the rows Ziel/Essen/Training/Übrig and the three macro target bars. Static
 * markup, also used by the shared day image.
 */
export function CalorieOverview({
  summary,
  exerciseCredited,
}: {
  summary: DaySummary;
  exerciseCredited: boolean;
}) {
  const eaten = get(summary.food, N.kcal);
  const t = summary.targets;
  // Steps can count while trainings do not (and the other way round): the row shows what is credited.
  const nothingCredited = !exerciseCredited && summary.creditedKcal === 0;
  return (
    <>
      <div className="flex items-center gap-4">
        <CalorieRing eaten={eaten} budget={summary.budgetKcal} over={summary.over} />
        <KeyValueList dense className="min-w-0 flex-1">
          <KeyValueRow label="Ziel" value={fmt0(t.kcal)} />
          <KeyValueRow label="Essen" value={`− ${fmt0(eaten)}`} />
          {/* The state of the crediting is the figure: "+ 0" grey while nothing counts, no badge. */}
          <KeyValueRow
            label="Training"
            value={`+ ${fmt0(summary.creditedKcal)}`}
            tone={nothingCredited ? 'muted' : undefined}
          />
          <KeyValueRow
            label={summary.remainingKcal < 0 ? 'Zu viel' : 'Übrig'}
            value={fmt0(Math.abs(summary.remainingKcal))}
            strong
            tone={summary.over ? 'over' : undefined}
          />
        </KeyValueList>
      </div>
      <MacroBars
        className="mt-4"
        macros={[
          { key: 'protein', label: 'Protein', value: get(summary.food, N.protein), target: t.proteinG },
          { key: 'carbs', label: 'Kohlenhydrate', value: get(summary.food, N.carbs), target: t.carbsG },
          { key: 'fat', label: 'Fett', value: get(summary.food, N.fat), target: t.fatG },
        ]}
      />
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
