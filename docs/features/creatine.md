# Creatine phases

Starting or stopping creatine moves body water by about a kilogram within days. The person enters such phases under
Mehr → Kreatin; the weight trend then leaves the phase out, the forecast and the measured expenditure let the
weight jump, so the water does not look like fat gain or loss. "Kreatin" in the UI, `waterPhases` in code.

Paths are relative to `apps/web/src` unless they start with `packages/` or `docs/`. Plan:
[`../plans/2026-12-kreatin-phasen.md`](../plans/2026-12-kreatin-phasen.md), mockup
[`../plans/2026-12-kreatin-phasen-mockup.html`](../plans/2026-12-kreatin-phasen-mockup.html) (v3).

## Data

- Synced `settings.waterPhases`: `kind` (`creatine_load` / `creatine_stop`), `start` as the key, `days`,
  `bufferDays`, `offsetKg` (the water set by hand, stored signed; null = estimated). The field "Wasser" takes an amount
  without sign and the page gives it the direction of the phase kind (`waterDir` in `features/more/creatine.ts`).
- Written only through `putWaterPhase` / `removeWaterPhase` (`db/waterPhases.ts`: read the list in the transaction,
  sorted, empty = null).
- A changed phase says "Kreatin-Phase geändert" with undo. `putWaterPhase` returns the phases it wrote over,
  `undoWaterPhase` puts exactly these back in the list as it is then: other phases stay, and a phase changed since stays
  too ("Kreatin-Phase inzwischen neu geändert").

## Shared logic (`waterPhases.ts`)

- `phaseSpan` (days plus buffer are not counted), `phaseSettle` (6 weigh-in days spanning 7 after the span),
  `phaseStage`, `phaseOffsetKg` (the computed jump from 28 days before and after), `phaseJump` (the one place that
  says which jump counts).
- `phaseOffsetKg` runs one common slope over the weigh-ins before and after (`segmentedTrend` in `forecast.ts`).

## Effects

- The weight model lets the level jump on phase days (`WATER_PHASE_DEFAULTS`, or `offsetKg` with
  `FIXED_JUMP_SD_KG`), and the back-test skips pairs across a span. The measured expenditure is the model's, so it goes
  on during a phase.
- No new target meanwhile: `phaseHold` (shared `expenditure.ts`) holds suggestions from the start of a phase until its
  weigh-ins settle, at most 28 days after its span. The card (`ExpenditureCard`, texts in `features/more/creatine.ts`)
  then says "Neuer Vorschlag ab …" (never a day before the model's first 28 are over, `suggestFrom`; the page and "Mehr" name
  the same day through `suggestFromDay`) / "nach N weiteren Wiegungen" with a `FooterRow` to the page, "Neue Bedarfsrechnung"
  names no new goal but the same line and the phase. Under "Berechnung" a line per phase says that its water is taken
  out, with the kg only when set by hand (`waterSentence`).
- Every weight change (`weeklyTrend`, `trendChange`, `weightTrend`) goes through `weightsWithoutWater`
  ([`weight-and-energy.md`](weight-and-energy.md)): phase days dropped, the jump taken off afterwards; while it is not
  known yet the trend ends before the phase, 28 days after the span it begins anew behind it. Sub lines "letzte 30 Tage"
  and "ohne Kreatin" on `/progress`, "ohne Kreatin" under "Veränderung" of the week card and the reports when their
  days hold one (`isBlocked`); the wide history view and the photo comparison have room for "ohne Kreatin-Phase".
- Charts: `Chart regions` (grey `CHART_REGION`, behind the series, no text) plus a legend-only series
  `swatch: 'region'` "Kreatin-Phase"; the forecast chart draws the same areas and a `ChartLegend` row.

## Page

Mehr → Kreatin (`/settings/creatine`, `CreatinePage`: built like `MealsPage`; the dialog like `WeightDialog`). The
field "Wasser" is `components/ComputedValueField.tsx`, the one element for "computed or own number" (`TrainingKcal`
wraps it too): never build another.
