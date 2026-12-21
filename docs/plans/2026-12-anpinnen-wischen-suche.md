# Pin and copy by swiping on every list, photos for saved trainings

Status 2026-12-20: mockup v3 accepted by the owner; block 1 (building blocks and data), block 2 (diary), block 3
(food), block 4 (training), block 5 (training photos) and block 6 (docs) done; the review on a phone with real touch is
the owner's.

Mockup: `docs/plans/2026-12-anpinnen-wischen-suche-mockup.html` (v3; one file, light and dark, iPhone width; every
row in it really swipes with a finger or the mouse, and a panel above the phones changes the four tunable numbers
live (hold, copy zone, pin arm, direction bias), so the owner can find the feel on the phone). Written for implementation by fresh Opus 5.5 sessions, one
block each (see "Blocks").

## What the owner asked for

First round (2026-12-19, spoken):

1. Pinning as trainings have it, for foods in the search too: any food, any training, own or not.
2. Pinning happens by swiping a row to the side as one copies in the diary. Rows can also be copied by swiping.
3. (Not part of this plan, done separately and assumed in the mockup:) the badge "Meal" in the food search goes;
   the meal photo or its placeholder says that a row is a saved meal.
4. Saved trainings can get a picture.
5. The gesture works the same on the diary rows, and pinning there always pins for the search. The left swipe
   (delete with undo) stays.
6. (Binding for the cut:) the first implementation step builds the building blocks once in the component library;
   every later step only uses them.

Feedback on mockup v1 (2026-12-19, tried on the iPhone):

7. **The gesture.** A plain swipe to copy feels exactly as today and shows only the copy button. Only a swipe that
   then rests (finger still down) makes the pin available; the finger's further movement reveals it. Nothing
   stays open to be tapped: where the finger is when it lifts decides (table "Release outcomes"). Buttons never
   grow or pop in by themselves; the row follows the finger 1:1 and must be really smooth on the iPhone. No faked
   vibration.
8. **Consistency above all**: "There is nothing worse than wanting to copy something the way one always does and
   it simply does not work." The gesture exists on every list row of the app that stands for something copyable
   or pinnable (table "Every list of the app").
9. **Everything copyable is pinnable**: a quick entry, an AI estimate, a photo analysis group not saved as a meal
   and a training package whose saved training was deleted are pinned too. Pinning saves what is missing silently
   (no dialog); unpinning never deletes it again. Only the steps row, a pending analysis and the bolus row neither
   copy nor pin.
10. The pin mark behind the name stays (searches, /trainings), and diary rows show it too.
11. The training editor loses its switch "Anpinnen"; its activity rows get the gesture like every list.
12. The header pin is the second way, on the page of every kind that can be pinned.
13. A saved training's photo shows in its diary rows, as a saved meal's photo does on a group row.
14. Food search: "Häufig" shows all pinned foods and meals first; "Eigene" only the person's own pinned things
    first; "Kürzlich" stays purely by recency (a pinned item keeps its place there). Same for the training search.
15. The pin mark appears at once; the row moves to the top only the next time the list is opened.

Feedback on mockup v2 (2026-12-19, tried on the iPhone):

16. The numbers that feel best: hold 200 ms, copy up to 80 px after a hold, pin armed 40 px further (D14).
17. "The page obviously has trouble telling whether one wants to swipe or to scroll. Too often it does not
    recognise that one wants to swipe, aborts the swipe and scrolls instead." (Cause and rule: "Swipe or scroll".)
18. Every open question answered as this plan recommended (D15 to D22); a loading or busy sign is the library's
    `Spinner` (D23).

## Read before starting

- `CLAUDE.md` (food search, trainings, lists/swipe/clipboard, meal photos, diary drag and drop), the skills
  `design-system` and `offline-sync`, `docs/sync.md`.
- The mockup's script (section `swipe.ts (pure)` and `makeSwipe`: the reference for `swipe.ts` and `SwipeRow`).
- `components/SwipeToDelete.tsx`, `components/Spinner.tsx`, `components/ItemRow.tsx`, `components/IngredientCard.tsx`,
  `components/MealPhoto.tsx`, `components/icons.ts`, `features/design/DesignPage.tsx` (its swipe section).
- `features/diary/MealCard.tsx` (`EntryRow`, `GroupRow`, `copyWithToast`, `copiedToast`), `features/diary/ExerciseCard.tsx`
  (rows, packages, parts, steps row, `onCopy`), `features/diary/DiaryDnd.tsx`, `TrainingSortable.tsx`,
  `PendingAnalysisRow.tsx`, `bolus/BolusRow.tsx`, `features/diary/DiaryGroupPage.tsx`, `features/diary/share`.
- `features/foods/AddFoodPage.tsx`, `CustomFoodsPage.tsx`, `QuickAddPage` (`/quick-add`), `foods/foodService.ts`
  (`searchLocal`, `mergeOnline`, `recentAndFrequent`, `rowAmount`), `features/foods/FoodLogPage.tsx`,
  `features/meals/MealsPage.tsx`, `MealLogView.tsx`, `MealEditor.tsx` (`PhotoSection`), `meals/IngredientCard.tsx`,
  `features/ai/ReviewStep.tsx` (`ReviewRow`), `db/mealDraft.ts`, `db/groupDraft.ts` (`saveGroupAsMeal`),
  `db/entries.ts` (`saveMealFromItems`, `saveTraining`, `updateTraining`), `db/write.ts` (`restoreRecord`).
- `features/exercise/TrainingSearchPage.tsx`, `TrainingEditorPage.tsx`, `TrainingsPage.tsx`, `TrainingLogView.tsx`,
  `SportPage.tsx`, `TrainingRow.tsx`, `training.ts` (`sortTrainings`), `db/trainingDraft.ts`, `db/trainingSuggestions.ts`.
- `db/clipboard.ts`, `db/photos.ts` (`pruneLocalPhotos`), `db/trash.ts`, `features/more/TrashPage.tsx`.
- `packages/shared/src/schemas.ts` (`loggedItemShape`, `exerciseTemplateSchema`, `requiredId`, `SYNC_SCHEMAS`),
  `packages/shared/src/diary.ts` (`quickEntryTitle`), `apps/api/src/db/schema.ts`, `apps/api/src/maintenance.ts`.

## Checked in the code (2026-12-19)

- `SwipeToDelete` requires `onDelete`; `onCopy` adds the right swipe: a grey layer (`bg-muted-foreground`,
  `text-background`) of width `max(88, offset)` at the left with the copy icon centred in it, armed at
  `ACTION_WIDTH / 2` = 44 px (icon `scale-125`), released there it copies and springs back (`transition-transform
duration-200 ease-out`), no open state, one `navigator.vibrate(10)`. Beyond 88 px a rubber band (factor 0.3).
  The row moves by `translateX` set from React state on every pointer move (one render per move: one cause of the
  jerkiness the owner felt in v1, whose mockup also changed `width`/`left` of the buttons, which costs a layout per
  frame). The delete button is `aria-hidden` and out of the tab order while closed.
- **Every swipe in the app today** (all through `SwipeToDelete`, no second gesture implementation exists):
  `ItemRow` (`onDelete`: /meals, /trainings, trash, weights, creatine phases, progress photos, poses and meal names,
  pending analyses of the food page, "Meal eintragen" ingredients as "leave out"), `MealCard.tsx` (`EntryRow`,
  `GroupRow`, ingredients of an open group: delete, copy), `ExerciseCard.tsx` (steps row: delete; single training
  and package: delete, copy; parts of an open package: delete), `PendingAnalysisRow.tsx`, `BolusRow.tsx` (delete),
  `TrainingRow.tsx` (delete in the editor, leave out in the log view), the gallery.
- Ingredient cards (`components/IngredientCard.tsx` via `meals/IngredientCard.tsx`: meal editor, diary group
  editor, AI review) have no swipe; they remove with a visible red trash. `/custom-foods` rows have no swipe.
- **Copy today**: `MealCard.tsx` (`copyWithToast` → `copyToClipboard`, `copiedToast`), `ExerciseCard.tsx`
  (`copyTrainingToClipboard(...).then(notify)`), `TrainingCardMenu.tsx`, `DiaryMealMenu` (`copyMealWithToast`),
  the gallery (`notify.success`). Three ways to say "kopiert".
- **Pictures of saved things today**: `MealPhoto` as `leading` in `AddFoodPage` (`MealRow`), `MealsPage`,
  `TrashPage`, the diary group row (`MealPhoto ... placeholder`); 4:3 on top in `MealLogView`; `PhotoSection` (local
  to `MealEditor.tsx`). Saved trainings show `IconPinned`/`IconSavedItem` as `leading` in `TrainingSearchPage` and
  `TrainingsPage` (each its own copy).
- `pinned` exists only on `exerciseTemplates` (`boolean | null`); it orders `trainingHistory` and `sortTrainings`.
  The editor writes it through `SwitchRow "Anpinnen"` (`TrainingEditorPage.tsx`, `trainingDraft.pinned`,
  `saveTrainingDraft` passes it to `saveTraining`/`updateTraining`).
- Quick entries: `source: 'quick'`, `foodId`, `grams`, `per100` null, absolute `nutrients`, the text in `note`.
  AI estimates: `foodId` null, `grams` and `per100` set (from `estimate`), brand "KI-Schätzung".
  `saveGroupAsMeal` (`db/groupDraft.ts`) and `saveMealFromItems` (`db/entries.ts`) save a group as a meal;
  `restoreRecord` (`db/write.ts`) brings a tombstone back.
- Name clash: `AddFoodPage` and `mergeOnline` call the rows that keep their place while online products arrive
  `pinned` (`rowsOnScreen`).
- Diary drag and drop starts after a 300 ms long press without movement; dnd-kit cancels once the finger moves
  more than 8 px. The hold of the new gesture only counts after the row has moved 44 px, so it never meets the drag.
- **How `SwipeToDelete` tells a swipe from a scroll today**: React pointer events only (`onPointerDown/Move/Up/
Cancel`), for mouse and touch alike; `touch-pan-y` on the sliding layer; nothing calls `preventDefault` on a
  move. The axis is decided once, when either axis has moved `SLOP` 8 px (`|dx| < 8 && |dy| < 8` waits), by
  `|dx| > |dy|` (horizontal below 45°, a tie is vertical); vertical leaves the gesture to the browser; horizontal
  takes pointer capture. A right swipe on a row without `onCopy` still locks horizontal (the row stays put).
  `pointercancel` drops the gesture without copying and springs back; the left side ends open when it was beyond
  44 px, else closed. The page around it has no zoom (`user-scalable=no`, `touch-action: pan-x pan-y` on `html`,
  `gesturestart` cancelled in `main.tsx`).
- `components/Spinner.tsx` exists (`size` 4/5/6, `label`), `Button busy` shows it before the word (owner decision of
  today, D23).

## Decisions

Taken by the owner (2026-12-19, two rounds) or by this plan; each line says which. No open question remains.

| Nr. | Topic                                         | Decision                                                                                                                                                                                                                                          |
| --- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1  | Where pins live (plan)                        | A new synced table `pins`, one record per pinned thing with a fixed id. Saved trainings keep their field `pinned` (older app versions read and write it).                                                                                         |
| D2  | One gesture component (plan)                  | `SwipeToDelete` becomes `SwipeRow` (all users moved): delete or leave out (left, as today), copy (right), pin (right, after a hold). Every row uses it with the same constants.                                                                   |
| D3  | The gesture (owner)                           | Copy exactly as today; pin only after a hold, revealed by the finger; the release position decides; nothing on the right stays open. Table "Release outcomes".                                                                                    |
| D4  | Left swipe (owner)                            | Unchanged wherever it exists (delete, leave out; the delete side still opens and waits for a tap, as today). Rows without it today do not get it (searches, `/custom-foods`, ingredient cards keep their visible trash; D16).                     |
| D5  | Order while the list shows (owner, confirmed) | The pin mark appears at once; the row does not jump away under the finger; it stands at the top the next time the list is opened.                                                                                                                 |
| D6  | Pin mark (owner)                              | `PinMark` right after the title in both searches, /trainings, /meals, `/custom-foods`, the diary rows and every other row with the gesture. Not in the day image.                                                                                 |
| D7  | Training photos (owner)                       | `exerciseTemplates.photoId`, like `meals.photoId`; shown in the searches, /trainings, the log page, the editor, the trash and the diary rows (package, single entry from a saved training).                                                       |
| D8  | Everything copyable is pinnable (owner)       | Pinning a row whose thing does not exist yet saves it silently in the same transaction and attaches the row to it ("Pinning what does not exist yet"); unpinning never deletes it.                                                                |
| D9  | No pin, no copy (owner)                       | Only the steps row, a pending analysis (diary and food page) and the bolus row.                                                                                                                                                                   |
| D10 | Training editor (owner)                       | No switch "Anpinnen"; its activity rows get the gesture.                                                                                                                                                                                          |
| D11 | Header pin (owner)                            | On the page of every kind that can be pinned, logging and editing alike (table "Header pin").                                                                                                                                                     |
| D12 | Tabs (owner, confirmed)                       | "Häufig": all pinned first. "Eigene": only own pinned first. "Kürzlich": purely by recency, no pinned block, the mark still shows. Same in the training search.                                                                                   |
| D13 | Diary chips "Zuletzt" (owner)                 | A pinned food or meal moves forward only among what that meal suggests anyway; nothing joins that the meal never had.                                                                                                                             |
| D14 | The three numbers (owner)                     | `HOLD_MS` 200 ms, `COPY_ZONE_END` 80 px, `PIN_ARM_AT` 40 px (found in the mockup's panel on the iPhone).                                                                                                                                          |
| D15 | Keyboard and VoiceOver (owner)                | Visually hidden buttons per row („„…“ kopieren“, „„…“ anpinnen“ / „„…“ nicht mehr anpinnen“) that show the action's pose on focus, plus the header pin (D11).                                                                                     |
| D16 | No new left swipe (owner)                     | Rows without a left swipe today (searches, `/custom-foods`, ingredient cards) do not get one; ingredient cards keep their red trash.                                                                                                              |
| D17 | Quick entry without text (owner)              | The own food made from it is named "Schnelleingabe 450 kcal" (the entry's kcal, `formatNumber`), renameable in the custom food editor.                                                                                                            |
| D18 | Duplicates (owner)                            | A quick entry or AI estimate reuses a live own food with the same folded name (`searchKey`) and equal values per 100 g instead of creating a second; other values create a new one. Two unsaved groups of the same name always become two meals.  |
| D19 | Quick entry as an own food (owner)            | Values on an assumed 100 g with the own portion "Portion (100 g)", so "1 Portion" logs the same values; no schema change.                                                                                                                         |
| D20 | Brand of an estimate's food (owner)           | "KI-Schätzung" (editable).                                                                                                                                                                                                                        |
| D21 | Vibration (owner)                             | Only as today: one `navigator.vibrate(10)` at `COPY_AT` (Android); none for the hold or the pin.                                                                                                                                                  |
| D22 | Toast texts (owner)                           | As in "Toasts and words".                                                                                                                                                                                                                         |
| D23 | Busy sign (owner)                             | The library's `Spinner` (`components/Spinner.tsx`, `Button busy`) wherever block 1 shows that something runs; never an own spinner.                                                                                                               |
| D24 | Swipe or scroll (plan, owner can tune)        | Direction decided once after `SLOP_PX` 8 px by `Math.abs(dx) > Math.abs(dy) * AXIS_BIAS` (0.8, up to 51° from horizontal); a horizontal swipe is then claimed for good (touch events, `preventDefault` on every move). Section "Swipe or scroll". |

## Data

### D1: why a table, and why not settings or fields on the records

- **Settings array**: one record for the whole list, LWW over the whole settings record; pinning on the phone and
  changing any setting on the laptop before the sync loses one. Rejected.
- **A field on each record**: BLS foods, catalog products and built-in sports have no record of the person; for own
  foods and saved meals an edit on another device before the sync would drop the pin. Rejected for those.
- **`pins` table**: each pin converges on its own (fixed id, LWW per pin). Cost: older app versions skip the table
  and show "App-Update nötig" until updated (`sync.needsUpdate`). Accepted.
- **Saved trainings stay on `exerciseTemplates.pinned`**: older versions order their chips and /trainings by it.
  Every pin of a saved training (swipe, header) patches that field; nothing goes into `pins` for it.

### shared (`packages/shared/src/schemas.ts`, new `packages/shared/src/pins.ts`)

```ts
export const PIN_KINDS = ['food', 'meal', 'sport'] as const;
export const pinSchema = z.object({
  ...base,
  /** food: a food id (`bls:…`, `off:…`, own food uuid); meal: a saved meal id; sport: a sport's `typeKey`. */
  kind: z.enum(PIN_KINDS),
  ref: idSchema,
  /** What the row is called, shown while the thing is not on this device yet (a catalog product). */
  name: z.string().trim().min(1).max(200),
});
export type Pin = z.infer<typeof pinSchema>;
```

- `SYNC_SCHEMAS.pins = pinSchema`. Fixed id `pinId(kind, ref)` = `p:<kind>:<ref>`; `requiredId('pins', r)` returns
  it; `pinId` throws for a ref that would exceed `idSchema` (none exist).
- Unpin = `deleteRecord`; pin again = `saveRecord` with the same id. Never in `PURGEABLE_TABLES` or the trash.
- `exerciseTemplateSchema.photoId: idSchema.nullable().default(null)`.
- Pure helpers in `pins.ts`: `pinId`, `PinTarget` (`{ kind: 'food' | 'meal' | 'sport' | 'training'; ref; name }`),
  `comparePinned(a, b)` (see "Order").

### API (`apps/api`)

- `src/db/schema.ts`: table `pins` (`syncColumns()` plus `kind`, `ref`, `name`), entry in `syncTables`; column
  `photo_id` on `exercise_templates`. `pnpm --filter @ft/api db:generate --name pins_template_photo`.
- `maintenance.ts`: `cleanupPhotos` keeps photos a saved training names (tombstones included); `cleanupOffFoods`
  keeps products a live pin names (`not exists (select 1 from pins n where n.kind = 'food' and n.ref = f.id and not n.deleted)`).
- No new route. The assistant does not look at pins in this plan.

### Device (`apps/web/src/db`, `apps/web/src/hooks`)

- `dexie.ts`: `this.version(9).stores({ pins: 'id, kind' })` (never edit v8).
- New `db/pins.ts` (no `@/` imports), **the one place that writes pins**:
  - `setPinned(db, target: PinTarget, on)`: food, meal, sport write or delete the pin; `training` patches
    `exerciseTemplates.pinned` (`true` / `null`). A catalog product (`off:`) also goes into `foodCache`.
  - `pinCreating(db, source: PinSource)`: "Pinning what does not exist yet"; one transaction; returns the target it
    pinned and an `undo` that removes pin and creation together.
  - `readPinIndex(db)`: live pins plus pinned saved trainings, as `PinIndex` with `isPinned(target)`.
  - Resolvers, pure, one per row kind (table "Every list of the app"): each returns a `PinTarget`, a `PinSource`
    (nothing pinnable exists yet) or null (D9).
  - `ensurePinnedFoods(db)`: after a pull, fetch once each pinned `off:` food missing from `foodCache` while online;
    until then the row shows the pin's `name` and, while its fetch runs, `Spinner size={5}` in the value place
    (D23), otherwise (offline, failed) `NO_VALUE`.
- New `hooks/usePins.ts`: `usePinIndex()` (one `useLiveQuery` per page or card, never one per row) and
  `usePinAction(index)` → `(target | source | null) => SwipePin | undefined` (the `pin` prop: `pinned`, `label`,
  `onToggle` with the toast). Every row and every header pin goes through it.
- `db/photos.ts` `pruneLocalPhotos`: also keep photos of `exerciseTemplates`.
- `db/trainingDraft.ts`: photo as `mealDraft` does (`photo: 'keep' | 'remove' | 'pending'`, bytes under
  `trainingDraftPhoto:<id>`); **`pinned` leaves the draft** (D10).
- `db/entries.ts` `saveTraining`/`updateTraining` keep `photoId`; `updateTraining` no longer takes `pinned` and
  never touches the stored value; a new saved training starts with `pinned: null`.

### The editor switch goes (D10), and older app versions

- `TrainingEditorPage.tsx` loses `SwitchRow "Anpinnen"`; `isDirty` and the "left empty" check no longer look at it.
- A draft stored in `kv` by an older version still carries `pinned`: `readTrainingDraft` ignores the field (the Zod
  parse of the draft drops it); nothing is written from it.
- `exerciseTemplates.pinned` stays the one truth for a saved training. Older app versions keep their switch and
  write that field: it is the same pin, so a pin set there shows here and the other way round.
- Known edge (accepted): an older version that saves its editor writes back the `pinned` it loaded when the editor
  opened; a pin changed on another device meanwhile is lost by that save (LWW per record, as for every other field).

## Pinning what does not exist yet (D8)

A row whose thing is not a record the app can pin gets a `PinSource`. Pinning it runs `pinCreating`: in one
Dexie transaction it creates (or restores) the record, attaches the row's entries to it and pins it. Unpinning
later only removes the pin. The toast names what happened; "Rückgängig" removes pin and creation together (the new
record becomes a tombstone with `purgedAt` set, so it does not show in the trash; a restored record goes back to the
trash; the entries get their old fields back from the snapshot).

| Row                                                                | What pinning creates                                                                                                                                                                                                                             | Attaches                                                                                                                                                                                       | Toast                                                                                         |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Photo analysis group without saved meal (`groupName`, no `mealId`) | A saved meal, as "Als Meal speichern" does (`saveGroupAsMeal` with `new`, no dialog): name = the group's name, ingredients = its live entries, photo = the group's first photo                                                                   | every entry of the group gets `mealId` (`groupName` null when equal)                                                                                                                           | „„Rührei mit Speck“ als Meal gespeichert und angepinnt“                                       |
| Group whose saved meal was deleted                                 | The meal restored (`restoreRecord`) while its tombstone exists and is not purged; else a new meal as in the row above                                                                                                                            | entries keep or get the `mealId`                                                                                                                                                               | „„…“ wiederhergestellt und angepinnt“, or as above                                            |
| Quick entry (`source: 'quick'`)                                    | An own food: name = the diary title (`quickEntryTitle(note)`), without text "Schnelleingabe 450 kcal" (D17); unit g; `per100` = the entry's values (an assumed 100 g, D19); one own portion "Portion (100 g)"; an equal own food is reused (D18) | the entry becomes a food entry: `foodId` = new food, `source: 'custom'`, `grams` 100, `portionLabel` "Portion", `portionGrams` 100, `quantity` 1, `per100` set, nutrients and `note` unchanged | „„Kaffee to go“ als eigenes Lebensmittel gespeichert und angepinnt“                           |
| AI estimate entry (`foodId` null, `per100` set)                    | An own food: name = the entry's name, brand "KI-Schätzung" (D20), unit g, `per100` = the entry's `per100`; an equal own food is reused (D18)                                                                                                     | the entry gets `foodId` and `source: 'custom'`; grams unchanged                                                                                                                                | as for a quick entry                                                                          |
| AI review row of an estimate (`est:…`)                             | The same own food                                                                                                                                                                                                                                | the row's candidate becomes that food (the review logs it with `foodId`); a review discarded later keeps the food                                                                              | as above                                                                                      |
| Package or single training whose saved training was deleted        | The saved training restored while its tombstone exists and is not purged; else a new saved training from the rows (name = the row's title, activities = the parts' sport, minutes, intensity; kcal compute)                                      | entries keep or get `templateId` (a package also keeps its `groupId`)                                                                                                                          | „„Push Day“ wiederhergestellt und angepinnt“, or „„…“ als Training gespeichert und angepinnt“ |

- **Restore rather than recreate** (deleted saved meal or training): the entries already name that id, so history
  ("N× eingetragen", "Kürzlich"), suggestions, the diary photo and the trainings' "Wie gestern" reconnect without
  touching a single entry; restoring is what the trash does anyway and brings back exactly what the person had
  saved. A new record only when the tombstone was purged ("Endgültig löschen") or never reached this device.
- **Why a quick entry is attached** (not only a food made from it): left as a quick entry, the row would offer
  "create" again on the next pin and make a second food. Attached, it pins the food like every food row. Its edit
  page becomes the food page (it is a food entry now), the text stays in `note`.
- **Reuse instead of a twin** (D18): before creating an own food from a quick entry or an estimate, `pinCreating`
  looks for a live own food with the same `searchKey` of the name and equal `per100` (each value to 0.01); found,
  it pins and attaches that one (the toast then says only „„…“ angepinnt“, and undo removes only the pin and the
  attachment). Groups are never merged: two unsaved groups of the same name become two meals.

## Every list of the app (D2, D8, D9)

"Copy" names what goes into the clipboard (`db/clipboard.ts`, kinds as today), "Pin" what gets pinned (S = a
`PinSource`, created on pinning). "Left" is today's left swipe, which stays as it is.

| List                                                                | A row stands for                                  | Copy                                                                                                   | Pin                                                                                                                                                                    | Left (unchanged)         |
| ------------------------------------------------------------------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| Food search `/add`, every tab and typed results, online products    | food, saved meal                                  | food: `entry` at the row's amount (`rowAmount`, from history `entryToItem(last)`); meal: `group` at 1× | the food / the meal                                                                                                                                                    | none                     |
| Training search `/exercise` (suggestions, "Alle Sportarten", typed) | sport, saved training                             | `TrainingClipboard`: a sport with the row's values, a saved training with all activities               | the sport / the training (field)                                                                                                                                       | none                     |
| Diary food rows (and `/diary-meal`)                                 | entry, group, ingredient of an open group         | as today (`copyToClipboard`)                                                                           | entry: its food; quick entry, AI estimate: S own food; group from a meal: the meal; group without (or with a deleted) meal: S meal; ingredient: its food (estimate: S) | delete                   |
| Diary training rows                                                 | single training, package, part of an open package | as today; parts copy as a single training (new)                                                        | single: its saved training, else its sport; package: its saved training; deleted saved training: S restore; part: its sport                                            | delete                   |
| Mehr → Meals `/meals`                                               | saved meal                                        | `group` at 1× (`copySavedMealToClipboard`)                                                             | the meal                                                                                                                                                               | delete                   |
| Mehr → Trainings `/trainings`                                       | saved training                                    | its activities                                                                                         | the training                                                                                                                                                           | delete                   |
| Mehr → Eigene Lebensmittel `/custom-foods`                          | own food                                          | `entry` at its default portion                                                                         | the food                                                                                                                                                               | none                     |
| Meal editor `/meals/$id`, ingredients (`IngredientCard`)            | an ingredient                                     | `entry`, the row's food and amount                                                                     | its food                                                                                                                                                               | none (red trash stays)   |
| "Meal eintragen" (`MealLogView`), ingredients                       | an ingredient                                     | `entry` at the scaled amount                                                                           | its food                                                                                                                                                               | leave out (X stays)      |
| Diary group editor `/diary-group`, ingredients                      | an ingredient                                     | `entry`                                                                                                | its food; an estimate: S own food                                                                                                                                      | none (red trash stays)   |
| AI review, ingredient rows (`ReviewRow`)                            | the chosen candidate                              | `entry` at the row's grams (an estimate with its values)                                               | its food; estimate: S own food                                                                                                                                         | none (red trash stays)   |
| Training editor `/trainings/$id`, activities (`TrainingRow`)        | an activity                                       | `TrainingClipboard`, one part with the row's values                                                    | its sport                                                                                                                                                              | delete (red trash stays) |
| "Training eintragen" (`TrainingLogView`), activities                | an activity                                       | one part with today's values                                                                           | its sport                                                                                                                                                              | leave out (X stays)      |

The gesture lives on the row's head line only: in an ingredient card that is the collapsed part; the open amount
editor below (wheels, field) does not swipe.

**Deliberately without the gesture**, with the reason:

| List or row                                                                                                                   | Why                                                                                                       |
| ----------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Steps row (diary), pending analysis (diary and "Offene Analysen" of the food page), bolus row                                 | Owner (D9): nothing a clipboard or a pin could hold; they keep their left swipe.                          |
| Trash `/settings/trash`                                                                                                       | Its rows are deleted things; copying or pinning would revive them silently. Restoring is the trash's job. |
| Weights, creatine phases, progress photos (`/progress`, `/progress/photos`), poses, meal names                                | Not food or training: the clipboard holds only those, and nothing of them is pinnable.                    |
| Portions in the custom food editor, devices on the account page, assistant history, steps fetches, refused records, Mehr menu | Not food or training records.                                                                             |
| Diary chips "Zuletzt" (food and training)                                                                                     | Chips, not rows: a tap logs; a swipe on a chip row scrolls it sideways.                                   |
| The meal picker in the header, "Meintest du", the day image                                                                   | Not lists of things (or not interactive).                                                                 |

## What "pinned" means in each list (D12)

| List                                                      | Food search (`/add`)                                                                                                                                                                                                         | Training search (`/exercise`)                                                                           |
| --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| "Häufig" (the tab the search opens on)                    | All pinned foods and saved meals first (also never logged ones), then the list as today without them. Pinned food rows keep the tab's "+" (last amount, or `rowAmount`); a pinned meal shows its picture, "+" logs it at 1×. | Pinned saved trainings and pinned sports first, then the suggestions, then "Alle Sportarten".           |
| "Kürzlich"                                                | Purely by last logging, no pinned block; a pinned item keeps its place and shows the mark.                                                                                                                                   | Same.                                                                                                   |
| "Eigene"                                                  | Pinned own foods and pinned saved meals first, then the rest by name. Nothing else pinned (BLS, catalog) is added.                                                                                                           | Pinned saved trainings and pinned own sports first, then by name; pinned built-in sports are not added. |
| Typed text (and typed text filtered to a tab: as the tab) | `PIN_BOOST` 45 points for a pinned match in `searchLocal` and `mergeOnline` (only matches get it, like `usageBoost`).                                                                                                        | Pinned first, then `byUse`.                                                                             |
| Diary chips "Zuletzt"                                     | D13: a pinned food or meal ranks first among that meal's candidates; nothing joins that the meal never had.                                                                                                                  | Pinned sports join pinned saved trainings at the front.                                                 |
| `/trainings`, `/meals`, `/custom-foods`                   | `/meals` and `/custom-foods`: pinned first, then by name.                                                                                                                                                                    | `/trainings`: pinned first, then by name (`sortTrainings`).                                             |

### Order among pinned things

`comparePinned`: used more often in the last 90 days (food) or `SUGGESTION_DAYS` (trainings) first, then logged
more recently, then never logged ones by name. No manual order.

### D5: the order settles when the list is opened anew

The live `PinIndex` gives the marks and the gesture's state. The order of a list uses the pins as they were when the
list was shown: a snapshot taken when the tab, the scope or the debounced text changes or the page mounts
(`pinsAtShow` in the page, set from those events, never from an effect on the pins). The online merge keeps its own
rule (rows on the screen keep their place).

### The rename

`mergeOnline(…, pinned)` becomes `mergeOnline(…, keptRows)`; `AddFoodPage`'s `result.pinned` becomes `result.kept`.
Done in the food search block, before any pin code touches that file.

## The gesture (D3)

### Release outcomes (right swipe on a row that can copy and pin)

"Held" means the row rested: the finger moved less than `HOLD_TOLERANCE` sideways for `HOLD_MS` while the row stood
at `COPY_AT` or further (vertical wobble does not count, the row only moves sideways). From then on the pin is
available for the rest of this gesture.

| Nr. | Finger when it lifts                                                                                                 | Outcome                                                           |
| --- | -------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| 0   | Below `COPY_AT` (44 px)                                                                                              | nothing, the row springs back                                     |
| 1   | From `COPY_AT` on, not held (any distance, rubber band beyond 88 px)                                                 | **copies**, as today                                              |
| 2   | Held, only copy visible (offset up to `pinStart`; the 16 px pin edge has no icon)                                    | **copies**                                                        |
| 3   | Held, pin pulled to the end (`pinTravel` ≥ `PIN_ARM_AT`): the pin fills the revealed width                           | **pins**, or unpins when pinned; a `PinSource` creates first (D8) |
| 4   | Held, pin visible but not armed (0 < `pinTravel` < `PIN_ARM_AT`, or fallen back below `PIN_ARM_AT − ARM_HYSTERESIS`) | nothing                                                           |
| 5   | Held, pin was visible, the finger came back until only copy is left (offset ≤ `pinStart`)                            | **copies**                                                        |

`pinStart = max(COPY_ZONE_END, offset at the hold + HOLD_SLACK)`; `pinTravel = max(0, offset − pinStart)`. With the
owner's numbers (D14): a rest at 60 px gives `pinStart` 80; released at 44 to 80 px it copies, at 81 to 119 px
nothing, from 120 px it pins; once armed it still pins back down to 112 px (`ARM_HYSTERESIS`), at 81 to 111 px
nothing, at 80 px or less it copies again. A rest further out moves the pin along: at 100 px (reachable only by a
slow pull into the band) `pinStart` is 108 and the pin arms at 148 px. After a release the row springs back in one
transition; nothing on the right stays open. A cancel (`touchcancel`, or a mouse `pointercancel`) after the lock
never copies or pins and springs back; the left side then ends open when it was beyond 44 px, else closed, exactly
what `SwipeToDelete` does on `pointercancel` today. A row without pin (D9 rows have no copy either) never gets a
hold: only 0 and 1 exist. The left side (delete, leave out) is as today: released beyond 44 px it opens at 88 px
and waits for a tap.

### Swipe or scroll (D24)

**Cause of "it aborts the swipe and scrolls" (owner, mockup v2).** Mockup v2 decided the direction exactly as
`SwipeToDelete` does today: pointer events only, `touch-action: pan-y`, axis after 8 px on either axis by
`|dx| > |dy|` (45°), no `preventDefault`, and a `pointercancel` springs back without an outcome. Two weaknesses
follow, and the new gesture exposes both far more than today's copy flick:

1. **The browser can take a swipe back.** `touch-action: pan-y` only forbids the browser to pan sideways; on iOS
   Safari its own pan recognizer keeps running beside the pointer events. Once the finger shows enough vertical
   movement it starts scrolling and sends `pointercancel`, and the swipe is gone (v2: springs back, nothing
   happens). Pointer events cannot prevent that; only a non-passive `touchmove` that calls `preventDefault()` can.
   Today's copy is a short flick (44 to 88 px, about 150 ms), so there is little time for a vertical wobble; the
   pin gesture is long, slow and has a rest (v2: 400 ms, then a pull to about 190 px), during which a thumb on its
   arc always drifts vertically.
2. **A diagonal start counts as a scroll.** A thumb starts a sideways swipe on an arc, often 30° to 50° from the
   horizontal. With `|dx| > |dy|` everything from 45° on is a scroll (a tie too), and measured per axis (8 px on
   either) a 40° start is decided only after about 10 px of finger travel, where iOS may already have begun.
3. Environment, mockup only: the mockup page was zoomable (no `user-scalable=no`, no `touch-action` on `html`),
   so iOS also ran its zoom recognizers; the app has neither (`index.html`, `index.css`, `main.tsx`). Mockup v3
   copies the app's three settings.

**The rule** (`swipeAxis(dx, dy, base, actions)` in `swipe.ts`, decided once per gesture):

- While the finger is less than `SLOP_PX` (8 px, straight-line distance `Math.hypot(dx, dy)`) from where it went
  down: undecided; nothing moves, nothing is prevented.
- Then **horizontal** when `Math.abs(dx) > Math.abs(dy) * AXIS_BIAS` (0.8: up to 51.3° from the horizontal),
  and the row can move that way (right needs copy or an open delete side, left needs a left side or a row shifted
  right). Otherwise **vertical**: the row lets go of this touch for good and the page scrolls (a diagonal left
  start on a search row, which has no left side, scrolls).
- Why 0.8: the starts the owner makes (thumb arcs of 20° to 45°) must swipe with room to spare, so the limit sits
  above 45°; a scrolling thumb drifts typically 10° to 25° from the vertical, so it must stay well below 65° (the
  limit leaves 39° of drift to scroll). 0.8 is the middle of the 0.6 to 1.0 range; the mockup's panel lets the
  owner move it (0.5 to 1.2, i.e. 63° to 40°) and the number becomes the constant like the other three.
- Why 8 px as distance: below iOS's own scroll threshold (about 10 pt), so the decision always comes first; the
  same 8 px as today keeps taps (a tap that moves less never swipes) and the drag's 8 px tolerance as they are.

**Once horizontal, the swipe is claimed for good**: every later move of that finger follows `dx` only, `dy` is
ignored; it never turns back into a scroll and is never aborted by vertical drift (the pin pull with a drift of 20°
pins, a drift of 70° to 80° after the lock still copies).

**Event model** (`SwipeRow`):

- Fingers and pens: touch events on the sliding layer. `touchstart` passive (starts tracking one touch by
  `identifier`; a second finger never starts or joins a swipe), **`touchmove` non-passive**: it calls
  `preventDefault()` on the move that locks horizontal and on every move after it (only when `cancelable`);
  before the lock and after a vertical decision it does nothing, so scrolling stays native. `touchend` releases,
  `touchcancel` cancels (see above). Touch events keep coming to the element the finger went down on, so no
  capture is needed.
- Mouse: pointer events, `pointerType === 'mouse'` only (touch pointer events are ignored, so the touch path is not
  run twice), `setPointerCapture` at the lock; `pointerup`/`pointercancel`. A mouse never scrolls, so the same rule
  only decides whether the row moves.
- `touch-action: pan-y` stays on the sliding layer (no sideways pan or zoom by the browser on the row); the page
  keeps `touch-action: pan-x pan-y` on `html`.
- React: the listeners are added in an effect with `addEventListener(…, { passive: false })` (React's `onTouchMove`
  is passive and cannot `preventDefault`).
- The click after a swipe is swallowed as today (`onClickCapture`); `dragstart` is still prevented for the mouse.
- dnd-kit (diary): its touch sensor waits 300 ms without more than 8 px of movement; a swipe locks at 8 px and only
  then prevents moves, so the two never meet (as today). The training card's long press to sort is unchanged.

**What this changes for today's diary swipe** (it moves to the same code in block 1): only the decision.
Diagonal starts between 45° and 51° now swipe instead of scroll; the decision comes at 8 px of straight distance
instead of 8 px on one axis (a little earlier on diagonals); a locked swipe can no longer be taken over by a scroll
(today it springs back without copying); a right swipe on a row without copy (steps row, bolus row, pending
analysis) no longer locks a row that cannot move but leaves the touch to the page. Copy distance, band, vibration and the left side
feel exactly as today.

### Constants (`components/swipe.ts`)

| Name             | Value      | Kind                     | Why                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ---------------- | ---------- | ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SLOP_PX`        | 8 px       | as today, now a distance | finger distance (`hypot`) after which the direction is decided once; below iOS's own scroll threshold (about 10 pt). Section "Swipe or scroll"                                                                                                                                                                                                                                                                                            |
| `AXIS_BIAS`      | 0.8        | new, tunable             | horizontal when `Math.abs(dx) > Math.abs(dy) * 0.8` (up to 51.3° from the horizontal; today 1.0, 45°): thumb arcs of up to 45° swipe, a scroll may drift 39° from the vertical                                                                                                                                                                                                                                                            |
| `ACTION_WIDTH`   | 88 px      | as today                 | one revealed button; band beyond it while not held                                                                                                                                                                                                                                                                                                                                                                                        |
| `COPY_AT`        | 44 px      | as today                 | the same short swipe copies everywhere                                                                                                                                                                                                                                                                                                                                                                                                    |
| `BAND`           | 0.3        | as today                 | rubber band factor                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `HOLD_MS`        | **200 ms** | owner (D14)              | the rest that makes the pin available; far below iOS's long press (500 ms, suppressed anyway by `-webkit-touch-callout: none`). A quick copy flick never rests this long. Even a hold by accident never costs a copy: up to `COPY_ZONE_END` (and at least `HOLD_SLACK` beyond the rest) it still copies                                                                                                                                   |
| `COPY_ZONE_END`  | **80 px**  | owner (D14)              | after a hold, copy stays the outcome up to here (a rest beyond 72 px moves it out to rest + `HOLD_SLACK`); the 16 px red edge lies inside it                                                                                                                                                                                                                                                                                              |
| `PIN_ARM_AT`     | **40 px**  | owner (D14)              | further pull beyond `pinStart` that arms the pin: from a rest at 60 px the pin arms at 120 px, a short pull the thumb makes without regripping                                                                                                                                                                                                                                                                                            |
| `HOLD_TOLERANCE` | 6 px       | new                      | sideways movement (dx only) that still counts as resting. Checked against 200 ms: a resting finger jitters 1 to 3 px and settles a few px after stopping, so 6 px keeps a real rest; a finger counts as resting only below 6 px per 200 ms = 30 px/s (v2 with 400 ms: 15 px/s), far below a deliberate swipe (a slow one is 100 px/s or more, the test steps 250 px/s). A creep that triggers a hold by accident still copies up to 80 px |
| `HOLD_SLACK`     | 8 px       | new                      | the pin starts at least this far beyond the hold position                                                                                                                                                                                                                                                                                                                                                                                 |
| `PIN_PEEK`       | 16 px      | new                      | the red edge (no icon) that appears calmly when the hold completes; part of the copy zone                                                                                                                                                                                                                                                                                                                                                 |
| `PEEK_MS`        | 180 ms     | new                      | that appearance (eased, blended per frame, the finger rests meanwhile)                                                                                                                                                                                                                                                                                                                                                                    |
| `ARM_MS`         | 120 ms     | new                      | the pin fills the revealed width on arming (blended per frame towards the finger, never fights it)                                                                                                                                                                                                                                                                                                                                        |
| `ARM_HYSTERESIS` | 8 px       | new                      | disarm only below `PIN_ARM_AT − 8`, so the state does not flicker at the edge                                                                                                                                                                                                                                                                                                                                                             |
| `PULL_ROOM`      | 64 px      | new                      | free 1:1 travel beyond the arm point before the band                                                                                                                                                                                                                                                                                                                                                                                      |
| `SPRING_MS`      | 200 ms     | as today                 | the one transition after release (`ease-out`)                                                                                                                                                                                                                                                                                                                                                                                             |

`HOLD_MS`, `COPY_ZONE_END` and `PIN_ARM_AT` are the owner's values from the mockup's panel; `AXIS_BIAS` is this
plan's value, open to the owner's panel like them. Pure functions in `swipe.ts`, the same as in the mockup's
script: `swipeAxis(dx, dy, base, actions)` → `null | 'x' | 'y'`, `bandPre`, `swipeOffset(dx, base, hold, actions)`,
`holdAt(dx, offset)`,
`pinTravel`, `nextArmed(armed, travel)`, `swipeRelease(offset, hold, armed, actions)` → `'none' | 'copy' | 'pin' |
'openDelete'`, `swipePose(offset, hold, peekT, armT)` → `{ o, pinEdge, copyX, pinIcon }`.

### How it moves (the smoothness contract)

- **No React state while the finger is down.** `SwipeRow` keeps the gesture in refs; a move event (`touchmove`,
  mouse `pointermove`) only stores the finger position and requests one `requestAnimationFrame`; the frame computes `swipeOffset`/`swipePose` and writes
  inline `transform: translate3d(…)` (row, copy icon, pin layer, pin icon) and the pin icon's `opacity`. Nothing
  else is written per frame; no `width`, `left` or other layout property ever changes during a gesture.
- The row content has `touch-action: pan-y` and `will-change: transform`; input and direction as in "Swipe or
  scroll" (touch events with a non-passive `touchmove` for fingers, pointer events with capture for the mouse).
- **Layers behind the row** (`aria-hidden`): the copy layer is static full width (grey, `bg-muted-foreground`,
  `text-background`), revealed by the row moving away, its icon at `copyX` (today's centre `max(88, offset) / 2`
  until a pin shows). The pin layer is a full-width layer placed left of the row (`left: -100%`) and moved by
  `translate3d(pinEdge)`; its icon centred in the visible part. The delete layer as today.
- **Class changes** only at state changes (at most a handful per gesture): `live` at the axis lock (layers visible;
  needed for `onPage` rows that are see-through at rest), copy `armed` (icon `scale-125` as today), `avail` at the
  hold (pin layer opacity 0 to 1 in 160 ms), pin `armed` (icon pops once 1 to 1.5 to 1.3 in 240 ms and stays
  larger). Icons always carry a `transform` (`scale(1)` at rest): switching between `none` and a scale costs a
  layout (measured, see "Verified").
- **Release**: compute the outcome from the last finger position in the same step, set the row's one `transition:
transform 200ms ease-out` back to 0, leave the layers as they are (the row slides over them), reset them after
  the transition. A new touch during the spring back reads the row's current transform once and continues from
  there.
- **No vibration** for the hold or the pin (iOS has no API; nothing faked). Copy keeps today's `navigator.vibrate(10)`
  at `COPY_AT` (Android only, unchanged behaviour; D21).
- `prefers-reduced-motion`: no spring transition, no pop, no fades; the positions still follow the finger.

### Verified on the mockup (v3, 2026-12-19)

- Chromium (Playwright 1.63, iPhone viewport, `hasTouch`): real touch through CDP `Input.dispatchTouchEvent`, 4 px
  steps every 16 ms, a row in the middle of the page so it can scroll both ways; each case checks the outcome, the
  row's transform and `scrollTop`. All 27 cases pass:
  - Direction: straight sideways 70 px copies; diagonal starts at 20°, 30°, 40°, 45° and 50°, each once as a thumb
    arc (30 px at the angle upwards, then flat) and once straight on downwards, all copy with `scrollTop`
    unchanged; a start at 52° (just outside 51.3°) scrolls 106 px and the row never moves; vertical scrolls with
    10° and 25° of sideways drift scroll (182 px, 167 px), row unmoved; locked sideways, then 80 px at 70° down or
    120 px at 80° up: stays a swipe, copies, `scrollTop` unchanged. Every `touchmove` after the lock arrived
    `cancelable` and was prevented (48 of 48 in a traced gesture).
  - Outcomes with the owner's numbers: below 44 px nothing; quick to 200 px (band, 122 px) copy; a slow continuous
    swipe (250 px/s) to 160 px copies and is not held; a rest of 260 ms at 60 px copies, held; a rest with ±2 px
    tremor for 300 ms is held; rest at 60 px, pull to 100 px nothing; pull to 140 px pins, again unpins; pull to
    140 px and back to 76 px copies; the pull to 140 px with a 20° vertical drift pins.
  - Pure boundaries: `swipeAxis` at 51° `x`, 51.5° `y`, 7.9 px undecided, 8 px decided, left on a row without left
    side `y`, right on a row without copy `y`; unheld 43/44 px none/copy; rest at 60 px gives `pinStart` 80, at 80
    copy, at 81 nothing; arm at travel 39/40 no/yes, armed stays at 32, drops at 31; a rest at 100 px gives
    `pinStart` 108.
- For comparison, the same 27 cases on a copy with v2's input (pointer events for touch, bias 1.0): the 45° and 50°
  starts scroll instead of swiping (4 failures). Chromium, unlike iOS Safari, never takes a locked pan-y swipe back
  to scroll, so the iOS failure of point 1 in "Swipe or scroll" cannot be reproduced in a desktop engine; the cure
  for it (`preventDefault` on every move after the lock) is verified to run, its effect on the iPhone is the
  owner's test.
- **No layout during a drag**: a DevTools trace over a gesture with lock, rest, pin pull with vertical drift and back
  shows 0 `Layout` events; CDP `Performance.getMetrics` `LayoutCount` delta 0 over a rest, pull to arm and pin (only
  style recalcs of the transformed elements, one per frame). Rule as in v2: icons carry `scale(1)` at rest.
- WebKit (Playwright 1.63 WebKit, mouse pointer, the same paths): quick copy, far copy, 40° start copies, 55° start
  is decided as vertical, rest copies, rest and pull to 100 px nothing, to 140 px pins, back to 76 px copies, a
  locked swipe with 70° drift copies. Playwright cannot send touch moves to WebKit (its touchscreen only taps), so
  the touch path, the `preventDefault` and the layout check rest on Chromium plus the code rule; the owner's iPhone
  remains the final judge.

### `SwipeRow` (library)

- `components/SwipeRow.tsx` replaces `components/SwipeToDelete.tsx`. Props: `onDelete?` + `deleteLabel` (or a
  leave-out variant: `leftKind: 'delete' | 'leaveOut'`, X icon, as `TrainingRow`/`MealLogView` do today),
  `onCopy?` + `copyLabel` (default „„…“ kopieren“), `pin?: SwipePin` (`{ pinned, label, onToggle }`, only with
  `onCopy`), `onPage`, `disabled`, `className`, `contentClassName`.
- **No open state on the right, so no tappable copy or pin buttons.** The layers are `aria-hidden` and never
  focusable. The delete side keeps today's open state and button.
- **Keyboard and screen reader** (D15; the gesture is not available to them; VoiceOver takes horizontal swipes for
  itself):
  - Each `SwipeRow` with copy renders, after the row content, visually hidden buttons „„…“ kopieren“ and
    „„…“ anpinnen“ / „„…“ nicht mehr anpinnen“ (`sr-only`, in the tab order after the row's own link). VoiceOver
    reads them as the row's next elements; a keyboard focus on one shows the row in the matching still pose (copy
    or armed pin) with the focus ring, Enter or Space runs it, Escape or blur returns the row. The mockup has this
    (press Tab in a list on a computer).
  - Plus the header pin (D11) on every page a row opens.
- `disabled` while a diary drag runs (`useDiaryDrag`), as today; the training card's sortable rows keep their long
  press for sorting (the hold of the gesture only counts after 44 px of movement).
- `ItemRow` passes `onCopy`, `copyLabel`, `pin`, `leftKind`, and gets `pinned?: boolean`, which renders `PinMark`
  after the title (inside the text, no end sign for `rowEnds.ts`). `IngredientCard` gets the same props for its head.

### Discoverability without explanation texts

- Pinned rows with their mark at the top of "Häufig", /trainings, /meals show that pinning exists.
- The header pin carries the same icon. A hold during a copy shows the calm red edge, which invites pulling on.
- No hint text, no first-run tooltip.

## Header pin (D11)

`PinToggleButton` (library: `Button variant="ghost" size="icon"`, `aria-pressed`, `IconPinned`, label "Anpinnen")
in `Page actions`, through `usePinAction`, with the same toast as the swipe. Its tap runs through `useSubmitting`;
while a pin that creates (`pinCreating`) runs, the button is disabled and shows `Spinner size={6}` in place of the
icon (D23), the label stays.

| Page                                                     | Pins                                                    |
| -------------------------------------------------------- | ------------------------------------------------------- |
| Food page `/food/$foodId` (logging and editing an entry) | the food                                                |
| "Meal eintragen" `MealLogView`                           | the meal                                                |
| Diary group editor `/diary-group/$groupId`               | the group's meal; without one: S (saves the meal)       |
| Quick entry editor `/quick-add?entryId`                  | S (own food); after that the entry opens the food page  |
| Sport page `/sport/$typeKey`, `/exercise-entry/$id`      | the sport (an entry of a saved training: that training) |
| "Training eintragen" `TrainingLogView`                   | the saved training                                      |

Not on editors of saved things (`MealEditor`, `TrainingEditorPage`, custom food editor): pinning happens where one
logs and on the list rows (D10).

## What a copy holds

The existing clipboard, no new kind; a copy replaces what was copied before. New in `db/clipboard.ts`:
`copyFoodToClipboard` (food at an amount; a BLS food enriched afterwards with `getFood`, 2.5 s, replacing the item
while the clipboard still holds the same `copiedAt`), `copyItemToClipboard` (an ingredient: a `MealItem` as it is),
`copySavedMealToClipboard` (`group`, items at 1×, `mealId`, `photoIds: [photoId]`), `copySportToClipboard` (one part,
`met` from `metFor`, `auto: true`), `copySavedTrainingToClipboard` (its activities, `templateId`, one `group` mark when
two or more), `copyActivityToClipboard` (one part with the row's values). The toast is one function
`notifyCopied(name)` in `lib/notify.ts` („„Haferflocken“ kopiert“), used everywhere.

## Toasts and words

- Pin: `notify.undo("„Haferflocken“ angepinnt", undo)`; unpin: „„Haferflocken“ nicht mehr angepinnt“; creating:
  „„Rührei mit Speck“ als Meal gespeichert und angepinnt“, „„Kaffee to go“ als eigenes Lebensmittel gespeichert und
  angepinnt“, „„Push Day“ wiederhergestellt und angepinnt“, „„Push Day“ als Training gespeichert und angepinnt“.
  From a diary or ingredient row the name is the pinned thing's name.
- Copy: `notifyCopied`. Labels: „„…“ anpinnen“, „„…“ nicht mehr anpinnen“, „„…“ kopieren“; header "Anpinnen"; mark
  "angepinnt".
- Training photo: the meal editor's words ("Foto aufnehmen", "Aus Mediathek", "Ändern", "Foto entfernen").

## Photos for saved trainings (D7)

- **Library** (block 1): `SavedPicture` (`components/SavedPicture.tsx`, on `MealPhoto`): `kind` meal or training,
  `photoId`, `size` `row` (48 px, `rounded-md`) or `hero` (4:3); placeholder `IconFood` or `IconTraining` on `bg-muted`.
  `RecordPhoto` (`components/RecordPhoto.tsx`, from the meal editor's `PhotoSection`); while a chosen image is
  compressed its buttons take `Button busy` (the `Spinner` before the word, D23), never an own loader.
- **Where it shows**: training search and /trainings (`leading`, replacing `IconSavedItem`/`IconPinned`; the pin is
  `PinMark`), `TrainingLogView` (hero when it has one), the editor (`RecordPhoto` first), the trash, and the diary:
  a package row and a single training logged from a saved training that exists show `SavedPicture kind="training"
size="row"` as `leading` (photo or dumbbell placeholder), like a group row's `MealPhoto … placeholder`. A training
  without saved training shows no picture, as today. The day image shows it too (same row bodies; `collectShareData`
  passes it as a data URL like group photos).
- Sports have no record to carry a photo. Sync, upload, epoch, `pruneLocalPhotos`, server housekeeping: as meal photos.

## Element → component (binding)

| Element                                                                       | Component                                                                                                                                                                                                                                  |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Any row with the gesture                                                      | `SwipeRow` (directly or through `ItemRow` / `IngredientCard`), never anything else                                                                                                                                                         |
| Search, list page and ingredient rows                                         | `ItemRow` (`to`/`onOpen`, `onCopy`, `pin`, `pinned`, `leftKind`) in `ItemList` (the food search's raw `ul` becomes `ItemList`; `ItemList` gets `listRef` and `data-*` passthrough); ingredient cards: `IngredientCard` with the same props |
| Diary rows                                                                    | `SwipeRow` around the existing row bodies, which get `pinned` for `PinMark`                                                                                                                                                                |
| The `pin` prop of any row, the header pin                                     | `usePinAction(usePinIndex())` with a resolver                                                                                                                                                                                              |
| Pinned mark                                                                   | `PinMark` (through `ItemRow pinned` or the row bodies)                                                                                                                                                                                     |
| Saved meal / saved training picture                                           | `SavedPicture` (`row` or `hero`)                                                                                                                                                                                                           |
| Editor photo                                                                  | `RecordPhoto`                                                                                                                                                                                                                              |
| Busy sign (photo being compressed, header pin creating, catalog food loading) | `Spinner` (`Button busy` in buttons)                                                                                                                                                                                                       |
| Header pin                                                                    | `PinToggleButton` in `Page actions`                                                                                                                                                                                                        |
| Toasts                                                                        | `notify.undo`, `notifyCopied`                                                                                                                                                                                                              |

New icon line in `icons.ts`: `PinOff as IconUnpin`. `SwitchRow "Anpinnen"` disappears from the training editor.

## Tests

- **shared**: `pinId`, `requiredId('pins')`, `pinSchema` round trip, `comparePinned`.
- **API**: `sync.test.ts` round trip of a pin (pin, unpin, pin again on two devices converges) and of
  `exerciseTemplates.photoId`; maintenance: a photo named only by a saved training stays, an OFF product named only
  by a live pin stays, by a tombstone pin goes; a device↔server test for `setPinned` and `pinCreating`.
- **web vitest (block 1)**:
  - `swipe.ts` `swipeAxis`: undecided at 7.9 px, decided at 8 px (distance, also diagonally: 5.7/5.7 px decides);
    51.0° from the horizontal `x`, 51.5° `y` (limit `atan(1 / AXIS_BIAS)` = 51.34°), 45° `x`, 0° `x`, 90° `y`, both
    directions and both signs of `dy`; right on a row without copy `y`, left on a row without left side `y`, right
    on an open delete side `x`.
  - `swipe.ts`, every boundary of "Release outcomes" with the owner's numbers: unheld 43/44 px and far (band); held
    at 43/44 px; rest at 60 px gives `pinStart` 80: at 80 copy, at 81 nothing; `pinTravel` 39 (nothing) and 40 (pin,
    offset 120); armed then back to travel 32 (still pin, 112 px) and 31 (nothing); armed then back to 80 (copy); a
    rest at 100 px moves `pinStart` to 108 (`HOLD_SLACK`); `swipeOffset` continuous at the hold point and 1:1 after
    it; rows without pin never hold; delete −43/−44 px; search rows do not move left.
  - `SwipeRow` with touch events (and the mouse with pointer events) and fake timers: each release outcome calls
    exactly one or no callback; a `touchmove` after a horizontal lock is `defaultPrevented`, one before the lock and
    every one after a vertical decision is not; vertical drift after the lock moves nothing and aborts nothing; a
    rest with ±2 px sideways tremor for `HOLD_MS` holds, a steady 40 px/s creep does not; touch pointer events are
    ignored (no double handling); a second finger is ignored; `touchcancel` after the lock copies and pins nothing,
    springs back, leaves the left side open beyond 44 px; nothing is focusable on the right; `disabled` returns the
    row; no React render during moves (render counter); the hidden copy and pin buttons run their actions and show
    the pose on focus.
  - `db/pins.ts`: training patches the template, catalog food goes into the cache, unpin tombstones; every
    resolver row of "Every list of the app"; `pinCreating` for each `PinSource` (group → meal with photo and
    `mealId` on all entries; deleted meal restored; purged meal → new; quick entry → own food and the entry fields;
    estimate → own food; review row → candidate replaced; deleted training restored; purged → new from the parts),
    each with its undo leaving no trace; unpinning a created thing keeps it.
  - `trainingDraft` without `pinned` (an old draft with the field still loads), `updateTraining` keeps `pinned`.
  - `PinMark`, `SavedPicture`, `RecordPhoto`, `PinToggleButton` (`aria-pressed`), `notifyCopied`.
- **web vitest (later blocks)**: clipboard functions, `searchLocal` with `PIN_BOOST`, the tab rules (D12), the order
  snapshot, `trainingDraft` photo, `pruneLocalPhotos`, the `keptRows` rename.
- **E2E** (`chromium-iphone`, real touch through CDP, rule "Touch-Test vor Abnahme"; a helper `swipe(page, row, path)`
  in `e2e/swipe.ts` with the mockup's step pattern):
  - block 1: `design-system.spec.ts` with the gallery section; `swipe.spec.ts` on the gallery (the mockup's v3
    cases): outcomes 0 to 5 at their distances, a hold by accident still copies, left swipe deletes; direction:
    starts at 20°, 30°, 40° and 50° (arc and straight) copy with `scrollTop` unchanged, 52° and a vertical scroll
    with 10° drift scroll with the row unmoved, a locked swipe drifting 70° vertically stays a swipe and the page
    does not scroll; and a trace check that a drag has no `Layout` event (CDP `Performance.getMetrics`
    `LayoutCount` unchanged between the first move and the release).
  - diary: pin an entry, its food is first in "Häufig"; pin a group of an unsaved analysis, a meal exists, the row
    shows the mark, undo removes both; pin a quick entry; a drag still works after a swipe; left swipe deletes.
  - every list of the table: one short copy and one pin each (`lists-swipe.spec.ts`), so a list that lost the
    gesture fails.
  - `webkit-iphone`: `swipe.spec.ts` with mouse paths (Playwright has no touch moves in WebKit; the direction cases
    run there as mouse paths, which checks the rule but not iOS's scroll take-over).
  - `routes.spec.ts` stays without findings.

## Docs to update (last block, plus the skill line in block 1)

- Block 1: `.claude/skills/design-system/SKILL.md`: "Swipe to delete" becomes "Swipe" (`SwipeRow`: left side,
  copy, pin, the release outcomes, swipe or scroll (`SLOP_PX`, `AXIS_BIAS`, claimed by `touchmove`), the constants, "every row that stands for food or training has it; the
  exceptions are listed"), rows for `PinMark`, `SavedPicture`, `RecordPhoto`, `PinToggleButton`, the icons.
- Last block: the feature notes (food search, trainings, logging, diary, meals and foods, server housekeeping, account
  and data), `AGENTS.md` (photos), `docs/data-layer.md`,
  `.claude/skills/offline-sync/SKILL.md` and `docs/sync.md` (`pins`, `exerciseTemplates.photoId`, `pinCreating`),
  status block.

## Blocks

**Rule (binding, owner 2026-12-19): block 1 builds every building block once, in the library and the data layer.
Every later block only uses them. No later block may contain gesture code, a pin mark, a picture or placeholder of
a saved thing, a pin write, a silent creation or a copy toast of its own; a missing piece goes back into the library
(and the gallery) first.** Each block ends with `pnpm lint`, `pnpm typecheck`, the named tests and one commit.

1. **Building blocks** (one session; the largest block, nothing else starts before it is done).
   - Data: `packages/shared/src/schemas.ts`, `pins.ts` (new), `index.ts`; `apps/api/src/db/schema.ts`, migration,
     `maintenance.ts`; `apps/web/src/db/dexie.ts` (v9), `db/pins.ts` (new: `setPinned`, `pinCreating`,
     `readPinIndex`, all resolvers, `ensurePinnedFoods`), `db/photos.ts`, `db/trainingDraft.ts` (drop `pinned`),
     `db/entries.ts` (`updateTraining`), `db/clipboard.ts` (the new copy functions), `hooks/usePins.ts` (new), the
     sync hook for `ensurePinnedFoods`.
   - Library: `components/swipe.ts` (new, with `swipeAxis`), `components/SwipeRow.tsx` (from `SwipeToDelete.tsx`,
     removed; the event model of "Swipe or scroll"; busy states with the existing `Spinner`),
     `components/ItemRow.tsx`, `components/IngredientCard.tsx`, `components/PinMark.tsx`,
     `components/PinToggleButton.tsx`, `components/SavedPicture.tsx`, `components/RecordPhoto.tsx`,
     `components/MealPhoto.tsx`, `components/icons.ts` (`IconUnpin`), `lib/notify.ts` (`notifyCopied`).
   - Replace the separate implementations (behaviour unchanged, no pin yet): every `SwipeToDelete` user moves to
     `SwipeRow`; the copy toasts move to `notifyCopied`; `MealEditor.tsx` uses `RecordPhoto`; saved meal pictures
     use `SavedPicture`; `TrainingSearchPage`/`TrainingsPage` leading becomes `SavedPicture` plus `ItemRow pinned`;
     the editor switch goes.
   - Gallery `/design`: section "Wischen" (copy only, copy and pin, pin that creates, left delete, left leave out,
     a pinned row), `SavedPicture`, `RecordPhoto`, `PinToggleButton`. Skill lines.
   - Tests of block 1. Check: `pnpm test`, `pnpm --filter @ft/web e2e -- design-system swipe`.
2. **Diary** (`MealCard.tsx`, `ExerciseCard.tsx`, the row bodies, `DiaryGroupPage.tsx`, `QuickAddPage`,
   `db/suggestions.ts`, `db/trainingSuggestions.ts`, `features/diary/share`): `pin` and `pinned` on every diary row,
   copy and pin on package parts, training pictures in the rows and the day image, header pins of the group editor
   and the quick entry editor, chips (D13).
3. **Food** (`AddFoodPage.tsx`, `foodService.ts`, `CustomFoodsPage.tsx`, `MealsPage.tsx`, `MealEditor.tsx`,
   `MealLogView.tsx`, `FoodLogPage.tsx`, `features/ai/ReviewStep.tsx`): rename `keptRows`, the tab rules, `PIN_BOOST`,
   the order snapshot, the gesture on /meals, `/custom-foods` and every ingredient list, header pins.
   E2E `food-search.spec.ts` and the food lists of `lists-swipe.spec.ts`.
4. **Training** (`TrainingSearchPage.tsx`, `TrainingsPage.tsx`, `TrainingEditorPage.tsx`, `TrainingLogView.tsx`,
   `SportPage.tsx`, `TrainingRow.tsx`): pins for sports, the tab rules, `comparePinned`, the gesture on /trainings and
   the activity rows, header pins. E2E.
5. **Training photos** (`db/trainingDraft.ts`, `db/entries.ts`, `TrainingEditorPage.tsx`, `TrainingLogView.tsx`,
   `TrashPage.tsx`): draft photo, editor card, hero, trash row. E2E: pick, save, see in search, /trainings, diary.
6. **Docs**, status block; then a review session checks the whole change against this plan and the mockup on a
   phone with real touch.

## Open questions for the owner

None. The ten questions of v2 were answered on 2026-12-19 as recommended (D14 to D22). The direction bias
(`AXIS_BIAS`) is this plan's value; the owner can feel it in the mockup's panel and name another before block 1.

## Status block

- 2026-12-19: plan and mockup v1 written, extended the same day by the diary and the library-first cut.
- 2026-12-19: plan and mockup v2 after the owner's first feedback (gesture by release position with hold, tunable
  numbers, every list, everything copyable pinnable with silent creation, editor switch removed, header pin on every
  logging page, pin mark and training photos in the diary, tab rules); nothing implemented.
- 2026-12-19: plan and mockup v3 after the owner's second feedback (his three numbers as constants, swipe or scroll
  decided once after 8 px with a horizontal bias and claimed by touch events, a fourth panel control, all open
  questions decided, `Spinner` for busy states); nothing implemented.
- 2026-12-20: block 1 done (building blocks and data, not committed). Library: `components/swipe.ts`,
  `SwipeRow` (replaces `SwipeToDelete`, every user moved, the leave-out side shows the X), `PinMark`,
  `PinToggleButton`, `SavedPicture`, `RecordPhoto` (used by `MealEditor`), `MealPhoto icon`, `ItemRow`
  (`onCopy`, `copyLabel`, `pin`, `pinned`, `leftKind`; `ItemList listRef` and `data-*`), `IngredientCard`
  (`onCopy`, `pin`, `pinned` on its head), `IconUnpin`, `notifyCopied` (all copy toasts), `hooks/usePins.ts`
  (`usePinIndex`, `usePinAction`, `pinCreatedMessage`). Data: `pins` (Dexie v9, migration
  `0026_pins_template_photo`), `exerciseTemplates.photoId`, `db/pins.ts`, the clipboard functions, the editor
  switch removed; saved trainings show `SavedPicture` and `PinMark` in the search and on /trainings. Decisions taken
  in the code: `SwipePin.label` and `copyLabel` are the whole button words; the gesture's state lives in data
  attributes (`data-swipe`, `data-avail`, `data-copy-armed`, `data-pin-armed`, `data-kbd`) so a render never wipes
  it; the hold takes the finger's offset at that moment, not the last frame's (the mockup's version armed the pin at
  once after a slow frame); a finger that catches a row springing back clears the pin layer; the tap target check
  skips `sr-only` controls (the hidden copy and pin buttons); `pinSchema` and `pinId` live in `schemas.ts`
  (`SYNC_SCHEMAS` needs them without an import cycle). Gallery `/design`: sections `SwipeRow`, `PinMark`,
  `PinToggleButton`, `RecordPhoto`, `SavedPicture`. E2E `e2e/swipe.ts` (finger on the clock, CDP touch) and
  `swipe.spec.ts`. No row has a pin yet: blocks 2 to 5 pass `pin` and `pinned`.
- 2026-12-20: block 3 (food) done (not committed). `mergeOnline(…, keptRows, pins)`, `result.kept`; `PIN_BOOST`
  45 (`pinBoost`) in `searchLocal` (`opts.pins`) and `mergeOnline`; "Häufig" `frequentRows` (pinned foods and meals
  first by `comparePinned`, a pinned food with history keeps its history row and "+", one never logged in 90 days
  gets "+" at `rowFoodAmount`, a pinned meal "+" logs it at 1× (into a target: its ingredients), a pinned catalog
  product the device lacks shows its pin name with `Spinner` / `NO_VALUE`, a deleted own food stays out), "Kürzlich"
  `recentRows`, typed text in a tab `filterTabRows`, "Eigene" `pinnedFirst` per section; `recentAndFrequent` also
  returns `mealUsage` (groups per saved meal); `pinnedFoods` resolves pinned food ids on the device. The gesture on
  every search row, `/meals` (twin of `/trainings`: picture named "Meal", order pinned first then by name),
  `/custom-foods` (no left swipe), the ingredient cards of the meal editor and the AI review, the rows of "Meal
  eintragen". Header pins on the food page (entry without food: `entryPin`, saves an own food) and on "Meal
  eintragen" (also with a target). Library additions: `usePinSnapshot` (`hooks/usePins.ts`, the order snapshot of
  D5), `useRowSwipe` (`hooks/useRowSwipe.ts`, the copy and pin makers `food`, `recent`, `meal`, `item`,
  `reviewRow`, each returning `{ onCopy, pin, pinned }` for `ItemRow` / `IngredientCard`), `pinnedFirst` (shared
  `pins.ts`), `MealItemCard swipe`. The review form takes a changed candidate list over from the live queue item
  (`takeCandidates`), so a pin that saves an own food for an estimate shows at once. Tests `food-pins.test.ts`,
  `food-pins-ui.test.tsx`, `saved-lists-twin.test.tsx`, `meal-log-view.test.tsx`; E2E `food-search.spec.ts`
  (tab rules) and `lists-swipe.spec.ts` (food lists), not run here.
- 2026-12-20: block 2 (diary) done (not committed). Every diary row pins through `usePinAction(usePinIndex())` with
  the resolvers of `db/pins.ts`: a food entry its food, a quick entry and an estimate by saving an own food first, a
  photo analysis group by saving a meal first (never deleted by unpinning), a saved meal group its meal (a deleted
  one is restored), a single training its template or sport, a package its template (restored when deleted). The
  parts of a group and of a package copy and pin (their food or sport); a package part copies as a single training.
  The steps row, a pending analysis and the bolus row neither pin nor copy. Pin mark after the title
  (`DiaryRowBody`, `ExerciseRowBody`, `GroupRow pinned`); `SavedPicture` as the leading slot of a meal group (photo,
  or the placeholder while its saved meal is live) and of trainings with a template, also in the day share image
  (data URLs through `SavedPicture src`). Header pins: group editor [↻] [pin] [save] [trash], package page [pin]
  [save] [trash], quick entry editor [pin] [trash] (a pinned quick entry becomes a food entry, `/quick-add`
  redirects to `/entry/$entryId`). Chips (D13): `daySuggestions` ranks pinned foods and meals first, training chips
  mark pinned sports (only sports logged before join). Block 1 edge solved: `followGroupDraft` (`db/groupDraft.ts`)
  and `attachInGroup` (`db/pins.ts`) patch an open group draft when a pin attaches a food or meal to its entries,
  undo included. Library additions: `SavedPicture count` and `src`, `useMealInfo` with `photoId` and `deleted`,
  gallery `GroupRow` with picture and pin. The package draft follows `pinTraining`'s attachment of `templateId`
  (`followTrainingGroupDraft`, added in block 6). Tests `diary-pins.test.tsx`, `group-rows-twin.test.tsx` (picture slot,
  pin mark, swipe pin), `group-pages-pins.test.tsx` (head order twin), `suggestions-pins.test.ts`; E2E
  `diary-swipe.spec.ts`, not run here.
- 2026-12-20: block 4 (training) done (not committed). `useRowSwipe(pins, { weightKg })` got the makers `sport`,
  `training`, `activity` (copy through `copySportToClipboard`, `copySavedTrainingToClipboard`,
  `copyActivityToClipboard` with the weight of the page's day, `useTrainingWeight(date)?.kg`; pin through
  `sportPin` / `trainingPin`); `TrainingRow` passes `onCopy`, `copyLabel`, `pin` to its `SwipeRow` and shows
  `PinMark` after the sport (`pinned`). Training search: `trainingSearchRows(…, atShow)` (exported, pure): "Häufig"
  every pinned sport and saved training first by `comparePinned` (uses and last date from `trainingHistory.stats`),
  then the suggestions re-ranked by score without the live pin (`compareSuggestions` with `pinned: false`, so a row
  pinned while the list shows keeps its place) and without never logged pinned trainings; "Kürzlich" by time;
  "Eigene" `pinnedFirst` per section (saved trainings and own sports by name); typed text `pinnedFirst` after
  `byUse`; every row (sport and saved training) copies and pins, no left side, `onPage`. `/trainings` orders by
  `usePinSnapshot(…, 'mount')` and `pinnedFirst` (no longer the live `sortTrainings`), copies and pins. The activity
  rows of the editor (no left swipe, as the meal editor's cards; a deleted sport neither copies nor pins) and of
  "Training eintragen" copy and pin their sport. Header pins: "Training eintragen" [pin] [save] [pencil]; the sport
  page [pin] [save] [trash] (`/sport`: the sport; `/exercise-entry`: `trainingEntryPin`, a part of a package
  `trainingPartPin`, so the head pins what the diary row pins). The leave-out label of "Training eintragen" is now
  „<Sport> für diesen Eintrag entfernen“ (the words of "Meal eintragen"). Tests `training-pins.test.tsx` (tab rules,
  snapshot, copies, header pins), `saved-lists-twin.test.tsx` (the two training cases are plain `it`; new pairs:
  search rows, the log views' heads and rows, the editors' ingredient card and activity row, with the remaining
  differences listed in the file); E2E `diary-training.spec.ts` (header pin, mark on `/trainings`, first in
  "Häufig") and the training lists of `lists-swipe.spec.ts`, not run here.

- 2026-12-20: block 5 (training photos) done (not committed). `db/trainingDraft.ts` mirrors `db/mealDraft.ts`:
  `photo: 'keep' | 'remove' | 'pending'` (a draft of an older version without it reads as `keep`), the picked
  image as bytes plus type under `trainingDraftPhoto:<id>` (`TrainingDraftPhoto`, `readTrainingDraftPhoto`,
  `setTrainingDraftPhoto`), `patchTrainingDraft` (the editor now commits patches, as the meal editor, so a late
  photo pick never undoes a change made meanwhile), `clearTrainingDraft` drops both keys, `isTrainingDirty` counts
  the photo, `saveTrainingDraft` stores a pending photo with `storePhotoBytes` in the same transaction as the record
  (`photos` in its tables) and passes `photoId` to `saveTraining`/`updateTraining`. `TrainingEditorPage`: a local
  `PhotoSection` on `RecordPhoto`, the first card after the conflict banner (the meal editor's place), the same
  compression (`compressImage`, preset `mealPhoto`); the conflict check and the "left empty" check count a picked
  photo. `TrainingLogView`: `SavedPicture size="hero"` as the first card when there is a photo; "Als neues Training
  speichern" there takes the photo along. `TrashPage`: the training row shows `SavedPicture kind="training"`.
  Search, `/trainings` and the diary rows already showed `photoId` (blocks 1, 2, 4), checked. Delete, undo,
  trash and restore keep `photoId` on the tombstone (as meals). Tests `editor-photo-twin.test.tsx` (editor photo
  block, log view hero, trash and restore, each meal against training, with the remaining differences listed in the
  file), `pins-data.test.ts` (an old draft reads `photo: 'keep'`); E2E in `diary-training.spec.ts` ("the photo of a
  saved training": pick, through the search and back, save, upload, `/trainings`, search, log view, diary, trash,
  remove).

- 2026-12-20: block 6 (docs and final check) done (not committed). Docs: `docs/sync.md` (`pins`, `pinId`,
  `pinCreating`, `exerciseTemplates.pinned` and `photoId`, the package draft), `docs/data-layer.md` (pins only through
  `db/pins.ts`, drafts follow), the offline-sync skill line, `AGENTS.md` (photos of saved trainings), feature notes
  `food-search.md` and `trainings.md` ("Kürzlich", owner 2026-12-20: a thing appears there exactly when it would
  without a pin; the pin gives no priority there and removes nothing, the mark still shows), `trainings.md` (the
  package draft follows a pin), `logging.md` (`tgroup:`), `server.md` (photos of saved trainings and pinned OFF
  products kept), `account-and-data.md` (pictures in the trash, pins never there), `meals-and-foods.md`;
  `docs/design-system/rows-and-lists.md` (`useRowSwipe` makers incl. `sport`, `training`, `activity` and `weightKg`, `TrainingRow`
  props, focus back without the ring after a tap or click for dialogs, menus and the overlay). Code of the final
  check: `followTrainingGroupDraft` (`db/trainingGroupDraft.ts`, used by `pinTraining` through
  `attachInTrainingGroup`, tests in `group-pages-pins.test.tsx`); the ingredient cards of `/diary-group` and the
  activity rows of `/diary-training` copy and pin (table "Every list of the app", the package plan's list for this
  plan); `returnFocus` and `DropdownMenuContent` use `focusBack` (a tap or click left the keyboard ring on the
  opener, `focus-return.spec.ts` now checks it).

### How block 3 wires the food lists (block 4 mirrors it for trainings)

- **One live index, one snapshot per list**: `const pinIndex = usePinIndex()`, `const swipe = useRowSwipe(pinIndex)`,
  `const atShow = usePinSnapshot(pinIndex, showKey)`. `showKey` is `'mount'` on a list page (`/meals`,
  `/custom-foods`) and `` `${tab}|${filter}|${q}` `` in the search. The order reads `atShow` only (`atShow.keys`,
  `atShow.pins`); marks and the gesture read `pinIndex` (through `swipe`). Never order from the live index.
- **Row props**: every row spreads one maker of `useRowSwipe` into `ItemRow` (or `IngredientCard` /
  `MealItemCard swipe`): `{ onCopy, pin, pinned }`. `onPage` on rows on the page ground. The left swipe stays
  where it was (`onDelete` + `deleteLabel`). Block 4 adds makers `sport(type, values)`, `training(template)`,
  `activity(row)` to `useRowSwipe` (copy through `copySportToClipboard`, `copySavedTrainingToClipboard`,
  `copyActivityToClipboard`, pin through `sportPin` / `trainingPin`), so both sides keep one wiring.
- **List pages**: `pinnedFirst(byName, (x) => atShow.keys.has(pinKey(...)) ? { name, uses: 0, lastAt: null } : null)`:
  pinned first, then by name. `/trainings` must take the same snapshot instead of the live `sortTrainings` order
  (`saved-lists-twin.test.tsx` has the cases block 4 must turn from `it.fails` into `it`: copy and pin on a
  training row, the order settling on the next visit). The picture is `SavedPicture alt="Training"` / `"Meal"`.
- **Search tabs**: "Häufig": pinned first by `comparePinned` with real usage (`foodPinUsage`, `mealPinUsage`;
  trainings: uses within `SUGGESTION_DAYS`), then the tab's list without them; "Eigene": `pinnedFirst` with usage,
  own things only; "Kürzlich": no pinned block; typed text: a boost for pinned matches (food `PIN_BOOST`; the
  training search: pinned first, then `byUse`). A pinned row keeps the tab's own action ("+").
- **Header pin**: `usePinAction(usePinIndex())(resolver(...), food?)` into `PinToggleButton` in `Page actions`,
  first of the header icons, also with an `into` target; never on an editor of a saved thing.
