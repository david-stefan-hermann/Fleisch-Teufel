# Goals, need calculation and expenditure from own data

The calorie target comes from one of four goals (lose, maintain, gain as a beginner or advanced) applied to the
person's expenditure: first from a formula (Mifflin-St Jeor with an activity factor), later from their own data
(intake minus the weight trend). The app suggests a new target from own data but never changes a goal by itself.

Paths are relative to `apps/web/src` unless they start with `packages/` or `docs/`. Plan:
[`../plans/2026-11-bedarfsrechnung.md`](../plans/2026-11-bedarfsrechnung.md); sources in
[`../research/2026-11-kalorien-makrobedarf.md`](../research/2026-11-kalorien-makrobedarf.md). Weight entry is in
[`amounts.md`](amounts.md), the weight forecast in [`forecasts.md`](forecasts.md), creatine phases in
[`creatine.md`](creatine.md).

## Need calculation

- Four goals in `GOALS` (shared `tdee.ts`): `lose` −0,5 %, `maintain`, `gain_beginner` +0,25 %, `gain_advanced`
  +0,1 % of body weight a week, each with its macro template (`cut` / `high_protein` / `gain`).
- `settings.goalKind` (null = set up before the goals existed) plus `weeklyRateKg` (computed on saving with
  `weeklyRateForGoal`; what older versions read). `goalKindOf` reads old settings by the sign of the rate;
  `currentWeeklyRate` lets the rate follow the current weight.
- `kcalTarget` (used by `calorieGoal` and `targetFromExpenditure`): the deficit is at most 25 % of the expenditure
  (30 % from BMI 30), then `MIN_KCAL`; `clamped` is `deficit` / `minimum` (badges "Defizit begrenzt" /
  "Untergrenze").
- Protein per kg of the current body weight without a cap; fat at least `FAT_FLOOR_PER_KG` (0,5 g/kg); carbs the rest.
  `macrosExceedKcal` gives the badge "Kalorienziel zu niedrig".
- The onboarding takes the estimate from own data (`useExpenditure`) before the formula
  (`calorieGoal(..., { expenditureKcal })`, badge "aus deinen Daten"). Goal cards in the onboarding, a goal select in
  the profile.
- `features/goals/RecalcGoalCard.tsx` ("Neue Bedarfsrechnung") shows in today's diary while `onboardedAt` is set and
  `goalKind` is null. Its X sets `kv` `goalRecalc.dismissed` (this device); finishing the onboarding hides it
  everywhere.
- Number ranges of the profile, the onboarding and the goals come from the schemas (`LIMITS`, `rangeError` in
  `lib/limits.ts`), never as numbers of their own: a height is 50 to 272 cm in the profile and the onboarding alike. The
  range stands under the field once it is left (`deferError`); while a value is refused, "Speichern", "Weiter" and the
  "Speichern" of `DiscardDialog` are disabled. With goals per weekday a refused value of a day that is not shown is named
  under the weekdays ("Montag: Protein zwischen 0 und 2.000 g", `features/goals/dayTargetErrors.ts`).
- A cleared calorie or macro field of the goals stays empty and is never saved as 0: "Speichern" is disabled (a
  weekday that is not shown is named: "Montag: Protein fehlt"), and figures that need the value show "–" (`NO_VALUE`).
- "Ziele speichern" of the onboarding needs calories and all three macros. A body weight (there and in the
  weight dialog) is `LIMITS.weightKg`, 20 to 400 kg.
- A weight is written only through `writeWeight` (`db/weights.ts`, also by the assistant). One weight
  per day: whatever replaces one (a changed entry, a new entry on a day that has one, the weight of the onboarding)
  says "Gewicht von 82 auf 81 kg geändert" with "Rückgängig" (`notifyWeightReplaced`, `lib/notifyWeight.ts`), which
  puts the old record back with every field. A new entry over a deleted one still in the trash says "… kg eingetragen"
  with "Rückgängig" and puts the tombstone back. If the weight changed again meanwhile, here or on another device,
  also to the same value, the undo leaves it and says "Gewicht inzwischen neu geändert". Nothing replaced: "Änderungen übernommen" or
  "… kg eingetragen" without undo.
- Every replaced value stays with the entry on all devices (`history`, at most 10, each value once; rules and limits in
  [`../sync.md`](../sync.md), "Frühere Werte eines Gewichts"). The dialog "Gewicht ändern" lists them under "Frühere Werte"
  with the time they were replaced; "Wiederherstellen" writes the value at once like any change, with the same toast and
  "Rückgängig", and closes the dialog. No earlier values: no list. A change taken back with "Rückgängig" never shows there.
  Read them with `earlierWeights`; everything that calculates or draws uses `kg` only.
- `saveOnboarding` writes the settings through `saveSettings` inside its one transaction (no `base`).
- Changed goals and profile values can be taken back (`notifyChanged`, `undoChange`): "Ziele geändert, gelten ab heute",
  "Ziel ab heute von 2.000 auf 2.600 kcal geändert" (`ExpenditureCard`), "Profil geändert". A run of the onboarding over
  stored goals has one toast ("Ziele geändert" or "Ziele und Gewicht geändert") that takes back settings, goal and weight
  together. The first goals replace nothing: a success toast without undo.

## Expenditure from own data (shared `expenditure.ts`)

- `estimateExpenditure` = average intake of complete days, minus credited training and steps (what is not credited
  counts as part of the base), minus the linear weight trend × 7 700, over the last 28 days. It needs 14 complete
  days and 6 weigh-ins spanning 14 days.
- It returns `{ value, reason }` (`tooFew` or `implausible`; the card shows "Daten nicht schlüssig" for the latter)
  and `uncertaintyKcal` (the slope error of the trend × 7 700 and the error of the mean intake; the card shows "±
  N").
- The value that applies is the measured one as soon as there is an estimate (also one held by a creatine phase), else
  the formula of the profile: the day forecast and the onboarding calculate with it in this order.
- The week card and the reports share "Budget Ø" (`budgetAverage`) and "Trend" (`weightTrend`).
- `ExpenditureCard` ("Bedarf am Tag") on `/progress` shows "Gemessen" ("aus deinen Daten") beside "Formel" ("geschätzt
  nach Profil"). The value that applies stands first, big and with the badge "gilt", the other one grey. Under each
  "ohne Training" or "mit Training": the formula is always without, the measured value contains the training while it is
  not credited. Without an estimate "Gemessen" says how many days and weigh-ins there are; without a profile there is no
  formula. What the measured value rests on stands behind "Berechnung".
- The card suggests a kcal target
  (`targetFromExpenditure`, applied via `features/goals/applyTargetKcal.ts`, or put off for 7 days in `kv`
  `expenditure.dismissedUntil`). The place of a suggestion just answered stays until the page is left (`EmptyPlace`:
  "Dein Ziel (2.000 kcal) passt dazu" / "bleibt"), so nothing below moves. The day
  forecast uses the estimate when available (`useExpenditure`). The card never changes a goal
  by itself.
- The card still uses `estimateExpenditure`, not the weight model of [`forecasts.md`](forecasts.md); switching it is
  left for later.
- During creatine phases the estimate is held and phase days are left out ([`creatine.md`](creatine.md)).
