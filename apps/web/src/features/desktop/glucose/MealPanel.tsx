import { N } from '@ft/shared';
import { useNavigate } from '@tanstack/react-router';
import { useMemo } from 'react';
import { DetailBlock, DetailPanel } from '@/components/desktop/DetailPanel';
import { GlucoseChart } from '@/components/desktop/GlucoseChart';
import { EmptyPlace } from '@/components/EmptyPlace';
import { IconDiary } from '@/components/icons';
import { KeyValueList, KeyValueRow } from '@/components/KeyValueList';
import { Button } from '@/components/ui/button';
import { fmt0, fmtGrams, fmtKcal, fmtTime, fmtWeekdayDot, NO_VALUE } from '@/lib/format';
import { knownSum, type MealCurve } from './meals';
import { AFTER, BEFORE, topOf } from './readings';
import { useGlucoseRange } from './useGlucoseRange';
import { withMmol } from './words';

const TICKS = Array.from({ length: AFTER / 60 + 1 }, (_, i) => i * 60);
const minutes = (m: number) => (m > 0 ? `+${fmt0(m)}` : fmt0(m));
const known = (g: number | null | undefined) => (g == null ? NO_VALUE : fmtGrams(g));

/** The window of a meal: the three hours after it and what was eaten. */
export function MealPanel({
  meal: m,
  onClose,
  onDay,
}: {
  meal: MealCurve;
  onClose: () => void;
  /** Missing where its day already shows. */
  onDay?: () => void;
}) {
  const navigate = useNavigate();
  const range = useGlucoseRange();
  const curves = useMemo(
    () => [{ key: m.id, label: 'Blutzucker', points: m.points, look: 'main' as const }],
    [m.id, m.points],
  );
  return (
    <DetailPanel
      className="sm:max-w-2xl"
      title={m.name}
      subtitle={`${fmtWeekdayDot(m.date)}, ${fmtTime(m.at)}`}
      onClose={onClose}
      footer={
        <>
          {onDay && <Button onClick={onDay}>Tag zeigen</Button>}
          <Button
            variant={onDay ? 'outline' : 'default'}
            onClick={() => void navigate({ to: '/', search: { date: m.date } })}
          >
            <IconDiary aria-hidden />
            Im Tagebuch öffnen
          </Button>
        </>
      }
    >
      <DetailBlock title={`${AFTER / 60} Stunden danach`} meta="mmol/l, Minuten ab Beginn">
        <EmptyPlace note={m.points.length ? null : 'Keine Werte'} className="-mx-2">
          <GlucoseChart
            label="Verlauf nach der Mahlzeit"
            curves={curves}
            range={range.mmol}
            top={topOf(
              m.points.reduce((max, p) => Math.max(max, p.mmol), 0),
              range,
            )}
            from={-BEFORE}
            to={AFTER}
            ticks={TICKS}
            formatX={minutes}
            noTime="kein Zeitpunkt"
            height={150}
          />
        </EmptyPlace>
        <KeyValueList dense className="mt-2">
          <KeyValueRow label="Zu Beginn" value={withMmol(m.start)} />
          <KeyValueRow
            label="Höchster Wert"
            value={m.peak ? `${withMmol(m.peak.mmol)} nach ${fmt0(m.peak.min)}\u00a0Min.` : NO_VALUE}
          />
          <KeyValueRow label={`Nach ${AFTER / 60} Stunden`} value={withMmol(m.end)} />
        </KeyValueList>
      </DetailBlock>
      <DetailBlock title="Gegessen" meta={fmtKcal(m.kcal)}>
        <KeyValueList dense>
          {m.entries.map((e) => (
            <KeyValueRow
              key={e.id}
              label={e.name}
              value={
                <>
                  {e.grams !== null && (
                    <span className="text-xs font-normal text-muted-foreground">{fmtGrams(e.grams)}, </span>
                  )}
                  {known(e.nutrients[N.carbs])}&nbsp;KH
                </>
              }
            />
          ))}
        </KeyValueList>
        <KeyValueList dense className="mt-2">
          <KeyValueRow strong label="Kohlenhydrate" value={known(knownSum(m.entries, N.carbs))} />
          <KeyValueRow label="davon Zucker" value={known(knownSum(m.entries, N.sugar))} />
          <KeyValueRow label="Ballaststoffe" value={known(knownSum(m.entries, N.fiber))} />
          <KeyValueRow label="Protein" value={known(knownSum(m.entries, N.protein))} />
          <KeyValueRow label="Fett" value={known(knownSum(m.entries, N.fat))} />
        </KeyValueList>
      </DetailBlock>
    </DetailPanel>
  );
}
