import { diffDays, type ISODate } from '@ft/shared';
import { DashBody, DashCard } from '@/components/desktop/DashGrid';
import { usePeriod } from '@/components/desktop/period';
import { RowBox } from '@/components/desktop/RowBox';
import { AVG_DAY, BEFORE, versusPrev } from '@/components/desktop/words';
import { IconArrowDown, IconArrowUp } from '@/components/icons';
import { EmptyState } from '@/components/Page';
import { Stat, StatGrid } from '@/components/StatGrid';
import { RowButton } from '@/components/tappable';
import { fmt0 } from '@/lib/format';
import { useDesk } from '../data/deskData';
import { changes, changeSpans, type Change } from '../shared/findings';
import { withUnit } from '../shared/measures';

const SHOWN = 6;

/** The clearest changes as figures; a click lays the measure into the course above. */
export function Changed({ onShow }: { onShow: (key: string) => void }) {
  const desk = useDesk();
  const { from, to, prev, compare } = usePeriod();
  const against = compare ? prev : null;
  const { now, before } = changeSpans(desk, from, to, against);
  const list = changes(desk, from, to, SHOWN, against);
  const running = from === to && to === desk.today;
  const note = running || list.length === 0;
  return (
    <DashCard
      span={12}
      title="Was hat sich geändert?"
      // With "Vergleichen" the head of the page says it.
      subtitle={
        // Nor with nothing before: an account of one day.
        against || length(before) < 1
          ? undefined
          : `${now.from === from ? '' : `letzte ${fmt0(length(now))} Tage `}${versusPrev(length(before))}`
      }
    >
      {/* Always six places: the tile stays as high when less has changed. */}
      <DashBody className="pb-0">
        <RowBox rows={3} className="-mx-2 grid">
          <ul role="list" className="grid auto-rows-fr grid-cols-3 gap-2 *:grid @min-[60rem]:grid-cols-6">
            {list.map((c) => (
              <li key={c.m.key}>
                <ChangeTile c={c} onOpen={() => onShow(c.m.key)} />
              </li>
            ))}
            {note && (
              <li className="col-span-2">
                <EmptyState
                  compact
                  title={running ? 'Essen und Bewegung: der Tag läuft noch' : 'Fast alles wie vorher'}
                />
              </li>
            )}
            {Array.from({ length: Math.max(0, SHOWN - list.length - (note ? 2 : 0)) }, (_, i) => (
              <li key={`free-${i}`} aria-hidden />
            ))}
          </ul>
        </RowBox>
      </DashBody>
    </DashCard>
  );
}
const length = (s: { from: ISODate; to: ISODate }) => diffDays(s.from, s.to) + 1;
function ChangeTile({ c: { m, now, before }, onOpen }: { c: Change; onOpen: () => void }) {
  // Training is counted in minutes a week, not a day.
  const times = m.key === 'training' ? 7 : 1;
  const Icon = now > before ? IconArrowUp : IconArrowDown;
  return (
    <RowButton onClick={onOpen} className="items-start rounded-md px-2 py-2">
      <StatGrid columns={1} className="w-full text-left">
        <Stat
          align="start"
          label={m.label}
          value={
            <span className="inline-flex items-center gap-1">
              <Icon className="size-5 text-muted-foreground" aria-hidden />
              {m.format(Math.abs(now - before) * times)}
            </span>
          }
          unit={m.unit || undefined}
          sub={[
            `${withUnit(m, now * times)}, ${BEFORE} ${m.format(before * times)}`,
            m.key === 'weight' ? 'Ø im Zeitraum' : times > 1 ? 'Ø je Woche' : AVG_DAY,
          ]}
        />
      </StatGrid>
    </RowButton>
  );
}
