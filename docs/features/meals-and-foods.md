# Saved meals, recipes and own foods

A saved meal ("Meal" in the UI) is a reusable list of ingredients with amounts and an optional photo; logging it
puts its ingredients into the diary as one group. A meal with a cooked weight is a recipe and can become a food of
its own. Own foods are edited in a form laid out like the nutrient overview, and can be filled from a barcode or a
photo of the nutrition label.

Paths are relative to `apps/web/src` unless they start with `packages/`.

## Saved meals

- "Neues Meal" on `/meals` (`startNewMeal`): a draft with `isNew`, no record until "Speichern" with a name and an
  ingredient; left without input it is dropped.
- `/meals/$mealId` with `date` and `meal` logs (`MealLogView`, the photo on top as `SavedPicture size="hero"`): a swipe
  (the X behind the row, `leftKind="leaveOut"`) or the X at its end leaves an ingredient out of this entry only
  (`useRemoveWithUndo`, toast „„…“ entfernt“ with undo), the last one too: the list is then empty, the cards
  "Nährwerte" and "Menge" go and "… kcal eintragen" (with `into`: "0 Zutaten hinzufügen") is disabled until
  "Rückgängig" brings one back; a right swipe copies the ingredient at the amount the view would log and pins its
  food. Its header pin (`PinToggleButton`) pins the meal. Without `date`/`meal` the page edits (`MealEditor`, its
  photo card `DraftPhoto`, the same as the training editor's, no header pin). A saved meal's picture in lists is
  `SavedPicture kind="meal"` (named "Meal").
- `/meals`: pinned first, then by name (as `/trainings`); the order settles when the page opens
  (`usePinSnapshot`), the mark (`PinMark`) shows at once. A right swipe copies the meal at 1× as a group with its
  photo, a rest and a pull pins it (`useRowSwipe().meal`); the left swipe deletes with undo.
- `/custom-foods`: the same order rule; a right swipe copies an own food at its default portion and pins it; no
  left swipe (deleting is in the editor).
- Ingredient cards (meal editor, AI review; `MealItemCard swipe`, `IngredientCard onCopy pin pinned`) copy the
  ingredient as it is and pin its food on their head; an estimate pins by saving an own food first.
- The editor writes a device draft (`db/mealDraft.ts`, `kv`); only `saveMealDraft` touches the synced record.
  `addItemToMeal` (food search `into=meal:`) appends to the draft. The draft carries `baseUpdatedAt`
  (`ConflictBanner`).
- Removing an ingredient (the red trash of `IngredientCard`) is `useRemoveWithUndo`
  (`hooks/useRemoveWithUndo.ts`, shared with every editor and both log views): gone at once, toast
  „„…“ entfernt“ with undo, which puts it back at its place in the draft as it is then (later edits stay). The undo
  lives as long as the form: saving, deleting, discarding or a remount ("Neu laden") close the toast.
- The last ingredient can be removed too (a photo may wait in the draft while the person goes on): the list is empty,
  "Zutat hinzufügen" stays where it is, no empty state; the card with "Menge gesamt" and "Summe" goes until an
  ingredient is back. "Speichern", "Als Lebensmittel speichern" and the save of `DiscardDialog` are disabled meanwhile
  (`saveMealDraft` throws for an empty draft, the page never calls it then); "Verwerfen" drops the draft as always. A
  draft stored with no ingredient opens the same way.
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
- Leaving with changes asks with `DiscardDialog` through a router blocker, like the meal and training editors (new
  and existing foods): only when something differs from what the form opened with (a prefilled new form left
  untouched leaves without a question; a filled label counts as a change); "Speichern" is off while a field holds a
  refused value. Saving and deleting leave without asking. A removed portion has its own undo ("„…“ gelöscht").
