import { trendOn, type ISODate, type WeightPoint } from '@ft/shared';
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
