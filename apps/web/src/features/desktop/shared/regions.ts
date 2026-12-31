import { diffDays, phaseSpan, type ISODate } from '@ft/shared';
import type { DeskData } from '../data/buildDeskData';

/** The creatine loading phases a period touches, as the grey regions behind a `TimeChart`; none on a single day. */
export function regionsIn(desk: Pick<DeskData, 'settings'>, from: ISODate, to: ISODate) {
  if (diffDays(from, to) <= 0) return [];
  return (desk.settings.waterPhases ?? [])
    .map((phase) => {
      const span = phaseSpan(phase);
      return { from: span.from, to: span.lastDay, label: 'Kreatin-Ladephase', short: 'Kreatin' };
    })
    .filter((r) => r.to >= from && r.from <= to);
}
