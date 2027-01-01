import { addDays, trendChange, trendOn, type ISODate, type TrendChange, type WeightPoint } from '@ft/shared';
import type { DeskData } from '../data/buildDeskData';

export type WeighIn = WeightPoint;

/** All weigh-ins by date and the trend through them, a point each. Written only through `db/weights.ts`. */
export const weighInsOf = (desk: DeskData): { weights: readonly WeighIn[]; trend: readonly WeighIn[] } => ({
  weights: desk.weights,
  trend: desk.trend,
});
/** The trend line on a day, as "Fortschritt" draws it; null before the first weigh-in. For all weigh-ins: `desk.trendOn`. */
export const trendAt = (trend: readonly WeighIn[], date: ISODate): number | null =>
  trendOn(trend, date) ?? null;
/**
 * How the weight moved in the days `from` to `to`, both counted: from the trend of the evening before, so seven days are
 * seven steps and the weeks of a period add up to its change. Calculated as everywhere (`trendChange`: off the trend,
 * without the water of creatine phases, null with too few weigh-ins), never the difference of two points of the line.
 */
export const weightChange = (desk: DeskData, from: ISODate, to: ISODate): TrendChange | null =>
  trendChange({
    weights: desk.weights,
    from: addDays(from, -1),
    to,
    phases: desk.settings.waterPhases ?? [],
  });
