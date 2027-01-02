# Trainings

Trainings work like food: a sport is like a food, a saved training ("Training" in the UI, never "Vorlage") is like a
saved meal, and its parts are "Aktivitäten". The person searches sports and saved trainings, logs a sport with
duration and intensity, or logs a whole saved training as one package. Calories come from MET values and the
weight of the entry's day unless typed over (section "Weight of the day").

Paths are relative to `apps/web/src` unless they start with `packages/` or `docs/`. Plan:
[`../plans/2026-11-gespeicherte-trainings.md`](../plans/2026-11-gespeicherte-trainings.md), mockup
[`../plans/2026-11-trainings-neu-mockup.html`](../plans/2026-11-trainings-neu-mockup.html). Steps from the phone are
in [`steps.md`](steps.md).

## Data

- A finished training of the [training plan](training-plan.md) is a package here (ids `te:…`, one activity,
  `groupName` the unit). It is changed and deleted like any package; the plan takes a change over, and a deletion
  leaves the training in the plan.
- The flat fields of a saved training (`exerciseTemplates`) are activity 1 (what older app versions read and edit);
  `extraItems` hold activities 2 to n. Read them only with `trainingItemsOf` (shared). `pinned` (`true` / `null`) is
  the one truth for a saved training's pin, written only by `setPinned`/`pinCreating` (`db/pins.ts`); older app
  versions read and write the same field, so a saved training never gets a record in `pins`; sports are pinned as
  records of `pins`. `photoId` is the saved training's photo (like `meals.photoId`: one photo, in
  `photos`, uploaded by the sync engine before the record; deleting keeps it on the tombstone for the trash).
- Entries logged in one go from a saved training share `exerciseEntries.groupId` and carry its `templateId`.
- What is logged is logged, as on a meal group ([`diary.md`](diary.md)): every entry of a package carries the same
  `exerciseEntries.photoIds`, the saved training's photo of the moment of logging, `[]` when it had none. `logTrainings`
  writes it, so every way of logging does (log page, "Zuletzt", paste, "Wie gestern", assistant); a free sport and the
  steps have `null`. Editing an entry keeps the list, activities added on the package page carry it; the package page
  adds and removes photos (below), always one list on every entry.
- Packages (`packageIdOf`, `packages/shared/src/exercise.ts`): a thing logged from a saved training is a package
  however many activities it has, the twin of a meal group. An entry's package is its `groupId`; an entry with a
  `templateId` and no `groupId` (logged from a one-activity saved training by an older version, or a free entry
  saved as a training on its page) is a package of its own under its entry id. Nothing is migrated: the package page
  reads such an entry by that id and "Änderungen übernehmen" writes the id into `groupId`. Only an entry without
  either is a free single row that opens `/exercise-entry`.
- Write saved trainings only with `saveTraining`/`updateTraining` (`db/entries.ts`; a new one starts unpinned,
  `updateTraining` never touches the pin), trainings with `logTrainings`
  (rows with the same `group` mark get one fresh `groupId`), `saveExercise` (editing keeps day, group, picture and saved
  training), `saveEntryAsTraining` (saves a training of one logged entry and attaches it) and, for a logged package, `saveTrainingGroupDraft` / `saveTrainingGroupAsTraining`.
- A logged package is edited through a device draft, `db/trainingGroupDraft.ts` (the counterpart of
  `db/groupDraft.ts`): `kv` `trainingGroupDraft:<groupId>`, `baseUpdatedAt` = `groupVersion` of its live entries
  (`trainingGroupEntries(db, groupId, date)`), `isTrainingGroupDraftStale` / `isTrainingGroupDirty` for the
  `ConflictBanner`. A pin that attaches the package to a saved training it saves (`pinCreating`, and its undo) moves
  an open draft along (`followTrainingGroupDraft`), so the page shows no conflict for it. Each activity keeps the entry's logged values (`stored`); `itemKcal(item, dayKg)` gives the typed
  kcal, else the stored ones while duration and intensity stay, else `trainingKcal` with the weight of the package's
  day.
- `saveTrainingGroupDraft` writes in one transaction (reading the day's weight inside it): only changed activities
  (a changed duration or intensity writes minutes, intensity, MET, the day's weight and kcal; a note or typed kcal
  only change that field alone), removed ones deleted, added ones new entries of the package after its last
  activity (the day renumbered with `renumberTrainingDay`, the helper of `reorderTrainings`); an activity deleted
  elsewhere is never revived; it returns what it wrote (`Change`), null when no live entry is left. `saveTrainingGroupAsTraining` does the same and
  updates the package's saved training (name and pin stay; its photo only gives way to one added to the package, without a photo it takes the package's), or, for a
  new one or one deleted meanwhile, saves a new training with the package's photo, whose id every entry of the package
  takes as `templateId`. A package without a list of its own writes what it shows as its own on saving, while its saved
  training is on this device (as `writeGroup`). Deleting a package is
  `removeTrainingsWithUndo` (one transaction, undo restores exactly these). A package reduced to one activity stays a
  package row ("1 Aktivität ⌄") and opens the package page.

## Own sports `/custom-sports` (`features/exercise/CustomSportsPage.tsx`)

- An own sport is a record of `exerciseTypes` (name, MET value). The list is the twin of `/custom-foods`
  (`test/saved-lists-twin.test.tsx`, `test/custom-sports.test.tsx`): Mehr → "Eigene Sportarten", pinned first then by
  name (the order settles when the page opens), the MET value at the end of the row; a swipe left deletes into the trash
  with undo (`notifyDeleted`), a swipe right copies (30 min, "Mittel") and pins.
- Duplicating (`ListPasteMenu`, as on `/trainings`): while the clipboard holds one copied sport or activity
  (`sportPaste`: an own sport with its name and MET value of now, a built-in one with the MET value of the copied
  intensity; never a saved training, a package or a deleted own sport), the head shows a ⋯ "Aktionen für Eigene
  Sportarten" with „„<Name>“ als neue Sportart einfügen“. It opens `CustomTypeDialog` for a new sport with both
  values; nothing is stored until "Speichern".
- A tap opens `CustomTypeDialog` (`TrainingFields.tsx`), the one dialog for a new sport and a stored one: a stored one
  has the red trash in its head and "Speichern" only with a valid change. It writes only the changed fields
  (`updateSport`, `db/sports.ts`) and says „„<Name>“ geändert“ with undo (`notifySaved`); a sport deleted on another device meanwhile is not revived („Die Sportart gibt es
  nicht mehr“).
- **What is logged is logged**: an entry of an own sport keeps its name, MET value and kcal when the sport is renamed,
  gets another MET value or is deleted. Its page and its package page read the entry, never the sport
  (`entryTypeOption`), also for a changed duration.
- **What offers a sport shows it as it is now**: saved trainings (`currentTrainings`, `trainingWithCurrentSports` in
  `db/sports.ts`, the twin of `db/currentFood.ts`, the rule itself in `packages/shared/src/currentCopies.ts`; read only,
  nothing is written back) in `/trainings`, the search, the suggestions, the editor, the trash and the assistant's
  `search_trainings` on the server.
- A deleted sport leaves the lists, "Häufig", "Kürzlich" and "Zuletzt" without taking a place there; its pin record
  stays, so "Rückgängig" and the trash bring back everything. A saved training keeps the activity with its stored name (in the
  editor with the intensity locked); logging or copying it leaves the activity out and says so (`missingSportsText`,
  „Paddeln gibt es nicht mehr“), the assistant in its confirmation.

## Search `/exercise?date&q&tab&scope[&into]` (`TrainingSearchPage.tsx`)

- The mechanics of `/add` ([`food-search.md`](food-search.md)): tabs "Häufig · Kürzlich · Eigene", typing from 2
  characters searches everything, a tab filters, its X lifts the filter.
- Empty lists say it with the words of `/add` (`test/training-search-empty.test.tsx`): typed text without a hit anywhere
  "Nichts gefunden für „q“" above "Eigene Sportart „q“ anlegen"; under "Häufig" or "Kürzlich" "Nichts in „Häufig“ für
  „q“" with "Überall suchen"; "Kürzlich" without a logging "Noch keine Einträge". "Eigene" shows both sections with
  their "anlegen" areas ("Noch keine Trainings", "Noch keine eigenen Sportarten"); with typed text only the sections
  with a hit, without one "Nichts Eigenes gefunden" and "Eigene Sportart anlegen".
- One list of saved trainings (`matchesTraining` on name and sports) and sports (`trainingSearchRows`). "Häufig" =
  every pinned saved training and pinned sport first (also never logged ones; among them `comparePinned`: uses
  within `SUGGESTION_DAYS`, then the last logging, then the name), then the `trainingHistory` suggestions by score
  without them, then "Alle Sportarten" A to Z without what stands above; "Kürzlich" lists a sport or saved training
  exactly when it would without a pin, by last date (`stats`): the pin gives no priority there and removes nothing,
  the mark still shows; "Eigene" = the section "Trainings (N)" (`SavedSection`, open state per device) with
  "Neues Training" and, under their heading, the own sports ("Eigene Sportart anlegen",
  `CustomTypeDialog`), each the pinned first, then by name (a pinned built-in sport is not added). Typed text: the
  pinned matches first, then by use (`byUse`); it ends with "Eigene Sportart „q“ anlegen".
- The order uses the pins as the list was shown (`usePinSnapshot`, taken again when the tab, the filter or the text
  changes); the marks and the swipe use the live ones. A row pinned while the list shows keeps its place and moves
  the next time the list opens (the history's own pinned-first ranking is ignored here for that reason).
- Every row swipes like a food search row (`useRowSwipe`, no left side): right copies (a sport with the row's
  duration and intensity, `sport`; a saved training with all its activities, `training`), a rest and a pull pins
  (a sport as a `pins` record, a saved training through its field). The copy computes its kcal with the weight of
  the search's day (`useTrainingWeight(date)`); pasting computes them again.
- A row opens the sport page or the saved training. A saved training shows its picture as `leading` (`SavedPicture
kind="training"`: its photo, or the dumbbell placeholder); a pinned sport or training shows `PinMark` before the
  name (`RowTitle`); there are no badges "Training" or "angepinnt". Unlike a food row there is no "+" at the end: a training is
  logged on its page.
- Ways in: "Training eintragen" of the training card's ⋯, the dashed hint, the add sheet tile.
- With `into` ("Aktivität hinzufügen" of the editor, `training:<id>`, of "Training eintragen", `tlog:<id>:<visit>`, or
  of a logged package, `tgroup:<id>`) only sports are listed and the head is "Aktivität hinzufügen" (the twin of "Zutat hinzufügen" of the food search); without
  `into` the head is "Eintragen", like the camera page.

## Sport page `/sport/$typeKey?date[&into]`, editing `/exercise-entry/$entryId` (`SportPage.tsx`)

- `DurationField` (`components/DurationField.tsx`: a minute field and chips 10 to 120 min, no wheel), intensity
  (locked "Mittel" for an own sport), `TrainingKcal`, note.
- Start values: the entry, else `last` of the sport, else 30 min moderate.
- Editing: while duration and intensity equal the entry's, the page shows and keeps the entry's stored MET,
  `weightKg` and `kcal` (a note only change writes neither). A changed duration or intensity computes with the
  weight of the entry's day (`trainingWeight`), never with the weight stored at logging. Typed kcal stay.
- Footer "Eintragen" (`useReturnToDiary`; no kcal, as every footer that logs: the kcal stand in `TrainingKcal`);
  with `into` "Hinzufügen" (no kcal field: a saved training
  always computes, a package and "Training eintragen" compute on their page; `addActivityToTraining`,
  `addActivityToTrainingLog` or `addActivityToTrainingGroup`, then `returnFromInto`); editing "Änderungen übernehmen" plus
  trash. A new entry is reported as „„Joggen“ eingetragen“ with undo (`notifyLogged`), a changed one with „„Joggen“ geändert“ and
  undo (`notifyChanged`), as every changed entry. Changed elsewhere while it is open: `useStoredEntry`
  ([`navigation.md`](navigation.md)).
- Head: one ⋯ (`HeadMenu`, always, also with the pin as its only item) ["Bearbeiten" for an own sport, save, Anpinnen,
  separator, "Eintrag löschen" for an entry or "Sportart löschen" for an own sport]. The two items of an own sport show
  only while a new training is logged, never on an entry; the form keeps what was typed while the dialog changes the
  sport, and deleting goes back to the page before, with undo. The pin item pins the sport; on `/exercise-entry` what the diary row
  pins (`trainingEntryPin`: its saved training while that exists, a deleted one restored first, else the sport; a
  part of a package its sport, `trainingPartPin`).
- Save item (the one save rule `saveItems`): `IconSaveForReuse` "Als Training speichern" asks the name
  (`NameDialog`) and saves a training of the one activity, chip "Gespeichert als „…“"; a logged entry then carries it
  (`saveEntryAsTraining`, one transaction; it is a package from then on, with an empty photo list), a new log after it is logged as its package. The page reads the saved training of
  its entry (`templateId`) or the one saved here: while the form's values equal it (`activitiesMatchSaved`) no save
  item shows; when they differ `IconSaved` „„<Name>“ aktualisieren“ updates it at once (toast „„<Name>“
  geändert“ with undo, the page keeps its values) and "Als neues Training speichern" asks a name. No save item for a part of a package (its package
  page saves). No sport switch. The badge "N× eingetragen" is `Badge variant="secondary"`, as everywhere.

## Own kcal (`TrainingKcal`)

- A field (whole kcal, 0 to 20 000) on `ComputedValueField`. Typed kcal stay when the duration changes; the field is
  marked and "Berechneten Wert verwenden (N kcal)" resets.
- No stored flag: an entry counts as computed when `isAutoTrainingKcal` (its kcal match
  `trainingKcal(met, weightKg, minutes)` to 1 kcal). Saved trainings always compute.
- The mark "Standardgewicht" sits at the box; whether the kcal count is not marked anywhere (one chose the setting
  oneself; the calorie card's row "Training" shows what counts). "Standardgewicht" shows exactly when
  the kcal are computed with the standard weight because no weight exists at all: while logging, and on
  `/exercise-entry` once duration or intensity changed.

## Weight of the day

- Computed kcal always use the weight of the entry's day: the latest weight on or before it; before the first
  weighing the earliest one after it; without any weight the standard 75 kg (`DEFAULT_WEIGHT_KG`) with the mark
  "Standardgewicht". One rule, shared `trainingWeight(weights, date)` (on `weightForDay`, live weights only), read
  in pages through `useTrainingWeight(date)` (`hooks/data.ts`) and in write functions through
  `readTrainingWeight(db, date)` (`db/entries.ts`, inside the caller's transaction).
- Every write path uses it: the sport page, logging a saved training, the chips "Zuletzt" (read at the tap),
  pasting and "Wie gestern" (`logCopiesWithUndo` reads the target day's weight itself), the assistant (a weight set
  earlier in the same turn counts), editing on `/exercise-entry`. Display rows (search, `/trainings`, the editor's
  "Verbrauch beim aktuellen Gewicht") use the same rule, so a shown number is what logging writes.
- The result is stored on the entry (`weightKg`, `kcal`) and fixed: a weight entered, corrected or deleted later
  never changes logged trainings; only editing the entry's duration or intensity recomputes it. `weightForDay` and
  `useCurrentWeight` stay for what is not training kcal (profile, goals, forecasts). Steps have their own rule
  ([`steps.md`](steps.md)).

## Logging a saved training `/trainings/$templateId?date` (`TrainingLogEditor.tsx`)

- `/trainings/$templateId` is one editor in two modes, the twin of `/meals/$mealId`
  ([`meals-and-foods.md`](meals-and-foods.md), `test/log-views-twin.test.tsx`). Both show `TrainingParts` (the photo
  card `DraftPhoto`, "Aktivitäten", "Aktivität hinzufügen", the sum) under a `NameTitle`: with `date` "Eintragen",
  without it "Training bearbeiten" (`TrainingEditorPage.tsx`).
- "Eintragen" logs unchanged what the training is. What is changed there (name, photo, an activity, duration,
  intensity, note, kcal) goes into the logged package only: the saved training, its record and the draft of its editor
  are never written and no new training is made. The package keeps `templateId`, so it counts for "N× eingetragen" and
  offers „„<Training>“ aktualisieren“; a changed name is its `groupName`, a picked photo its own (stored in one
  transaction with the entries), a removed one leaves it without (`logTrainingDraft` in `db/trainingLogDraft.ts`,
  `test/training-log-draft.test.ts`).
- Beside the editor's fields an open activity has `TrainingKcal`: a number typed there counts for this entry (`own` in
  the draft, a change); kcal compute with the weight of the chosen day. The sum reads "Verbrauch gesamt" and is what
  gets logged; in the editor it is "Verbrauch beim aktuellen Gewicht".
- Its draft belongs to one visit of the page (`useLogVisit`, `into=tlog:<id>:<visit>`): it survives the way through the
  search and a reload, and opening the training again starts from its record. Leaving with a change asks
  (`DiscardDialog logging`), also on the way to "Bearbeiten" or to the same page of another training; after a look
  nothing is asked (`test/training-log-editor.test.tsx`).
- Every activity has the red trash with undo, the last one too: then the sum goes and "Eintragen" waits, as with an
  invalid duration or refused kcal. While an activity of the training is missing, the page ⋯ holds "Wiederherstellen":
  every missing one comes back at its place with its saved values, changed and added ones stay.
- An activity whose sport was deleted is left out and named when the page opens; that is no change.
- A change of the saved training on another device is taken over while nothing was changed here, else
  `ConflictBanner logging` asks. A pin is none: it moves the draft along (`followTrainingLogDrafts`).
- Head: ⋯ [Wiederherstellen, "Bearbeiten" (the editor with `from=log`), "Anpinnen"]. No meal picker (trainings have no
  diary meal), no save item. On top `UsageMeta`; the footer reads exactly "Eintragen" (`test/log-target-twin.test.tsx`)
  and logs all as one package.

## Editor `/trainings/$templateId` (no date; `TrainingEditorPage.tsx`, like `MealEditor`)

- Device draft `db/trainingDraft.ts` (`kv` `trainingDraft:<id>`, `baseUpdatedAt` plus `ConflictBanner`). "Neues
  Training" = `startNewTraining`, an `isNew` draft without a record, dropped when left empty; only
  `saveTrainingDraft` writes. The name is the title (`NameTitle`; "Speichern" without one asks "Training
  speichern", the rule of [`meals-and-foods.md`](meals-and-foods.md)).
- Photo first, exactly as in the meal editor (the library's `DraftPhoto`, after a `ConflictBanner`): the tiles
  "Foto aufnehmen" / "Aus Mediathek", or the photo with "Ändern" and the X. A pick is compressed (`compressImage`,
  preset `mealPhoto`) and waits as bytes plus type under `kv` `trainingDraftPhoto:<id>`, the draft says
  `photo: 'pending'` (the X: `remove` for a saved photo, else `keep`); "Speichern" stores it in `photos` (`storePhotoBytes`, in the
  transaction of the record) and names it as `photoId`. A picked photo counts as a change (blocker, conflict,
  a new training left with only a photo). The X has "Rückgängig", and saving
  waits for a photo still on its way ([`meals-and-foods.md`](meals-and-foods.md)).
- Name; "Aktivitäten" (`TrainingRow` with the red trash, removed with undo, the last one too: the list is empty,
  "Aktivität hinzufügen" stays, "Verbrauch beim aktuellen Gewicht" goes, "Speichern" and the save of `DiscardDialog`
  wait for an activity, as in the meal editor; no left swipe, like the meal editor's ingredient cards; a swipe right
  copies the activity, a rest and a pull pins its sport, `PinMark` before a pinned sport; a sport deleted meanwhile
  neither copies nor pins);
  "Aktivität hinzufügen" = the search with `into=training:<id>` (`lib/into.ts`; the router accepts that target only on
  `/exercise` and `/sport`). The sport page appends with `addActivityToTraining` and `returnFromInto`.
- "Verbrauch beim aktuellen Gewicht" as soon as an activity is there, also for a new training. Head: a ⋯ [Anpinnen, separator, "Training löschen"] for a stored training, nothing for a new
  one, the twin of the meal and own food editors (`test/editor-heads-twin.test.tsx`). The pin item (`trainingPin`) acts
  at once with the toast of every pin, never through the draft or "Speichern", so "Verwerfen" keeps it; no pin switch
  in the form. The draft has no `pinned` (a draft of an older app version that still carries it is read without it)
  and saving never changes the pin. The pin is the record's field (`exerciseTemplates.pinned`), so every pin write
  (`patchTemplatePin` in `db/pins.ts`, also from a list row and on undo) moves an open draft's `baseUpdatedAt` along
  in the same transaction (`followTrainingDraft`, `formBase` keeps the form mounted): no `ConflictBanner` because of a
  pin. Without a draft a pin keeps the form mounted too (the open activity stays open): the form is keyed by the
  version it was mounted on and is mounted again only when what it shows changed (`trainingFormVersion`); its first
  change starts the draft on the pinned version with that key as `formBase`. The editor reads the training, its
  draft and the draft photo in one transaction.
- Saving a stored training says „„<Name>“ geändert“ with "Rückgängig" (`notifySaved`, the rule of
  [`meals-and-foods.md`](meals-and-foods.md)). The pin is a field of the record: a pin set after the save is a newer
  change, and the undo then leaves the training alone.
- Saving closes (`goBackOr`); the blocker lets the way to the search through. Renaming renames old entries; their
  values never change.

## `/trainings`

"Neues Training", pinned first then by name, the twin of `/meals` (`saved-lists-twin.test.tsx`): the order uses
the pins as the page opened (`usePinSnapshot`), so a row pinned or unpinned here moves on the next visit; the same
picture and pin mark as the search. A swipe left deletes into the trash (trash rows use `trainingSummary` and show the
same `SavedPicture` as a meal's trash row); a swipe
right copies the training with all its activities (weight of today), a rest and a pull pins or unpins it.
Duplicating, the twin of `/meals` (`ListPasteMenu`, `test/saved-lists-paste-twin.test.tsx`): while the clipboard
holds trainings (`trainingClipboard`: a saved training, a sport, an activity or a diary row; never food), the page
head shows a ⋯ "Aktionen für Trainings" with one item „„<Name>“ als neues Training einfügen“. A tap opens a new training draft
(`startNewTraining(db, await trainingPaste(db, clip))`) under the same name with the copied activities (sport,
minutes, intensity, note; at most 20) and the first photo any copied package
shows (`firstTrainingPhoto`: its own, else its saved training's). The draft's `pasted` is what it started with (`isNewTrainingDirty`): "Speichern" is ready at once, the
untouched copy leaves without a question and leaves no draft; nothing is stored until "Speichern".

## Logged package `/diary-training/$groupId?date` (`features/diary/DiaryTrainingPage.tsx`, like `DiaryGroupPage`)

- Edits only the package's entries, never the saved training, except through its save item. Built like the diary
  group editor ([`diary.md`](diary.md)): reads entries, saved training (also a deleted one), draft and the
  day's weight, nothing while it reads; no live entry: `NotFoundPage` titled "Eintrag", "Eintrag nicht gefunden"; a stale draft without
  changes is dropped, one with changes gets `ConflictBanner`; the form is keyed by the draft's base and writes
  through to `kv` on every change.
- Title: the saved training's current name (deleted ones included), else the sports (`trainingGroupTitle`); no name
  field. `back="/"`, no tab bar.
- Head title "Eintrag bearbeiten"; the package's name stands on the page ground as `NameTitle`, the twin of the meal
  group page: a tap opens "Umbenennen", the name goes
  into the draft (`TrainingGroupDraft.name`, so `isTrainingGroupDirty` and the `ConflictBanner` see it) and onto
  every entry as `exerciseEntries.groupName` with "Änderungen übernehmen". The saved training keeps its name. A name
  equal to the default (`packageDefaultName`: the saved training's name, else the sports) stores null, so the package
  follows a later rename of its training again. A copy of the package (clipboard) keeps the name.
- Head: one ⋯ [Wiederherstellen while a logged activity is removed in the draft, save, Anpinnen, separator, red
  "Eintrag löschen"], the order of the meal group page. "Wiederherstellen" brings back every logged activity removed
  since the last "Änderungen übernehmen" at its place, other changes stay, toast „Aktivitäten wiederhergestellt“ with
  undo. The save item is
  none while the package equals its live saved training (`activitiesMatchSaved`: the same activities in the same
  order with the same minutes, intensity and note; and no photo was added), `IconSaved` „„<Name>“ aktualisieren“ (acts at once) and "Als
  neues Training speichern" (asks the name) while it is attached to one and differs, else
  `IconSaveForReuse` "Als Training speichern" (the rule of the group page, the AI review and the sport page; no
  colour of its own; `test/group-pages-pins.test.tsx`). The pin item (`trainingGroupPin`) pins the package's saved training (its field
  `pinned`); a deleted one is restored first (a purged one saved anew from the activities, with the photo
  the package shows, which the package keeps as its own). "Eintrag löschen" deletes all
  activities with `removeTrainingsWithUndo` („„<Titel>“ gelöscht“) and leaves to the diary of the day.
- Photos: the photo area of the meal group page ([`diary.md`](diary.md)), the same component (`GroupPhotos` with
  `useGroupPhotos`, `features/diary/`) in the same place (under the name and a `ConflictBanner`, before the first
  card): `PhotoStrip` with X and "+", or the dashed "Foto aufnehmen oder wählen", at most 5 photos,
  `test/group-page-photos-twin.test.tsx`. The page shows `packagePhotoIds` (the package's list, else `groupPicture`)
  without the ones removed in the draft (`removedPhotoIds`), then the new ones, which wait as bytes in `kv`
  (`trainingGroupDraftPhotos:<groupId>`, `db/draftPhotos.ts`). Both count as a change (footer, blocker, conflict);
  discarding drops them. The X has "Rückgängig", as on the meal group page. "Änderungen übernehmen" writes one list onto every entry; with none left it is `[]` and stays.
  The saved training and other packages keep theirs. "Als Training speichern" takes the first photo the page shows; an
  update the last one added to the package (`addedPhotoId`, the rule of the meal group page), else the first only when the training has none. Differences to the meal group page, all because they only make sense for
  food: no "Analysieren" / "Neu analysieren" in the ⋯, so no hint dialog, no overlay over the photo and no
  "Analysieren" footer of the photo sheet.
- `Section "Aktivitäten"` (subtitle the total duration, meta the total kcal): one `TrainingRow` per activity
  (removing through `useRemoveWithUndo`, „„<Sport>“ entfernt“ puts it back at its place; the
  last one too: the list is empty, the head's duration and kcal go, and "Änderungen übernehmen", "Als Training
  speichern" and the save of `DiscardDialog` are disabled, so an emptied package is never deleted by saving; the
  ⋯'s "Eintrag löschen" deletes it), one open at a time, the first at the start; in it `TrainingFields` (intensity locked for an
  own sport, with the name and MET it was logged with, `entryTypeOption`) and `TrainingKcal`: an unchanged activity shows its stored kcal,
  MET and weight; a changed duration or intensity computes with the weight of the package's day (`itemKcal`); typed
  kcal stay. The mark "Standardgewicht" (a changed activity, no weight at all).
  The head line of each activity swipes right like the training editor's: copy (one training with the row's
  values and the day's kcal) and pin its sport (`useRowSwipe(pins, { weightKg }).activity`); a deleted own sport
  and an activity without a valid duration neither copy nor pin.
- Footer "Änderungen übernehmen" (disabled while unchanged or an activity holds no valid duration or refused kcal;
  `useSubmitting`, busy): `saveTrainingGroupDraft`, toast „„…“ geändert“ with undo of the whole save (`notifyChanged`), or „Den Eintrag gibt es nicht mehr“
  when the package is gone; then the page closes.
- Saving: „„…“ aktualisieren“ updates the saved training while it exists and is not deleted (activities only when they
  differ, so an added photo is written alone; it never asks, minutes are compared exactly), "Als (neues)
  Training speichern" saves a new one with a name (the title prefilled); `saveTrainingGroupAsTraining`, toast „„…“
  gespeichert“, after an update „„…“ geändert“ with undo of training and entries together (`notifySaved`), the page closes. A package whose saved training was changed or deleted stays editable.
- "Aktivität hinzufügen" (`DashedAddButton` under the rows, as in the editor): the search with
  `into=tgroup:<groupId>` and the package's day (`lib/into.ts`, accepted only on `/exercise` and `/sport`); the
  sport page's "Hinzufügen" appends through `addActivityToTrainingGroup` (a draft started from the entries when
  there is none; „Den Eintrag gibt es nicht mehr“ when the package is gone) and returns with `returnFromInto`
  (fallback: `openTarget` opens the page). Back on the page the new activity (the last, without an entry yet) is
  open and the page is changed; its kcal compute with the weight of the package's day. "Änderungen übernehmen"
  writes it as a new entry of the package (its `groupId` and saved training, after its last activity, the day
  renumbered); discarding drops it.
- Leaving with changes: `useBlocker` plus `DiscardDialog apply` (`canSave` only while valid); the way to the
  training search with this package's `into` passes.

## Diary training card (`ExerciseCard`)

- Header: the one card head of `Section` (the meal card's twin): "Training", the day's kcal burned (no badge: the
  calorie card shows what counts), then [footprints `StepsRefreshButton icon="footprints"`, iPhone with a steps
  access only: a sign, it stays visible] [⋯ `TrainingCardMenu`] in the head cluster; at 390 px title, kcal and the
  icons stand side by side (`test/diary-heads-twin.test.tsx`, `headOverlapViolations`). The title is plain text and the kcal a grey
  figure: the card has no page of its own and no name to pick (the meal card's head is a link with a chevron).
- ⋯ (`TrainingCardMenu` on the library's `HeadMenu`, the twin of a diary meal's menu: same order, icons, toasts
  and undo; `test/head-menu-twin.test.tsx`), always shown. "Training eintragen" first (a link to `/exercise` for the
  day, the "+" of earlier: two taps), „„<Name>“ einfügen“ while trainings are copied (`logCopiesWithUndo`, toast
  „„…“ eingetragen“ with undo); the other items only while the card has a training that is not steps (an empty card
  offers "Wie gestern" as its first chip, like an empty meal):
  - "Kopieren": all trainings of the day without steps, a package keeps its mark, name "Training <Datum>".
  - "Als Training speichern": `NameDialog` (name "Training <Datum>"), then `saveTrainingFromEntries` (`db/entries.ts`) and the toast
    „„…“ gespeichert“. The activities are every training of the day in diary order, packages taken apart
    (`trainingItemsFromEntries`), each with sport, minutes, intensity and note; steps never; no kcal (a saved training
    computes them with the weight of the day it is logged); the entries stay as they are (not attached), the new
    training is not pinned; it takes the first photo any package of the day shows (`firstTrainingPhoto`). More than
    `MAX_TRAINING_ITEMS` (20, the schema's limit) disable the item.
  - "Wie gestern eintragen" (second, while yesterday has trainings): `logCopiesWithUndo`, computed kcal again with the weight
    of this day, typed kcal kept, toast "Trainings von gestern eingetragen" with undo.
  - Separator, "Alle Trainings löschen": at once in one transaction, steps stay, toast "Alle Trainings gelöscht" with
    undo.
- Order: a long press drags a row (package or single; the steps row stays first and outside) into another order
  (`components/Sortable.tsx`: `SortableRows`/`SortableRow` with `reorder(keys)`, the same building block as
  the rows of a diary meal ([`diary-meals.md`](diary-meals.md), "Drag and drop"), in the card's own
  `SortableDndContext`: the same sensors via `useDragSensors`, the drag state for `useRowDrag`, so a running drag
  disables the rows' swipe). `reorderTrainings` (`db/entries.ts`, keys `trainingRowKey` = `rowKey`) hands the day's
  existing `loggedAt` values out in the new order (`renumberRows`, `db/rowOrder.ts`), only changed entries, with
  the toast "Reihenfolge geändert" and undo, which restores every value exactly. `loggedAt` is the only order key.
- Packages: `groupTrainingEntries` (shared; a group needs two live entries) renders a package as the library's
  `GroupRow` ([`diary.md`](diary.md), the same row as a meal group): title its own name (`groupName`), else the saved
  training's current name, else its sports (`trainingGroupTitle` through `packageName`), the right column its kcal "+N" (`TrainingGroupKcal`). A tap on the row opens the
  package's page (`/diary-training/$groupId?date`, above); only "N Aktivitäten · 75 Min. ⌄" (`activitiesLabel`)
  opens and closes the parts, each a `GroupPart` linking to `/exercise-entry/$id` with its own swipe (delete, copy
  as a single training of its sport, without `groupId` and `templateId`; pin its sport).
  The open state lasts for the session like a meal group's (`lib/expandedGroups.ts`). The open list has no delete row;
  the package goes by the swipe or the trash on its page. The whole `li` (head and opened parts) is the
  `SortableRow`, like a meal group's.
- Swipe left deletes a row or package in one transaction with undo (`removeTrainingsWithUndo`); swipe right copies it
  (`copyTrainingToClipboard`, `TrainingClipboard` in the same `kv` key as food; `trainingClipboardDetail` says "N
  Trainings" for several rows); a rest and a further pull pins for the search (one `usePinAction(usePinIndex())`
  per card, only once the saved trainings are read): a single training its saved training while that exists
  (`trainingEntryPin`), else its sport; a package its saved training (`trainingGroupPin`); a row whose saved
  training was deleted restores it first. A pinned row shows `PinMark` before its title (`ExerciseRowBody pinned`,
  `GroupRow pinned`). A package shows its picture as `SavedPicture
kind="training"` before the title, in the place of a meal group's photo; the steps row has no copy, no pin and no
  picture, a free training no picture.
- Which picture is the one rule of the meal group (`groupPicture`, [`diary.md`](diary.md)): the package's own list
  (`photoIds`, "Data" above), so a changed or removed photo or a deleted saved training never changes a logged one; an
  empty list shows the dumbbell while the saved training is live, else nothing. Only a package without a list (logged
  before the rule or by an older app) shows its saved training's photo, also a deleted one's, until its device writes
  that as its own once after a sync (`adoptTrainingPhotos` in `db/groupPhotos.ts`; one whose saved training is not on
  the device yet waits, an open draft follows).
- Pasting and "Wie gestern" (the first chip of an empty card while the day before has trainings, and the ⋯ menu) log
  `copiesOf(parts, weight of the day)` (`logCopiesWithUndo`): computed kcal again, typed kcal kept, a package as a new
  group with its own name and photo list (`TrainingPart.photoIds`; without one the saved training's photo of the moment
  of pasting). A copied saved training carries its photo of the moment of copying.
- `TrainingSuggestions` ("Zuletzt", `TrainingChip`) below: pinned first (pinned saved trainings, also never logged
  ones, and pinned sports that were logged in the window: a sport needs its last values). A sport logs the values of its last entry, a
  saved training its saved activities (all as one group; undo deletes all). A saved training with a photo shows it
  small in its tile (`TrainingSuggestion.photoId` through `loggedPhotoIds`, what `logTrainings` would write now; a saved meal's tile
  follows the same rule, [`diary.md`](diary.md)), a
  sport none; the pin or bookmark (the check of a selecting tile) stays before the name, the history sign on
  "Wie gestern" (`suggestionIcon`, the same for meal tiles).
- `trainingHistory` (`db/trainingSuggestions.ts`, 60 days, frequency and recency, same weekday higher) counts a saved
  training once per logging (`groupId`); entries of a deleted one count for their sport. `last` per sport (parts
  included), `stats` per key for "N× eingetragen" and "Kürzlich".
- `ExerciseRowBody` and, for a package, the library's `GroupRowBody` (with `activitiesLabel` and `TrainingGroupKcal`)
  also build the shared day image (packages closed, their picture as a data URL, no pin mark).
