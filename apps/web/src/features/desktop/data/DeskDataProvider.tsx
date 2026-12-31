import { useLiveQuery } from 'dexie-react-hooks';
import {
  use,
  useDeferredValue,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { useDb } from '@/app/session';
import type { UserDb } from '@/db/dexie';
import { useGoals, useSettings, useToday, useWeights } from '@/hooks/data';
import { useWeightModel, type WeightModels } from '@/hooks/useWeightModel';
import { buildDeskData } from './buildDeskData';
import { DeskContext } from './deskContext';
import { deskDays } from './deskDays';

const HOUR_MS = 3_600_000;

/** Now, as of the last full hour or return to the page. */
function useHour(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const update = () =>
      setNow((old) => (Math.floor(old / HOUR_MS) === Math.floor(Date.now() / HOUR_MS) ? old : Date.now()));
    const id = setInterval(update, 60_000);
    document.addEventListener('visibilitychange', update);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', update);
    };
  }, []);
  return now;
}

/**
 * The last weight model of a database: it stands while the store reads again (back on a desktop page, a new day), so a
 * page never goes blank for it.
 */
const lastModels = new WeakMap<UserDb, WeightModels>();

function useDeskModel(db: UserDb): WeightModels | undefined {
  const model = useWeightModel(true);
  useEffect(() => {
    if (model) lastModels.set(db, model);
  }, [db, model]);
  return model ?? lastModels.get(db);
}

/** Reads the records of the device, live, and provides the `DeskData` made of them. Wrap desktop pages only. */
export function DeskDataProvider({ children }: { children: ReactNode }) {
  const db = useDb();
  const today = useToday();
  const now = useHour();
  const settings = useSettings();
  const goals = useGoals();
  const weights = useWeights();
  const savedMeals = useLiveQuery(
    async () => new Map((await db.meals.toArray()).map((m) => [m.id, m.name])),
    [db],
  );
  const store = deskDays(db, today);
  const days = useSyncExternalStore(store.subscribe, store.get);
  const model = useDeskModel(db);
  const data = useMemo(
    () =>
      settings && goals && weights && savedMeals && days && model
        ? buildDeskData({ today, now, settings, goals, weights, days, model, savedMeals })
        : undefined,
    [today, now, settings, goals, weights, savedMeals, days, model],
  );
  // The tiles follow a change in their own time: typing in an open dialog never waits for them.
  const shown = useDeferredValue(data);
  return <DeskContext value={shown}>{children}</DeskContext>;
}

/** Shows `children` once the data are loaded; `fallback` until then. */
export function DeskGate({ children, fallback = null }: { children: ReactNode; fallback?: ReactNode }) {
  return use(DeskContext) ? children : fallback;
}
