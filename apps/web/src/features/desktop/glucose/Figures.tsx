import { StatTile } from '@/components/desktop/StatTile';
import { AVG_DAY } from '@/components/desktop/words';
import { fmt0, fmtFixed, fmtPercent, fmtTime, fmtWeekdayDot, NO_VALUE } from '@/lib/format';
import { useDesk } from '../data/deskData';
import { meanOf, sumOf } from '../shared/measures';
import { askedAt, type Held } from './history';
import { carbsOf } from './meals';
import { glucoseStats, type GlucoseDay, type GlucoseReadingAt, type GlucoseStats } from './readings';
import { useGlucoseRange } from './useGlucoseRange';
import { mmol, rangeText, share } from './words';

/** 9.1 to 9.5: the figures of the days that show. */
export function Figures({ held, days }: { held: Held; days: readonly GlucoseDay[] }) {
  const desk = useDesk();
  const range = useGlucoseRange();
  const time = { now: askedAt(held), first: held.first };
  const s = glucoseStats(days, time, range);
  const single = days.length === 1;
  const each = single ? [] : days.map((d) => glucoseStats([d], time, range));
  const line = (f: (v: GlucoseStats) => number | null) =>
    single ? undefined : each.map((x) => (x ? f(x) : null));
  const when = (r: GlucoseReadingAt) => {
    const day = days.find((d) => r.at < d.end);
    return single || !day ? fmtTime(r.at) : `${fmtWeekdayDot(day.date)}, ${fmtTime(r.at)}`;
  };
  const rows = days.flatMap((d) => desk.rowByDate.get(d.date) ?? []);
  // The Ø of overview and nutrients: a day that is not complete does not count yet.
  const counted = single ? rows.filter((r) => r.logged) : rows.filter(desk.isComplete);
  const carbs = meanOf(counted.flatMap((r) => carbsOf(desk, r.date) ?? []));
  const meals = sumOf(days.map((d) => desk.mealsOf(d.date).length));
  return (
    <div className="col-span-12 grid grid-cols-3 gap-[var(--page-gap)] @min-[60rem]:grid-cols-[1.1fr_1.4fr_1fr_1fr_1fr]">
      <StatTile
        label="Blutzucker"
        value={mmol(s?.mean)}
        unit="mmol/l"
        sub={
          <Lines
            first={single ? AVG_DAY : `Ø im Zeitraum${s?.long ? `, Streuung ${fmtPercent(s.long.cv)}` : ''}`}
            second={s?.long && `Langzeitwert geschätzt ${fmtFixed(s.long.gmi, 1)}\u00a0%`}
          />
        }
        spark={line((x) => x.mean)}
        sparkColor="var(--bolus)"
      />
      <StatTile
        label="Time in Range"
        value={s?.range ? share(s.range.in) : NO_VALUE}
        unit={rangeText(range)}
        sub={
          <Lines
            first={
              s?.range
                ? `darunter ${share(s.range.below)}, darüber ${share(s.range.above)}`
                : s && `nur ${fmtPercent(s.covered)} der Zeit gemessen`
            }
          />
        }
        spark={line((x) => x.range?.in ?? null)}
        sparkColor="var(--bolus)"
      />
      <StatTile
        label="Tiefster Wert"
        value={mmol(s?.low.mmol)}
        unit="mmol/l"
        sub={<Lines first={s && when(s.low)} />}
        spark={line((x) => x.low.mmol)}
        sparkColor="var(--bolus)"
      />
      <StatTile
        label="Höchster Wert"
        value={mmol(s?.high.mmol)}
        unit="mmol/l"
        sub={<Lines first={s && when(s.high)} />}
        spark={line((x) => x.high.mmol)}
        sparkColor="var(--bolus)"
      />
      <StatTile
        label="Kohlenhydrate"
        value={carbs === null ? NO_VALUE : fmt0(carbs)}
        unit="g"
        sub={<Lines first={single ? `${fmt0(meals)} ${meals === 1 ? 'Mahlzeit' : 'Mahlzeiten'}` : AVG_DAY} />}
        spark={single ? undefined : days.map((d) => carbsOf(desk, d.date))}
        sparkColor="var(--carbs)"
        sparkBars
      />
    </div>
  );
}

/** Two lines below every figure, so the courses stand level and nothing moves when the second one has a text. */
function Lines({ first, second }: { first?: string | null; second?: string | null }) {
  return (
    <>
      <span className="block">{first || '\u00a0'}</span>
      <span className="block">{second || '\u00a0'}</span>
    </>
  );
}
