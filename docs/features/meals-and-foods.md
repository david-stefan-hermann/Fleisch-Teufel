# Saved meals, recipes and own foods

A saved meal ("Meal" in the UI) is a reusable list of ingredients with amounts and an optional photo; logging it
puts its ingredients into the diary as one group. A meal with a cooked weight is a recipe and can become a food of
its own. Own foods are edited in a form laid out like the nutrient overview, and can be filled from a barcode or a
photo of the nutrition label.

Paths are relative to `apps/web/src` unless they start with `packages/`.

## Saved meals

- "Neues Meal" on `/meals` (`startNewMeal`): a draft with `isNew`, no record until "Speichern" with a name and an
  ingredient; left without input it is dropped.
- `/meals/$mealId` with `date` and `meal` logs (`MealLogView`): a swipe or the X at its end leaves an ingredient out
  of this entry only, with undo. Without them the page edits (`MealEditor`).
- The editor writes a device draft (`db/mealDraft.ts`, `kv`); only `saveMealDraft` touches the synced record.
  `addItemToMeal` (food search `into=meal:`) appends to the draft. The draft carries `baseUpdatedAt`
  (`ConflictBanner`).
- Ingredients show `NutrientsDisclosure` ("Nährwerte", collapsed). "Meal eintragen" opens one ingredient row at a
  time.
- Naming in the UI: "Meals" and "Trainings", never "Gespeicherte Meals" / "Gespeicherte Trainings".

## Recipe mode

- `meals.cookedGrams` (shared `recipes.ts`: `mealPer100`, `mealFactorForGrams`, `foodFromMeal`).
- The meal editor has the field under "Rezept" and a header icon "Als Lebensmittel speichern" (`saveMealAsFood`: an
  own food per 100 g cooked, with the portion "Ganzes Rezept").
- `MealLogView` takes "Gegessen (gekocht)" in grams when the weight is known.

## Own food editor

- `NutrientEditor` (the same layout as the breakdown, fields instead of numbers) on the pure form logic in
  `features/foods/customFoodForm.ts`.
- kcal follow the macros with the EU label formula (`kcalFromMacrosEu`: 4/4/9 plus 2 kcal per g of fibre; the macro
  split everywhere stays 4/4/9) until typed over. kJ follow kcal, sodium follows salt; each is editable and computes
  back. No mode is stored: on opening, kcal count as automatic when they match the formula to 0.5 kcal
  (`isAutoKcal`). All ten values are saved.
- Barcode scan via `BarcodeScanSheet`, label photos via `LabelCaptureSheet` (barcode detection and the label call on
  top of the generic `PhotoCaptureSheet`; both on `FullscreenOverlay`). A field filled from outside flashes with
  `.field-flash`. The barcode duplicate hint is informational only.
- The label reading is described in [`ai-analysis.md`](ai-analysis.md).
