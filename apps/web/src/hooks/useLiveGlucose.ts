import type { BolusRules } from '@ft/shared';
import { useEffect, useState } from 'react';
import { useDb } from '@/app/session';
import { ApiError } from '@/lib/api';
import {
  clocksNow,
  glucoseApi,
  holdReadings,
  liveGlucose,
  type HeldReadings,
  type LiveGlucose,
} from '@/lib/glucose';

/** The sensor measures every 5 minutes; asking each minute shows a new reading at most a minute late. */
const ASK_MS = 60_000;
const TICK_MS = 1000;

const same = (a: LiveGlucose | null, b: LiveGlucose | null) =>
  a?.row === b?.row &&
  a?.reason === b?.reason &&
  a?.value?.mmol === b?.value?.mmol &&
  a?.value?.trend === b?.value?.trend &&
  a?.value?.minutes === b?.value?.minutes;

/**
 * The current glucose value and the row it suggests by `rules`; null when they are null (off) and until the server
 * answered or failed for the first time. Asks at once, every minute while the app is visible, when it comes back to
 * the foreground and when the device is online again. A failure takes nothing away: what is held keeps ageing and
 * leaves when it is too old; a refused account (401, 403) loses it at once.
 */
export function useLiveGlucose(rules: BolusRules | null): LiveGlucose | null {
  const db = useDb();
  const [live, setLive] = useState<LiveGlucose | null>(null);
  useEffect(() => {
    if (!rules) return;
    let held: HeldReadings | null = null;
    let answered = false;
    let request: AbortController | null = null;
    const show = () => {
      if (!answered) return;
      const next = liveGlucose(held, clocksNow(), rules);
      setLive((shown) => (same(shown, next) ? shown : next));
    };
    const ask = async () => {
      // The newest question counts; one from before the app slept may never be answered.
      request?.abort();
      const own = (request = new AbortController());
      try {
        const { readings } = await glucoseApi.recent(own.signal);
        if (own.signal.aborted) return;
        held = holdReadings(readings, db.clockOffset, clocksNow());
      } catch (e) {
        if (own.signal.aborted) return;
        if (e instanceof ApiError && (e.status === 401 || e.status === 403)) held = null;
      }
      answered = true;
      show();
    };
    const askVisible = () => {
      if (document.visibilityState === 'visible') void ask();
    };
    const onVisible = () => {
      show();
      askVisible();
    };
    askVisible();
    const asking = setInterval(askVisible, ASK_MS);
    const ticking = setInterval(show, TICK_MS);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', askVisible);
    return () => {
      request?.abort();
      clearInterval(asking);
      clearInterval(ticking);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', askVisible);
      setLive(null);
    };
  }, [db, rules]);
  return live;
}
