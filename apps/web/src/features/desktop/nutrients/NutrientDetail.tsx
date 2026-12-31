import { N, type DailyRow } from '@ft/shared';
import { useState } from 'react';
import { DetailBlock, DetailPanel } from '@/components/desktop/DetailPanel';
import { grainNote } from '@/components/desktop/grain';
import { GrainSwitch } from '@/components/desktop/GrainSwitch';
import { usePeriod } from '@/components/desktop/period';
import { RankBars } from '@/components/desktop/RankBars';
import { TimeChart } from '@/components/desktop/TimeChart';
import { AVG_DAY, BEFORE, ofAvg } from '@/components/desktop/words';
import { Footnote } from '@/components/Footnote';
import { KeyValueList, KeyValueRow } from '@/components/KeyValueList';
import { EmptyState } from '@/components/Page';
import { RangeSwitch } from '@/components/RangeSwitch';
import { Stat, StatGrid } from '@/components/StatGrid';
import { fmt0, NO_VALUE } from '@/lib/format';
import { useDesk } from '../data/deskData';
import { useShell } from '../frame/shellContext';
import { nutrientMeasure, sumOf } from '../shared/measures';
import {
  countedDays,
  dayState,
  fmtNutrient,
  isSparse,
  knownShare,
  roomOf,
  sourceText,
  withNutrientUnit,
  type NutrientRow,
} from '../shared/nutrients';
import { barsPanel, kcalPanel } from '../shared/panels';

const BY = [
  { value: 'eaten', label: 'Gegessen' },
  { value: 'dense', label: 'Je 100 g' },
] as const;
const LIST = 8;

/** One nutrient: its mean against the target, the foods it comes from, over time, and the days. */
export function NutrientDetail({ row }: { row: NutrientRow }) {
  const desk = useDesk();
  const { openPhone, openLog } = useShell();
  const { from, to, prev, compare, grain } = usePeriod();
  const [by, setBy] = useState<(typeof BY)[number]['value']>('eaten');
  const d = row.d;
  const known = countedDays(desk, from, to);
  const sparse = isSparse(d);

  const uses = desk.foodUse(from, to, d.code).filter((u) => u.of(d.code) > 0);
  const total = sumOf(uses.map((u) => u.of(d.code)));
  const logged = desk.rowsIn(from, to).filter((r) => r.logged).length || 1;
  const eaten = uses.slice(0, LIST).map((u) => ({
    key: u.foodId,
    label: u.name,
    value: u.of(d.code),
    text: withNutrientUnit(d, u.of(d.code) / logged),
    share: `${fmt0((u.of(d.code) / total) * 100)}\u00a0%`,
  }));
  // The density of what was eaten; entries without a weight say none.
  const dense = uses
    .filter((u) => u.grams > 0)
    .map((u) => ({ use: u, per100: (u.of(d.code) / u.grams) * 100 }))
    .sort((a, b) => b.per100 - a.per100)
    .slice(0, LIST)
    .map(({ use, per100 }) => ({
      key: use.foodId,
      label: use.name,
      value: per100,
      text: withNutrientUnit(d, per100),
    }));
  const list = by === 'eaten' ? eaten : dense;
  const three = sumOf(eaten.slice(0, 3).map((e) => e.value)) / (total || 1);
  // A food of the database opens its page; a quick entry has none, its name is searched.
  const ids = new Set(desk.rowsIn(from, to).flatMap((r) => desk.entriesOf(r.date).map((e) => e.foodId)));
  const open = (key: string) =>
    ids.has(key) ? openPhone({ to: '/food/$foodId', params: { foodId: key } }) : openLog(key);

  const course = { from, to, grain, prev, compare };
  const measure = nutrientMeasure(d);
  const withData = (r: DailyRow) => !sparse || knownShare(desk, [r], [d.code]) > 0;
  const panel = {
    ...(d.code === N.kcal
      ? kcalPanel(desk, course, 130)
      : barsPanel(desk, { ...measure, of: (x, r) => (withData(r) ? measure.of(x, r) : null) }, course, 130)),
    title: grain === 'hour' ? 'Stand des Tages' : grainNote(grain),
    note: undefined,
  };

  const mean = (code: string) => sumOf(known.map((r) => desk.nutrientOf(r, code))) / (known.length || 1);
  const [protein, carbs, fat] = [mean(N.protein), mean(N.carbs), mean(N.fat)];
  const energy = 4 * protein + 4 * carbs + 9 * fat;
  const states = known.map((r) => dayState(desk, d, r));
  const count = (state: string) => states.filter((s) => s === state).length;
  const room = roomOf(desk, d);
  const amount = row.days && row.known !== 0;

  return (
    <DetailPanel title={d.label} subtitle={d.group}>
      <DetailBlock>
        <StatGrid columns={2}>
          <Stat
            align="start"
            size="lg"
            label={from === to ? 'Gegessen' : AVG_DAY}
            value={amount ? fmtNutrient(row.mean) : NO_VALUE}
            unit={amount ? d.unit : undefined}
            sub={compare && row.before ? `${BEFORE} ${fmtNutrient(row.before)}` : '\u00a0'}
          />
          <Stat
            align="start"
            label={
              d.kind === 'goal'
                ? from === to
                  ? 'Ziel'
                  : ofAvg('Ziel')
                : d.kind === 'min'
                  ? 'Mindestens'
                  : 'Höchstens'
            }
            value={row.target === null ? NO_VALUE : fmtNutrient(row.target)}
            unit={row.target === null ? undefined : d.unit}
            sub={row.share === null || !row.days ? undefined : `${fmt0(row.share * 100)}\u00a0% davon`}
          />
        </StatGrid>
        <div className="mt-2 grid gap-1">
          <Footnote>{sourceText(desk, d, to)}</Footnote>
          {row.known !== null && row.days > 0 && (
            <Footnote>{fmt0(row.known * 100)}&nbsp;% der gegessenen kcal mit Angaben</Footnote>
          )}
        </div>
      </DetailBlock>
      {d.code === N.kcal && energy > 0 && (
        <DetailBlock title="Energie aus">
          <KeyValueList dense>
            <KeyValueRow label="Protein" value={`${fmt0(((4 * protein) / energy) * 100)}\u00a0%`} />
            <KeyValueRow label="Kohlenhydrate" value={`${fmt0(((4 * carbs) / energy) * 100)}\u00a0%`} />
            <KeyValueRow label="Fett" value={`${fmt0(((9 * fat) / energy) * 100)}\u00a0%`} />
          </KeyValueList>
        </DetailBlock>
      )}
      <DetailBlock title="Lebensmittel" meta={by === 'eaten' && from !== to ? AVG_DAY : undefined}>
        <RangeSwitch label="Lebensmittel nach" options={BY} value={by} onChange={setBy} className="mb-2" />
        {list.length ? (
          <RankBars className="-mx-2" color={d.color} items={list} onPick={open} />
        ) : (
          <EmptyState compact title="Keine Angaben" />
        )}
        {by === 'eaten' && uses.length > 3 && (
          <KeyValueList dense className="mt-2">
            <KeyValueRow label="Anteil der ersten drei" value={`${fmt0(three * 100)}\u00a0%`} />
          </KeyValueList>
        )}
      </DetailBlock>
      <DetailBlock title="Verlauf">
        <GrainSwitch className="mb-2 w-full [&>button]:px-1" />
        <div className="-mx-3">
          <TimeChart label={`Verlauf ${d.label}`} from={from} to={to} panels={[panel]} legend="always" />
        </div>
      </DetailBlock>
      {row.met !== null && (
        <DetailBlock title="Tage">
          <KeyValueList dense>
            <KeyValueRow
              label={
                room.above
                  ? room.below === room.above
                    ? `Im Ziel (±\u00a0${room.above}\u00a0%)`
                    : `Im Ziel (${100 - room.below} bis ${100 + room.above}\u00a0%)`
                  : 'Im Ziel'
              }
              value={fmt0(row.met)}
            />
            <KeyValueRow label="Darunter" value={fmt0(count('low'))} />
            {d.kind !== 'min' && <KeyValueRow label="Darüber" value={fmt0(count('high'))} />}
            {states.includes(null) && (
              <KeyValueRow label="Zu wenige Angaben" value={fmt0(states.filter((s) => s === null).length)} />
            )}
          </KeyValueList>
        </DetailBlock>
      )}
    </DetailPanel>
  );
}
