# Diary: rows, groups, clipboard, suggestions, week strip, closing and sharing a day

The diary is the start page. It shows the week strip, the calorie card, the day's meals with their rows (single
entries and groups of entries logged together), the training card and the day note. This document covers the rows
and groups, copying and pasting, the group editor, the suggestions under each meal, the week strip, closing days
and sharing a day as an image. Meals themselves are in [`diary-meals.md`](diary-meals.md), trainings in
[`trainings.md`](trainings.md).

Paths are relative to `apps/web/src` unless they start with `apps/`, `packages/` or `docs/`.

## Diary header

The diary header reads: cloud (`SyncIndicator`, a sign, [`app-shell.md`](app-shell.md)), then the one ⋯
(`DiaryHeadMenu` on `HeadMenu`, always shown): "Tag teilen" (disabled until the day is read), then, while something
is copied, the clipboard group behind a separator (overline "Kopiert", the name, kcal and parts; "Als Meal speichern"
for groups and meals, `saveMealFromItems`; "Als Training speichern" for a copied package or several copied trainings,
not for one free training; the red "Zwischenablage leeren" with undo, last). The diary header has no day
arrows (days change in the week strip, further ones in the calendar the date opens, see "Calendar"); E2E specs move days with `shiftDay` (`apps/web/e2e/days.ts`).

## Seams for the desktop

The desktop diary ([`desktop.md`](desktop.md)) uses the parts of this page instead of building them again. Without
these props the phone's page is as described here.

- `ExerciseCard onOpen`: takes the pages a tap would open (rows and the ⋯ menu, handed on to `TrainingCardMenu`) as a
  `PhoneTarget` instead of navigating there.
- `ExerciseCard frame`: another head and box around the same rows and actions, given `{ total, action, children }`;
  without it the training card.
- `useNoteDraft(date, note)` (`features/diary/NoteCard.tsx`): the text of a day's note as it is typed, with every rule
  of saving it (see "Complete days"). The phone's card and the desktop's side use it, one mounted per day
  (`key={date}`).

## Calorie card

- `CalorieCard` (`features/diary/CalorieCard.tsx`): ring and the rows Ziel, Essen, Training, Übrig (`CalorieOverview`;
  "Training" adds exactly the credited kcal, "+ 0" in grey while nothing counts, no badge),
  with the three macro target bars under them, in both states. The whole overview and the `DisclosureRow` "Nährstoffe" under
  it (the same row as "Weitere Nährstoffe") open and close the details; the row keeps its place above what it opens,
  there is no "Weniger" button. The target bars stay while `NutrientBreakdown variant="day"` is open, so the row never
  moves. The open state is remembered per device (`ft.diary.detailsOpen`).
- "Weitere Nährstoffe" starts open; the link "Woher kommen die Zielwerte?" (shows the source of every micro target)
  stands under the micros and only while "Weitere Nährstoffe" is open.

## Rows and groups

- Entries logged together share `groupId`: from a saved meal (`mealId`, name from the meal) or as a named group
  without a meal (`groupName`; AI review "Meal eintragen" without saving, via `logAiItems`). `logItems` returns the
  new entry ids.
- `groupDiaryEntries` (shared) builds the diary rows; `DiaryRows` (`features/diary/MealCard.tsx`) renders them in the
  diary and on `/diary-meal`. Rows are `EntryRow` (same file) and, for a group, the library's `GroupRow` with one
  `GroupPart` per entry (`components/GroupRow.tsx`, the one group row of the app; the training card's package row
  is the same `GroupRow`, [`trainings.md`](trainings.md)). `test/group-rows-twin.test.tsx` renders both side by side
  and holds them to one anatomy.
- Rows stand in `loggedAt` order, the only order key; a long press drags a row (a group with its opened parts) into
  another order, in the diary and on `/diary-meal`, with the training card's building block (`SortableRows`,
  [`diary-meals.md`](diary-meals.md), "Drag and drop"). `DiaryRows` needs a `DndContext` around it: `DiaryDnd` in
  the diary, `SortableDndContext` on the meal's page.
- Every entry with a `groupId` is part of a group row however many entries the group has (`groupDiaryEntries`): a
  saved meal with one ingredient, an analysis with one, a group with one entry left ("1 Zutat ⌄", group editor). Only
  an entry without `groupId` (a single food, a quick entry) is a plain row that opens `/entry`. The training card
  follows the same rule for packages ([`trainings.md`](trainings.md)).
- What is logged is logged: a logged group keeps its photos, ingredients and amounts for good, and everything about
  it is edited on the group in the diary, never through the saved meal. A group carries its photos on every entry
  (`photoIds`: the analysed photos, or the saved meal's photo at logging time; `photoId` is always the first; an
  older record has only `photoId`). Every way of logging a saved meal (log page, food search, pins, suggestions,
  "Wie gestern", paste, assistant, AI review) goes through `logItems`, which writes the meal's photo of that moment
  into the group's own list (an empty list when the meal has none; the log page writes the photo picked or removed
  there instead); a group that becomes a saved meal's (its pin,
  "Als Meal speichern") keeps its photos as its own the same way. A later photo change, photo removal or deletion of
  the saved meal never reaches a logged group. Which photos a logged group shows is one rule, `groupPicture`
  (`packages/shared/src/diary.ts`), read by the row, the group editor, its save, the day image and `logItems`:
  its own photos (`ownPhotoIds`: a list, also an empty one, or the `photoId` of an older record), an empty list
  none. Only a group without a list of its own (`photoIds: null`) lets the photo of its saved meal stand in, also of
  a deleted one: a meal group logged before the rule, until its device writes that picture as its own list once after
  a sync (`adoptGroupPhotos` in `db/groupPhotos.ts`, through `backfillRecord`; a group whose meal is not on the device
  yet waits; an open draft follows). A training package follows the same rule with its own list and its saved training
  (`logTrainings`, `adoptTrainingPhotos`, [`trainings.md`](trainings.md)). Lists the first version of that takeover emptied because the meal was deleted get
  the meal's photo back once (`restoreEmptiedGroupPhotos`, conditions there). The row shows
  the first of them as `SavedPicture kind="meal"` (`count`: `PhotoCount` when there are several); without one a
  group of a live saved meal shows the cutlery placeholder, a group without either the camera or meal sign before
  its name; its own `groupName` stands before the meal name. A package shows its picture the same way
  (`SavedPicture kind="training"`, the dumbbell without a photo while its saved training is live); a free training has
  none.
- Every row of the meal card and the training card (food entry, meal group, single training, package, steps, a
  waiting analysis) is the one diary row (`diaryRowClass`, `components/tappable.tsx`): 64 px, content centred, 8 px
  above and below the tallest content (a 48 px picture, the kcal column with macros and bar). `e2e/row-boxes.spec.ts`
  measures it on the seeded diary, `test/group-rows-twin.test.tsx` holds the class on all five kinds.
- The group row is a stretched link to the group editor; only "N Zutaten ⌄" (its own button above the link, its box 4
  px above its words, its tap area 12 px beyond the box down to the row's bottom, at least 72 px wide) expands the
  items. The open state lasts for the session
  (`lib/expandedGroups.ts`, `sessionStorage`): it survives a visit to an entry, a fresh start begins closed.
- How rows show protein, carbs and fat follows the appearance setting `ft.diaryMacros`
  ([`appearance.md`](appearance.md)).

## Swipe, copy and the clipboard

- Every swipe is `SwipeRow` (`docs/design-system/rows-and-lists.md`): lists swipe left to delete with undo; diary rows also swipe
  right (`onCopy`), which copies into the device clipboard and says so with `notifyCopied` („„…“ kopiert“, the same
  toast for the ⋯ menus). A swipe is decided once after 8 px of finger distance (horizontal up to 51° from the
  horizontal) and is then never taken over by a scroll; a right swipe on a row without copy (steps, bolus, pending
  analysis) leaves the touch to the page.
- Pinning (plan `2026-12-anpinnen-wischen-suche.md`, "Every list of the app"): every diary row that copies also pins
  for the search with a rest and a further pull (`SwipeRow pin`, one `usePinAction(usePinIndex())` per card, the
  row's resolver from `db/pins.ts`): a food entry its food (`entryPin`); a quick entry and an AI estimate are saved
  as an own food first and attached (a quick entry then opens the food page); a group its saved meal (`groupPin`),
  a group without one, or with a deleted one, saves or restores the meal first (no dialog), and unpinning never
  deletes it again; an opened part its food. A pinned row shows `PinMark` fixed before its name (`RowTitle`, through `EntryRowBody pinned`,
  `GroupRow pinned`), also when pinned in a search; the day image never shows it. Every row name is a `RowTitle`: a
  name too long for its row runs on its first appearance (two rounds, then cut off); the day image and a dragged row
  keep it still. The steps row, a pending
  analysis and the bolus row neither copy nor pin. Rows wait for their meal or saved training to be read before
  they offer a pin (a pin of a record still loading would save a second one).
- An open draft of a group follows a pin that attaches its entries (`followGroupDraft`, called by `pinCreating`
  and its undo): its items take the new `foodId` and `source`, its base moves along unless it was stale already,
  so the editor shows no conflict for it and never writes an estimate's `foodId: null` back.
- The clipboard (`db/clipboard.ts`, `kv` key `clipboard`, not synced) holds one snapshot. It stays after pasting
  until it is cleared, replaced, or 30 minutes after copying (`CLIPBOARD_TTL_MS`). `readClipboard` never writes;
  `pruneClipboard` from `useClipboard` deletes an expired one: on mount, by a timer, and when the app is visible
  again.
- A group keeps `mealId`/`groupName`/`aiAnalysisId`/`photoIds` (photo ids are shared, not copied; the list as stored,
  so a group whose photos were removed pastes without a photo, and one that never had a list takes its saved meal's
  photo of the moment of pasting, `logItems`). The same holds for "Wie gestern" (`DiaryPart.photoIds`); a suggestion of a live saved
  meal takes the meal's photo of the moment instead ("Suggestions" below). A single entry
  or one ingredient of an expanded group pastes as a plain entry.
- A whole diary meal is copied with "Kopieren" in its ⋯ menu (kind `meal`, `parts`: its rows as `DiaryPart`s,
  pasted with the same structure); the training card's ⋯ copies all trainings of the day the same way. Both menus
  are the library's `HeadMenu` ([`diary-meals.md`](diary-meals.md), [`trainings.md`](trainings.md)), where pasting
  is the item „„<Name>“ einfügen“ too.
- Trainings share the same `kv` key (`TrainingClipboard`); `foodClipboard`/`trainingClipboard` narrow it: meals
  paste only food, the training card shows its paste item only for trainings.
- The lists under "Mehr" take the clipboard too, each only its kind (`mealSource`, `ownFoodSource`,
  `trainingClipboard`): the paste item of their page head's ⋯ opens the "new" editor prefilled with the copy
  ([`meals-and-foods.md`](meals-and-foods.md), [`trainings.md`](trainings.md)). The clipboard group of the diary
  head's ⋯ stays the diary's.
- "Wie gestern", the clipboard and the suggestions log through `diaryParts`/`logParts` (`db/entries.ts`).
- A meal saved from diary rows takes every ingredient on its own and the first photo of any group (`firstPhotoId`).
  Every "Als Meal speichern" asks the name through `NameDialog` (the `save` item of `HeadMenu`).
- Pasting, suggestions and "Wie gestern" get a `MealRef` and settle it with `prepareMealTarget` at the tap: they
  write into exactly the meal tapped; the empty card begins a new one.

## Diary group editor

`/diary-group/$groupId?date=` (`features/diary/DiaryGroupPage.tsx`) changes only these entries, never the saved
meal, except through its save item.

- Head title "Eintrag bearbeiten" (the kind of page, as on an entry's page). The group's name stands on the page
  ground above the first card as `NameTitle` (a tap opens "Umbenennen"; the name goes into the draft, stored with
  "Änderungen übernehmen"; no name field).
- Head: one ⋯ (`HeadMenu`) [Wiederherstellen, Analysieren or Neu analysieren, save, Anpinnen, separator, "Eintrag
  löschen"], the
  order of the package page plus the analysis item. Left of it `HeaderMealPicker` shows the diary meal the group is
  in; a pick moves the whole group at once ([`diary-meals.md`](diary-meals.md)). The
  pin item (`groupPin`) pins the group's saved meal, or saves the group as a meal first (as the row's swipe). The
  save item is none while the group equals its live saved meal (`groupMatchesMeal`: the same parts in the same order, amounts in
  one proportion within 1 % or 0.5 g, so a half portion is still that meal; and no photo was added), `IconSaved` „„<Name>“ aktualisieren“
  while it is attached to one and differs (it acts at once, except below, toast „„<Name>“ geändert“ with undo), followed by "Als neues
  Meal speichern" (asks the name), else `IconSaveForReuse` "Als Meal speichern" (asks the name; the one save rule
  `saveItems` of the package page, the AI review, the sport page and the card menus; no colour of its own).
- Saving (`saveGroupAsMeal`): what the editor shows becomes a new meal or updates the meal the group was logged from
  (keeping its name). The update writes only what differs:
  - Ingredients only while the group is not its meal (`groupMatchesMeal`), so a half portion with a new photo never
    halves the meal. When they move the meal's total amount by more than 15 % (`changesAmount`; grams, or kcal when an
    ingredient has no weight), `ConfirmDialog` asks first and names the old and the new amount (`useAmountCheck`, shared
    with the AI review). The cooked weight moves
    with the total amount, so the values per 100 g cooked stay right.
  - The photo added to the group replaces the meal's, of several the last (`addedPhotoId` in `db/draftPhotos.ts`),
    also one an earlier "Änderungen übernehmen" already gave the entries. Whether it was added after logging, and is newer than
    the meal's, follows from the times in the ids: another photo the meal got since never offers the update. A photo
    removed from the group stays on the meal. The old photo stays with every entry that names it.
- The entries take over the draft and
  are attached to the meal (`mealId`; their own name is dropped when equal), then the editor closes.
- "Rückgängig" after an update (`notifySaved`) puts back the meal and the entries together, or neither when one of them
  changed since. The update of a meal deleted meanwhile creates a new one and says „„<Name>“ gespeichert“ without undo, as
  "Als neues Meal speichern". The package page does the same with its saved training.
- Otherwise it edits amounts, total amount (`scaleItems`, shared with the meal editor), removes and adds
  (`into=group:<id>`, [`logging.md`](logging.md)). A name equal to the meal's stays `groupName: null`.
- Removing an ingredient (the red trash of `IngredientCard`) works like the meal editor: `useRemoveWithUndo`, toast
  „„…“ entfernt“, undo puts it back at its place in the current draft; saving, deleting, discarding and „Neu analysieren“ (its result
  replaces the ingredients) close the toast. While a logged ingredient is removed in the open draft, the ⋯ holds
  "Wiederherstellen": every logged ingredient removed since the last "Änderungen übernehmen" comes back at its place,
  other changes stay, toast „Zutaten wiederhergestellt“ with undo (not after an analysis replaced the ingredients). The last one can go too: the list is empty, "Zutat hinzufügen" stays,
  the card with "Gegessen gesamt" and "Summe" goes, and "Änderungen übernehmen", "Als Meal speichern" and the save of
  `DiscardDialog` are disabled (an emptied group is never deleted by saving; "Eintrag löschen" of the ⋯ deletes it).
- The head line of each ingredient card swipes right like every row: copy (`entry`) and pin its food; an estimate
  pins by saving an own food and attaching its entry (`useRowSwipe().item(item, entryId)`; an open draft follows).
- Device draft in `db/groupDraft.ts` (`kv`); `saveGroupDraft` patches, soft-deletes and adds entries of the same
  group and returns what it wrote: the toast „„…“ geändert“ takes the whole save back (`notifyChanged`), ingredients,
  photos and name. The draft carries `baseUpdatedAt` like every editor draft (`ConflictBanner`):
  `groupVersion`, which names every live entry with its version.
- Photos (`GroupPhotos`, shared with the training package page): the editor shows what `groupPicture` gives (`PhotoStrip`; a saved meal's photo standing in looks like any
  other photo, no mark) and takes new ones ("Foto aufnehmen oder wählen", `PhotoCaptureSheet`). They wait as bytes in
  `kv` (`groupDraftPhotos:<id>`, `db/draftPhotos.ts`, count as a change) and `saveGroupDraft` appends them to every entry (a photo
  standing in becomes the first own one then). Every shown photo has the X, the standing in one too
  (`removedPhotoIds` in the draft, dropped from every entry on saving); with none left the entries keep
  `photoIds: []`, so the saved meal's photo never comes back, and the editor shows the dashed "Foto aufnehmen oder
  wählen". The X says "Foto entfernt" with "Rückgängig" (`usePhotoUndo`, `hooks/usePhotoUndo.ts`, on every page whose
  photos wait in a draft): a stored photo leaves `removedPhotoIds`, a new one gets its bytes back at its old place; saving,
  deleting, discarding, leaving, an analysis and a fifth photo close the toast. The saved meal keeps its photo. Saving a group of a saved meal that has no list of its own writes what it
  shows as its own. "Als Meal speichern" gives a new meal the first photo the group shows.
  Saving waits for photos still on their way into the draft ([`meals-and-foods.md`](meals-and-foods.md)).
- Every group can be analysed from the ⋯, first item unless "Wiederherstellen" stands before it
  (`test/group-analyse.test.tsx`): a group with photos (its own or one standing in: what the page shows is what is sent) has "Neu
  analysieren" with all of them (dialog with an optional hint, one more Claude call, online only); a group without
  photos has "Analysieren", which opens `PhotoCaptureSheet` (its footer "Analysieren (N Fotos)") and analyses the
  photos it took (they join the draft as added photos). The budget goes through `aiGate`; a timeout is said once
  and never repeated by itself. No cost line on this page. `groupDraftFromAnalysis` replaces the ingredients of the draft like an unchanged review (first
  candidate, the model's grams; the name follows the dish unless the group has a saved meal); it is written only on
  "Änderungen übernehmen", with the new `aiAnalysisId`.
- `DiscardDialog apply` says "Übernehmen".
- A logged training package has the same editor for its activities: `/diary-training/$groupId?date=`
  (`features/diary/DiaryTrainingPage.tsx`, [`trainings.md`](trainings.md)); the same loading, draft, conflict, head
  (one ⋯: save, pin, red delete; `test/group-pages-pins.test.tsx` holds the order), footer, toasts and discard dialog, the same photo area, with `TrainingRow`s instead of ingredient cards and
  without the analysis and nutrients. Its head reads "Eintrag bearbeiten" and its name is `NameTitle` on the page ground too: the package's own name (`exerciseEntries.groupName`)
  goes into the draft and onto every entry with "Änderungen übernehmen"; null (also when the typed name equals the
  default) shows the saved training's name, without one the sports (`packageName` in `db/trainingGroupDraft.ts`).

## Suggestions ("Zuletzt")

- `MealSuggestions` (`db/suggestions.ts`) stands under every diary meal (and on `/diary-meal`), below its entries:
  foods and groups of the meals with the same name in the last 60 days (read as meals through `buildDayMeals`; a
  standard name and its name from `legacyMealNames` count as one, so a rename keeps the history). Scored by
  frequency and recency (same weekday higher), without what the meal already has that day, then cut to 4. A pinned
  food or saved meal ranks first among these candidates (D13); nothing joins that the meal never had.
- One live query per day for all cards (`daySuggestions`, `useDaySuggestions`), keyed by meal id plus
  `NEXT_MEAL_KEY` for the next meal.
- The next meal's chips also stand under "Mahlzeit hinzufügen" on a day with meals (`AddMealLink`,
  `MealSuggestions variant="bare"`, headed "Zuletzt · <Name>", outside the drop target, gone while a drag runs); a
  tap begins the new meal through `prepareMealTarget` with `dm: 'new'`. For `NEXT_MEAL_KEY` only: everything the day
  already has is left out; "Wie gestern" takes no meal of yesterday whose name the day has; and a name without
  history (typically "Weitere Mahlzeit") falls back to the earlier meals within `NEAR_MEAL_MINUTES` (90) of its time
  (`minuteOfDay`, shared, the night counted behind 23:59), ranked the same way.
- Suggestions are computed again only when the database changes, so the fallback uses the time of the last change
  while the page stays open.
- One tap logs the last amount (`logSuggestion`) with undo, name and values of the foods as they are now
  (`currentItems`, `db/currentFood.ts`). Its photo is not the last logging's: a group whose saved
  meal is live takes the meal's photo of this moment, none (an empty own list) when the meal has none, as a saved
  training's tile does. A group without a saved meal (an analysis, a named group), or whose meal is deleted or not on
  the device, repeats the photo list of its last logging. `suggestedPhotoIds` (`db/suggestions.ts`) decides it for
  tile and tap; `logSuggestion` reads the meal in the transaction that logs. Entries already logged stay as they are.
- A tile shows a small picture when a tap would log one: `MealSuggestion.photoId`, the first of `loggedPhotoIds`
  (`db/entries.ts`), the same function `logItems` writes the group's list with. A food has none (a single
  entry carries no photo), "Wie gestern" keeps its icon.
  Before the name a tile carries the signs of the training tiles (`suggestionIcon`): pin for a pinned food or meal,
  bookmark for a saved meal that still exists, history for "Wie gestern". The id comes with the day's one live query; only tiles with a
  photo read it (`MealPhoto`, as the rows do). Training twin: [`trainings.md`](trainings.md);
  `test/suggestion-photos.test.tsx`.
- "Wie gestern" (`copyMealFromDay`) takes yesterday's meal of the same name, else the one nearest in time
  (`closestMeal`; the chip names it). It is a chip only while the meal is empty, else an item of the ⋯ menu.

## Week strip

- `features/diary/WeekStrip.tsx` shows seven days from `stripDays(date, today, mode)`. Mode `ft.weekStrip`: `week`
  (Monday to Sunday) or `recent` (anchored at today, which is second from the right, moved only by whole weeks, so a
  tap on a day never moves the strip). The arrows move a week in both modes.
- Each day shows food, training and how it stands against its budget. `useStripMarks` (one live query) builds a
  `StripMark` per day with shared `stripMarkOf`: the verdict of `kcalVerdict` ("im Ziel" is 95 to 105 % of the budget,
  losing weight 75 to 105 %, rule in [`charts-and-nutrients.md`](charts-and-nutrients.md)) and `overLevel` (over 105 to 110 %, to 125 %, beyond).
  An incomplete day and the running day (until it is closed) have a verdict only once they are over.
- `StripDay` (`components/StripDay.tsx`) is the one place that draws a day, for the strip, the calendar and the example
  weeks of the setting, in the look `ft.weekMarks` (`WEEK_MARKS`): `dots` (no verdict), `ring`, `ringArc` (default:
  ring plus a blue outer arc ending at 12 o'clock, its length the day's training kcal against the budget), `field`,
  `fieldFrame`, `fieldFoot`.
- Colours: in the target green (`--good`, field `--strip-ok`), under it grey (`--muted-foreground`, field
  `--strip-under`). Over it, the ring looks draw a light red ring
  (`--strip-over-ring-1`) plus an excess arc from 12 o'clock on every such day (`--strip-over-ring-3`, length
  `excessShare`: excess against budget, 7 % to 100 %, `data-mark="excess"`). The three reds of `overLevel` are left
  to the field looks (`--strip-over-N`); the darkest keeps the number in the text colour, and on a tinted field
  today is bold in the text colour, not red (contrast 4.5:1).
- The selected day stays `bg-primary` and carries its ring in the primary foreground (over: the ring at 55 %, the
  excess arc in full; under: the ring at 55 %). Without a verdict there is no ring and no tint: a grey dot says that
  food was logged. In `dots` and `field` food is a red dot on every day with food.
- Data attributes `data-marks`, `data-verdict`, `data-level`, `data-training`, `data-mark`; the link name adds "im
  Ziel" / "über dem Ziel" / "unter dem Ziel". Day links match their search exactly (`activeOptions.exact`), so only the selected one is
  current.
- `--exercise` (blue) is the training colour everywhere, lighter and more cyan than `--protein`.

## Calendar

Concept [`../plans/2026-12-kalenderansicht.md`](../plans/2026-12-kalenderansicht.md) (variant A), mockup beside it.
Files: `features/diary/calendar/`, `components/MonthGrid.tsx`, `components/YearGrid.tsx`, `lib/calendar.ts`,
`db/calendar.ts`, `hooks/calendarData.ts`.

- The date in the diary head is a link to `/calendar?date=`: all months below each other, one card each, the weekdays in
  the head. It opens at the month of the shown day, which ends at the lower edge. The year in the head opens
  `/calendar/years?date=&month=` ("Jahre"), at the month the months stood on; a tap on a month goes back to it.
- Range (`calendarYears`): whole years, two back and two ahead of the current one, also empty ones; further back to
  the first food entry or training (`firstMarkedDay`; steps and weights draw nothing). An address outside extends it.
- A day looks as in the strip: same `StripDay`, look, label, no mark for closed days, days ahead like empty ones. The
  shown day is filled, today is red, on a tinted field circled. "Jahre" has one dot a day: green, red, dark grey under
  the target, light grey for food without a verdict, blue for training alone; in `dots` red means food.
- "Heute" in both heads goes to today and is pale while today is on the screen (on the months its row, under "Jahre"
  its month). It leaves neither the page nor changes the shown day.
- History: a day replaces the calendar, so back leads to the day shown before; the shown day only closes it. Escape
  and the arrow go one page back. Positions belong to the history entry (`calendarScroll.ts` on the app's scroll memory, [`navigation.md`](navigation.md)).
- Data: `readDaySums` gives sums per day (`daySums`, with the meals and the closed mark that tell a complete day),
  `stripMarkOf` the mark, for strip and calendar alike.
  `useMonthMarks` runs one live query per month, only for months near the view, and keeps the sums in memory while
  the app runs. Never a query per day, never the whole range.
- Every month has its card and final height from the start (rows times 48 px); only those within one screen of the view
  hold days. Keep the heights a function of the dates: WebKit has no scroll anchoring. Each card is `isolate`: over the
  fixed page pattern WebKit would give every positioned box a layer of its own (half a second per month mounted).

## Complete days and "Tag abschließen"

- `isCompleteDay(row, { today })` (shared `dayVerdict.ts`): closed with "Tag abschließen", or at least
  `MIN_MEALS_COMPLETE` (2) meals logged (`mealsLogged` counts the meals the diary shows, `countDayMeals`: two
  "Snacks" are two; `dailyRows` takes `diaryMeals`, read them with `mealRecordsFor`). The running day counts only
  once closed (pass `today`). `dailyRows` takes `notes` for the closed flag.
- Losing weight, a complete day below 75 % of its budget does not count (`isCountedDay`, rule in
  [`charts-and-nutrients.md`](charts-and-nutrients.md)): everything below means the days that count.
- Report averages count complete days (fallback: logged days, `PeriodStats.basis`), "im Ziel" only complete ones; the kcal chart
  draws incomplete days pale; the daily CSV has a column "Vollständig".
- The entries CSV (`entriesCsv` with `mealOf` from `mealsOfEntries`) names each entry's meal, sorts by the meal's
  time and ends with the column "Uhrzeit"; existing columns keep their place.
- "Tag abschließen" (`CompleteDayPage`) names the standard meals the day lacks in one row with the text link
  "Schnell schätzen" (begins the next meal, `/photo?dm=new&form=1`). Closing runs `completeDays`, its toast's
  "Rückgängig" `reopenDays`: only the closed mark is taken back, the note stays.
- The note (`NoteCard`) saves itself while typing, without a word. Only a note that was emptied says so: "Notiz geleert" with
  "Rückgängig" (`notifyChanged`), which brings back the text as it was before it began to get shorter, also when it was
  deleted in steps with pauses (saved on the way). Only the text goes back: a day closed or opened again since, here or on
  another device, stays so. It is refused when the text was entered anew since, here or on another device, also when it is
  empty again (`noteEntered` in `db/dexie.ts`), and when the note was deleted (`test/note-card.test.tsx`). Text another device wrote and emptied
  again before this one synced cannot be told from closing the day: then the old text comes back.
- Under the diary note, "Alle vergangenen Tage abschließen" (grey, centred text link in `NoteCard`) shows while a day
  before the shown one has live entries and no `completedAt` (`openPastDays` in `db/notes.ts`,
  `useOpenPastDays`). `completeDays` closes them in one transaction (skips days closed elsewhere, keeps the note);
  the toast's "Rückgängig" runs `reopenDays` on exactly those days.

## "Letzte Woche" card

On Mondays only, in today's diary: `WeekReviewCard` ("Letzte Woche": average kcal against budget, average protein,
weight trend, complete days; `weekSummary`). Its X hides it for the week (`kv` `weekReview.dismissed`). The diary
stays the start page: no streaks, no verdicts.

## Sharing a day

`features/diary/share`:

- „Tag teilen“ in the diary head's ⋯ opens `ShareDayDialog` (Essen on, Training and Notiz off and disabled when the day
  has none; not remembered).
- `DayShareImage` is a static tree from the same building blocks as the diary (`CalorieOverview`, `EntryRowBody`,
  `GroupRowBody` of the library (meal groups and training packages), `ExerciseRowBody`, `StepsRowBody`; change them there, never
  in a copy):
  date, calorie overview closed, the day's meals (`DayShareData.meals`, each with its `MealStamp` time and moon, long
  names cut, groups closed), trainings (packages closed), note, footer with logo.
- `renderDayImage` renders it off screen in its own root and rasterizes it with `modern-screenshot` (`domToBlob`, 2
  to 3×; WebKit rasterizes twice). The photos meal groups and packages show go in as data URLs
  (`collectShareData`, `SavedPicture src`); rows show the same pictures as the diary (`groupPicture`), never a pin
  mark.
- `shareImage` hands `fleisch-teufel_tagebuch_<date>.png` to Web Share (a download without it). When iOS answers
  `NotAllowedError` after the long await, the dialog offers "Bild teilen" for a fresh tap.
- Generic file sharing for CSV and JSON: `shareOrDownloadFile` in `features/reports/export.ts`.
