# Trainings

Trainings work like food: a sport is like a food, a saved training ("Training" in the UI, never "Vorlage") is like a
saved meal, and its parts are "Aktivitäten". The person searches sports and saved trainings, logs a sport with
duration and intensity, or logs a whole saved training as one package. Calories come from MET values and the
current body weight unless typed over.

Paths are relative to `apps/web/src` unless they start with `packages/` or `docs/`. Plan:
[`../plans/2026-11-gespeicherte-trainings.md`](../plans/2026-11-gespeicherte-trainings.md), mockup
[`../plans/2026-11-trainings-neu-mockup.html`](../plans/2026-11-trainings-neu-mockup.html). Steps from the phone are
in [`steps.md`](steps.md).

## Data

- The flat fields of a saved training (`exerciseTemplates`) are activity 1 (what older app versions read and edit);
  `extraItems` hold activities 2 to n. Read them only with `trainingItemsOf` (shared). `pinned` marks a pinned one.
- Entries logged in one go from a saved training share `exerciseEntries.groupId` and carry its `templateId`.
- Write saved trainings only with `saveTraining`/`updateTraining` (`db/entries.ts`), trainings with `logTrainings`
  (rows with the same `group` mark get one fresh `groupId`) and `saveExercise` (editing keeps day, group and saved
  training).

## Search `/exercise?date&q&tab&scope[&into]` (`TrainingSearchPage.tsx`)

- The mechanics of `/add` ([`food-search.md`](food-search.md)): tabs "Häufig · Kürzlich · Eigene", typing from 2
  characters searches everything, a tab filters, its X lifts the filter.
- One list of saved trainings (`matchesTraining` on name and sports) and sports. "Häufig" = `trainingHistory`
  suggestions (pinned first), then "Alle Sportarten" A to Z; "Kürzlich" by last date (`stats`); "Eigene" = saved
  trainings ("Neues Training") and own sports ("Eigene Sportart", `CustomTypeDialog`). Typed text ends with "Eigene
  Sportart „q“ anlegen".
- A row opens the sport page or the saved training. A saved training shows `IconPinned`/`IconSavedItem` as `leading`;
  there are no badges "Training" or "angepinnt".
- Ways in: the training card's "+", the dashed hint, the add sheet tile.

## Sport page `/sport/$typeKey?date[&into]`, editing `/exercise-entry/$entryId` (`SportPage.tsx`)

- `DurationField` (`components/DurationField.tsx`: a minute field and chips 10 to 120 min, no wheel), intensity
  (locked "Mittel" for an own sport), `TrainingKcal`, note.
- Start values: the entry, else `last` of the sport, else 30 min moderate.
- Footer "Eintragen · N kcal" (`useReturnToDiary`); with `into` "Hinzufügen"; editing "Änderungen übernehmen" plus
  trash.
- Header save icon: `NameDialog`, a saved training of one activity, chip "Gespeichert als „…“"; the entry then carries
  it. No save icon for a part of a package. No sport switch.

## Own kcal (`TrainingKcal`)

- A field (whole kcal, 0 to 20 000) on `ComputedValueField`. Typed kcal stay when the duration changes; the field is
  marked and "Berechneten Wert verwenden (N kcal)" resets.
- No stored flag: an entry counts as computed when `isAutoTrainingKcal` (its kcal match
  `trainingKcal(met, weightKg, minutes)` to 1 kcal). Saved trainings always compute.
- Marks "Standardgewicht" (no weight logged) and "nicht angerechnet" (setting) sit at the box.

## Logging a saved training `/trainings/$templateId?date` (`TrainingLogView.tsx`, like `MealLogView`)

- `TrainingRow` per activity with the saved values, one open at a time. A change shows the badge "geändert"; a swipe
  left or its X leaves one out today (one stays).
- "Eintragen · N kcal" logs all as one group.
- The save icon (active once something differs) opens `SaveTrainingDialog` ("„…“ aktualisieren" preselected, or "Als
  neues Training speichern" with a name). The view is keyed by `updatedAt` and starts again from the saved values.
- Pencil: the editor with `from=log`.

## Editor `/trainings/$templateId` (no date; `TrainingEditorPage.tsx`, like `MealEditor`)

- Device draft `db/trainingDraft.ts` (`kv` `trainingDraft:<id>`, `baseUpdatedAt` plus `ConflictBanner`). "Neues
  Training" = `startNewTraining`, an `isNew` draft without a record, dropped when left empty; only
  `saveTrainingDraft` writes.
- Name; "Aktivitäten" (`TrainingRow` with the red trash, removed with undo; the last one cannot be removed);
  "Aktivität hinzufügen" = the search with `into=training:<id>` (`lib/into.ts`; the router accepts that target only on
  `/exercise` and `/sport`). The sport page appends with `addActivityToTraining` and `returnFromInto`.
- Switches "Anpinnen" and "Verbrauch beim aktuellen Gewicht".
- Saving closes (`goBackOr`); the blocker lets the way to the search through. Renaming renames old entries; their
  values never change.

## `/trainings`

"Neues Training", pinned first then by name (`sortTrainings`, the same leading sign as the search); a swipe deletes
into the trash (trash rows use `trainingSummary`).

## Diary training card (`ExerciseCard`)

- Header: [footprints `StepsRefreshButton icon="footprints"`, iPhone with a steps access only] [paste] [⋯
  `TrainingCardMenu`: Kopieren (all trainings of the day, name "Training <Datum>"), Wie gestern eintragen (while
  yesterday has trainings), Alle Trainings löschen] [+].
- Order: a long press drags a row (package or single; the steps row stays first and outside) into another order
  (`features/diary/TrainingSortable.tsx`: generic `SortableRows`/`SortableRow` with `onReorder(keys)`, the same
  sensors via `useDragSensors`, `DragStateProvider` for `useDiaryDrag`). `reorderTrainings` (`db/entries.ts`, keys
  `trainingRowKey`) rewrites `loggedAt` from the day's smallest value, only changed entries, with an undo toast.
  `loggedAt` is the only order key.
- Packages: `groupTrainingEntries` (shared; a group needs two live entries) renders a package as one row (title: the
  saved training's current name, else its sports, `trainingGroupTitle`). "N Aktivitäten · 75 Min." opens the parts,
  each a link to `/exercise-entry/$id` with its own swipe; the last row is "Alle N Aktivitäten löschen".
- Swipe left deletes a row or package in one transaction with undo (`removeTrainingsWithUndo`); swipe right copies it
  (`copyTrainingToClipboard`, `TrainingClipboard` in the same `kv` key as food; `trainingClipboardDetail` says "N
  Trainings" for several rows).
- Pasting and "Wie gestern" (the first chip of an empty card while the day before has trainings, and the ⋯ menu) log
  `copiesOf(parts, weight of the day)` (`logCopiesWithUndo`): computed kcal again, typed kcal kept, a package as a new
  group.
- `TrainingSuggestions` ("Zuletzt", `TrainingChip`) below: pinned first. A sport logs the values of its last entry, a
  saved training its saved activities (all as one group; undo deletes all).
- `trainingHistory` (`db/trainingSuggestions.ts`, 60 days, frequency and recency, same weekday higher) counts a saved
  training once per logging (`groupId`); entries of a deleted one count for their sport. `last` per sport (parts
  included), `stats` per key for "N× eingetragen" and "Kürzlich".
- `ExerciseRowBody` and `TrainingGroupRowBody` also build the shared day image (packages closed).
