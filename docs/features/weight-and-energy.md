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
- `settings.goalSince` (null = with the first goal): the day the direction of the goal changed (losing, keeping, gaining;
  the two gains are one). Every way that writes `goalKind` adds `goalSinceOf`; a new target weight alone changes nothing.
  The way to the target weight on the desktop overview starts there.
- `kcalTarget` (used by `calorieGoal` and `targetFromExpenditure`): the deficit is at most 25 % of the expenditure
  (30 % from BMI 30), then `MIN_KCAL`; `clamped` is `deficit` / `minimum` (lines "Defizit begrenzt" /
  "Untergrenze" under the figure).
- Protein per kg of the current body weight without a cap; fat at least `FAT_FLOOR_PER_KG` (0,5 g/kg); carbs the rest.
  `macrosExceedKcal` gives the badge "Kalorienziel zu niedrig".
- The onboarding takes the estimate from own data (`useExpenditure`) before the formula
  (`calorieGoal(..., { expenditureKcal })`, line "aus deinen Daten" under the figure). Goal cards in the onboarding, the choice
  "Ziel" on the page "Ziele".
- `features/goals/RecalcGoalCard.tsx` ("Neue Bedarfsrechnung") shows in today's diary while `onboardedAt` is set and
  `goalKind` is null. "Bisher" is the average day of the goal (`averageGoalDay`), the same figure as "Dein Ziel" on
  "Bedarf am Tag". "Neu" stays "–" while no target may be suggested (`maySuggest`: a creatine phase,
  before day 28), with the line of "Bedarf am Tag" that says when (`features/goals/suggestionWait.ts`, one for both).
  Its X sets `kv` `goalRecalc.dismissed` (this device); finishing the onboarding hides it everywhere.
- The phone's "Ziele" (`features/goals/GoalsPage.tsx`) holds "Ziel" (goal kind, "Zielgewicht"), "Aktivität im Alltag" and
  below them calories, macros and nutrients, with one "Speichern". "Profil" holds sex, birth date, height and
  "Gewichtseingabe". A chosen goal sets kind and weekly rate (without a known weight the stored rate stays), never
  calories or macros by itself. Only what changed is written: the chosen settings fields, the macro plan if it differs,
  and a goals record only if calories, macros or nutrient targets differ ("Ziele geändert, gelten ab heute", else
  "Ziele geändert"). "Rückgängig" takes back everything of the save. What another device changes meanwhile
  is taken over by everything not changed here (`useFollowStored`, macro plan and targets each on their own), so saving
  never writes an old target back.
- Both forms write only what was edited there; every untouched field follows the stored settings, also a change on
  another device.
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
  also to the same value, the undo leaves it and says "Gewicht inzwischen neu geändert". A new weight on a day without one says
  "… kg eingetragen" with "Rückgängig", too, which takes it out again, also out of the trash (`notifyWeight`, phone and
  desktop). The same value again: "Änderungen übernommen" or "… kg eingetragen" without undo.
- The weight changes elsewhere while its dialog is open: as on the page of a diary entry (`useStoredEntry`,
  [`navigation.md`](navigation.md)). Deleted elsewhere, the dialog says "Gewicht nicht gefunden". In a new one a typed value stays when
  another last weight arrives.
- Every replaced value stays with the entry on all devices (`history`, at most 10, each value once; rules and limits in
  [`../sync.md`](../sync.md), "Frühere Werte eines Gewichts"). The dialog "Gewicht ändern" lists them under "Frühere Werte"
  with the time they were replaced; "Wiederherstellen" writes the value at once like any change, with the same toast and
  "Rückgängig", and closes the dialog. No earlier values: no list. A change taken back with "Rückgängig" never shows there.
  Read them with `earlierWeights`; everything that calculates or draws uses `kg` only.
- `saveOnboarding` writes the settings through `saveSettings` inside its one transaction (no `base`).
- Changed goals and profile values can be taken back (`notifyChanged`, `undoChange`): "Ziele geändert, gelten ab heute",
  "Ziel ab heute von 2.000 auf 2.600 kcal geändert" (`ExpenditureCard`), "Ziele geändert" (only goal, activity,
  "Zielgewicht" or macro plan), "Profil geändert". A run of the onboarding over
  stored goals has one toast ("Ziele geändert" or "Ziele und Gewicht geändert") that takes back settings, goal and weight
  together. The first goals replace nothing: a success toast without undo, unless settings were changed with them.

## Measured expenditure (shared `expenditure.ts`)

- One calculation: `measuredExpenditure` takes the maintenance the weight model ([`forecasts.md`](forecasts.md)) has
  learned by a day (`WeightModel.b`, rounded to 10) with its standard deviation as "± N". The card, the suggested
  target, the onboarding, "Neue Bedarfsrechnung", "Tag abschließen" and the forecast all use it (`useExpenditure(date)`;
  a past day has the value of that day). Never calculate a second one beside it.
- What is credited (training, steps) is taken off the eaten kcal; what is not credited stays in the value as part of
  the everyday expenditure.
- There is a value from 21 days after the start of the model (`EXPENDITURE_FROM_DAYS`), with 14 complete days and 4
  weigh-ins spanning two weeks since then (losing weight, days below 75 % of their budget do not count, `isCountedDay`).
  Budgets come from the stored goals, never from the measured value, so the two do not feed each other. Otherwise `reason` says why not: `tooFew`, `stale` (no weigh-in or no
  complete day for more than 28 days) or `implausible` (outside 900 to 6 000 kcal, or a level moving more than 2 kg a
  week). The value that applies is the measured one as soon as there is one, else the formula of the profile.
- `useWeightModel` and `useExpenditure` share one store per device database (`lib/weightModelStore.ts`): one reading of
  the diary (a query per month, up to a year), one calculation, a new one only when its input changed. It lives while a
  page listens, plus five seconds; after that the months stay in memory, so the next page has its value once the newest
  two are read again. Nothing that is always on screen may ask for it (`RecalcGoalCard` asks only once it is known to
  show), and a page shows what does not depend on it first ("Tag abschließen"; "Bedarf am Tag" keeps its place empty).
- `ExpenditureCard` ("Bedarf am Tag") on `/progress` shows "Gemessen" ("aus deinen Daten") beside "Formel" ("geschätzt
  nach Profil"). The value that applies stands first, big and with the badge "gilt", the other one grey. Under each
  "ohne Training" or "mit Training": the formula is always without, the measured value contains the training while it is
  not credited. Without a value "Gemessen" says how far it is ("Tag 12 von 21", days, weigh-ins), since when nothing is
  new, or "Daten nicht schlüssig"; without a profile there is no formula. "Berechnung" lists what goes into the model:
  eaten and training on average, complete days, weigh-ins, its first day, the value it started at.
- The card suggests a kcal target (`targetFromExpenditure`, applied via `features/goals/applyTargetKcal.ts`, or put off
  for 7 days in `kv` `expenditure.dismissedUntil`) from 28 days after the start (`SUGGEST_FROM_DAYS`; before that
  "Vorschlag für dein Ziel ab …"), when it is at least 100 kcal off the goal, and never while a creatine phase holds it
  back ([`creatine.md`](creatine.md)). The place of a suggestion just answered stays until the page is left
  (`EmptyPlace`: "Dein Ziel (2.000 kcal) passt dazu" / "bleibt"), so nothing below moves. The card never changes a goal
  by itself.
- `packages/shared/test/measured-expenditure.test.ts` holds simulated people whose true need is known: run it after any
  change of the model.

## The words

One word per thing, everywhere (`apps/web/test/weight-words.test.ts` refuses the older ones):

| Word                 | What it is                                                                               |
| -------------------- | ---------------------------------------------------------------------------------------- |
| "Gewicht"            | a weigh-in, the points of a chart                                                        |
| "Trend"              | the smoothed weight on a day, always a level in kg; the one smoothed line of every chart |
| "Veränderung"        | a difference of the trend over a period or between two days, with its sign               |
| "Pro Woche"          | the change per week (in running text "… kg pro Woche")                                   |
| "Zielgewicht"        | the target weight                                                                        |
| "Prognose", "Spanne" | the trend to come and the range it is expected in ([`forecasts.md`](forecasts.md))       |
| "Bedarf am Tag"      | the maintenance; "ohne Training" or "mit Training" says what it holds                    |

## How the weight moved (shared `weightTrend.ts`)

- Every "kg pro Woche" and every change over a period comes from the trend (`exponentialTrend`), never from single
  weigh-ins or a line of its own: `weeklyTrend` ("Pro Woche" on `/progress` and in the history view, the last 30
  days), `trendChange` (the rate between two photos) and `weightTrend` ("Veränderung" of the week card and the reports). They
  get all weigh-ins, also those before the period.
- "Bis zum Ziel" and "30 Tage" on `/progress`, the forecast and "Tag abschließen" take the trend, too.
- A trend line (`dailyTrend`) has its points at the weigh-ins and runs straight from one to the next; after the last one
  it holds its value up to today, where the forecast goes on. Every figure for a day looked back at (a photo, the chosen
  day, the start of a period) is read off that line with `trendOn`, so point and number agree on every day. What was
  known on a past day itself, without what came after it, is `weightOn` of the trend: only where a forecast of that day
  begins ("Tag abschließen", the chosen day of the forecast chart).
- `trendChange` begins at the line's value on the first day and ends at the last weigh-in of the period: a week that is
  over does not change with a later weigh-in. `weightTrend` hands it the day before the period, and "30 Tage" begins 30 days
  ago: both count every day of the period (seven days are seven steps), and the weeks add up to the whole. A change that names
  its first day ("seit 3.12.", two photos) begins on that day.
- Too few weigh-ins give `NO_VALUE`: under 4, under 7 days, or none in the period. `weeklyTrend` leaves the first two
  weeks of a trend out (it runs behind the weight there), so it begins after three weeks; a pause of more than 21 days
  begins a new trend.
- Creatine phases are taken out (`weightsWithoutWater`): their days dropped, what follows lower by the jump. The trend
  itself and the "Veränderung" of the history view and the photo comparison, which is read off its line, show the weight as
  it is, with the water; the week card and the reports leave it out and then say "ohne Kreatin".
- The week card takes every figure from the calculation of the reports (`weekSummary` over `periodStats`).

## Desktop

On a computer goals and weight are also shown by the pages `/overview` and `/weight`, with the same calculations and
write functions ([`desktop.md`](desktop.md)). `/goals` shows a page of its own there: a goal chosen on it sets kind, rate and
calories at once (`features/desktop/goals/chooseGoal.ts`), and the suggestion is the one of "Bedarf am Tag"
(`features/goals/TargetSuggestion.tsx`), with the same "Berechnung" (`NeedCalculation.tsx`).
