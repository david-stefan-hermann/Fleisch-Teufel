# Desktop variant, stage 2: the diary

Ordered by the owner on 2026-12-31 (mockup version 8, page 2). The rules of
[stage 1](2026-12-desktop-stage-1.md) hold: one set of write functions, nothing changes on a phone, no change of the
database schema, everything the mockup fakes is real. The week plan with the shopping list is the stage after this one.

`MOCK` is the source folder of the mockup (`quelle-fassung-8`), outside this repository.

## What the page is

`/` stays the diary. On a computer (`useDesktop()`) it shows `DeskDiaryPage`, below 1024 px and on every phone
`DiaryPage`, unchanged. The day is `?date=` as on the phone (the assistant, links and "back" read it) and at the same
time the selected day of the desktop pages (`useDay()`): opening the diary from the navigation shows the selected day.

| Column | Content                                                                                                                                                                  |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| left   | 2.1 calendar (month or year, rolls without end, day marks as on the phone), 2.2 the week in figures                                                                      |
| middle | 2.3 the day's entries as a table: a head per meal (time, name, sums, ⋯), rows with an amount to change in place, "Mahlzeit hinzufügen", sum, budget, rest                |
| right  | 2.4 the day (ring, macros, further nutrients, movement, weight, note, "Tag abschließen") or the sums of the selection; phone pages for logging and changing open over it |

From 1280 px on the three columns stand side by side; below that 2.4 stands under the calendar and phone pages open as
a window (`PhoneWindow`).

## What the phone's page has and the mockup does not

Nothing gets lost. Each of these keeps its data, wording and write functions and stands where it belongs in the
three columns:

- suggestions of a meal and of the next meal (`MealSuggestions`), waiting and failed photo analyses
  (`PendingAnalysisRow`): rows of the table in their meal
- the question for a time in the night (`MealTimeDialog`), names from the picker including own names (`MealNameMenu`),
  photos of a group
- trainings: open, copy, paste, delete, save (`ExerciseCard`, `TrainingCardMenu`): the block "Bewegung" in 2.4
- "Tag teilen" and "Zwischenablage leeren" (`DiaryHeadMenu`): the ⋯ of 2.3
- the week in review, the offer to calculate the goal anew, "Noch keine Ziele": above the table
- the bolus estimate (`features/diary/bolus`), only where the phone shows it, in place of the mockup's placeholder

## Left out, and why

Everything planned ("geplant", "Im Wochenplan öffnen"): it comes with the week plan. The camera: a computer has none.

## Files and contracts

`src/features/desktop/diary/`:

- `DiaryTable.tsx`, `EntryRow.tsx`, `dragRow.ts`, `actions.ts` (package A)
  `DiaryTable({ date, meals, summary, next, clipboard, suggestions, selected, onSelect, shown, onOpen, bolusFor, onBolus })`
  with `meals: readonly DiaryDayMeal[]`, `selected: ReadonlySet<string>` (entry ids), `shown: string | null` (id of the
  entry or group that is open), `onOpen: (target: PhoneTarget) => void`.
  `actions.ts` wraps the app's write functions with their undo toasts, for the table, the page's menu and the keys:
  `deleteRows, copyRows, pasteInto, pasteNew, saveAsMeal, moveRows, moveToNewMeal, changeAmount`.
- `DiaryCalendar.tsx`, `WeekTile.tsx`, `DiarySide.tsx` (package B)
  `DiaryCalendar({ day, onPick, tall })`; `DiarySide({ date, meals, summary, exercises, selection, bolus, action, onOpen })`
  with `selection: readonly FoodEntry[]`, `bolus: DiaryDayMeal | null`, `action`: right in its head.
- `DeskDiaryPage.tsx`, `usePanelPhone.ts` (package C): puts the columns together, the day in the address, the head with
  `DayNav`, `SelectionMenu`, keys, the phone page over 2.4.

Pages read with the hooks of the phone (`hooks/data.ts`), calculated values of weeks from `useDesk()`.

## Task → building block

| Task                                   | Building block                                                             | Exists                                                                              |
| -------------------------------------- | -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| frame, card, head with arrows and date | `DesktopPage`, `Section`, `DayNav`, `SelectionMenu`                        | yes                                                                                 |
| calendar that rolls                    | `CalendarRoll` around `MonthGrid`, `YearGrid`                              | new in `components/desktop`: many months in a box                                   |
| card at the pointer while dragging     | `DragLayer`, `drag.ts`                                                     | new in `components/desktop`: a table row cannot be lifted, several rows go together |
| mark and choose rows                   | `usePick`, `pickState`                                                     | yes                                                                                 |
| swipe a row (copy, pin, delete)        | `SwipeRow`                                                                 | yes                                                                                 |
| rename, time, amount in place          | `InlineName`, `TimeTrigger`, `NumberField`                                 | yes                                                                                 |
| details at the right                   | `DetailPanel`, `CalorieRing`, `MacroBars`, `KeyValueList`, `TextAreaField` | yes                                                                                 |
| phone page inside a tile               | `PhoneView` (`stays` of the mockup)                                        | extended: today only in a window                                                    |

## Order

1. A and B side by side. 2. C. 3. Gallery, lookup table, feature note, end-to-end tests. 4. Independent review, then
   the comparison with the mockup and with the phone's figures.
