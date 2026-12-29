# Saved meals, recipes and own foods

A saved meal ("Meal" in the UI) is a reusable list of ingredients with amounts and an optional photo; logging it
puts its ingredients into the diary as one group. What is logged is logged: the group takes the meal's ingredients,
amounts and photo of that moment as its own, and editing or deleting the meal later never changes a logged group
([`diary.md`](diary.md), `groupPicture`). A meal with a cooked weight is a recipe and can become a food of
its own. Own foods are edited in a form laid out like the nutrient overview, and can be filled from a barcode or a
photo of the nutrition label.

Paths are relative to `apps/web/src` unless they start with `packages/`.

## Saved meals

- An ingredient is stored with a copy of its food, and every read of a saved meal lays the food of now over it
  (`currentMeals`, `currentItems` in `db/currentFood.ts`): `/meals`, the food search, "Meal eintragen", the editor and
  its draft, the assistant's logging and its `search_foods` on the server (own foods; the rule is in
  `packages/shared/src/currentCopies.ts`). So a changed name, brand or value shows and is logged at once, the amount and the
  weight of its portion stay. The record is not rewritten, and a changed food is no unsaved change of a draft
  (`isDirty`). A deleted food keeps the copy. A new place that reads `db.meals` for its ingredients goes through these
  functions (`test/current-food.test.tsx`).
- The name of a meal, a training and an own food is the page's title on the page ground (`NameTitle` in
  `RecordTitle`, above the first card, it wraps); the head names the kind ("Meal", "Training", "Eigenes
  Lebensmittel"). A tap on the name opens "Umbenennen" and writes the name into the draft; there is no name field in
  the content. "Speichern" of a record without a name opens the same dialog worded "Meal speichern" / "Training
  speichern" / "Lebensmittel speichern" (`useNameAsk`, `hooks/useNameAsk.ts`); its confirm takes the name and saves,
  "Abbrechen" stores nothing. A pasted copy keeps its name and saves at once. The save of `DiscardDialog` is off for
  a record without a name (`test/name-title-twin.test.tsx`).
- "Neues Meal" on `/meals` (`startNewMeal`): a draft with `isNew`, no record until "Speichern" with an ingredient
  (the name is asked then); left without input it is dropped.
- `/meals/$mealId` with `date` and `meal` logs (`MealLogView`, the photo on top as `SavedPicture size="hero"`): a swipe
  (the X behind the row, `leftKind="leaveOut"`) or the X at its end leaves an ingredient out of this entry only
  (`useRemoveWithUndo`, toast „„…“ entfernt“ with undo), the last one too: the list is then empty, the cards
  "Nährwerte" and "Menge" go and the footer "Eintragen" (with `into`: "Hinzufügen") is disabled until
  "Rückgängig" brings one back; a right swipe copies the ingredient at the amount the view would log and pins its
  food. While an ingredient is left out, the page ⋯ holds "Wiederherstellen" (`IconRestore`, also on an emptied
  list; the card head of "Zutaten" stays empty): it brings every left out ingredient back at its place, the total amount stays, the removal
  toasts close and „Zutaten wiederhergestellt“ offers "Rückgängig"; no footnote names what is left out. On top `UsageMeta` ("N× eingetragen", "Zuletzt …": `mealLogStats`, the
  loggings of the meal within `SUGGESTION_DAYS`), the toast of logging is „„<Name>“ eingetragen“ with undo (`notifyLogged`). A change of the meal on
  another device is taken over while nothing was changed here; after a change `ConflictBanner logging` asks and the
  view keeps the ingredients the choices were made on until "Neu laden" or "Meine Änderungen behalten" (left out
  ones by position). Its head is [`HeaderMealPicker`] [⋯ Wiederherstellen while one is left out, "Bearbeiten",
  "Anpinnen"], no save item: the meal is saved, "Bearbeiten" changes it (the
  twin of "Training eintragen", which has no picker, `test/log-views-twin.test.tsx`). It logs into the diary meal of
  its URL (`date`, `meal`, `dm`), carried on from the food search; a pick in its head changes that meal in the URL
  (`useMealPickInUrl`); no "Mahlzeit" field. With `into` neither picker nor "Bearbeiten", only "Anpinnen". The card "Menge" holds only `TotalAmount`. The footer reads exactly
  "Eintragen" (no kcal, no meal name; the sum stands in "Nährwerte"), with `into` exactly "Hinzufügen"; a meal of
  0 kcal that has parts stays loggable (`test/log-target-twin.test.tsx`). Without `date`/`meal` the page edits (`MealEditor`, its
  photo card `DraftPhoto`, the same as the training editor's). The editor's head is a ⋯ [Anpinnen, separator, "Meal löschen"] for a
  stored meal and empty for a new one, as the training and own food editors (`test/editor-heads-twin.test.tsx`): the pin acts at
  once with the toast of every pin (a record of `pins`, never the draft), so "Verwerfen" keeps it. A saved meal's picture in lists is
  `SavedPicture kind="meal"` (named "Meal").
- `/meals`: pinned first, then by name (as `/trainings`); the order settles when the page opens
  (`usePinSnapshot`), the mark (`PinMark`) shows at once. A right swipe copies the meal at 1× as a group with its
  photo, a rest and a pull pins it (`useRowSwipe().meal`); the left swipe deletes with undo.
- `/custom-foods`: the same order rule; a right swipe copies an own food at its default portion and pins it; the
  left swipe deletes with undo („„<Name>“ gelöscht“), as `/meals`, `/trainings`
  and `/custom-sports` (`test/saved-lists-twin.test.tsx`).
- Duplicating (the twin of `/trainings`, one piece `ListPasteMenu`, `test/saved-lists-paste-twin.test.tsx`): while
  the clipboard holds something the list takes, its page head shows a ⋯ ("Aktionen für Meals" / "Aktionen für Eigene
  Lebensmittel") with one item (`IconPaste`), „„<Name>“ als neues Meal einfügen“ / „„<Name>“ als neues Lebensmittel
  einfügen“; otherwise the head has no ⋯. `/meals` takes a copied group or diary meal (`mealSource`, the rule of "Als Meal speichern"), never a
  single entry or a training; `/custom-foods` one entry of a food with an id (`ownFoodSource`: BLS, Open Food Facts
  or own; an own food deleted since takes no paste, `ownFoodSourceGone`, so the copy never opens an empty form),
  never a quick entry, an estimate or a training. A tap opens the "new" editor prefilled under the same
  name (never „(Kopie)“): `/meals` a new meal draft (`startNewMeal(db, mealPaste(clip))`) with the ingredients and
  the first photo (shared by id; the draft's `pasted` is what it started with, so "Speichern" is ready at once, a
  removed photo stays removed, and the untouched copy leaves without a question and leaves no draft);
  `/custom-foods` `/custom-food/new?copy=<foodId>`, which starts such a draft too, the way of "Werte korrigieren" (badge „Kopie von „<Name>““, only
  an Open Food Facts product brings its barcode). Nothing is stored until "Speichern"; pasting keeps the clipboard.
- Ingredient cards (meal editor, AI review; `MealItemCard swipe`, `IngredientCard onCopy pin pinned`) copy the
  ingredient as it is and pin its food on their head; an estimate pins by saving an own food first.
- The editor writes a device draft (`db/mealDraft.ts`, `kv`); only `saveMealDraft` touches the synced record.
  `addItemToMeal` (food search `into=meal:`) appends to the draft. The draft carries `baseUpdatedAt`
  (`ConflictBanner`).
- Removing an ingredient (the red trash of `IngredientCard`) is `useRemoveWithUndo`
  (`hooks/useRemoveWithUndo.ts`, shared with every editor and both log views): gone at once, toast
  „„…“ entfernt“ with undo, which puts it back at its place in the draft as it is then (later edits stay). The undo
  lives as long as the form: saving, deleting, discarding or a remount ("Neu laden") close the toast.
- The X of the photo (`DraftPhoto`, both editors) says "Foto entfernt" with "Rückgängig" (`usePhotoUndo`): the saved photo
  shows again (no change), a picked one waits again with its bytes. Picking another photo and leaving close the toast; once
  the draft is saved or discarded the undo writes nothing (`test/editor-photo-twin.test.tsx`).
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
- The meal editor has the field under "Rezept" and at the foot of that card the worded button "Als Lebensmittel
  speichern" (`CardActions`, outline; disabled without an ingredient; `saveMealAsFood`: an own food per 100 g cooked,
  with the portion "Ganzes Rezept").
- `MealLogView` takes "Gegessen (gekocht)" in grams when the weight is known.

## Own food editor

- The name is the title (`NameTitle`, rule above); the brand keeps its field. "Speichern" shows a refused value's
  error first, then asks for a missing name.
- `NutrientEditor` (the same layout as the breakdown, fields instead of numbers) on the pure form logic in
  `features/foods/customFoodForm.ts`.
- kcal follow the macros with the EU label formula (`kcalFromMacrosEu`: 4/4/9 plus 2 kcal per g of fibre; the macro
  split everywhere stays 4/4/9) until typed over. kJ follow kcal, sodium follows salt; each is editable and computes
  back. No mode is stored: on opening, kcal count as automatic when they match the formula to 0.5 kcal
  (`isAutoKcal`). All ten values are saved.
- "pro 100 g" / "pro Portion" never relabels values, it converts them (`switchBasis`): the food stays the same. The
  values per 100 g are kept beside the fields (`BasisState.base`) and saved; until "Portionsgröße" is given no value
  fields show. Values typed or read per portion into an empty form count for the size given.
- The editor writes a device draft (`db/foodDraft.ts`, `kv` `foodDraft:<id>`, one kind of `db/editorDraft.ts` like the
  meal and training editors), so every field survives a reload, also a half typed portion; only `saveFoodDraft`
  touches the synced record, and never one deleted meanwhile. The draft carries `baseUpdatedAt` (`ConflictBanner`): the
  version of the food and of the portions added on the food page (`readOwnFood`), which its list shows and takes over
  (`test/editor-draft-twin.test.tsx`, `test/food-draft.test.tsx`).
- `/custom-food/new` is only the entry of every link to a new food: it starts the draft from its URL (`name`, `barcode`,
  `copy`; `startNewFood`) and replaces itself with `/custom-food/<id>`, keeping the target (`date`, `meal`, `dm`, `mn`,
  `into`) and `label`.
- "Portionen": a tap on a row changes it (`PortionDialog`), the red trash removes it (`useRemoveWithUndo`, toast
  „„…“ entfernt“; one added under its name meanwhile gives way on undo). A portion typed below and not added
  with the plus is saved with the food; half of one is refused at its field. A name the list has gets the new weight
  ([`amounts.md`](amounts.md), "One portion per name").
- Barcode scan via `BarcodeScanSheet`, label photos via `LabelCaptureSheet` (barcode detection and the label call on
  top of the generic `PhotoCaptureSheet`; both on `FullscreenOverlay`). A field filled from outside flashes with
  `.field-flash`. The barcode duplicate hint is informational only.
- The label reading is described in [`ai-analysis.md`](ai-analysis.md).
- Leaving with changes asks with `DiscardDialog` through a router blocker, like the meal and training editors (new
  and existing foods): only when something differs from the food, or for a new one from what it started with (a
  prefilled new form left untouched leaves without a question and leaves no draft; a filled label counts as a change); "Speichern" is off while a field holds a
  refused value. Saving and deleting leave without asking.
- A copy (`?copy=<id>`: "Werte korrigieren" of a product, or pasted on `/custom-foods`) opens prefilled with the
  badge „Kopie von „<Name>““ for any source; only an Open Food Facts product brings its barcode.
- Head: a ⋯ [Anpinnen, separator, "Lebensmittel löschen"] for a stored food (the pin item with `foodPin`, at once with the toast of every pin,
  independent of "Speichern" and of leaving without saving), nothing for a new one; the twin of the meal and training
  editors (`test/editor-heads-twin.test.tsx`).
