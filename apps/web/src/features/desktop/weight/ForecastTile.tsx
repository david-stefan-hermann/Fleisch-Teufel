import { addDays, dateRange, type ISODate } from '@ft/shared';
import { RangeSwitch } from '@/components/RangeSwitch';
import { DashCard } from '@/components/desktop/DashGrid';
import { TimeChart } from '@/components/desktop/TimeChart';
import { fmt1, fmtDayDot } from '@/lib/format';
import { FORECAST_COLOR, TREND_COLOR } from '@/lib/weightChart';
import { useDesk } from '../data/deskData';
import { useDayDrag } from './useDayDrag';
import { AHEAD, type Ahead, type TrendPoint } from './useForecast';

export function ForecastTile({
  curve,
  range,
  photoDays,
  phases,
  from,
  to,
  ahead,
  onAhead,
  day,
  onDay,
}: {
  curve: readonly TrendPoint[];
  range: [number, number];
  photoDays: readonly ISODate[];
  phases: readonly { from: ISODate; to: ISODate }[];
  from: ISODate;
  to: ISODate;
  ahead: Ahead;
  onAhead: (a: Ahead) => void;
  day: ISODate;
  onDay: (d: ISODate) => void;
}) {
  const desk = useDesk();
  const last = curve.at(-1);
  const drag = useDayDrag(() => onDay(to));
  return (
    <DashCard
      span={8}
      title="Gewicht und Prognose"
      subtitle={
        last
          ? `Prognose vom ${fmtDayDot(curve[0]!.date)}: ${fmt1(last.kg)}\u00a0kg am ${fmtDayDot(last.date)}`
          : 'Zu wenig Daten für eine Prognose'
      }
      className="@max-[60rem]:col-span-12"
      action={
        <RangeSwitch
          label="Tage voraus"
          options={AHEAD}
          value={ahead}
          onChange={onAhead}
          className="w-auto [&>button]:flex-auto [&>button]:px-2"
        />
      }
    >
      <div {...drag} className="cursor-ew-resize touch-pan-y [&_svg]:cursor-ew-resize">
        <TimeChart
          label="Gewicht und Prognose"
          from={from}
          to={addDays(to, Number(ahead))}
          today={desk.today}
          selected={day}
          onSelect={(d) => onDay(d > to ? to : d)}
          regions={phases.map((p) => ({ ...p, label: 'Kreatin' }))}
          panels={[
            {
              key: 'kg',
              title: 'Gewicht',
              unit: 'kg',
              height: 330,
              format: fmt1,
              domain: range,
              series: [
                {
                  key: 'band',
                  label: 'Spielraum',
                  color: `var(${FORECAST_COLOR})`,
                  kind: 'band',
                  values: new Map(curve.map((p) => [p.date, p.hi])),
                  lo: new Map(curve.map((p) => [p.date, p.lo])),
                },
                {
                  key: 'weighed',
                  label: 'Gewogen',
                  color: 'var(--muted-foreground)',
                  kind: 'points',
                  values: new Map(desk.weights.map((w) => [w.date, w.kg])),
                },
                {
                  key: 'trend',
                  label: 'Geglättet',
                  color: `var(${TREND_COLOR})`,
                  kind: 'line',
                  strong: true,
                  values: new Map(dateRange(from, to).map((d) => [d, desk.trendOn(d)])),
                },
                {
                  key: 'forecast',
                  label: 'Prognose',
                  color: `var(${FORECAST_COLOR})`,
                  kind: 'dash',
                  values: new Map(curve.map((p) => [p.date, p.kg])),
                },
                {
                  key: 'photo',
                  label: 'Fototag',
                  color: 'var(--primary)',
                  kind: 'points',
                  values: new Map(photoDays.map((d) => [d, desk.trendOn(d)])),
                },
              ],
            },
          ]}
        />
      </div>
    </DashCard>
  );
}
