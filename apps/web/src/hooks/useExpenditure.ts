import { measuredExpenditure, type Expenditure, type ISODate } from '@ft/shared';
import { useMemo } from 'react';
import { useWeightModel } from '@/hooks/useWeightModel';

/**
 * The measured expenditure on `date` (`measuredExpenditure`): the maintenance the weight model has learned by
 * then, the same value everywhere in the app. Undefined while loading.
 */
export function useExpenditure(date: ISODate): Expenditure | undefined {
  const model = useWeightModel(true);
  return useMemo(
    () =>
      model &&
      measuredExpenditure({
        date,
        days: model.days,
        model: model.models?.kcal ?? null,
        weights: model.weights,
        phases: model.phases,
      }),
    [model, date],
  );
}
