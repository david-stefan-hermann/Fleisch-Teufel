# Logged trainings own their pictures, and lost pictures of old groups come back

**Status (2026-12-21).** Approved by the owner (both parts; groups of meals removed for good get their picture back
too, open decision 2) and implemented, blocks 1 to 4; not committed. Open: the deploy (check `EMPTIED_UNTIL` in
`db/groupPhotos.ts` before it, now 2026-12-23T00:00:00Z), and the check on the iPhone. The photo area on the package page
(open decision 1, "Next step: photo area") is implemented too, not committed. Written against `3a549ce`.

- **A.** "Eingetragen ist eingetragen" also for trainings: a logged training package owns its picture. Changing,
  removing or deleting the saved training or its photo no longer changes what a logged one shows.
- **B.** Logged food groups whose saved meal was already deleted get their picture back.

The model is the food side: commits `9575feb` (one picture rule, `groupPicture`) and `89412f0` (`logItems` writes the
list, `adoptGroupPhotos`). Read `docs/sync.md`, `docs/data-layer.md`, `docs/features/trainings.md` and
`docs/features/diary.md` (section on group rows) before starting. Paths are relative to `apps/web/src` unless they
start with `apps/`, `packages/` or `docs/`.

## Is there a deadline for B? No

Checked in the code; production was not looked at.

- Deleting a saved meal is a tombstone and keeps `photoId`. "Endgültig löschen" (`purgeRecords`, `db/trash.ts`) only
  adds `purgedAt`; the tombstone and its `photoId` stay. Tombstones are never removed.
- `cleanupPhotos` (`apps/api/src/maintenance.ts`) and `pruneLocalPhotos` (`db/photos.ts`) delete only photos older
  than 30 days that **nothing** names. Both count meals including deleted and purged ones. The server's rule has been
  so since the housekeeping was added (`424debe`), and no other code deletes rows of `photos`.
- So the file of a deleted meal's last photo exists as long as its tombstone does. No 30-day clock runs on it.
- Not recoverable, and never was: a photo the meal had **earlier**, replaced before the meal was deleted. No record
  names it any more. A legacy group gets the last photo of its meal, as groups of live meals did.

**What did change on 2026-12-21:** the takeover of `89412f0` is deployed. For a group whose meal was deleted it wrote
an **empty list** (`photoIds: []`), which also means "the person removed the photos". So reading the tombstone is not
enough: these lists must be repaired, and an empty list written by a person must be told apart (see "Repair" below).
This is why B is block 1: every day until it ships adds a few more deliberate empty lists that look the same.

Two rules until B is live: no cleanup may start to ignore tombstones or purged meals, and nobody clears `photoId` on
a tombstone.

## Task → existing building block or new one, and why

No new UI component, no new UI string, no new page. The gallery stays as it is.

| Task                                                    | Building block                                                                  | Why                                                                                                 |
| ------------------------------------------------------- | ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Picture before a package's title (diary, day image)     | `SavedPicture kind="training"` in `GroupRow` / `GroupRowBody` (existing)        | Same place, size and placeholder as today; only the photo id comes from the package itself          |
| Which photo a logged thing shows                        | `groupPicture` / `ownPhotoIds` in `packages/shared/src/diary.ts` (existing)     | One rule for meal groups and packages; it already accepts an entry with only `photoIds`             |
| Photo at the moment of logging                          | `loggedPhotoIds` in `db/entries.ts` (existing), generalised to a saved training | `logItems` and `logTrainings` must decide the same way                                              |
| One-time takeover                                       | `adoptGroupPhotos` in `db/groupPhotos.ts` (existing), one core with two callers | A second copy for trainings would drift                                                             |
| A takeover that never beats a real edit                 | New: `backfillRecord` in `db/write.ts`                                          | `patchRecord` stamps the current time, so today's takeover beats an edit not uploaded yet           |
| Lists the first takeover emptied                        | New: `restoreEmptiedGroupPhotos` in `db/groupPhotos.ts`                         | Needed once, with its own strict conditions; must not weaken the normal rule                        |
| Saving a logged single entry as a training (sport page) | New: `saveEntryAsTraining` in `db/entries.ts`                                   | Two writes today (`saveTraining`, then `patchRecord`), and the photo makes a third: one transaction |
| Photo of a training made from a copy or from the day    | New helper `firstTrainingPhoto` in `db/entries.ts`, twin of `firstPhotoId`      | "Als Training speichern" of the card and of the clipboard decide differently today                  |
| Open package page during the takeover                   | `followTrainingGroupDraft` (existing)                                           | No `ConflictBanner` because of the takeover                                                         |

## Data rules

### The field

`exerciseEntries.photoIds`: `string[] | null`, at most 10, written with the same list on every entry of a package.
No `photoId`: `foodEntries.photoId` exists only for records and app versions older than the list, and trainings have
neither. `ownPhotoIds` already works without it.

| Value                 | Meaning                                                                                |
| --------------------- | -------------------------------------------------------------------------------------- |
| `['id']`              | The package's own picture, for good                                                    |
| `[]`                  | Its own "no picture" (logged from a training without a photo); nothing ever stands in  |
| `null` or `undefined` | Never had a list: logged before the rule or by an older app; or a free sport, or steps |

`undefined` is real: the migration bumps no version, so records already on a device lack the field. Always read
through `ownPhotoIds` or `== null`, never `=== null`.

A package is what `packageIdOf` says: the `groupId`, or a single entry with a `templateId` and no `groupId`. A free
sport entry and the steps entry always have `null`.

### One change to the picture rule: a deleted saved thing stands in too

`groupPicture(first, saved)` today ignores a deleted `saved`. Drop that condition: **a group without a list of its own
shows the photo of its saved meal or training, also of a deleted one.** Only things logged before the rule have no
list, so this shows what they were logged with. An own list, also an empty one, still wins. This supersedes the
recommendation Q4 of `2026-12-lebensmittel-entwurf-und-gruppenfoto.md`; the owner decided B afterwards.

The placeholder (cutlery, dumbbell) keeps its rule: only while the saved thing is live. A photo shows either way.

### Takeover: idempotent, convergent, weaker than any edit

For every live meal group and every live package without a list, once the saved thing is on the device:

1. List = the first own list any entry of the group has, else `groupPicture(first, saved).ids` (`[]` without a photo).
   The first part matters for trainings: an older app that adds an activity to a package writes it without a list.
2. Write it to every entry of the group without a list. Never to a tombstone, never over an own list.
3. A saved thing not on this device yet: wait, write nothing.
4. An open draft follows (`followGroupDraft` / `followTrainingGroupDraft`).

**Version.** `backfillRecord` stamps `prev.updatedAt + 1` instead of the current time. Consequences:

- Two devices starting from the same record write the same content under the same version: they converge.
- An edit another device made earlier but has not uploaded has a later time and wins. If it lacks the list, the next
  run adds it to that newer version. Nothing the person did is lost.
- `+1` still beats the stored version, so it uploads and reaches the other devices.

The food takeover moves to `backfillRecord` too. That removes the limit `docs/sync.md` states today ("verliert gegen
diese neuere Version").

### Repair of the emptied lists (B)

`restoreEmptiedGroupPhotos` gives a live meal group the tombstone's photo only when **all** of this holds:

1. Every live entry of the group has an empty list (`photoIds` is `[]`).
2. Its meal is on the device, deleted, and has a `photoId`.
3. The group was logged before the rule was live: `loggedAt < Date.parse('2026-12-21T19:25:29Z')` (commit time of
   `af6f65a`, the first deployed version with the rule). Later groups got `[]` on purpose.
4. The empty list was written before this repair shipped: `updatedAt < EMPTIED_UNTIL`, a constant.
5. The meal was deleted before the list was emptied: `meal.updatedAt <= entry.updatedAt`, or `meal.purgedAt` is set
   (purging later bumps the meal's version and hides when it was deleted).

It writes `photoId` and `photoIds` with `backfillRecord`; an open draft follows.

Why it is safe to run more than once: afterwards the list is not empty, so it is no candidate. When the person then
removes the photo, the new `[]` is stamped with the current time, after `EMPTIED_UNTIL`, and stays.

`EMPTIED_UNTIL` is the time of the deploy. Set it when block 1 is committed, to the end of the planned deploy day in
UTC, and check it again before deploying. Too early misses lists emptied in between; too late brings a photo back once
that the person removed on that day.

Accepted limits:

- A photo the person removed on purpose between 2026-12-21 and the deploy, from an old group whose meal was already
  deleted, comes back once.
- A device that first runs the old takeover offline and uploads after `EMPTIED_UNTIL` keeps its empty lists.
- An old group copied after the takeover ("Wie gestern", paste) has a new `loggedAt` and stays without a picture.
- A meal restored from the trash after the takeover is live, so its groups are not repaired: an empty list with a live
  meal cannot be told from a deliberate removal.

### Old app versions, server, backup

- An older app keeps the unknown field: pull stores records as they come, `patchRecord` and `{...existing}` write over
  the stored record. New packages it logs have no list; an updated device adopts them.
- An older **server** drops the field on push. Web app and API ship in one image, so this only happens on a rollback:
  lists pushed during a rollback become `null` on the server. The devices keep theirs until they pull a newer version.
- Undo and the trash only flip `deleted`, so the list survives them.
- A backup made before the field restores records without it (`importRecord`, unchanged). They show the stand-in and
  are adopted by the next run after a pull that brings something, or at the next start.
- `docs/plans/2026-12-sicherung-mit-fotos.md` (untracked, another session's) lists the fields that name photos.
  Whoever implements it must add `exerciseEntries.photoIds`.

## Files and functions

### Shared and API

| File                             | Change                                                                                                                          |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `packages/shared/src/schemas.ts` | `exerciseEntrySchema.photoIds: z.array(idSchema).max(10).nullable().default(null)` with a comment (see "Parallel work")         |
| `packages/shared/src/diary.ts`   | `groupPicture` without the `deleted` condition; comments of `GroupPhotoFields`, `GroupPicture` and `groupPicture` say "package" |
| `apps/api/src/db/schema.ts`      | `exerciseEntries.photoIds: jsonb().$type<string[]>()`                                                                           |
| `apps/api/drizzle/`              | `pnpm --filter @ft/api db:generate --name training-photos` (expected `0028`, one nullable column, no data change)               |
| `apps/api/src/maintenance.ts`    | `cleanupPhotos`: `not exists` over `exercise_entries` with `photo_ids @> to_jsonb(array[p.id])`, tombstones included            |
| `apps/api/src/steps/import.ts`   | `stepsRecord`: `photoIds: null` in the new record                                                                               |

### Device data (`db/`, no `@/` imports)

| File                                               | Change                                                                                                                                                                                                                                                                                                                                               |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `write.ts`                                         | `backfillRecord(db, table, id, patch)`: `patchRecord` with version `prev.updatedAt + 1`; `writeRecord` takes the time as a parameter. Comment: only for derived fields, never for something a person did                                                                                                                                             |
| `groupPhotos.ts`                                   | One core `adoptPhotos(db, side)` with a meal side and a training side (candidates, saved record, entries of the group, draft to follow, patch). `adoptGroupPhotos` and `adoptTrainingPhotos` call it. `restoreEmptiedGroupPhotos`. The training side skips steps and needs `exerciseEntries`, `exerciseTemplates`, `outbox`, `kv` in its transaction |
| `../sync/syncEngine.ts`                            | Same place and condition as today: repair, meal takeover, training takeover, each with its own `catch`; the flag `groupPhotosAdopted` becomes `photosAdopted`. All before `pruneLocalPhotos`                                                                                                                                                         |
| `photos.ts`                                        | `pruneLocalPhotos`: `db.exerciseEntries` in the transaction, its `photoIds` count as used                                                                                                                                                                                                                                                            |
| `entries.ts` `logTrainings`                        | `TrainingToLog.photoIds?: string[] \| null`; `exerciseTemplates` in the transaction. A row of a package or saved training: the given list, else the saved training's photo of this moment, else `[]`; saved training not on the device: `null`. A free row: `null`. Read each training once, all rows of one `group` get the same list               |
| `entries.ts` `saveExercise`                        | Editing keeps `existing.photoIds ?? null`; take `photoIds` out of the incoming data like `group` and `groupName`                                                                                                                                                                                                                                     |
| `entries.ts` `saveEntryAsTraining` (new)           | In one transaction: picture = `groupPicture(entry, its saved training).ids`; save the training with the first of them; patch the entry with `templateId` and `photoIds`                                                                                                                                                                              |
| `entries.ts` `firstTrainingPhoto`                  | First photo of any package in order (own list, else `groupPicture` with the saved training). Used by `saveTrainingFromEntries` and `trainingPaste`                                                                                                                                                                                                   |
| `clipboard.ts`                                     | `TrainingPart.photoIds?: string[] \| null` (missing in older copies). `trainingParts`: `ownPhotoIds(row.entries[0])` for a package, `null` for a single row. `copiesOf` passes it on. `copySavedTrainingToClipboard`: `[photoId]` or `null`, `photoId` in its `Pick`. `activityPart` and a single part of a package: `null`                          |
| `trainingGroupDraft.ts` `writeTrainingGroup`       | As `writeGroup`: without an own list, and with a known saved training or while saving as one, write the shown picture as the own list on every entry; added activities carry the list. A new saved training takes the package's first photo; an update keeps the training's, else takes the package's                                                |
| `pins.ts` `pinTraining`                            | A training created from a package takes its first photo; its entries get their picture as their own list; `before` and the undo carry `photoIds`. Restored and reused trainings: entries untouched                                                                                                                                                   |
| `pins.ts` `pinGroup`, `groupDraft.ts` `writeGroup` | Two gaps on the food side, same rule: `pinGroup` uses `groupPicture(first, old).ids` (a list-less group of a purged meal keeps its picture); `writeGroup` writes no list while the group's meal is not on this device (today it writes `[]` for good)                                                                                                |

Paths that need no code of their own, but a test: "Wie gestern" and paste (`logCopiesWithUndo`), "Zuletzt",
"Training eintragen", the assistant (`applyOps` already has `exerciseTemplates` in its transaction), undo, trash.

### UI

| File                                                     | Change                                                                                                                                                                                                                                                                         |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `features/diary/ExerciseCard.tsx`                        | Package row: `groupPicture(row.entries[0], template)` with the template also when deleted; `leading` while there is a photo or a live training; `count` as the meal row. The single row's `saved` branch is dead (an entry with a `templateId` is always a package): remove it |
| `features/diary/share/DayShareImage.tsx`, `shareDay.tsx` | Same expression as the meal row. `collectShareData` passes the saved trainings with `name`, `photoId`, `deleted` (one map, replaces `savedTrainings` and `trainingPictures`) and loads the photos the packages show                                                            |
| `features/exercise/SportPage.tsx`                        | `onSaveNew` with an entry calls `saveEntryAsTraining`; without one `saveTraining` as today                                                                                                                                                                                     |

`TrainingLogView`, search, `/trainings`, trash and the editor show the **saved** training's photo and stay as they are.
The package page `/diary-training` got its photo area afterwards ("Next step: photo area").

## Parallel work in the tree

`packages/shared/src/schemas.ts` holds an uncommitted change of the bolus work (`BOLUS_KINDS`), as do `bolus.ts`,
`BolusPanel.tsx`, the bolus docs and tests; three plans are untracked. Do not touch, revert, stash or commit any of it.
The new field stands in `exerciseEntrySchema`, far from that hunk. If the bolus work is still uncommitted when block 2
is committed, stage only the own hunk of `schemas.ts` and check with `git diff --cached`.

Commit only when the owner asks; push and deploy are separate decisions. Order: 1, 2, 3, 4. Block 1 can ship alone.

## Blocks (one commit each)

Each block ends with `pnpm lint && pnpm typecheck && pnpm test` green and its docs in the same commit.

**Block 1. "Group photos: pictures of deleted meals come back".** `groupPicture`, `backfillRecord`, the food takeover on
it with rule 1 (list of any entry), `restoreEmptiedGroupPhotos` with its constants, the engine call, the two food gaps
(`pinGroup`, `writeGroup`).

**Block 2. "Sync: photo list for logged trainings (exerciseEntries.photoIds)".** Schema, migration, both cleanups,
`photoIds: null` in every place that builds an entry (steps import, `saveExercise`, `logTrainings`,
`writeTrainingGroup`, test fixtures). Nothing visible changes. The cleanups must be in place before anything writes a
list, so this block never ships after block 3.

**Block 3. "Trainings: a logged training takes its photo along".** Every write path: `logTrainings`, clipboard,
`firstTrainingPhoto`, `writeTrainingGroup`, `saveEntryAsTraining` with `SportPage`, `pinTraining`.

**Block 4. "Trainings: a logged training owns its picture".** `adoptPhotos` core with the training side, the engine
call, `ExerciseCard`, the day image, twin tests, E2E.

Blocks 3 and 4 ship together: writing without reading is harmless but shows the old behaviour.

## Tests

### Unit (vitest)

| File                                                                        | Cases                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| --------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/shared/test/group-picture.test.ts`                                | Deleted saved thing stands in without a list (changes two existing cases); an own or empty list wins over it; an entry with only `photoIds`, and with `undefined`                                                                                                                                                                                                                                                                                                                                                                                  |
| `apps/web/test/write.test.ts`                                               | `backfillRecord`: version `+1`, outbox row, validation; loses against an edit made between the old version and now                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `apps/web/test/group-photos-own.test.tsx`                                   | Takeover from a deleted and a purged meal; entry without a list beside one with. Repair: each of the five conditions alone prevents it; the photo comes back; removed afterwards it stays gone; second run writes nothing; an open draft follows. `pinGroup` with a purged meal; `writeGroup` with a meal not on the device                                                                                                                                                                                                                        |
| `apps/web/test/training-photos-own.test.tsx` (new)                          | The training twin of that file: every path that logs (log page, "Zuletzt", paste of a row and of a day, "Wie gestern", assistant) writes the photo of that moment, `[]` without one; changing, removing and deleting the photo or training leaves the package alone; free sport and steps `null`; undo and restore keep it; pin and its undo; takeover (legacy, entry without `groupId`, added activity without a list, deleted training, missing training waits, tombstone untouched, draft follows, idempotent); old clipboard without the field |
| `apps/web/test/training-group-draft.test.ts`                                | New training takes the package's photo; update keeps the training's, else takes the package's; an added activity carries the list                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `apps/web/test/training-save-from-day.test.ts`, `clipboard-targets.test.ts` | First photo of any package, also of a deleted training (changes the existing "several trainings" and "deleted" expectations)                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `apps/web/test/pins-data.test.ts`                                           | `pruneLocalPhotos` keeps a photo only a training entry names, also a deleted entry                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `apps/web/test/group-rows-twin.test.tsx`                                    | The case "a package cannot yet" becomes: both keep their picture after the saved thing is deleted; both show the placeholder with an empty list and a live saved thing                                                                                                                                                                                                                                                                                                                                                                             |
| `apps/web/test/editor-photo-twin.test.tsx`                                  | Header: difference 2 is gone, difference 1 gives the new reason (open decision 1)                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |

### API

- `apps/api/test/sync.test.ts`: round trip of `photoIds` with an id and with `[]` (stays `[]`); a record of an older app
  without the field is stored as `null`; the steps record.
- `apps/api/test/device-sync.test.ts`: (1) the twin of "two devices adopt an old group once" for a package, then the
  training gets another photo and is deleted, `cleanupPhotos` runs past the grace period, a fresh device still loads the
  photo; (2) a phone edits an old package offline, the laptop adopts and uploads, the phone uploads later: the edit wins
  and the list is there after the next runs on both; (3) an emptied group with a deleted meal is repaired on two devices
  and converges, and a later removal on one sticks on both.
- `apps/api/test/maintenance.test.ts`: `cleanupPhotos` keeps a photo only an exercise entry names, live and deleted, and
  still removes an orphan.
- `apps/api/test/steps.test.ts`: only if it compares whole records.

### E2E (locally only these, project `chromium-iphone`; CI runs all)

- `diary-training.spec.ts`: extend "the photo of a saved training": after logging, remove the photo in the editor and
  delete the training; the diary row still shows its picture, also after a reload.
- `diary-card-menus.spec.ts`: "Als Training speichern" and "Wie gestern eintragen", no new case expected.
- `lists-paste.spec.ts`: the Trainings list paste.
- `share-day.spec.ts`: the day image with trainings.

## Docs to update

| Block | File                                                                                                                                                                                                               |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1     | `docs/sync.md` (German): the `photoIds` paragraph: deleted meals stand in, version `+1`, the stated limit goes, the repair in one sentence. `docs/data-layer.md`: `backfillRecord` under "Writing data in the app" |
| 1     | `docs/features/diary.md`: the rule paragraph ("a deleted one never" is no longer true). `docs/features/ai-analysis.md`: the half sentence on a photo standing in, if it still says otherwise                       |
| 2     | `docs/sync.md`: field `exerciseEntries.photoIds`, "Trainingseinträge nennen keine Fotos" goes. `docs/features/server.md`: the housekeeping line names training entries                                             |
| 3, 4  | `docs/features/trainings.md`: Data, "Als Training speichern" (page, card, sport page), paste, pin, and the paragraph "Logged trainings have no photo field" (replaced by the rule)                                 |
| 4     | `docs/features/diary.md`: package picture and day image. `docs/design-system/photos-and-pictures.md`: `SavedPicture` entry ("a meal group also with a photo of its own" now holds for both)                        |
| 4     | Status line of this plan. `2026-12-lebensmittel-entwurf-und-gruppenfoto.md`: one line that Q4 and Q5's reason are superseded                                                                                       |

## Risks

- **A deliberate empty list is overwritten.** Limited to the window described under "Repair"; the constants decide it.
- **A list written before the cleanups know it.** The photo could go after 30 days. Prevented by the block order.
- **First start after the update writes every old package once.** One upload per entry, no question to the person.
- **`backfillRecord` used for a real edit** would lose against older edits. Its comment and the docs say so.
- **A photo the server refused for good** lives only on the device that took it; other devices show a placeholder. As
  today.

After the deploy, check on the iPhone: an old group with a deleted meal shows its picture; a package keeps its picture
after its training was deleted.

## Next step: photo area

Approved by the owner on 2026-12-21 (open decision 1): the page of a logged package gets the photo area of the meal
group page. No new library component, no new UI string: the meal group page already assembles its photo area from the
library, and that assembly becomes one shared piece of the feature, so both pages cannot drift.

| Task                                          | Building block                                                                        | Why                                                                                        |
| --------------------------------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Show the package's pictures, X, "+"           | `PhotoStrip` (existing)                                                               | The component of the meal group page                                                       |
| No picture: the way to the first one          | `DashedAddButton` with `IconCamera`, "Foto aufnehmen oder wählen" (existing)          | As on the meal group page                                                                  |
| Take or pick photos                           | `PhotoCaptureSheet` (existing), preset `analysis`, at most `MAX_ANALYSIS_PHOTOS` (5)  | Same sheet, words, size and limit                                                          |
| These three put together                      | `features/diary/GroupPhotos.tsx` with `useGroupPhotos`, taken out of `DiaryGroupPage` | One assembly for both pages. It draws no control of its own, so it is no library component |
| Photos waiting in a draft                     | `db/draftPhotos.ts`, taken out of `groupDraft.ts`                                     | One store (bytes plus type in `kv`) and one rule for the list a save writes                |
| Unsaved changes, a change from another device | `DiscardDialog`, `ConflictBanner` (existing)                                          | A photo counts as a change, as on the meal group page                                      |

Data rules:

- New photos wait as bytes plus type under `kv` `trainingGroupDraftPhotos:<groupId>`, never in `photos` before
  "Änderungen übernehmen"; dropping the draft drops them. So a cancelled edit leaves nothing behind and
  `pruneLocalPhotos` never sees them. A removed photo waits as `TrainingGroupDraft.removedPhotoIds`; a draft of an
  older version lacks the field and reads as "none removed".
- The page shows what the save starts from (`packagePhotoIds`: the package's own list, else `groupPicture`), without
  the removed ones, plus the new ones. The save writes that list to **every** entry; with none left it is `[]` and
  stays. The saved training and other packages are never touched.
- "Als Training speichern" and the update take the first photo of that list (an update only without a photo of its own).
- A takeover (`adoptTrainingPhotos`) moves the draft's base along; removed and added photos stay in the draft.
- "Gerätedaten löschen" counts package drafts, and drafts that hold only photos, of both kinds.

Files: `db/draftPhotos.ts` (new), `db/groupDraft.ts`, `db/trainingGroupDraft.ts`, `db/localOnly.ts`,
`features/diary/useGroupPhotos.ts` and `GroupPhotos.tsx` (new), `DiaryGroupPage.tsx`, `DiaryTrainingPage.tsx`.

Tests: `training-group-draft.test.ts` (list on every entry, `[]`, old draft, takeover, cancel, save as training),
`group-page-photos-twin.test.tsx` (new: both pages step by step), `editor-photo-twin.test.tsx` (difference 1),
`write.test.ts` (device data), E2E `diary-training.spec.ts` (add, save, reload, remove).

What stays out, because it only makes sense for food: "Analysieren" / "Neu analysieren" with its hint and the overlay
over the photo.

## Open decisions for the owner

1. **Photos on the page of a logged training.** Decided 2026-12-21: yes, see "Next step: photo area". The meal group page shows its photos and can add and remove them; the
   package page has no photo area. Its old reason (no field) is gone, and without it the picture of one logged training
   cannot be removed or changed. Recommendation: yes, as its own next step with the same `PhotoStrip` and rules as the
   meal group, not in these blocks. It needs the draft to hold photos.
2. **Meals removed for good from the trash ("Endgültig löschen").** Their old groups can get the picture back too.
   Recommendation: yes, the logged day is not in the trash. A no is one more condition (`!meal.purgedAt`) in the repair
   and in `groupPicture`.
