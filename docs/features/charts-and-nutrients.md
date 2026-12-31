# Charts, the calorie ring and nutrient display

Nutrient values look the same everywhere: one breakdown component for foods, meals, days and reports, bars only
for progress towards a target, and one colour language for excess (red, then dark red beyond twice the target;
green for protein, where more is good). Time series use uPlot with a shared legend; charts that need touch scrubbing
are own SVGs on the same tokens.

Paths are relative to `apps/web/src`. Which component to use for a chart or a nutrient view is in
[`../design-system/figures-and-charts.md`](../design-system/figures-and-charts.md).

## Calorie ring and excess colours

- "Im Ziel" is one rule, shared `kcalVerdict` (`packages/shared/src/dayVerdict.ts`), for the week strip, the calendar,
  the calorie card, the reports and the kcal bars of the history view, days, weeks and averages alike: 95 to 105 % of
  the budget (kcal target plus the credited training and steps), both ends included, in whole kcal. Losing weight
  (`isLosing`) it begins at 75 % (`LOSING_FROM_PERCENT`): eating less is the aim, but below that something was most
  likely not logged. `over` holds at
  once; `ok` and `under` need complete days (`isCompleteDay`); no goal, no verdict. Never compare kcal with a budget
  anywhere else (`packages/shared/test/strip-mark.test.ts`, `apps/web/test/kcal-verdict-twin.test.tsx`).
- Losing weight, a grey day does not count, closed or not: it is in no average, no "Vollständige Tage", not in the
  weight model, the forecast or the measured expenditure. One rule, `isWholeDay` (`isCountedDay` for a `DailyRow`),
  which asks the verdict itself, so colour and counting never part. The day keeps its grey, and diary, bars and the kcal
  of the daily CSV show what was logged. Without any day that counts a period falls back to its logged days, without a
  verdict (`PeriodStats.basis`). With the other goals every complete day counts, a grey one too.
- Goal records have a date but no kind of goal; the kind is in the settings alone (`goalKindOf`). So the present goal
  judges every day, week and average, also those before a change of goal; the budget stays the one of each day.
- Colours of a verdict: in the target green, over it red, under it grey (never red), without a verdict no colour. A word
  or an `aria-label` says the same ("im Ziel", "über dem Ziel", "unter dem Ziel").
- `CalorieRing`: the excess arc is `--over-2` (dark red), because `--over` on the red ring cannot be told apart;
  nothing changes above twice the budget. Above the budget the last row of the calorie card reads "Zu viel" with the
  amount without a minus (otherwise "Übrig"); the arc and the red numbers come only over the target (`DaySummary.over`).
- `NutrientBreakdown` variant `day` (day details, reports) gets the budget as its kcal target and shows the number in
  `text-over` with `kcalOver` (the caller asks the rule).
- Excess bars (`TargetBar`): red `--over` up to twice the target, then dark red `--over-2` (bars only; text stays
  `text-over`). Micros with a maximum use `TargetBar` too (pass `over` for decimal comparisons).
- Protein is the exception: more is good, so `overTone="good"` (`overToneOf`) shows its excess green (`--over-good`,
  bar and text `OVER_TEXT`) without a second step.

## Reports

- Averages stand on the days of `PeriodStats.basis` (the days that count, `isCountedDay`, else the logged ones), and so do the targets they
  are measured at: "Ø pro Tag" at the average budget (`avgBudgetKcal`, the "Budget Ø" above it, judged by
  `avgVerdict`), the macros at `avgTargets`, the further nutrients at `averageMicroTargets` of the same days, never at
  the targets of the last day.
- "Vollständige Tage" names the days in the target ("11 im Ziel (±5 %)", losing weight "(75 bis 105 %)", `daysOnTarget`).
- Tile "Training": minutes, number and kcal count the same records, all trainings without the steps; the kcal of the
  steps stand on a line of their own (always, so the page keeps its height). A training is a row of the diary's
  training card (`groupTrainingEntries`): a package counts once however many activities it has, a free entry once,
  steps never. Days without food count too.
- The week card and the history view take kcal and budget from the same days (`isCountedDay`, `budgetAverage`), so
  their averages are those of the reports. They show no training figures.

## Nutrient values

- Always shown with `components/NutrientBreakdown.tsx`: variant `item` with the kcal tap for the day mode, `day` for
  the day overview and reports; the math is in shared `energyBreakdown`.
- The day mode ("Anteil am Budget") measures the kcal of a food, meal or group at the budget of its day (target plus the
  credited training and steps, as the calorie card), macros and micros at their targets: every page takes them from
  `useDayTargets(date)` (`hooks/data.ts`), a saved meal those of today.
- In the day mode the energy split bar fills only the share of the budget (`EnergySplitBar fill`, capped at
  full; the label names the real share); everywhere else it is full.
- `MacroBars` / `TargetBar` (`components/MacroBars.tsx`) only for progress towards a target (excess as a red
  overlay).
- Ingredients (meal editor, AI review) get `NutrientsDisclosure` ("Nährwerte", collapsed).

- Vitamins and minerals have targets on the desktop only (DGE reference values, `referenceValue` in shared; see
  [`desktop.md`](desktop.md)). The phone shows their amounts.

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
- Lines run from the left edge of the plot to the right one. What is drawn outside `xRange` only leads them in and out
  (the last value before the period; `/progress`: the trend held to today): it is no day to choose, no legend value
  and no table row. Without an earlier value a line begins at its first one, never invented. Only bars get half a day
  of air at the edges; where lines and bars share an axis, the lines run through it.
- Calories against the budget look the same everywhere (`lib/kcalChart.ts`): bars from 0, coloured by the verdict of
  `kcalVerdict` (pale for an incomplete day), the budget as the step line "Budget" (`stepPath`, in uPlot
  `kind: 'step'`), the legend `kcalLegend`. So on `/progress` (forecast), in the reports and in the history view.
- A weight chart has the weigh-ins as points and the trend as its one line in ink (`TREND_COLOR`, `lib/weightChart.ts`: red
  means over the target), on `/progress`, in the reports and in the history view alike; its
  scale runs around the values (at least 2 kg to both sides of a single one), only bars and grams begin at 0.
- What the weight model reckons is blue (`FORECAST_COLOR`, `lib/weightChart.ts`), never the colour of a verdict or a
  macro: the forecast dashed (`FORECAST_DASH`) in its band (`FORECAST_BAND_ALPHA`, also in the legend), the learned need
  solid, the eating it assumes dashed. `apps/web/test/contrast.test.ts` holds it apart from every colour beside it, also
  for red and green blind eyes.
- An own SVG line is drawn with `curvePath`: smooth, but never beyond two neighbouring values.
- A period without values keeps the height of its chart (`EmptyPlace`), on `/progress` and in the reports alike.
- Grey regions behind the series (creatine phases): `Chart regions` ([`creatine.md`](creatine.md)).
- The forecast chart and the history chart are own SVGs ([`forecasts.md`](forecasts.md),
  [`progress-photos.md`](progress-photos.md)); their controls are `ChartSlider`, `ChartMark`, `ChartButton`.

## Desktop

The desktop pages draw their own charts (`components/desktop`, with pointer, comparison and step) with the same
colours, verdicts and limits; the phone's charts are unchanged ([`desktop.md`](desktop.md),
[`../design-system/desktop.md`](../design-system/desktop.md)).
