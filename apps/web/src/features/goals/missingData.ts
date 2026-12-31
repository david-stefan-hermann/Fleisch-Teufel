import {
  EXPENDITURE_FROM_DAYS,
  EXPENDITURE_MIN_DAYS,
  EXPENDITURE_MIN_WEIGH_INS,
  type Expenditure,
} from '@ft/shared';
import { fmt0, fmtDate } from '@/lib/format';

/** The grey lines while there is no measured expenditure: what is there of what it takes. */
export function missingSub(e: Expenditure): (string | false)[] {
  if (e.reason === 'stale')
    return [
      'Keine neuen Daten',
      `Letzter vollständiger Tag ${fmtDate(e.lastComplete!)}`,
      `Letzte Wiegung ${fmtDate(e.lastWeighIn!)}`,
    ];
  return [
    e.reason === 'implausible' ? 'Daten nicht schlüssig' : 'Noch zu wenig Daten',
    e.elapsedDays < EXPENDITURE_FROM_DAYS &&
      `Tag ${fmt0(Math.max(1, e.elapsedDays))} von ${EXPENDITURE_FROM_DAYS}`,
    e.completeDays < EXPENDITURE_MIN_DAYS
      ? `${fmt0(e.completeDays)} von ${EXPENDITURE_MIN_DAYS} vollständigen Tagen`
      : `${fmt0(e.completeDays)} vollständige Tage`,
    e.weighIns < EXPENDITURE_MIN_WEIGH_INS
      ? `${fmt0(e.weighIns)} von ${EXPENDITURE_MIN_WEIGH_INS} Wiegungen`
      : `${fmt0(e.weighIns)} Wiegungen`,
  ];
}
