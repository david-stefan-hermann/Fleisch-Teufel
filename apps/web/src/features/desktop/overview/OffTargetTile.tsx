import { useNavigate } from '@tanstack/react-router';
import { DashBody, DashCard } from '@/components/desktop/DashGrid';
import { usePeriod } from '@/components/desktop/period';
import { AVG_DAY } from '@/components/desktop/words';
import { TargetBar } from '@/components/MacroBars';
import { EmptyState } from '@/components/Page';
import { FooterRow } from '@/components/tappable';
import { fmtDayMonth } from '@/lib/format';
import { useDesk } from '../data/deskData';
import { isOff, nutrientRows, stateOf, targetWord, withNutrientUnit } from '../shared/nutrients';

/** The nutrients whose mean is furthest beside the target: what can be changed in the next days. */
export function OffTargetTile() {
  const desk = useDesk();
  const { from, to, days } = usePeriod();
  const navigate = useNavigate();
  // While the day runs, "too little" is no deviation yet.
  const running = days === 1 && to === desk.today;
  const list = nutrientRows(desk, from, to, null);
  const off = list
    .filter((r) => (running ? stateOf(desk, r) === 'high' : isOff(desk, r)))
    .sort((a, b) => Math.abs(b.share! - 1) - Math.abs(a.share! - 1));
  // Without a day that counts nothing says "all in the target".
  const nothing = !list[0]?.days || !list[0].whole;
  return (
    <DashCard
      span={12}
      title="Neben dem Ziel"
      subtitle={
        days === 1
          ? `${fmtDayMonth(to)}${running ? ', bis jetzt' : ''}`
          : list[0]?.days && !list[0].whole
            ? `${AVG_DAY}, kein vollständiger Tag`
            : AVG_DAY
      }
    >
      <DashBody className="min-h-40 grid-cols-2 content-start gap-x-8 gap-y-3.5 @min-[60rem]:min-h-28 @min-[60rem]:grid-cols-3">
        {off.length === 0 && (
          <EmptyState
            compact
            title={!nothing ? 'Alles im Ziel' : days === 1 ? 'Nichts eingetragen' : 'Kein vollständiger Tag'}
          />
        )}
        {off.slice(0, 6).map(({ d, mean, target }) => (
          <div key={d.code}>
            <div className="flex items-baseline justify-between gap-2 text-sm">
              <span>{d.label}</span>
              <span className="tabular">
                <span className="font-medium">{withNutrientUnit(d, mean)}</span>
                <span className="text-xs text-muted-foreground">
                  {' '}
                  {targetWord[d.kind]} {withNutrientUnit(d, target!)}
                </span>
              </span>
            </div>
            <TargetBar
              className="mt-1"
              label={d.label}
              value={mean}
              target={target!}
              color={d.bar}
              variant="min"
            />
          </div>
        ))}
      </DashBody>
      <FooterRow icon="right" onClick={() => void navigate({ to: '/nutrients' })}>
        Alle Nährstoffe und woher sie kommen
      </FooterRow>
    </DashCard>
  );
}
