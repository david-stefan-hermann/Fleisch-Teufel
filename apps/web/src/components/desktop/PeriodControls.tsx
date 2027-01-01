import { IconCheck, IconCompare } from '@/components/icons';
import { RangeSwitch } from '@/components/RangeSwitch';
import { Button } from '@/components/ui/button';
import { fmtDate, fmtDayDot, fmtWeekdayShort } from '@/lib/format';
import { cn } from '@/lib/utils';
import { HeadDate } from './HeadDate';
import { usePeriod, type PeriodKey } from './period';
import { prevWords } from './words';

const OPTIONS: { value: PeriodKey; label: string }[] = [
  { value: '7', label: '7 T' },
  { value: '30', label: '30 T' },
  { value: '90', label: '90 T' },
  { value: '180', label: '180 T' },
  { value: '365', label: '365 T' },
];
const COMPARE = 'Mit vorherigem Zeitraum vergleichen';

/** "18.09. bis 17.12.2026", a single day "Do. 17.12.2026". */
export const fmtSpan = (from: string, to: string) =>
  from === to
    ? `${fmtWeekdayShort(to)} ${fmtDate(to)}`
    : from.slice(0, 4) === to.slice(0, 4)
      ? `${fmtDayDot(from)} bis ${fmtDate(to)}`
      : `${fmtDate(from)} bis ${fmtDate(to)}`;

/**
 * The period of an evaluation page: its length (`RangeSwitch`) and its date with arrows and calendar (`HeadDate`), plus
 * the comparison with the period before. An own range can be a single day. It applies on all pages and survives a
 * reload. Stands in the page header (`DesktopPage period`).
 *
 * What is compared with stands only here: in the button while it is on. The button is always as wide as its longest
 * text, so nothing moves on toggling. How much it shows depends on the header's room, not on the window.
 */
export function PeriodControls({
  compare = true,
}: {
  /**
   * Off where the page compares nothing with the period before; `always` where it shows changes without a toggle: then
   * the reference stands as text in the same place.
   */
  compare?: boolean | 'always';
}) {
  const p = usePeriod();
  return (
    <div className="@container flex w-full min-w-0 items-center gap-1.5">
      <RangeSwitch
        label="Zeitraum"
        options={OPTIONS}
        value={OPTIONS.some((o) => o.value === p.key) ? p.key : null}
        onChange={p.setKey}
        className="w-auto shrink-0 [&>button]:flex-auto [&>button]:px-2.5 max-[1200px]:[&>button]:px-1.5 max-[1100px]:[&>button]:px-1 @max-[40rem]:[&>button]:px-0.5"
      />
      <HeadDate
        kind="range"
        label="Zeitraum"
        text={fmtSpan(p.from, p.to)}
        value={p}
        min={p.first}
        max={p.today}
        today={p.today}
        back={{ label: 'Vorheriger Zeitraum', ended: !p.canStep(-1) }}
        forward={{ label: 'Nächster Zeitraum', ended: !p.canStep(1) }}
        onStep={p.step}
        onChange={p.setOwn}
      />
      {compare === 'always' && p.prev && (
        <span data-slot="versus" className="grid shrink-0 px-2">
          <Against lead="Veränderung zu" days={p.days} />
        </span>
      )}
      {compare === true && (
        <Button
          variant="outline"
          aria-label={COMPARE}
          title={COMPARE}
          aria-pressed={p.compare}
          disabled={!p.prev}
          className={cn(
            'shrink-0 px-3 @max-[43rem]:px-1.5',
            // On like every chosen option of the app: fill and ring; plus the check instead of the icon.
            p.compare && 'bg-accent text-foreground inset-ring-2 inset-ring-primary',
          )}
          onClick={() => p.setCompare(!p.compare)}
        >
          <span className="@max-[43rem]:hidden @max-[36rem]:inline">
            {p.compare ? (
              <IconCheck className="text-primary" aria-hidden />
            ) : (
              <IconCompare className="text-muted-foreground" aria-hidden />
            )}
          </span>
          {/* The three texts lie on top of each other, the longest one gives the width. */}
          <span className="grid items-center @max-[36rem]:hidden [&>*]:[grid-area:1/1]">
            <Against lead="Vergleich mit" days={LONGEST} hidden />
            <Against lead="Vergleich mit" days={p.days} hidden={!p.compare} />
            <span className={p.compare ? 'invisible' : undefined}>Vergleichen</span>
          </span>
        </Button>
      )}
    </div>
  );
}
/** No period with an equally long one before it gets longer. */
const LONGEST = 180;

/** "Vergleich mit den", below it "vorherigen 30 Tagen". */
function Against({ lead, days, hidden }: { lead: string; days: number; hidden?: boolean }) {
  const [article, name] = prevWords(days);
  return (
    <span
      className={cn('tabular grid text-left text-micro leading-3.5 whitespace-nowrap', hidden && 'invisible')}
    >
      <span className="font-normal text-muted-foreground">
        {lead} {article}
      </span>
      <span className="font-semibold">{name}</span>
    </span>
  );
}
