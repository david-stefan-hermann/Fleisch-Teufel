# Alignment: one group rule, one save rule, one restore, five twins

Plan of 2026-12-21 for the owner's points A to E after the iPhone test of the heads build. The central rule: the
same kind of thing looks and behaves the same everywhere, nothing is built twice, no explanation texts, every new
element follows an existing model. Every point is done for the whole family (meal side and training side) and held
by a twin test. Paths are relative to `apps/web/src` unless they start with `apps/`, `docs/` or `packages/`.

## Building blocks

| Task                                                                                | Building block                                                                                             | Why                                                                                                          |
| ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| A diary row of a thing logged from a saved meal or training, any length             | existing `GroupRow` (parts toggle also for one part)                                                       | One row for a group, whatever it holds; "1 Zutat ⌄" / "1 Aktivität · 30 Min. ⌄" already exist in the wording |
| Update a saved meal or training from the page                                       | existing `HeadMenu` item `save` with `IconSaved`, acting at once                                           | An update keeps the saved name, so there is nothing to ask                                                   |
| Save as a new meal or training                                                      | existing `NameDialog` ("Meal speichern" / "Training speichern"), the name question of `useNameAsk`         | The same dialog that names a new record; `SaveMealDialog` and `SaveTrainingDialog` go                        |
| The save items of every page                                                        | new helper `saveItems` in `components/HeadMenu.tsx` (items, not a component)                               | One rule in one place: two items, one or none                                                                |
| Restore the removed parts                                                           | existing `HeadMenu`, new kind `restore` (`IconRestore`, "Wiederherstellen"), `useRemoveWithUndo().restore` | The restore of the log pages, moved into the ⋯ so all four pages have it in one place                        |
| "Zuletzt heute · N× eingetragen" on the log pages                                   | new `UsageMeta` in `components/UsageSubtitle.tsx` (on `PageMeta` and `Badge`)                              | The line of "Training eintragen" taken into the library so "Meal eintragen" shows the same one               |
| Delete an own food from the list                                                    | existing `ItemRow onDelete` (`SwipeRow`), the undo of `/meals`                                             | The twin of Meals and Trainings                                                                              |
| Log toast                                                                           | existing `notify.success` „„X“: 420 kcal“                                                                  | The training's wording                                                                                       |
| A saved training changed on another device while "Training eintragen" holds changes | existing `ConflictBanner` with the text of "Meal eintragen"                                                | The twin                                                                                                     |
| Menus near the bottom                                                               | `DropdownMenuContent` collision padding from the bottom bars (`lib/bottomBars.ts`)                         | The floor the toasts already use                                                                             |

## Rules

**A. One group rule.** A thing logged from a saved meal or a saved training is a group (a package) however many parts
it has, and opens the group page (`/diary-group/$groupId`) or the package page (`/diary-training/$groupId`); a single
free entry opens the entry page (`/entry`, `/exercise-entry`). Food: an entry with `groupId` is part of a group
(`groupDiaryEntries`). Training: an entry with `groupId` is part of its package; an entry with a `templateId` and no
`groupId` (logged from a one-activity saved training before packages existed, or a free entry saved as a training on
its page) is a package of its own whose id is its entry id (`packageIdOf` in `packages/shared/src/exercise.ts`).
Nothing is migrated and no schema changes: the package page reads such an entry by its id, and "Änderungen
übernehmen" writes the id into `groupId` before an added activity joins it. The diary row is the one `GroupRow` with
its parts toggle also for one part. `/entry` and `/exercise-entry` of a part show no save item and no picker.

**B. One save rule.** On the group page, the package page, the sport page and the AI review: attached to a live saved
record and different from it, two items, „„<Name>“ aktualisieren“ (`IconSaved`, acts at once, toast „„<Name>“
gespeichert“, no undo: the family has none) and "Als neues Meal speichern" / "Als neues Training speichern" (asks
the name); not attached, one item "Als Meal speichern" / "Als Training speichern" (asks the name); attached and
equal, none. The diary card menus and the clipboard group are never attached: one item. The name question is
`NameDialog` titled "Meal speichern" / "Training speichern", without a sentence. Both items are kind `save`.

**C. One restore.** "Wiederherstellen" (kind `restore`, `IconRestore`, right after `paste` in `HEAD_MENU_ORDER`) stands
in the page ⋯ of "Meal eintragen", "Training eintragen", the group page and the package page, only while a part is
removed. On the log pages it brings back every part left out of this logging; on the group and package page every
logged part removed in the open draft since the last "Änderungen übernehmen" (a stored part missing from the
draft), as it was logged, at its place; not after an analysis replaced the ingredients. One undo toast „Zutaten
wiederhergestellt“ / „Aktivitäten wiederhergestellt“. The card heads "Zutaten" and "Aktivitäten" lose the icon.

**D. Twins.** 1. `/custom-foods` deletes by a swipe left with „„…“ gelöscht“ and undo, like `/meals` and
`/trainings`. 2. "Meal eintragen" shows `UsageMeta` ("N× eingetragen", "Zuletzt …") like "Training eintragen"
(saved meal counted once per logging in `SUGGESTION_DAYS`, `mealLogStats` in `db/suggestions.ts`). 3. Logging a
meal says „„<Name>“: 420 kcal“ like a training. 4. The own food editor's title is its name (`NameTitle`, already
done; held by the twin test). 5. "Training eintragen" takes a remote change while untouched and shows
`ConflictBanner` after a change, like "Meal eintragen"; its version ignores the pin (`trainingFormVersion`).

**E. Small findings.** Every delete item of a logged thing in the diary reads "Eintrag löschen" (group page, package
page, `/exercise-entry`); the editors keep "Meal löschen", "Training löschen", "Lebensmittel löschen". The diary
head's ⋯ shows "Tag teilen" above the clipboard group (`HeadMenu` draws a group after the plain items), so the red
"Zwischenablage leeren" is last; a copied package or several copied trainings offer "Als Training speichern" as a
copied group offers "Als Meal speichern". A title that is a target (`NameTitle`, the name of `/diary-meal`) starts
its text where a plain title starts (`InlineTarget inTitle`, the `h1` gives its press area 2 px). A menu keeps the
bottom bars and the safe area free (collision padding). `ReanalyzeDialog` says one line, "Das Ergebnis ersetzt die
Zutaten"; the save dialogs are gone.

Not in scope: a stored draft for the own food editor; the fallback photo of a group from a saved meal with photo.
