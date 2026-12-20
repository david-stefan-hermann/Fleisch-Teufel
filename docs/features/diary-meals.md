# Diary meals and the start of the day

A diary day has as many meals as the person ate, each with a name and a time, sorted by time. There are no fixed
slots: a meal exists while it has entries. This document covers how entries are assigned to meals, how the meal
card behaves, the names page, drag and drop between meals and when a day begins.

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
(with undo), never the meal record; a meal dragged empty disappears. A day from before meals had times keeps the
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
- **Name** (`MealNameMenu`): the four standard names, own names from the synced `settings.customMealNames`, and
  "Eigener Name". A name too long for the header runs as `MarqueeText` (twice after a pause, then cut off; a tap
  runs it once more).
- **kcal and chevron** link to `/diary-meal?dm=`.
- **Header actions** (also on `/diary-meal`): [`PasteButton` while something is copied] [syringe, only for bolus
  accounts and a meal with entries, see [`bolus.md`](bolus.md)] [⋯ `DiaryMealMenu`: Kopieren, Als Meal speichern,
  Wie gestern eintragen, Mahlzeit löschen] [+]. The "+" links straight to `/photo` for that meal.
- An empty day shows one card for the next meal (`nextMealName`: the first standard name the day lacks, then
  "Weitere Mahlzeit").
- "Mahlzeit hinzufügen" below the meals (`AddMealLink`) opens `/photo?dm=new` and writes nothing by itself. Next to
  it a `PasteButton` (only food, gone while a drag runs) begins a new meal with what was copied (`dm: 'new'`: next
  name, time now; toast "… in neue Mahlzeit „<Name>“ eingetragen"). Below it stand the next meal's suggestions
  ([`diary.md`](diary.md), "Suggestions").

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

- `features/diary/DiaryDnd.tsx` (dnd-kit, mouse and touch sensors, 300 ms long press). Rows are wrapped in
  `DraggableRow`; `SwipeRow` gets `disabled` while a drag runs (`useDiaryDrag`).
- Moves go through `moveEntriesToDiaryMeal` (`db/diaryMeals.ts`): it writes the record of a virtual source or target
  first, so both keep name and time; undo via `restoreEntryMeals`. Editing an entry into another meal uses
  `placeMovedEntry`.
- While a drag runs, `AddMealLink` (always mounted, `data-new-meal-drop`, `useNewMealDropZone`) is a drop target
  "Neue Mahlzeit <next name>" (`h-16`). A row dropped there goes through `moveEntriesToNewDiaryMeal` in one
  transaction: `prepareMealTarget` with `dm: 'new'` (so the meal it leaves still counts for `nextMealName`), time
  the youngest `loggedAt` of the row (`newMealEatenAt`), toast "„…“ in neue Mahlzeit „<Name>“ verschoben", undo
  `restoreEntryMeals` (the empty record stays).
- Meals themselves are not dragged. Food has no order within a meal yet. The training card sorts its rows with its
  own `DndContext` ([`trainings.md`](trainings.md)).

## Start of the day

The app's day changes at `settings.dayStartHour` (synced; null means `DEFAULT_DAY_START_HOUR`, 5; offered
`DAY_START_HOURS`, 0 to 8).

- Setting: Mehr → "Tagesbeginn" (`/settings/day-start`, `features/more/DayStartPage.tsx`): the choice acts at once
  with the toast "Tagesbeginn N Uhr", no footer. `/more` names it only when it is not 5.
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
