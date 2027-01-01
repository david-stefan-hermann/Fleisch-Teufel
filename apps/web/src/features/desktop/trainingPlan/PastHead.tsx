import type { TrainingSession } from '@ft/shared';
import { fmtDayDot } from '@/lib/format';

/** The head of an earlier day. */
export function PastHead({ session }: { session: TrainingSession }) {
  return <span className="text-xs font-semibold">{fmtDayDot(session.date)}</span>;
}
