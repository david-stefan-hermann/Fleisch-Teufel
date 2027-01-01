import type { Expenditure, ISODate } from '@ft/shared';
import { Link } from '@tanstack/react-router';
import { Footnote } from '@/components/Footnote';
import { KeyValueList, KeyValueRow } from '@/components/KeyValueList';
import { SectionBody } from '@/components/Page';
import { DisclosureRow, FooterRow } from '@/components/tappable';
import { Collapsible, CollapsibleContent } from '@/components/ui/collapsible';
import { holdFooter, waterSentence } from '@/features/more/creatine';
import { fmt0, fmtDate } from '@/lib/format';

/** The foot of "Bedarf am Tag": what went into the measured value, and the creatine phase that holds a suggestion back. */
export function NeedCalculation({
  state,
  today,
  start = true,
}: {
  state: Expenditure;
  today: ISODate;
  /** With "Startwert", the value of the formula the model began with; a computer shows that nowhere. */
  start?: boolean;
}) {
  const { estimate: est, hold } = state;
  return (
    <>
      {est && (
        <Collapsible className="border-t border-border/70">
          <DisclosureRow className="px-4">Berechnung</DisclosureRow>
          <CollapsibleContent>
            <SectionBody className="gap-2 pt-0">
              <KeyValueList dense>
                <KeyValueRow label="Gegessen" value={`Ø ${fmt0(est.intakeAvg)} kcal`} />
                {est.exerciseAvg > 0 && (
                  <KeyValueRow label="Training" value={`Ø ${fmt0(est.exerciseAvg)} kcal`} />
                )}
                <KeyValueRow label="Vollständige Tage" value={fmt0(state.completeDays)} />
                <KeyValueRow label="Wiegungen" value={fmt0(state.weighIns)} />
                <KeyValueRow label="Seit" value={fmtDate(state.from!)} />
                {start && <KeyValueRow label="Startwert" value={`${fmt0(est.startKcal)} kcal`} />}
              </KeyValueList>
              {state.phases.length > 0 && <Footnote>{waterSentence(state.phases, today)}</Footnote>}
            </SectionBody>
          </CollapsibleContent>
        </Collapsible>
      )}
      {hold && (
        <FooterRow icon="right" asChild>
          <Link to="/settings/creatine">
            <span>{holdFooter(hold, today)}</span>
          </Link>
        </FooterRow>
      )}
    </>
  );
}
