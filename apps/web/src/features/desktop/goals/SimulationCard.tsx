import { addDays, bmi, currentWeeklyRate, goalKindOf } from '@ft/shared';
import { useState } from 'react';
import { DashBody, DashCard } from '@/components/desktop/DashGrid';
import { TimeChart } from '@/components/desktop/TimeChart';
import { Field } from '@/components/Field';
import { NumberField } from '@/components/NumberField';
import { EmptyState } from '@/components/Page';
import { RangeSwitch } from '@/components/RangeSwitch';
import { Stat, StatGrid } from '@/components/StatGrid';
import { Button } from '@/components/ui/button';
import { fmt0, fmt1, fmtDate, NO_VALUE } from '@/lib/format';
import { FORECAST_COLOR } from '@/lib/weightChart';
import { useDesk } from '../data/deskData';
import { useShell } from '../frame/shellContext';
import { signed } from '../overview/values';
import { RATE, simulate } from './simulate';

const LOSE = [
  { value: '0', label: 'Halten' },
  { value: '0.25', label: '0,25 %' },
  { value: '0.5', label: '0,5 %' },
  { value: '0.75', label: '0,75 %' },
] as const;
/** Muscle is built slower than fat is lost. */
const GAIN = [
  { value: '0', label: 'Halten' },
  { value: '0.1', label: '0,1 %' },
  { value: '0.25', label: '0,25 %' },
  { value: '0.5', label: '0,5 %' },
] as const;
const CLAMPED = { deficit: 'Defizit begrenzt', minimum: 'Untergrenze' } as const;

/** Only to try out: begins at the goal that applies, saves nothing and touches no other card. */
export function SimulationCard({ kg, goalKcal }: { kg: number | null; goalKcal: number | null }) {
  const desk = useDesk();
  const { openWeight } = useShell();
  const need = desk.expenditureNow;
  return (
    <DashCard span={7} title="Simulation">
      {kg !== null && need ? (
        // Another goal begins with its own rate.
        <TryOut key={goalKindOf(desk.settings)} kg={kg} need={need} goalKcal={goalKcal} />
      ) : kg === null ? (
        <EmptyState title="Noch kein Gewicht eingetragen">
          <Button onClick={openWeight}>Gewicht eintragen</Button>
        </EmptyState>
      ) : (
        <EmptyState title="Noch zu wenig Daten" />
      )}
    </DashCard>
  );
}

function TryOut({
  kg,
  need,
  goalKcal,
}: {
  kg: number;
  need: { kcal: number; uncertaintyKcal: number };
  goalKcal: number | null;
}) {
  const desk = useDesk();
  const { settings: s, today, credit } = desk;
  const gains = goalKindOf(s).startsWith('gain');
  const [typed, setRate] = useState<number | null>(() => Math.abs(currentWeeklyRate(s, kg)));
  const wrong = typed === null || typed < RATE.min || typed > RATE.max;
  // While the field holds no rate the last one stays on the screen, pale figures would jump.
  const [last, setLast] = useState(typed ?? 0);
  if (!wrong && typed !== last) setLast(typed);
  const rate = wrong ? last : typed;
  const rateOf = (percent: string) => Math.round(Number(percent) * kg) / 100;
  const tempo = gains ? GAIN : LOSE;
  const target = s.targetWeightKg;
  const plan = simulate({
    today,
    kg: desk.trendOn(today) ?? kg,
    way: gains ? 1 : -1,
    rate,
    need,
    currentKcal: goalKcal,
    targetKg: target,
    sex: s.sex,
    bmi: s.heightCm === null ? null : bmi(kg, s.heightCm),
  });
  const movement = credit.exercise || credit.steps ? desk.energyIn(addDays(today, -27), today)?.movement : 0;
  return (
    <>
      <DashBody>
        <NumberField
          label={gains ? 'Zunahme pro Woche' : 'Abnahme pro Woche'}
          unit="kg"
          decimals={2}
          value={typed}
          onValueChange={setRate}
          error={wrong ? 'Zwischen 0 und 1,5 kg' : null}
          deferError
        />
        <Field label="Tempo pro Woche, vom Körpergewicht">
          <RangeSwitch
            label="Tempo pro Woche"
            options={tempo}
            value={tempo.find((t) => Math.abs(rateOf(t.value) - rate) < 0.006)?.value ?? null}
            onChange={(v) => setRate(rateOf(v))}
          />
        </Field>
        <StatGrid columns={3}>
          <Stat
            align="start"
            size="lg"
            label="Kalorien am Tag"
            value={fmt0(plan.kcal)}
            unit="kcal"
            sub={
              plan.clamped ? (
                <span className="text-warn-text">{CLAMPED[plan.clamped]}</span>
              ) : (
                `${signed(plan.kcal - need.kcal, 'kcal')} zum Bedarf`
              )
            }
          />
          <Stat
            align="start"
            label="Mit Bewegung"
            value={movement === undefined ? NO_VALUE : fmt0(plan.kcal + movement)}
            unit={movement === undefined ? undefined : 'kcal'}
            sub={movement === undefined ? undefined : `Bewegung Ø ${fmt0(movement)}\u00a0kcal am Tag`}
          />
          <Stat
            align="start"
            label={target === null ? 'Zielgewicht erreicht' : `${fmt1(target)}\u00a0kg erreicht`}
            value={plan.reached ? fmtDate(plan.reached) : NO_VALUE}
            sub={
              target === null
                ? 'kein Zielgewicht'
                : plan.span &&
                  `${fmtDate(plan.span.from)} bis ${plan.span.to ? fmtDate(plan.span.to) : 'offen'}`
            }
          />
        </StatGrid>
      </DashBody>
      <TimeChart
        label="Gewicht bei diesem Tempo"
        from={today}
        to={plan.end}
        today={today}
        legend="always"
        panels={[
          {
            key: 'kg',
            title: 'Gewicht',
            unit: 'kg',
            // As high as "Körper und Ziel" beside it.
            height: 410,
            format: fmt1,
            series: [
              {
                key: 'new',
                label: 'Dieses Tempo',
                color: `var(${FORECAST_COLOR})`,
                kind: 'line',
                values: plan.course,
              },
              ...(plan.currentCourse
                ? [
                    {
                      key: 'now',
                      label: 'Mit den jetzigen Zielen',
                      color: 'var(--muted-foreground)',
                      kind: 'dash' as const,
                      values: plan.currentCourse,
                    },
                  ]
                : []),
            ],
          },
        ]}
      />
    </>
  );
}
