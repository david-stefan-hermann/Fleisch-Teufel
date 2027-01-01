import type { TrainingSession } from '@ft/shared';

/** The duration of an earlier day, at the foot. */
export function DurationCell({ session }: { session: TrainingSession }) {
  return session.minutes === null ? null : <>{session.minutes} min</>;
}
