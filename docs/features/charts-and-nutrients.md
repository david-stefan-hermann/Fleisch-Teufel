# Charts, the calorie ring and nutrient display

Nutrient values look the same everywhere: one breakdown component for foods, meals, days and reports, bars only
for progress towards a target, and one colour language for excess (red, then dark red beyond twice the target;
green for protein, where more is good). Time series use uPlot with a shared legend; charts that need touch scrubbing
are own SVGs on the same tokens.

Paths are relative to `apps/web/src`. Which component to use for a chart or a nutrient view is in
[`../design-system/figures-and-charts.md`](../design-system/figures-and-charts.md).

## Calorie ring and excess colours

- `CalorieRing`: the excess arc is `--over-2` (dark red), because `--over` on the red ring cannot be told apart;
  nothing changes above twice the budget. Over budget the last row of the calorie card reads "Zu viel" with the
  amount without a minus (otherwise "Übrig").
- `NutrientBreakdown` variant `day` shows the kcal number in `text-over` above `kcalBudget` (target plus credited
  training; reports use the kcal target).
- Excess bars (`TargetBar`): red `--over` up to twice the target, then dark red `--over-2` (bars only; text stays
  `text-over`). Micros with a maximum use `TargetBar` too (pass `over` for decimal comparisons).
- Protein is the exception: more is good, so `overTone="good"` (`overToneOf`) shows its excess green (`--over-good`,
  bar and text `OVER_TEXT`) without a second step.

## Nutrient values

- Always shown with `components/NutrientBreakdown.tsx`: variant `item` with the kcal tap for the day mode, `day` for
  the day overview and reports; the math is in shared `energyBreakdown`.
- In the day mode the energy split bar fills only the share of the kcal target (`EnergySplitBar fill`, capped at
  full; the label names the real share); everywhere else it is full.
- `MacroBars` / `TargetBar` (`components/MacroBars.tsx`) only for progress towards a target (excess as a red
  overlay).
- Ingredients (meal editor, AI review) get `NutrientsDisclosure` ("Nährwerte", collapsed).

## Charts

- `components/Chart.tsx` (uPlot). One y axis only; text uses ink tokens, never series colours.
- uPlot's own legend is off: under the plot a `ChartLegend layout="table"` (`components/ChartLegend.tsx`) shows the
  values of the cursor's day (else the newest) and switches a series with its 44 px row (`u.setSeries`). Own SVG
  charts use `ChartLegend` too (`inline`, `table` or `rows`) and write their axis text as `className="text-micro"`.
- The cursor line snaps to the day of the shown values (`cursor.move`). uPlot knows only the mouse: a finger is
  handled on `u.over` (`scrubByTouch`, `touch-action: pan-y`): after 8 px sideways it scrubs (pointer capture,
  `setCursor` clamped to the plot); up or down it leaves the page scrolling. The cursor stays on the chosen day after
  lifting the finger, and new data keeps it.
- Cursor points are filled in the series colour with a card ring (hollow ones punched holes into the line).
- Macro colours were validated with a dataviz palette checker for light and dark.
- The plot is rebuilt only when the series structure, height or theme change; new data goes in with `setData` (keep
  series arrays stable).
- Stacked bars are cumulative series drawn from 0, highest first; inner segments set `gapAbove`; segments set
  `legend: false` (no legend row, table column or cursor point); a `kind: 'legend'` series carries the total (report
  kcal: `features/reports/chartData.ts`; grey `--bar-neutral` for days without macros).
- A period without values keeps the height of its chart (`EmptyPlace`), on `/progress` and in the reports alike.
- Grey regions behind the series (creatine phases): `Chart regions` ([`creatine.md`](creatine.md)).
- The forecast chart and the history chart are own SVGs ([`forecasts.md`](forecasts.md),
  [`progress-photos.md`](progress-photos.md)); their controls are `ChartSlider`, `ChartMark`, `ChartButton`.
