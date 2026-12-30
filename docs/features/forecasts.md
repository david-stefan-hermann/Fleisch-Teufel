# Weight forecast

Under the weight chart on `/progress`, "Prognose" opens a chart that predicts the coming weigh-ins from the logged
calories and the weight so far. The model is a Kalman filter that learns the person's maintenance calories; a
back-test against their own past weigh-ins sizes the uncertainty band.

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
- Back-test: every weigh-in 1 to 14 days after each day of the last 180 against that day's forecast; the outer band's
  factor is the 80th percentile of the z values (`Calibration`; `weighInHalf` is never narrower than the level band).
- Mode `trend` (no kcal; level plus a drifting slope) is the dashed "Ohne Kalorien".
- Creatine phases let the level jump (see [`creatine.md`](creatine.md)).

## The chart

- Axis from the first day of the period with data to today plus `aheadDaysFor` (7 T: 7, else 14).
- Level line, weigh-ins, and the chosen day's forecast up to the right edge as a curve (`show`: expected weigh-ins
  smoothed ¼ ½ ¼, drawn with `curvePath`, Catmull-Rom, never as connected dots) in a smooth band on the level (inner:
  80 % of the level; outer: 80 % of a weigh-in).
- Below it a kcal strip (logged net kcal, learned maintenance, assumed eating); a legend of fixed rows
  (`ChartLegend layout="rows"`; "Bedarf" names its line without a number, which stands only in the card "Bedarf am Tag"), "Treffer nach Abstand" bars, and the uncalibrated hit rates with and without calories.
- One chosen day (default today): touch or drag; horizontal moves scrub, `touch-pan-y` keeps vertical scrolling;
  `role=slider` "Tag der Prognose" for the arrow keys; no separate slider.
- The y range does not move with the chosen day; what a past day draws beyond it is clipped.
