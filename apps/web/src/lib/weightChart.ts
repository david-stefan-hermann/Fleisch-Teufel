/** The trend of the weight, one line in every chart: ink, since red means "über dem Ziel" in the charts beside it. */
export const TREND_COLOR = '--foreground';

/**
 * What the weight model reckons, in every chart: the forecast (dashed) in its band, the learned need (solid) and the
 * eating it assumes (dashed). Never a verdict's colour.
 */
export const FORECAST_COLOR = '--forecast';
export const FORECAST_DASH = '5 4';
/** The strength of the band, in the chart and in its legend. */
export const FORECAST_BAND_ALPHA = 0.3;
