import { runTime } from '@ft/shared';
import { useRunningSession } from '@/hooks/trainingPlan';
import { clockText } from './clockText';
import { useNow } from './useNow';

/** The running time at the entry of the navigation, on every page. */
export function NavClock() {
  const running = useRunningSession();
  const at = useNow(!!running);
  return running ? clockText(runTime(running.session, at)) : null;
}
