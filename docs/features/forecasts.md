# Weight forecast

Under the weight chart on `/progress`, "Prognose" opens a chart that predicts how the trend goes on, from the logged
calories and the weight so far. The model is a Kalman filter that learns the person's maintenance calories; a
back-test against their own past trend sizes the uncertainty band.

Paths are relative to `apps/web/src` unless they start with `packages/` or `docs/`. Plan:
[`../plans/2026-11-gewichtsprognosen.md`](../plans/2026-11-gewichtsprognosen.md); mockup v9 for the chart
([`../plans/2026-11-gewichtsprognosen-mockup-v9-geglaettet.html`](../plans/2026-11-gewichtsprognosen-mockup-v9-geglaettet.html)),
v4 for the rest ([`../plans/2026-11-gewichtsprognosen-mockup.html`](../plans/2026-11-gewichtsprognosen-mockup.html)).

## Placement

- The weight chart (uPlot) stays as it is; its cursor line is `--muted-foreground` (`.ft-chart .u-cursor-x`, for
  every uPlot chart).
- Below it "Prognose" (`DisclosureRow`, open state per device in `ft.progress.forecasts`,
  `features/progress/forecastPref.ts`) opens `ForecastChart` (an own SVG, not uPlot, because uPlot cannot scrub by
  touch; the pure model of the chart is in `forecastChart.ts`).
- The entries list below shows the newest seven (`RECENT_ENTRIES`), the others under "Ältere Einträge (N)".

## The model (shared `weightModel.ts`)

- `buildWeightModel`, `modelDays`; `useWeightModel` reads from the start of the model to today and shares its
  calculation with the measured expenditure ([`weight-and-energy.md`](weight-and-energy.md#measured-expenditure-shared-expenditurets)).
  Mode `trend` and the back-test are calculated on first use: only the open chart needs them.
- The model starts at the first weigh-in after the last gap of more than `MODEL_GAP_DAYS` (60) days between two
  weigh-ins (`modelStart`), without such a gap at the first one of all, at most a year ago (`MODEL_MAX_DAYS`: older data hardly moves today's
  value, but would be read every time). Nothing before the start counts: no
  weigh-in, no diary day; the formula of the starting maintenance takes the weight and the day of the start, and the
  chart begins there also under "Alle". With a single weigh-in since the start there is no model ("Zu wenig Daten
  für eine Prognose").
- A Kalman filter with level, maintenance (kcal, starting at the profile formula) and a weekday effect. The net kcal
  of complete days (credited training and steps off) move the level by (kcal − maintenance) / 7 700; weigh-ins correct
  all three.
- A forgotten day (a run of days without complete entries shorter than `GAP_DAYS`, 3) counts with the own average of
  the last `EAT_DAYS` (28) logged days; a longer gap as maintenance with `MISSING_SD`.
- Parameters by maximum likelihood on a small grid over `FIT_DAYS` (180). They are the only thing fitted on all data;
  the state of day D uses nothing after D.
- The forecast of day D eats like the 28 days before D, from `FIRST_FORECAST_DAYS` (21) after the start;
  none with a weigh-in older than 14 days.
- What the app shows of a forecast is the trend, the quantity of all its weight figures: `continueTrend`
  (`forecast.ts`) runs the smoothing of `exponentialTrend` on over the expected weigh-ins. It begins on the trend line
  and is no extension of the weekly rate; days without a weigh-in before it count with its first step.
- Its band is the trend's, not that of a single weigh-in: `factor` times its `sd`, opening from the line.
- Back-test (`Calibration`): on each day with a weigh-in 1 to 14 days after each day of the last 180, the trend as it
  came against the trend that day's forecast went on with; `factor` is the 80th percentile of the z values. For
  simulated people the band holds 7 to 8 of 10 (`packages/shared/test/measured-expenditure.test.ts`).
- "Tag abschließen" counts its five weeks from the trend, too (`CompleteDayPage`).
- Mode `trend` (no kcal; level plus a drifting slope) is the dashed "Ohne Kalorien".
- Creatine phases let the level jump (see [`creatine.md`](creatine.md)).

## The chart

- Axis from the first day of the period with data to today plus `aheadDaysFor` (7 T: 7, else 14).
- Trend line (`dailyTrend`: every day at the value the figures give it, level between two weigh-ins), weigh-ins, and
  the chosen day's forecast on from that line up to the right edge in its band (`CurvePoint`). The same curve is
  today's forecast in the history view.
- Below it a kcal strip in the look of [`charts-and-nutrients.md`](charts-and-nutrients.md#charts) (eaten against the
  budget), with the learned maintenance and the assumed eating. The budget holds the credited training, so both lines
  hold its average over 28 days, too ("Bedarf mit Training").
- A legend of fixed rows (`ChartLegend layout="rows"`; the need names its line without a number, which stands only in
  the card "Bedarf am Tag"), "Treffer nach Abstand" bars, and the uncalibrated hit rates with and without calories.
- One chosen day (default today): touch or drag; horizontal moves scrub, `touch-pan-y` keeps vertical scrolling;
  `role=slider` "Tag der Prognose" for the arrow keys; no separate slider.
- The y range does not move with the chosen day; what a past day draws beyond it is clipped.
