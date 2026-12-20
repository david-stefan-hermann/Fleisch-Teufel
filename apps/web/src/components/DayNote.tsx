import type { ISODate } from '@ft/shared';
import type { ReactNode } from 'react';
import { PageMeta } from '@/components/Page';
import { useToday } from '@/hooks/data';
import { fmtDayLong, fmtRelativeDay } from '@/lib/format';

/** "Gestern, Donnerstag, 5. November" (just the long date when the relative word adds nothing). */
export function dayNoteText(date: ISODate, today: ISODate): string {
  const relative = fmtRelativeDay(date, today);
  const long = fmtDayLong(date);
  return relative === long ? long : `${relative}, ${long}`;
}

/**
 * Says which day a food form logs for when it is not today (logging for yesterday after midnight,
 * or for a past day of the diary): one grey `PageMeta` line above the form. Nothing for today, unless
 * `badges` are given: then the line shows them alone.
 */
export function DayNote({ date, badges }: { date: ISODate; badges?: ReactNode }) {
  const today = useToday();
  if (date === today) return badges ? <PageMeta badges={badges} /> : null;
  return <PageMeta badges={badges}>{dayNoteText(date, today)}</PageMeta>;
}
