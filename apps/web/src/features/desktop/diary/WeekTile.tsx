import { addDays, startOfWeek, type ISODate } from '@ft/shared';
import { ofAvg } from '@/components/desktop/words';
import { KeyValueList, KeyValueRow } from '@/components/KeyValueList';
import { Section, SectionBody } from '@/components/Page';
import { fmt0, fmt1, NO_VALUE } from '@/lib/format';
import { useDesk } from '../data/deskData';
import { weightChange } from '../shared/weighIns';

/** The week of `day` in figures (2.2), Monday to its end or today; the means are those of whole days only. */
export function WeekTile({ day }: { day: ISODate }) {
  const desk = useDesk();
  const monday = startOfWeek(day);
  const sunday = addDays(monday, 6);
  const end = sunday < desk.today ? sunday : desk.today;
  const stats = desk.statsIn(monday, end);
  // Without a whole day the phone's figures fall back to the days with anything: that is no mean here.
  const whole = stats.completeDays > 0 ? stats.avg : null;
  const begun = desk.rowsIn(monday, end).length > 0;
  const change = begun ? (weightChange(desk, monday, end)?.kg ?? null) : null;
  return (
    <Section title="Woche" className="mb-0 shrink-0">
      <SectionBody>
        <KeyValueList dense>
          <KeyValueRow label={ofAvg('Kalorien')} value={whole ? `${fmt0(whole.kcal)}\u00a0kcal` : NO_VALUE} />
          <KeyValueRow label={ofAvg('Protein')} value={whole ? `${fmt0(whole.protein)}\u00a0g` : NO_VALUE} />
          <KeyValueRow
            label="Training"
            value={begun ? `${fmt0(stats.trainingMinutes)}\u00a0Min.` : NO_VALUE}
          />
          <KeyValueRow
            label="Trend"
            value={change === null ? NO_VALUE : `${change > 0 ? '+' : ''}${fmt1(change)}\u00a0kg`}
          />
        </KeyValueList>
      </SectionBody>
    </Section>
  );
}
