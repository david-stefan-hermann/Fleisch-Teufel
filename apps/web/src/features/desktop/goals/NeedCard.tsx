import { DashBody, DashCard } from '@/components/desktop/DashGrid';
import { ofAvg } from '@/components/desktop/words';
import { Stat, StatGrid } from '@/components/StatGrid';
import { missingSub } from '@/features/goals/missingData';
import { NeedCalculation } from '@/features/goals/NeedCalculation';
import { TargetSuggestion, useSuggestionPause } from '@/features/goals/TargetSuggestion';
import { fmt0, NO_VALUE } from '@/lib/format';
import { useDesk } from '../data/deskData';

/** Whether the need holds the training: it does while training is not credited on the budget. */
export const needWords = (creditsTraining: boolean) => (creditsTraining ? 'ohne Training' : 'mit Training');

/**
 * The one need everything is calculated with, the goal beside it, and the suggestion of "Bedarf am Tag" on the phone;
 * `settle` asks about unsaved goals before that is taken.
 */
export function NeedCard({
  kg,
  goalKcal,
  settle,
}: {
  kg: number | null;
  goalKcal: number | null;
  settle: () => Promise<boolean>;
}) {
  const desk = useDesk();
  const { today, settings, goals } = desk;
  const state = desk.expenditureStateOn(today);
  const est = state.estimate;
  const dismissedUntil = useSuggestionPause();
  const below = est && goalKcal !== null ? Math.round(est.kcal - goalKcal) : null;
  return (
    <DashCard span={12} title="Bedarf am Tag" subtitle={needWords(desk.credit.exercise)}>
      <DashBody>
        <StatGrid columns={2}>
          <Stat
            align="start"
            size="lg"
            label="Bedarf"
            value={est ? fmt0(est.kcal) : NO_VALUE}
            unit={est ? `kcal${est.uncertaintyKcal > 0 ? ` ± ${fmt0(est.uncertaintyKcal)}` : ''}` : undefined}
            sub={est ? 'aus Essen und Gewicht' : missingSub(state)}
          />
          <Stat
            align="start"
            size="lg"
            label={ofAvg('Ziel')}
            value={goalKcal === null ? NO_VALUE : fmt0(goalKcal)}
            unit={goalKcal === null ? undefined : 'kcal'}
            sub={
              goalKcal === null
                ? 'Noch keine Ziele'
                : below === null
                  ? undefined
                  : below === 0
                    ? 'wie der Bedarf'
                    : `${fmt0(Math.abs(below))}\u00a0kcal ${below < 0 ? 'über' : 'unter'} dem Bedarf`
            }
          />
        </StatGrid>
        {dismissedUntil !== undefined && (
          <TargetSuggestion
            state={state}
            today={today}
            settings={settings}
            goals={goals}
            weightKg={kg}
            dismissedUntil={dismissedUntil}
            settle={settle}
          />
        )}
      </DashBody>
      <NeedCalculation state={state} today={today} start={false} />
    </DashCard>
  );
}
