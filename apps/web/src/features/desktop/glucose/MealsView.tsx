import type { ISODate } from '@ft/shared';
import { useMemo, useState } from 'react';
import { ChartLegend } from '@/components/ChartLegend';
import { ChoiceChips } from '@/components/ChoiceChips';
import { DashBody, DashCard } from '@/components/desktop/DashGrid';
import { DataTable } from '@/components/desktop/DataTable';
import { withEarlier } from '@/components/desktop/earlier';
import { GlucoseChart, type GlucoseCurve } from '@/components/desktop/GlucoseChart';
import { SelectionMenu } from '@/components/desktop/SelectionMenu';
import { EmptyPlace } from '@/components/EmptyPlace';
import { useStored } from '@/lib/deskStore';
import { fmt0, fmtDayDot } from '@/lib/format';
import { useDesk } from '../data/deskData';
import { mealNamesOf } from '../shared/mealNames';
import type { MealCurve } from './meals';
import { AFTER, BEFORE, topOf } from './readings';
import { useGlucoseRange } from './useGlucoseRange';
import { grams, LEGEND, mealColumns } from './words';

const COLUMNS = mealColumns('name');
/** So many rows fill the table. */
const LEAST = 11;
const TICKS = Array.from({ length: (AFTER + BEFORE) / 30 + 1 }, (_, i) => i * 30 - BEFORE);
const sinceStart = (m: number) => (m === 0 ? 'Beginn' : `${m > 0 ? '+' : ''}${fmt0(m)}\u00a0Min.`);

/** The same meal on different days: the curves from its beginning on (9.10), below them the meals (9.11). */
export function MealsView({
  meals: all,
  from,
  picked,
  onMeal,
}: {
  /** The meals up to the end of the period, some from before it too; oldest first. */
  meals: readonly MealCurve[];
  from: ISODate;
  picked: string | null;
  onMeal: (m: MealCurve) => void;
}) {
  const desk = useDesk();
  const range = useGlucoseRange();
  const [stored, setName] = useStored<string>('glucose.meal', '');
  const [marked, setMarked] = useState<ReadonlySet<string>>(new Set());
  const [lit, setLit] = useState<string | null>(null);
  const names = useMemo(
    () =>
      mealNamesOf(
        desk,
        [...all].reverse().map((m) => m.name),
      ),
    [desk, all],
  );
  const name = names.includes(stored) ? stored : names[0]!;
  const same = useMemo(() => all.filter((m) => m.name === name), [all, name]);
  const list = useMemo(() => same.filter((m) => m.date >= from), [same, from]);
  const table = useMemo(
    () =>
      withEarlier({
        rows: [...same].reverse(),
        dateOf: (m) => m.date,
        from,
        least: LEAST,
        columns: COLUMNS,
      }),
    [same, from],
  );
  // What the table no longer shows is not marked either.
  const keys = useMemo(
    () => new Set(table.rows.filter((m) => marked.has(m.id)).map((m) => m.id)),
    [table, marked],
  );
  const shown = useMemo(
    () => (keys.size ? table.rows.filter((m) => keys.has(m.id)) : list).filter((m) => m.points.length),
    [keys, table, list],
  );
  const curves = useMemo(
    () =>
      shown.map((m): GlucoseCurve => ({
        key: m.id,
        label: `${fmtDayDot(m.date)} ${grams(m.carbs)}\u00a0g KH`,
        points: m.points,
        look: 'thin',
      })),
    [shown],
  );
  const top = topOf(
    shown.reduce((max, m) => m.points.reduce((a, p) => Math.max(a, p.mmol), max), 0),
    range,
  );
  const few = shown.length <= 3;
  const active = lit ?? (shown.some((m) => m.id === picked) ? picked : null);
  return (
    <>
      <DashCard
        span={12}
        title="Mahlzeiten im Vergleich"
        subtitle={`ab Beginn, ${fmt0(shown.length)} von ${fmt0(list.length)}`}
      >
        <DashBody className="pt-0">
          <ChoiceChips
            label="Mahlzeit"
            className="mb-1"
            options={names.map((n) => ({ value: n, label: n }))}
            value={name}
            onChange={(v) => {
              if (v === null) return;
              setName(v);
              setMarked(new Set());
            }}
          />
          <EmptyPlace note={shown.length ? null : 'Keine Werte zu dieser Mahlzeit in diesem Zeitraum'}>
            <GlucoseChart
              label="Blutzucker ab Beginn der Mahlzeit"
              curves={curves}
              range={range.mmol}
              top={top}
              from={-BEFORE}
              to={AFTER}
              ticks={TICKS}
              formatX={sinceStart}
              noTime="kein Zeitpunkt"
              height={300}
              highlighted={active ?? (few ? (shown[0]?.id ?? null) : null)}
              onHighlight={setLit}
              onPick={(id) => onMeal(shown.find((m) => m.id === id)!)}
            />
            <ChartLegend
              layout="inline"
              items={[{ ...LEGEND.curve, label: 'Eine Mahlzeit' }, LEGEND.range(range)]}
            />
          </EmptyPlace>
        </DashBody>
      </DashCard>
      <DashCard
        span={12}
        title={name}
        subtitle={keys.size ? 'nur die gewählten im Diagramm' : undefined}
        action={<SelectionMenu count={keys.size} onClear={() => setMarked(new Set())} items={[]} />}
      >
        <DataTable
          key={name}
          empty="Keine Mahlzeiten mit Werten"
          label="Mahlzeiten"
          {...table}
          rowKey={(m) => m.id}
          rowLabel={(m) => `${m.name} am ${fmtDayDot(m.date)}`}
          maxHeight="28rem"
          steady
          selected={picked}
          onOpen={onMeal}
          selection={{ keys, onChange: setMarked }}
        />
      </DashCard>
    </>
  );
}
