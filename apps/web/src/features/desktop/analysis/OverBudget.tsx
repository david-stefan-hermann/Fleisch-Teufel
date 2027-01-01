import { ChartLegend } from '@/components/ChartLegend';
import { ColumnChart } from '@/components/desktop/ColumnChart';
import { DashBody, DashCard } from '@/components/desktop/DashGrid';
import { usePeriod } from '@/components/desktop/period';
import { RankBars } from '@/components/desktop/RankBars';
import { RowBox } from '@/components/desktop/RowBox';
import { EmptyState, ListHeading } from '@/components/Page';
import { Stat, StatGrid } from '@/components/StatGrid';
import { fmt0, fmtDayDot, fmtKcal } from '@/lib/format';
import { useDesk } from '../data/deskData';
import { overDays, patternSpan } from '../shared/findings';
import { pale, strong } from './words';

/** What differs on days over the target: which meal is bigger, what is on the plate more often. */
export function OverBudget() {
  const desk = useDesk();
  const { from, to } = usePeriod();
  const span = patternSpan(from, to);
  const d = overDays(desk, span.from, span.to);
  const both = d.over > 0 && d.inside > 0;
  const top = [...d.slots].sort((a, b) => b.over - b.inside - (a.over - a.inside))[0]!;
  return (
    <DashCard
      span={7}
      title="Tage über dem Ziel"
      subtitle={`${fmt0(d.over)} von ${fmt0(d.over + d.inside)} Tagen${span.from === from ? '' : ` bis ${fmtDayDot(span.to)}`}`}
    >
      <DashBody>
        <RowBox rows={11} className="grid grid-cols-1 content-start gap-4">
          {both ? (
            <>
              <StatGrid columns={1} className="text-left">
                <Stat
                  align="start"
                  size="lg"
                  label="Am meisten kommt dazu bei"
                  value={top.name}
                  sub={[`Ø ${fmtKcal(top.over)} statt ${fmtKcal(top.inside)}`]}
                />
              </StatGrid>
              <div className="grid grid-cols-[minmax(0,1fr)_15rem] gap-5 max-[1180px]:grid-cols-1">
                <div className="min-w-0">
                  <ColumnChart
                    label="Kalorien je Mahlzeit"
                    height={230}
                    format={fmtKcal}
                    beforeLabel="Übrige Tage"
                    columns={d.slots.map((s) => ({
                      key: s.name,
                      label: s.name,
                      parts: [{ label: 'Tage über dem Ziel', color: 'var(--bar-neutral)', value: s.over }],
                      before: s.inside,
                    }))}
                  />
                  <ChartLegend
                    layout="inline"
                    className="pt-2 pl-10"
                    items={[
                      pale('var(--bar-neutral)', 'Übrige Tage'),
                      strong('var(--bar-neutral)', 'Tage über dem Ziel'),
                    ]}
                  />
                </div>
                <div>
                  <ListHeading inset className="mb-1.5 pb-0 text-foreground">
                    An diesen Tagen öfter
                  </ListHeading>
                  <RankBars
                    className="-mx-2"
                    color="var(--bar-neutral)"
                    rows={5}
                    items={d.more.map((x) => ({
                      key: x.name,
                      label: x.name,
                      value: x.days,
                      text: `${fmt0(x.days)} von ${fmt0(d.over)}`,
                    }))}
                  />
                </div>
              </div>
            </>
          ) : (
            <EmptyState
              title={
                d.over
                  ? 'Jeder Tag über dem Ziel'
                  : d.inside
                    ? 'Kein Tag über dem Ziel'
                    : 'Kein vollständiger Tag'
              }
              className="min-h-96 place-content-center"
            />
          )}
        </RowBox>
      </DashBody>
    </DashCard>
  );
}
