import { useSyncExternalStore } from 'react';
import { useDb } from '@/app/session';
import { useToday } from '@/hooks/data';
import { weightModelStore, type WeightModels } from '@/lib/weightModelStore';

export type { WeightModels } from '@/lib/weightModelStore';

const NONE: WeightModels = { days: [], weights: [], phases: [], models: null };
const OFF = { subscribe: () => () => {}, get: () => NONE };

/**
 * The weight model with calories and the one without (`buildWeightModel`), from its start
 * (`modelStart`: nothing before a long gap between weigh-ins counts) to today: weigh-ins and the net kcal of
 * complete days, training and steps as the settings credit them. The maintenance starts at the formula on the
 * weight and day of the start; creatine phases let the level jump. Every caller shares one reading and one
 * calculation (`weightModelStore`). Reads nothing while `enabled` is off; undefined while loading.
 */
export function useWeightModel(enabled: boolean): WeightModels | undefined {
  const db = useDb();
  const today = useToday();
  const store = enabled ? weightModelStore(db, today) : OFF;
  return useSyncExternalStore(store.subscribe, store.get);
}
