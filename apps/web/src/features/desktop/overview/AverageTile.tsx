import { useNavigate } from '@tanstack/react-router';
import { CalorieRing } from '@/components/CalorieRing';
import { DashBody, DashCard } from '@/components/desktop/DashGrid';
import { usePeriod } from '@/components/desktop/period';
import { RowBox } from '@/components/desktop/RowBox';
import { AVG_DAY } from '@/components/desktop/words';
import { KeyValueList, KeyValueRow } from '@/components/KeyValueList';
import { MacroBars } from '@/components/MacroBars';
import { EmptyState } from '@/components/Page';
import { FooterRow } from '@/components/tappable';
import { fmt0, fmtDayLong, fmtKcal } from '@/lib/format';
import { useDesk } from '../data/deskData';
import { averageDay, singleDay, type MealLine } from './averageDay';
import { signed } from './values';

/** The mean day of the period; with a single day that day with its meals. */
export function AverageTile({ span }: { span: 4 | 12 }) {
  const desk = useDesk();
  const { from, to, days } = usePeriod();
  const navigate = useNavigate();
  const mean = days === 1 ? null : averageDay(desk, from, to);
  const d = mean ?? singleDay(desk, to);
  const count = mean?.count;
  return (
    <DashCard
      span={span}
      className="@max-[60rem]:col-span-12"
      title={days === 1 ? fmtDayLong(to) : AVG_DAY}
      subtitle={
        count === undefined
          ? to === desk.today
            ? 'Heute'
            : undefined
          : count === 0
            ? undefined
            : count === 1
              ? 'aus einem vollständigen Tag'
              : `aus ${fmt0(count)} vollständigen Tagen`
      }
    >
      <DashBody className="flex flex-1 flex-col">
        {count === 0 ? (
          // Zeros of no day at all would look like data.
          <RowBox rows={14} className="flex items-center justify-center">
            <EmptyState compact title="Kein vollständiger Tag" />
          </RowBox>
        ) : (
          <>
            <div className="flex items-center gap-5">
              <CalorieRing
                eaten={d.eaten}
                budget={d.budget}
                over={desk.verdictOf(d.eaten, d.budget) === 'over'}
                size={132}
              />
              <KeyValueList dense className="min-w-0 flex-1">
                <KeyValueRow label="Ziel" value={fmtKcal(d.goal)} />
                <KeyValueRow label="Bewegung" value={signed(d.budget - d.goal, 'kcal')} />
                <KeyValueRow label="Gegessen" value={fmtKcal(d.eaten)} />
              </KeyValueList>
            </div>
            <MacroBars macros={d.macros} />
            {/* The list takes the rest of the tile and scrolls inside: the tile is equally high for every period. */}
            <RowBox rows={7} fill>
              {d.meals.length === 0 && <EmptyState compact title="Nichts eingetragen" />}
              <ul role="list">
                {d.meals.map((m) => (
                  <MealRow key={m.id} {...m} />
                ))}
              </ul>
            </RowBox>
          </>
        )}
      </DashBody>
      <FooterRow icon="right" onClick={() => void navigate({ to: '/', search: { date: to } })}>
        Zum Tagebuch
      </FooterRow>
    </DashCard>
  );
}

function MealRow({ time, name, detail, kcal }: MealLine) {
  return (
    <li className="border-t border-border/60 py-1.5 text-sm">
      <div className="flex items-center gap-2">
        <span className="tabular w-10 shrink-0 text-xs text-muted-foreground">{time}</span>
        <span className="font-medium">{name}</span>
        <span className="tabular ml-auto font-medium">{fmtKcal(kcal)}</span>
      </div>
      <p className="truncate pl-12 text-xs text-muted-foreground">{detail}</p>
    </li>
  );
}
