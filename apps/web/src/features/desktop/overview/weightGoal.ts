import { addDays, round, type ISODate } from '@ft/shared';
import { fmtDayDot, fmtFixed, NO_VALUE } from '@/lib/format';
import type { DeskData } from '../data/deskData';
import { weightChange } from '../shared/weighIns';

/** How far ahead the month of the goal is looked for. */
const AHEAD = 400;

/**
 * The trend today against the first trend; null without a weigh-in. `goal` is null without a target weight: how much is
 * left, the share done and the first day the forecast reaches it (null when it never does), losing and gaining alike.
 */
export function weightState(desk: DeskData) {
  const first = desk.trend[0];
  const last = desk.weights.at(-1);
  if (!first || !last) return null;
  const start = first.kg;
  const now = round(desk.trend.at(-1)!.kg, 1);
  const target = desk.settings.targetWeightKg;
  if (target === null) return { start, now, last: last.kg, goal: null };
  const down = start >= target;
  const arrived = (kg: number) => (down ? kg <= target : kg >= target);
  const reached = arrived(now) ? desk.today : (desk.forecast(AHEAD).find((p) => arrived(p.kg))?.date ?? null);
  return {
    start,
    now,
    last: last.kg,
    goal: {
      target,
      rest: arrived(now) ? 0 : Math.abs(now - target),
      done: start === target ? Number(arrived(now)) : (start - now) / (start - target),
      reached,
    },
  };
}

/** The change of the weight from `a` to `b` (`weightChange`); NO_VALUE where the phone shows none. */
export function trendChange(desk: DeskData, a: ISODate, b: ISODate): string {
  const change = weightChange(desk, a, b);
  if (change === null) return NO_VALUE;
  const kg = round(change.kg, 1);
  return `${kg > 0 ? '+' : ''}${fmtFixed(kg || 0, 1)}`;
}

/** What the chosen period adds. A single day has no change: then the seven days up to it. */
export function periodChange(desk: DeskData, from: ISODate, to: ISODate): { label: string; value: string } {
  if (from !== to) return { label: 'Im Zeitraum', value: trendChange(desk, from, to) };
  return {
    label: to === desk.today ? 'Letzte 7 Tage' : `7 Tage bis ${fmtDayDot(to)}`,
    value: trendChange(desk, addDays(to, -7), to),
  };
}
