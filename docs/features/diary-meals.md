# Diary meals and the start of the day

A diary day has as many meals as the person ate, each with a name and a time, sorted by time. There are no fixed
slots: a meal exists while it has entries. This document covers how entries are assigned to meals, how the meal
card behaves, the names page, drag and drop (the order inside a meal and between meals) and when a day begins.

Paths are relative to `apps/web/src` unless they start with `apps/`, `packages/` or `docs/`. Plan:
[`../plans/2026-11-tagesmahlzeiten.md`](../plans/2026-11-tagesmahlzeiten.md) (mockup v4:
[`../plans/2026-11-tagesmahlzeiten-mockup.html`](../plans/2026-11-tagesmahlzeiten-mockup.html)). The sync side is in
[`../sync.md`](../sync.md), "Mahlzeiten des Tages".

## Data

- Synced table `diaryMeals` (`name`, `eatenAt`, `slot`, `timeEdited`) plus `foodEntries.diaryMealId`.
- `foodEntries.meal` (0 to 3, the meal's `slot`, `slotForNewMeal`) is still always written, for older app versions.
  Older versions keep logging by `meal` (the third rule below places those entries) and show at most four slots.
- Entries without `diaryMealId` form a virtual meal `dm:<date>:<slot>` that exists only when read. Entries the app
  logs into it name it by that id (still no record), so a newer meal of the index never takes them. Its name comes
  from `legacyMealNames ?? mealNames`; its time is the earliest `loggedAt` of that index fitting the day (tombstones
  included), else the typical time of the index.

## Assigning entries to meals

`buildDayMeals` (shared `dayMeals.ts`, pure) alone assigns entries to meals:

1. An entry's record or `dm:` id counts only when it is of the entry's day and index (an older app moves entries by
   `date`/`meal` and keeps the id).
2. A placeholder stands in while a record has not arrived (`buildDay` also loads the records of other days that
   entries name, `mealRecordsFor`).
3. Otherwise the youngest meal of the index not after `loggedAt`.

A meal is visible exactly while it has a live entry or a waiting analysis. "Mahlzeit löschen" deletes its entries
(with undo), never the meal record; a meal dragged empty disappears. Only the undo of a save that began a meal
(`undoChange`) leaves its record as a tombstone, which counts as no record (`hasRecord`). A day from before meals had times keeps the
order of its slots (`usesSlotOrder`) until a time is set there or a new meal joins it.

Read a day with `readDay`/`useDayMeals` (`db/diaryMeals.ts`); pickers use `readPlannedDay`, where a meal begun by an
analysis in review stays choosable.

## When meal records are written

Records are written only when there is something to keep:

- a new meal (uuidv7) with its first entry;
- a virtual meal under its `dm:` id when it is renamed or timed, when an entry is dragged in or out, or when a new
  meal takes its index (`keep`);
- a new meal (uuidv7) when a row is dropped below the last meal.

The entries a written meal shows then get its id.

## Logging into a meal

Where entries go is settled before the write transaction:

- `prepareMealTarget(db, { date, meal, dm })` returns a `LogTarget`. `dm: 'new'` gets id, name and time now
  (`create`); `keep` writes down the meal `dm:<date>:<slot>` that shares the new meal's index, recorded or not, and
  attaches its entries.
- Every log function takes the `LogTarget` and calls `applyLogTarget` inside its transaction, whose scope needs
  `db.diaryMeals`.
- Links and forms carry `dm` (`new` or a meal id) next to `meal`; a link with only `meal` still means that slot.
- One logging flow begins at most one new meal. Its steps settle targets with `prepareFlowTarget`
  (`lib/logFlow.ts`), which keeps a begun meal in `ft.logStart`; a later `dm: 'new'` of that day means that meal
  while it exists (`resolveFlowMeal`, also in `useMealChoice`).

## The meal card

- **Time** above the card (`MealStamp`). A tap opens `MealTime` (`MealTimeDialog.tsx`), a `TimeTrigger` over the
  time, so the platform's picker opens at once.
  - The time is saved when the field is left with another time (picker confirmed, blur, Enter; never per
    keystroke; Escape takes it back) through `saveMealTime`: `setDiaryMealTime` sets `timeEdited`, and a toast
    offers undo of time and `timeEdited`.
  - The chosen time stays on screen until the meal's `eatenAt` has moved (`pending`, derived, no effect). A failed
    or refused save, a cancelled question or a meal that does not show the time within 2 s bring the old time back.
  - **Night**: only a time moved from outside into the range before the day's start (`canBeNight`, `nightEndHour`:
    `dayStartHour`, or 5 when that is 0) asks afterwards in a dialog (`ChoiceList`: the day or "Nacht auf <Tag>",
    saved on the choice). A meal already in that range keeps its side (`nightAnswer`: night means `eatenAt` on the
    next calendar day, `isNightOf`). A picker opened by a tap and closed unchanged on such a time asks too (the way
    to switch sides); the answer the meal already has saves nothing (`nightChoice`). A night meal stays on its day,
    sorts to its end and carries a moon.
- **Head**: the one card head of `Section` (no box of the card's own; the training card is its twin): the name gives
  way to kcal and icons, the icons stand 4 px apart.
- **Name and head row**: a tap on the name opens the name picker (`MealNameMenu place="card"`: the name is the
  picker's button, an `InlineTarget` at least 44 px wide, „<Name>, Name ändern“). The rest of the head row (the room
  beside the name, the kcal and the chevron) is the link to `/diary-meal?dm=` (`Section link`: `meta` "N kcal" and
  the chevron are the link, named „<Name>, <N> kcal“, its area covers the head row; name and icons stand above it).
  Only the head row: the rows below open their own pages. Holding the name does nothing special (no long press).
  A name too long for the head runs as `MarqueeText` (twice, each round after 1 s, then cut off; no `replay`: a tap
  opens the picker). `e2e/meal-head-tap.spec.ts` taps all three places by touch in both engines.
- **Name picker** (`MealNameMenu`): the four standard names, own names from the synced `settings.customMealNames`, and
  "Eigener Name", rendered by the library's `MealNameItems`; the target picker of the pages that log
  (`HeaderMealPicker`) lists the same names for a new meal, without the names the day has. On `/diary-meal` (head title "Mahlzeit") the name stands on the page ground (`RecordTitle`, it
  wraps) and is the picker's button as well; the relative day stands grey under it. An empty
  meal card, a meal of waiting analyses only and an emptied meal page keep the plain name (nothing to open or
  rename).
- **Header actions** (also on `/diary-meal`): [syringe, only for bolus accounts and a meal with entries, see
  [`bolus.md`](bolus.md)] [⋯ `DiaryMealMenu` on the library's `HeadMenu`, the twin of the training card's]. The ⋯ is
  always there (the empty card of a day without meals, a meal of waiting analyses only and an emptied meal page
  too) and holds, in this order: "Essen eintragen" (a link straight to `/photo` for that meal, the camera warmed up;
  the "+" of earlier), "Wie gestern eintragen" (while the meal has entries and yesterday has a fitting meal; an empty
  meal offers it as the chip of "Zuletzt"), „„<Name>“ einfügen“ (only while food is copied; toast „„…“ in <Mahlzeit>
  eingetragen“ with undo), "Kopieren", "Als Meal speichern", separator, the red "Mahlzeit löschen" (with undo; on
  the page it leaves for the diary). What needs entries (yesterday, copy, save, delete) is left out while the meal
  has none. Logging food into a meal from its head is two taps (⋯, "Essen eintragen"); the dashed "Essen eintragen"
  of the empty card and the meal page's empty state stay one tap. The menus of card, page and training card are held
  equal by `test/head-menu-twin.test.tsx`.
- An empty day shows one card for the next meal (`nextMealName`: the first standard name the day lacks, then
  "Weitere Mahlzeit").
- "Mahlzeit hinzufügen" below the meals (`AddMealLink`) opens `/photo?dm=new` and writes nothing by itself. Next to
  it a paste icon (only food, gone while a drag runs; an add row, not a head) begins a new meal with what was copied (`dm: 'new'`: next
  name, time now; toast "… in neue Mahlzeit „<Name>“ eingetragen"). Below it stand the next meal's suggestions
  ([`diary.md`](diary.md), "Suggestions").

Every log into a meal says „„<Name>“ eingetragen“ with "Rückgängig" (`notifyLogged`, `lib/notifyLogged.ts`); the
meal appears only while it has entries, so an undone new meal is gone from the day.

- **The actions of a meal and their toasts** (copy, paste, delete entries, save as meal, rename) stand once, in
  `features/diary/mealActions.ts` (no React): the phone's card, menu and group page and the desktop's table
  (`features/desktop/diary/actions.ts`) call them. A new action of a meal goes there.

## Meal names (Mehr → "Mahlzeiten-Namen")

`/settings/meals` (`MealNamesPage`) is built like Mehr → Posen: `EditableNamesPage`, one card, one list, `fixed`.

- The four standard names come first. Each is renamed in the dialog "Umbenennen" by a tap on its row (pencil); it
  is never deleted: the grey lock stands in the trash's place (a sign, not a button). Toast "Umbenannt" with undo
  (`renameStandardMealNameWithUndo`, `undoRenameStandardMealName`: the undo acts only while the name still holds). A rename applies to new meals only: the first rename stores
  `legacyMealNames`, so old days keep their names; `legacyMealNames` goes back to null when that first rename is
  undone.
- Then the own names (`addOwnMealName`), renamed in the same dialog (`renameOwnMealName`: only the list changes,
  meals keep the name they carry; a name already listed is refused under the field; undo `undoRenameOwnMealName`
  does nothing when the name was renamed or removed since) and deleted by the red trash right of the pencil or a
  swipe, at once with undo. Every row is the pencil row.
- "Standard-Namen wiederherstellen" (with undo, only while the names differ) stands under the list, "Name
  hinzufügen" at the foot (the same form; a name already there is refused under the field).
- Writes, each in one transaction: `renameStandardMealNameWithUndo`, `undoRenameStandardMealName`,
  `renameOwnMealName`, `undoRenameOwnMealName`, `resetStandardMealNames`, `undoResetStandardMealNames`;
  `restoreOwnMealName` (like `restorePose`) answers `'restored' | 'known' | 'full'`.

## Drag and drop

- `features/diary/DiaryDnd.tsx` (dnd-kit, mouse and touch sensors, 300 ms long press) is the one `DndContext` of the
  day's meals: the same drag sorts a row inside its meal and moves it to another meal. Every row of a meal is a
  `SortableRow` (`components/Sortable.tsx`, the training card's building block); a group is one row with
  its opened parts (a long press on an opened part drags the whole group, as in the training card). `SwipeRow` gets
  `disabled` while a drag runs (`useRowDrag`). dnd-kit drops a drag on every window `resize`, so nothing on the
  diary may make the page wider than the screen (a sideways row running out over its card can do that on the
  iPhone; `e2e/diary-drag-touch.spec.ts` drags by touch in both engines, on a day with running names and
  "Zuletzt" rows).
- Where the finger is decides (`collide` in `DiaryDnd`): over the row's own card the row takes the place of the
  row nearest to it (`closestCenter` among that card's rows); over another meal card it moves there; over
  "Mahlzeit hinzufügen" it begins a new meal. The lifted row is `DiaryDnd`'s overlay (`Section` with
  `DiaryRowBody still`, opaque, no text selection, so it can leave its card); the row stays in the list as its
  pale place (`data-drag-place`) and the rows of its meal make room for it. Its names stand still and rest after
  the drop (`namesHeld`), so no running copy shows.
- **Order inside a meal**: the rows (single entries and groups, keys `rowKey`) take the meal's existing `loggedAt`
  values in the new order (`reorderMealEntries` in `db/diaryMeals.ts` on `renumberRows` of `db/rowOrder.ts`, the
  training card's rule): the set of times stays, so the earliest and the latest entry of the meal keep their
  moment, and undo restores every value exactly. Only entries whose `loggedAt` changes are written; such an entry
  also names its meal (`diaryMealId`), so its new time can never hand it to another meal of the same index
  (third rule above). `loggedAt` is the only order key of a meal's rows. The new order shows at once and stays
  until the data follows; toast "Reihenfolge geändert" with "Rückgängig" (`SortableRows`, one implementation with
  the training card, `test/diary-sort-twin.test.tsx`). Waiting analyses are not sorted: they stand below the
  entries until they are logged.
- What reads `loggedAt` as a time: the 20 minute rule (`logTargetFor`) takes the latest entry of the day, which
  keeps its moment; a meal without a record takes the earliest; `newMealEatenAt` of a row dropped below the last
  meal takes the youngest of its entries, a time within its meal's span; the latest entry of a food (its
  "Zuletzt" amount, the food page's last amount, the order of "Kürzlich") may change only between entries of the
  same meal. The bolus advice reads the meal's `eatenAt`, the entries CSV its time ("Uhrzeit"), both untouched.
- **Into another meal**: `moveEntriesToDiaryMeal` (`db/diaryMeals.ts`) writes the record of a virtual source or
  target first, so both keep name and time; undo via `restoreEntryMeals`. The moved entry keeps its `loggedAt` and
  so stands in the target where its logging time puts it (not at the drop position: the target card shows no
  place while the finger is over it). Toast "„…“ zu <Mahlzeit> verschoben". Editing an entry into another meal
  (the `HeaderMealPicker` of `/entry` and `/quick-add`, applied on "Änderungen übernehmen") uses `placeMovedEntry`
  inside the save's transaction, after `prepareMealTarget` (`updateFoodEntry`, `saveQuickEntry`). Its undo brings the entry
  back into its old meal; a meal renamed or timed since keeps its record.
- The `HeaderMealPicker` of the diary group page (`/diary-group`) moves the whole group at once into the picked meal
  or a new one (with the picked name), through the drag's own `moveRowWithUndo` (`features/diary/moveRow.ts`): the
  same functions, the same toasts, the same undo. An open draft of the group follows the move and its undo
  (`withGroupDraftFollowing`), so it shows no conflict banner.
- While a drag runs, `AddMealLink` (always mounted, `data-new-meal-drop`, `useNewMealDropZone`) is a drop target
  "Neue Mahlzeit <next name>" (`h-16`). A row dropped there (like "Mahlzeit hinzufügen" and pasting into a new meal,
  it keeps the automatic name; renaming is a tap on the name) goes through `moveEntriesToNewDiaryMeal` in one
  transaction: `prepareMealTarget` with `dm: 'new'` (so the meal it leaves still counts for `nextMealName`), time
  the youngest `loggedAt` of the row (`newMealEatenAt`); when a meal that stays begins in that minute, one minute
  later, so the new one stands below it (`eatenAtBehind`; in the last minute of the app day it stays in it, a
  millisecond behind), toast "„…“ in neue Mahlzeit „<Name>“ verschoben", undo
  `restoreEntryMeals` (the empty record stays).
- The meal's page (`/diary-meal`, card "Einträge") sorts its rows the same way in a `SortableDndContext` of its own
  (no other meal to drop on; the row itself lifts, as in the training card).
- **On a computer** the rows of the day's table (`features/desktop/diary/`) drag with the mouse (`dragRows`,
  [`../design-system/desktop.md`](../design-system/desktop.md)), several marked ones together, a marked ingredient as
  its whole group. The drop goes to a place: before a row of a meal or at its end, its own meal or another one, or
  into a new meal on "Mahlzeit hinzufügen". It writes through `moveRowWithUndo` with `before`, which calls
  `placeEntriesInMeal` (`db/diaryMeals.ts`), one transaction: the entries of other meals move there
  (`moveEntriesToDiaryMeal`), then the rows of the meal take the new order (`reorderMealEntries`). "Rückgängig" is
  `undoChange` over all of it: when one of the rows was changed or deleted since, nothing goes back and the toast says so. Toast „„…“ zu <Mahlzeit> verschoben" ("N Einträge"
  for several), inside one meal "Reihenfolge geändert"; a drop that changes nothing writes and says nothing.
- Meals themselves are not dragged. The training card sorts its rows with its own `SortableDndContext`
  ([`trainings.md`](trainings.md)).

## Start of the day

The app's day changes at `settings.dayStartHour` (synced; null means `DEFAULT_DAY_START_HOUR`, 5; offered
`DAY_START_HOURS`, 0 to 8).

- Setting: Mehr → "Tagesbeginn" (`/settings/day-start`, `features/more/DayStartPage.tsx`): the choice acts at once
  with the toast "Tagesbeginn von 5 auf 3 Uhr geändert" and "Rückgängig" (`notifyChanged`), no footer. It writes only this
  field: what is logged keeps its day, before and after an undo. `/more` names it only when it is not 5.
- Shared `today(now, dayStartHour)` is the one place that says what today is (`nextDayStart`, `nightEndHour`). In
  the web app call `today()` / `dayStartHour()` from `lib/day.ts`, never the shared one without the setting. The
  module keeps the hour (`ft.dayStartHour` in `localStorage` for the first paint; `watchDayStart(db)` in
  `app/session.tsx` follows the settings record), and `useToday` fires at the boundary.
- Code that knows the moment and the settings passes them (`contextFor`, `logTargetFor`, `buildDayMeals`,
  `newMealEatenAt`, `canBeNight`).
- A meal logged at 01:30 lands on the day before as "Nacht auf <Tag>". `isNightOf` has no limit, so a moon stays
  when the setting changes. A weight before the boundary counts for the day before. Steps stay on the calendar day
  (import and `s:<date>` unchanged).
- Server: `appDay` in `apps/api/src/push.ts`, `ctx.today` in the assistant. Older app versions count from 0:00 and
  ignore the field.
