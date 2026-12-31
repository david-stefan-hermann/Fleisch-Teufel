import { addDays, N, type ISODate } from '@ft/shared';
import { ChartLegend } from '@/components/ChartLegend';
import { CalendarHeatmap, HeatScale } from '@/components/desktop/CalendarHeatmap';
import { DashBody, DashCard } from '@/components/desktop/DashGrid';
import { usePeriod } from '@/components/desktop/period';
import { useStored } from '@/lib/deskStore';
import { BEFORE } from '@/components/desktop/words';
import { IconCheck } from '@/components/icons';
import { RangeSwitch } from '@/components/RangeSwitch';
import { Stat, StatGrid } from '@/components/StatGrid';
import { fmt0, fmtKcal, NO_VALUE } from '@/lib/format';
import { useDesk } from '../data/deskData';
import { factsOf, factText, goalsOf, hitsOf, SHOW, type Show } from './dayFacts';
import { STEP_GOAL } from './steps';

/** The colours of the diary's calendar: in the target, slightly over, over, far over, below. */
const VERDICT = [
  { color: 'var(--strip-ok)', label: 'im Ziel' },
  { color: 'var(--strip-over-1)', label: 'knapp drüber' },
  { color: 'var(--strip-over-2)', label: 'drüber' },
  { color: 'var(--strip-over-3)', label: 'weit drüber' },
  { color: 'var(--strip-under)', label: 'unter dem Ziel' },
] as const;
/** From none to all four goals: one colour, ever stronger. */
const HITS = [10, 28, 48, 72, 100].map((p) => `color-mix(in oklab, var(--good) ${p}%, var(--card))`);

/**
 * "Wie läuft es?": a year of days as a calendar with the page's period outlined, on the left the answer for it. The same
 * tile for one day as for 365. A click sets the period to that day, the same click again takes it back.
 */
export function DayMap() {
  const desk = useDesk();
  const { from, to, prev, compare, toggleDay } = usePeriod();
  const [show, setShow] = useStored<Show>('overview.map', 'all');
  const [first, second] = factsOf(desk, show, from, to);
  const before = compare && prev ? factsOf(desk, show, prev.from, prev.to)[0] : null;
  const isBudget = show === 'budget';
  const isAll = show === 'all';
  const color = show === 'protein' ? 'var(--protein)' : 'var(--exercise)';
  // The year up to today; a period further back moves the window with it.
  const year = addDays(desk.today, -364);
  const end = from >= year ? desk.today : to > addDays(from, 364) ? to : addDays(from, 364);
  const value = (d: ISODate): number | null => {
    const r = desk.rowByDate.get(d);
    if (!r) return null;
    if (isAll) return r.logged ? hitsOf(desk, r) : null;
    if (show === 'protein') return r.logged ? desk.nutrientOf(r, N.protein) / r.targetProteinG : null;
    if (show === 'training') return r.exerciseMinutes || null;
    if (show === 'steps') return r.steps;
    return r.logged ? desk.nutrientOf(r, N.kcal) : null;
  };
  const verdictColor = (d: ISODate) => {
    const m = desk.dayMarks().get(d);
    if (!m?.verdict) return null;
    return VERDICT[m.verdict === 'ok' ? 0 : m.verdict === 'under' ? 4 : m.level!]!.color;
  };
  const rowsOf = (d: ISODate) => {
    const r = desk.rowByDate.get(d);
    if (!r) return [{ label: SHOW.find((s) => s.value === show)!.label, value: NO_VALUE }];
    const eaten = desk.nutrientOf(r, N.kcal);
    const budget = desk.budgetOf(r);
    const left = budget - eaten;
    const food = (v: string) => (r.logged ? v : NO_VALUE);
    if (isAll)
      return goalsOf(desk).map((g) => ({
        label: g.label,
        value: (
          <span className="inline-flex items-center gap-1.5">
            {g.hit(r) === null ? NO_VALUE : g.text(r)}
            <IconCheck
              className={g.hit(r) ? 'size-4 text-good-text' : 'invisible size-4'}
              aria-label={g.hit(r) ? 'erreicht' : undefined}
            />
          </span>
        ),
      }));
    if (isBudget)
      return [
        { label: 'Gegessen', value: food(fmtKcal(eaten)) },
        { label: 'Budget', value: fmtKcal(budget) },
        { label: left < 0 ? 'Drüber' : 'Übrig', value: food(fmtKcal(Math.abs(left))) },
      ];
    if (show === 'protein')
      return [
        { label: 'Protein', value: food(`${fmt0(desk.nutrientOf(r, N.protein))}\u00a0g`) },
        { label: 'Ziel', value: `${fmt0(r.targetProteinG)}\u00a0g` },
      ];
    if (show === 'training')
      return [
        { label: 'Training', value: r.exerciseMinutes ? `${fmt0(r.exerciseMinutes)}\u00a0Min.` : NO_VALUE },
      ];
    return [{ label: 'Schritte', value: r.steps === null ? NO_VALUE : fmt0(r.steps) }];
  };
  return (
    <DashCard
      span={12}
      title="Wie läuft es?"
      action={
        <RangeSwitch
          label="Tage färben nach"
          options={SHOW}
          value={show}
          onChange={setShow}
          className="w-auto [&>button]:flex-auto [&>button]:px-4"
        />
      }
    >
      <DashBody className="grid-cols-[14rem_minmax(0,1fr)] items-start @max-[60rem]:grid-cols-[10rem_minmax(0,1fr)]">
        <StatGrid columns={1} className="text-left">
          <Stat
            align="start"
            size="lg"
            label={first.label}
            value={first.value}
            unit={first.unit}
            sub={[first.sub ?? (before ? `${BEFORE} ${factText(before)}` : '\u00a0')]}
          />
          <Stat
            align="start"
            label={second.label}
            value={second.value}
            unit={second.unit}
            sub={[second.sub ?? '\u00a0']}
          />
        </StatGrid>
        <div className="min-w-0">
          <CalendarHeatmap
            label={`Tage nach ${SHOW.find((s) => s.value === show)!.label}`}
            from={addDays(end, -364)}
            to={end}
            span={{ from, to }}
            value={value}
            format={isAll ? (v) => `${fmt0(v)} von 4 Zielen` : fmt0}
            fillOf={
              isAll
                ? (d) => {
                    const hits = value(d);
                    return hits === null ? null : HITS[hits]!;
                  }
                : isBudget
                  ? verdictColor
                  : undefined
            }
            rowsOf={rowsOf}
            steps={
              show === 'protein' ? [0.7, 0.85, 1] : show === 'steps' ? [STEP_GOAL, 9000, 12000] : undefined
            }
            color={color}
            rowHeight={28}
            // A day before the first record has nothing to show.
            onSelect={(d) => {
              if (d >= desk.firstDay) toggleDay(d);
            }}
            today={desk.today}
          />
          <div className="flex min-h-9 items-center pt-2 pl-6">
            {isAll ? (
              <ChartLegend
                layout="inline"
                items={HITS.map((color, i) => ({
                  key: String(i),
                  swatch: 'region',
                  color,
                  opacity: 1,
                  label: i === 4 ? '4 Ziele' : String(i),
                }))}
              />
            ) : isBudget ? (
              <ChartLegend
                layout="inline"
                items={VERDICT.map((v) => ({
                  key: v.label,
                  swatch: 'region',
                  color: v.color,
                  opacity: 1,
                  label: v.label,
                }))}
              />
            ) : (
              <HeatScale color={color} />
            )}
          </div>
        </div>
      </DashBody>
    </DashCard>
  );
}
