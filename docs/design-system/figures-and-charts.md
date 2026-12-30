# Design system: figures and charts

Part of the design system. Read [the core](../design-system.md) in full first; this file holds the full entries of
its lookup table for this area: what to use, how, and what never to use instead. Paths are relative to
`apps/web/src` unless they start with `apps/` or `docs/`.

## Task → component

### A row of figures (week, bolus, progress, reports, a closed day)

`StatGrid` (`columns` 1 to 4, four of them two by two on a phone; rows 16 px apart; in a card inside `SectionBody`) with `Stat`
(`components/StatGrid.tsx`): label above in 12 px, figure 20 px bold, `unit` small behind it, `sub` 11 px: one
line, or a list of short lines (one line each); nothing is cut off, a line too long for its column wraps, `tone` good/over/warn/primary; `size="lg"` 30 px the
one figure of a card or view (expenditure, the change in the history comparison), `size="xl"` 36 px the figure a
dialog is about; `align="start"` for figures read from the left. A date in a figure carries its year only when it
is not the current one (`fmtDayDotYear`)

### Label and value pairs

`KeyValueList` with `KeyValueRow` (`components/KeyValueList.tsx`): default rows 48 px edge to edge in a card;
`dense` 28 px inside a card's content or a side panel (`strong` last row of a calculation, `tone` over/good/muted);
`size="xs"` nutrient tables; `onPhoto` on the big photo view; `trailing` one icon button; the key stays whole (up
to three fifths of the row), the value wraps (a long one like an e-mail with `wrap-anywhere`). A value that cannot
change in a dialog (the day of a weight being edited) is a `dense` row, not a disabled field

### The current glucose value (bolus panel)

`GlucoseValue` (`components/GlucoseValue.tsx`: `mmol`, `trend`) as the `value` of a `Stat` "Blutzucker", its age as the
`sub` ("vor 2 Min."), `NO_VALUE` without one: the value in `--bolus` with one decimal, the trend arrow in the text colour
(read by its name; none for `unknown`), the unit only for screen readers. The arrow is an icon, not a letter: Inter has no
such glyphs, and the letter of another font sits at another height on every system. Its middle is the middle of the digits,
and value plus arrow stand centred under the label by their ink (measured in `e2e/bolus.spec.ts`)

**Never:** a colour that judges the value, an old value in grey (then there is none), a live region, the unit on the screen

### Nutrients

`NutrientBreakdown` (the kcal tap switches to "Anteil am Budget", `targets` from `useDayTargets`); an ingredient's
collapsed "Nährwerte" `NutrientsDisclosure`; an own food's values as fields `NutrientEditor` (same layout, `NumberField size="compact"`);
its parts `MacroShareBar` (one macro's share of the energy), `EnergySplitBar` (the stacked split; `fill` the share
of the day), `MicroRow` (a micro with target and bar); progress to a target `MacroBars` / `TargetBar` (`size="lg"`
the 8 px day bars, `variant="min"` a minimum to reach, no excess)

### A chart and its legend

`Chart` (uPlot; its legend is a `ChartLegend layout="table"` with the values of the chosen day, a series is
switched by its 44 px row); an own SVG chart in `ChartFrame` with `ChartLegend` (`components/ChartLegend.tsx`:
`inline` marks and labels; `table` entries side by side, the value behind the name, `title`; `rows` one row per
entry with its value at the right end (the forecast's day); marks `point`, `dot`, `line`, `thickLine`, `dash`,
`band`, `region`, or none for a figure without a mark in the chart; `onToggle` makes an entry a button with `aria-pressed`, then every entry is 44 px high); never
uPlot's own legend or a hand-built list of swatches

An own SVG chart is drawn in screen pixels: its `viewBox` takes the measured width of the box around it
(`useChartWidth`, `hooks/useChartWidth.ts`), never a fixed drawing that is scaled, so `text-micro` and the 44 px grab
areas have their real size on a phone too. x labels that would touch are left out.

### The controls of an own SVG chart

`components/ChartControls.tsx`: `ChartSlider` the whole chart as the slider of the chosen day (pointer handlers and
arrow keys from the chart, `touch-pan-y`; `children` only draw, hidden from assistive technology; what opens
something goes into `controls`); `ChartMark` a mark dragged along it (A and B; its children draw a 44 px grab
area); `ChartButton` a part that opens something, in `controls` (a photo on the photo bar; `onPress`, never reaches
the chart; its focus mark a child shown by `group-focus-visible`)

### The day's calories against the budget (diary)

`CalorieRing` (`over`, the verdict of `kcalVerdict`: the excess in `--over-2` and the number red; just above the budget it is only full)
