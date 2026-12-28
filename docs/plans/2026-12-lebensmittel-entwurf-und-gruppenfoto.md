# Own food draft and the photo of a logged group

**Status (2026-12-21).** Proposal for the owner; P1 and P2 implemented (P2: see its status). Two findings of the last check:

- **P1.** The own food editor (`features/foods/CustomFoodPage.tsx`) keeps its form only in React state. A reload, or
  leaving and coming back, loses the renaming and every change. The meal editor and the training editor keep a draft
  on the device (`db/mealDraft.ts`, `db/trainingDraft.ts`).
- **P2.** A logged meal group from a saved meal with a photo shows that meal's photo again after the person removed
  all of the group's own photos, without an X. The group never looks photo-less, and "Analysieren" never reaches its
  "no photo, choose one" path there.

The owner's measure: the same kind of thing looks and behaves the same everywhere, nothing is built twice, no
explanation texts, every new element follows an existing model. Paths are relative to `apps/web/src` unless they
start with `apps/`, `packages/` or `docs/`.

## Task → existing building block or new one, and why

| Task                                                 | Building block                                                                               | Why                                                                                         |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Unsaved changes of the own food editor on leaving    | `DiscardDialog` through `useBlocker` (existing, already used)                                | The three editors already share it; only the draft behind it is new                         |
| The food changed on another device while editing     | `ConflictBanner` (existing)                                                                  | The model of the meal and training editors                                                  |
| Renaming, the name asked on "Speichern"              | `NameTitle`, `useNameAsk` (existing, already used)                                           | Unchanged; the name now goes into the draft                                                 |
| Removing a portion with undo                         | `useRemoveWithUndo` (existing)                                                               | The lookup table names it for "the portions of the custom food editor"; the page has a copy |
| The nutrient fields                                  | `NutrientEditor`, `NumberField` (existing)                                                   | Unchanged; their values come from the draft                                                 |
| Storing, patching, reading, dropping an editor draft | **new, not UI:** `db/editorDraft.ts` (generalised from `mealDraft` and `trainingDraft`)      | One mechanism for three editors instead of a third copy                                     |
| Loading a draft, stale drop, conflict, the form key  | **new, not UI:** `hooks/useEditorDraft.ts` (generalised from `MealEditor`, `TrainingEditor`) | The loader is written twice today, nearly line by line                                      |
| The leave rule (blocker, ways that keep the draft)   | **new, not UI:** `hooks/useDraftLeave.ts` (generalised from the three `shouldBlockFn`)       | Three copies today with small differences                                                   |
| The photos of a logged group                         | `PhotoStrip` (existing; `removable` per photo)                                               | Only the data rule changes                                                                  |
| The group's picture in the diary row and day image   | `SavedPicture` (existing)                                                                    | Only which photo id it gets changes                                                         |
| Which photo a group shows                            | **new, not UI:** `groupPicture()` in `packages/shared/src/diary.ts`                          | Four places compute it by hand today                                                        |

No new UI building block. The three new modules are logic; they need no gallery entry and no lookup row. The lookup
row "Unsaved changes" gets one clause (see the doc changes of block P1-3).

**Families and twin tests.** P1: the editors of saved things (meal editor, training editor, own food editor); twins
`test/editor-heads-twin.test.tsx`, `test/editor-photo-twin.test.tsx`, `test/name-title-twin.test.tsx`, and a new
`test/editor-draft-twin.test.tsx` that replaces the per page discard tests. P2: the logged groups (meal group,
training package); twins `test/group-rows-twin.test.tsx`, `test/group-analyse.test.tsx`, and the list of remaining
differences at the top of `test/editor-photo-twin.test.tsx`.

## P1. The own food editor joins the editor family

### How the three editors differ today

| Aspect                    | Meal editor (`MealEditor.tsx`)                                                                                                  | Training editor (`TrainingEditorPage.tsx`)                                                      | Own food editor (`CustomFoodPage.tsx`)                                                                                                                                     |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Draft storage             | `kv` `mealDraft:<id>`, picked photo `mealDraftPhoto:<id>`; written through on every commit (`patchMealDraft`, one transaction)  | `kv` `trainingDraft:<id>`, `trainingDraftPhoto:<id>`; `patchTrainingDraft`, same code           | None: nine `useState`s plus `newPortion`, label note, flash, `touched`                                                                                                     |
| New record                | `startNewMeal` mints an id and an `isNew` draft before navigating; `newMealPlaceholder` stands in for the record                | `startNewTraining`, `newTrainingPlaceholder`, same                                              | The literal id `new` in the URL; prefill from search params (`name`, `barcode`, `copy`, `label`)                                                                           |
| Dirty rule                | `isDirty(draft, meal)` (name, items, photo, cooked weight; a new one against the placeholder, so a paste counts from its start) | `isTrainingDirty`, for a new one `isNewTrainingDirty` (against `pasted` or empty)               | `JSON.stringify` of the whole form against the same string at mount (`openedKey`)                                                                                          |
| "Speichern" enabled       | `(isNew or dirty) and items`; asks the name of a new one                                                                        | Same, plus no invalid open duration                                                             | New: always; stored: only while changed. A refused value shows its error on the tap (`touched`)                                                                            |
| Discard dialog            | `DiscardDialog`; "Verwerfen" clears the draft; save off without items or name                                                   | Same                                                                                            | `DiscardDialog`; "Verwerfen" only leaves (nothing to clear); save off while a value is refused or the name is missing                                                      |
| Ways that keep the form   | `/add?into=meal:<id>` (ingredient search) does not block                                                                        | `/exercise` and `/sport/*` with `into=training:<id>` do not block                               | Only a URL change on the same path (dropping `?label=1`); scanner and label camera are overlays on the page                                                                |
| Untouched new record left | Draft cleared in `shouldBlockFn`, nothing stored                                                                                | Same                                                                                            | Nothing to clear                                                                                                                                                           |
| Conflict                  | `baseUpdatedAt`; a stale clean draft is dropped, a stale dirty one shows `ConflictBanner`                                       | Same, read in one transaction with the record                                                   | None: the form is keyed by the food id and ignores a sync change; "Speichern" writes its fields over it (`upsertRecord`), the other device's change is lost without a word |
| Pin following             | Not needed (a meal pin is a `pins` record, `updatedAt` stays)                                                                   | `followTrainingDraft` moves `baseUpdatedAt`, `formBase` keeps the form mounted (pin is a field) | Not needed (a food pin is a `pins` record)                                                                                                                                 |
| Paste on the list         | `startNewMeal(db, mealPaste(clip))`: `pasted` is the start, an untouched paste leaves without a question and saves at once      | `startNewTraining(db, trainingPaste(clip))`, same                                               | `/custom-food/new?copy=<foodId>`: the source is read live (`getFood`), badge „Kopie von „<Name>““                                                                          |
| Photo                     | `DraftPhoto` (bytes in `kv`, stored on "Speichern")                                                                             | `DraftPhoto`, same                                                                              | None (`customFoods` has no photo field)                                                                                                                                    |
| Name question on save     | `useNameAsk('Meal speichern')`                                                                                                  | `useNameAsk('Training speichern')`                                                              | `useNameAsk('Lebensmittel speichern')`, after the refused values                                                                                                           |
| Remove a part             | `useRemoveWithUndo`, „„…“ entfernt“                                                                                             | `useRemoveWithUndo`, „„…“ entfernt“                                                             | Own toast set in the page, „„…“ gelöscht“                                                                                                                                  |
| A reload                  | Opens the draft as left (also a new meal, its id is in the URL)                                                                 | Same                                                                                            | Everything typed is gone; a new food is filled again from the URL (name, barcode, copy), a label reading is lost                                                           |
| "Werte korrigieren"       |                                                                                                                                 |                                                                                                 | Food page ⋯ `link` to `/custom-food/new?copy=<id>&date&meal&dm&into`; after saving "Speichern und eintragen" opens the new food's page to log                              |

The rule "Speichern is off while nothing changed" is already the family rule for a stored record (meal and training
editors do the same); it stays. What is missing is the draft behind it.

### Proposal

**One draft store for the three kinds.** `db/editorDraft.ts` (free of `@/` imports) holds what `mealDraft.ts` and
`trainingDraft.ts` write twice today:

```ts
interface EditorDraftBase<P> {
  id: string; // mealId, templateId, food id
  isNew?: true;
  baseUpdatedAt?: number;
  formBase?: number; // only a kind whose pin is a field (training) ever sets it
  pasted?: P; // what a new draft started with (paste, copy, prefill)
}
function draftStore<D extends EditorDraftBase<unknown>>(kind: {
  key: string; // 'mealDraft', 'trainingDraft', 'foodDraft'
  photoKey?: string; // 'mealDraftPhoto', 'trainingDraftPhoto'; none for food
  idOf: (d: D) => string;
  normalize?: (raw: unknown) => D; // old shapes (training: `pinned`, missing `photo`)
}): {
  read;
  write;
  patch;
  clear;
  readPhoto;
  setPhoto;
  follow;
  isStale;
};
```

Shared: the `kv` key scheme, `patch` in one transaction over the stored draft, the photo bytes key, `clear` of both
keys, `isStale`, `follow(before, after)` (today `followTrainingDraft`), and `startNew(start)`. Per kind and kept in
its file: the draft fields, `fromRecord`, the placeholder, `isDirty` (against the record or `pasted`), and the save
(`saveMealDraft`, `saveTrainingDraft`, new `saveFoodDraft`), because each writes a different table with its own
checks. The keys stay `mealDraft:<id>` and `trainingDraft:<id>`, so drafts stored before the update open as before.
`mealDraft.ts` and `trainingDraft.ts` keep their exported names as thin wrappers until the callers are moved (the API
tests import `db/*`).

**One loader and one leave rule.** `hooks/useEditorDraft.ts` is the part of `MealEditor` and `TrainingEditor` above
the form: read record, draft and picked photo in one transaction, drop a stale clean draft, report a conflict
(`reload`, `keep`), and the form key (`formBase`, or the record version a form without a draft was mounted on). It
takes `isDirty` and a `version(record)` (today `trainingFormVersion`; the meal uses `updatedAt`). `hooks/useDraftLeave.ts`
is the `shouldBlockFn` of all three: `leaving` ref, the paths that keep the draft (per kind: `/add` with `into`,
`/exercise` and `/sport/*` with `into`, for food none), clearing an untouched new draft, and the props of
`DiscardDialog` ("Verwerfen" clears). Draft groups and packages (`groupDraft.ts`, `trainingGroupDraft.ts`) could move
onto the same store later; not in this plan.

**The food draft** (`db/foodDraft.ts`, key `foodDraft:<id>`, no photo key):

```ts
interface FoodDraft extends EditorDraftBase<FoodStart> {
  name: string;
  brand: string;
  barcode: string; // as typed, digits checked on save
  unit: 'g' | 'ml';
  mode: 'per100' | 'perPortion';
  servingGrams: number | null;
  nutrients: NutrientFormState; // the ten values plus kcalAuto, kjAuto, sodiumAuto
  portions: Portion[];
  newPortion: { label: string; grams: number | null }; // the half typed row survives too
  copyOf?: { id: string; name: string }; // the badge „Kopie von „<Name>““
  labelNote?: string | null; // the model's note, shown until saving
  fromLabel?: true; // the label tile turns into the small button
}
```

- **Numbers and errors.** The draft holds only what `NumberField` hands out (`number | null`); a text that does not
  parse never leaves the field (its `deferError` line, as today). Validation errors are never stored: `nutrientError`,
  the serving size and the barcode length are computed from the draft on every render. `touched` (show the errors
  after the first "Speichern") stays in memory, so a reload opens without red lines, as the meal editor does. The
  pure logic stays in `features/foods/customFoodForm.ts`; `NutrientFormState` is plain data and goes into `kv` as it
  is. The flash of filled fields stays in memory.
- **Dirty.** `isFoodDirty(draft, start)` compares the fields above (not `newPortion`, `labelNote`) against
  `fromFood(existing)` or, for a new draft, against `pasted` (the prefill: copy, name or barcode from the search),
  with the same normalisation the page uses today. A label reading counts as a change, as today.
- **New food and the copy route.** `/custom-food/new` becomes an entry: it reads its search (`name`, `barcode`,
  `copy`, `label`, plus `date`, `meal`, `dm`, `into`, `from`), calls `startNewFood(db, start)` (mints the id, writes the
  `isNew` draft with `pasted` and `copyOf`; a copy reads its source once with `getFood`) and replaces the URL with
  `/custom-food/<id>` keeping `date`, `meal`, `dm`, `into`, `label`. Every link into the editor stays a real link
  (search "Eigenes Lebensmittel anlegen", the scan page, "Neues Lebensmittel", the food page's "Werte korrigieren",
  the list paste), and `?copy=` keeps working for every caller. A reload of `/custom-food/<id>` opens the draft; the
  badge reads `copyOf` from the draft, not the URL. A new food has no record, so `CustomFoodPage` shows the editor
  while an `isNew` draft exists (the model: `MealPage`); an id with neither record nor draft is `NotFoundPage`.
- **Barcode and scanner.** The scan page's "anlegen" and "Etikett fotografieren" go through the entry with
  `barcode` (and `label=1`); the label camera opens once and `label` leaves the URL as today. Inside the editor the
  scanner and the label camera stay overlays (`BarcodeScanSheet`, `LabelCaptureSheet`); their result is one `patch`
  (the label: all fields, `labelNote`, `fromLabel` together). A reload while an overlay is open closes the overlay and
  keeps the draft.
- **"Speichern" and "Speichern und eintragen".** `saveFoodDraft(db, draft, fields)` writes the record through
  `upsertRecord` (fields over the stored record, as today) and clears the draft in one transaction; the page builds
  `fields` with `toNutrients` as today. The log target stays in the URL (`date`, `meal`, `dm`, `into`), so after a
  reload "Speichern und eintragen" still opens the new food's page to log. Deleting clears the draft too.
- **Conflict.** `baseUpdatedAt` is the food's `updatedAt`; `ConflictBanner` above the form as in the twins. A food pin
  is a `pins` record, so nothing follows a pin; the kind sets no `formBase`.
- **Portions.** The red trash goes through `useRemoveWithUndo` on `draft.portions` (the lookup table already says so),
  the page's own toast set goes. Toast „„…“ entfernt“ like every part of an editor (open question Q3).
- **Photo.** None: `customFoods` has no photo field and the editor shows no photo card (open question Q4).

### Risks

- **Write rate.** The food form writes on every keystroke of ten number fields. `patch` is a small `kv` transaction
  per change, as the meal name already does; no debounce, or a late write could undo a newer one.
- **Old meal and training drafts.** The keys and shapes stay; `normalize` keeps the training draft's old fields
  readable. A test reads a draft written by the old code.
- **Orphaned new food drafts.** An `isNew` draft whose page was closed by killing the app stays in `kv` (as meals and
  trainings today). The entry always mints a new id, so it is never shown again by itself. Not cleaned in this plan.
- **Two tabs.** Two windows on one food share one draft (as meals). Accepted, the same as the twins.
- **Lint and React Compiler.** Moving the loader into a hook must keep "no setState in effects" (the training
  loader's `mounted` state is set during render on purpose; it moves unchanged).

### Effort

Three fresh sessions: the shared store and hooks with meal and training moved onto them (no behaviour change), the
food draft with the entry route, and the docs and E2E adaptations. About two thirds of the work is moving code; the
food part is the new code.

### Tests

- New `test/editor-draft-twin.test.tsx`, one loop over meal, training and own food: a change survives a remount
  (reload) and leaving through the router and coming back; an untouched new record leaves without a question and
  leaves no `kv` key; a pasted or copied start saves at once and counts changes from its start; "Verwerfen" clears
  the draft; the save of `DiscardDialog` is off without a name or with a refused value; a change of the record on
  another device with a dirty draft shows `ConflictBanner` ("Neu laden" drops the draft, "Meine Änderungen behalten"
  moves the base), a clean stale draft is dropped silently. It takes over `custom-food-discard.test.tsx` and
  `training-editor-discard.test.tsx` (their cases move into the loop).
- `editor-heads-twin.test.tsx`: the pin of a stored food with an edited draft acts at once, no conflict, "Verwerfen"
  keeps it (the loop already has two kinds; the food joins it).
- `editor-photo-twin.test.tsx`: unchanged; its header lists "the own food has no photo" as a remaining difference with
  the reason.
- `name-title-twin.test.tsx`: the renamed food survives a remount.
- `custom-food-portions.test.tsx`: portions through `useRemoveWithUndo`, undo after a remount is gone (the toast
  closes with the form).
- `saved-lists-paste-twin.test.tsx`: the food paste lands on `/custom-food/<id>` with an `isNew` draft and the badge.
- A `db` test for `foodDraft` (start, patch, dirty, save clears, old meal and training drafts still read).
- E2E to adapt (the URL is no longer `/custom-food/new` after the entry): `e2e/lists-paste.spec.ts`,
  `e2e/food-search.spec.ts`, `e2e/routeList.ts`, and the others that open the editor (`diary-swipe`, `row-titles`,
  `lists-swipe`, `row-boxes`); a new step in `food-search.spec.ts`: type a name and a value, reload, both are there.

### Open questions (recommendation first)

- **Q1. How a new food gets its id.** Recommended: the entry route `/custom-food/new` mints the draft and replaces the
  URL, so all six links stay links and `?copy=` keeps working. Alternative: every caller calls `startNewFood` before
  navigating (the meal and training way); more callers to change, and the food page's "Werte korrigieren" would stop
  being a preloaded link.
- **Q2. The half typed "Neue Portion" row.** Recommended: in the draft, so every typed input survives. Alternative:
  memory only.
- **Q3. The portion toast.** Recommended: „„…“ entfernt“ through `useRemoveWithUndo`, like every removed part of an
  editor. Alternative: keep „„…“ gelöscht“ (then the hook needs a word parameter).
- **Q4. A photo for own foods.** Recommended: not now (a synced field and a server column; nothing asks for it).
- **Q5. Group and package drafts on the same store.** Recommended: later, in its own plan; their save and follow
  rules differ more.

## P2. The photo of a logged group

**Status (2026-12-21).** The owner's rule replaces the stand-in below: what is logged is logged. A logged group keeps
its photos, ingredients and amounts for good; a later change or deletion of the saved meal never reaches it; its photo
is edited on the group only. Implemented: `logItems` (every way of logging a saved meal) writes the meal's photo of
that moment into the group's own list (`[]` without one), the pin of a group and "Als Meal speichern" keep the
group's photos as its own, and `adoptGroupPhotos` (`db/groupPhotos.ts`, after a sync) writes the picture of an older
group without a list as its own once. `groupPicture` stays the one rule; its stand-in now only covers a training
package (no photo field on `exerciseEntries`: owning it needs a new synced field, open) and an older meal group until
its device adopted the photo. Photos stay loadable: server and device cleanup keep every photo a diary entry names.
Q4 and Q6 below are superseded (a group's picture never follows its meal); Q1, Q2, Q3 and Q5 stand. Rules in
`docs/features/diary.md`.

Since `2026-12-trainingsfotos-eigene-bilder.md` a deleted saved meal stands in for an older group too (against Q4), and
a training package has its own photo list (the reason given in Q5 is gone; its page has the same photo area since).

### Where it is decided today

The same fallback is written in four places, each as "the group's first photo, else the saved meal's current photo":

- `features/diary/DiaryGroupPage.tsx` (`stored`): `own.length ? own without removed : meal?.photoId ? [meal.photoId]
: []`; the meal photo is `removable: false` in the `PhotoStrip`. `meal` is read also when deleted.
- `db/groupDraft.ts` `writeGroup`: removing photos writes `photoIds: null, photoId: null` when none is left; adding a
  photo to a group that showed the meal photo keeps that photo as its first own one.
- `features/diary/MealCard.tsx` (`MealGroupRow photoId`): `entries[0].photoId || mealInfo.photoId` (also a deleted
  meal), `SavedPicture kind="meal"` while there is a photo or a live saved meal.
- `features/diary/share/DayShareImage.tsx` and `shareDay.tsx` (preload): the same expression.

`photoIds: null` means two different things: "an old record or a group logged from a meal without a photo" and "the
person removed every photo". `photoIdsOf` answers `[]` for both, so every reader falls back.

### Every state today

| State                                                                                         | Group page photo area                                                                                              | "Analysieren" in the ⋯                                                               | Diary row                                                      |
| --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------ | -------------------------------------------------------------- |
| Own photos (an analysis, or logged from a meal with a photo: `[photoId]`)                     | `PhotoStrip`, every photo with X, "+"                                                                              | "Neu analysieren" with all, `ReanalyzeDialog`                                        | First own photo, `PhotoCount` from 2                           |
| From a saved meal with a photo, none of its own (old record, or the meal got its photo later) | `PhotoStrip` with the meal's current photo, **no X**                                                               | "Neu analysieren" analyses the meal's photo                                          | The meal's current photo                                       |
| After removing all own photos, saved meal with a photo                                        | In the draft: the dashed "Foto aufnehmen oder wählen"; after "Änderungen übernehmen": the meal's photo again, no X | In the draft "Analysieren" (sheet); after saving "Neu analysieren" of the meal photo | The meal's photo again                                         |
| After removing all own photos, no saved meal or one without a photo                           | Dashed "Foto aufnehmen oder wählen"                                                                                | "Analysieren" opens `PhotoCaptureSheet`                                              | Cutlery placeholder with a live meal, else the title icon only |
| An analysis group saved as a meal (meal photo = first analysis photo), all removed            | As the row above with a photo: the same picture the person removed comes back                                      | "Neu analysieren" of that picture                                                    | That picture                                                   |
| Training package (twin)                                                                       | No photo area at all                                                                                               | None (no analysis)                                                                   | The saved training's current photo while it exists, else none  |

### One rule for the family

> A logged group shows its own photos. While it has never had a photo list of its own, the current photo of its
> live saved meal or training stands in, as a photo like any other: with the X on the group page. Removing the last
> photo, own or standing in, leaves the group without a photo for good.

Data, no schema change: `foodEntries.photoIds` is already `string[] | null` (Zod `max(10).nullable()`, a `jsonb`
column), so an empty array is valid on the wire and in PostgreSQL. `writeGroup` writes `photoIds: []` and `photoId:
null` when the last photo goes ("removed, show nothing"); `null` keeps meaning "never had a list" (stand-in allowed).
An old app version reads `[]` through `photoIdsOf` as no photos and its row still falls back until it updates; that is
harmless.

- **One helper.** `groupPicture(first, saved)` in `packages/shared/src/diary.ts` returns `{ ids, standIn }`: the own
  ids when `photoIds` is an array (also empty) or `photoId` is set; else `[saved.photoId]` when `saved` is live and has
  a photo (`standIn: true`); else `[]`. Group page, `writeGroup`, `MealCard` and the day image call it; nothing else
  computes the fallback. The package row takes the same helper with the training (it never has own photos).
- **Group page.** The stand-in is `removable: true`; its X writes it into `removedPhotoIds` like an own photo, and
  `writeGroup` treats a removed stand-in like a removed own photo (today it filters `removedPhotoIds` by the own ids,
  so removing the stand-in would do nothing). Adding a photo while the stand-in shows keeps it as the first own photo
  (as today). No badge, no line saying whose photo it is (no explanation texts; open question Q1).
- **Only a live saved meal stands in.** Today a deleted meal's photo still shows; the package row shows the training's
  photo only "while that training exists". The rule takes the package's side.
- **Copy, paste, suggestions.** A photo-less group (`[]`) stays photo-less when copied: the clipboard keeps the raw
  `photoIds` (`string[] | null`, device `kv`, not synced) and `logItems` writes `[]` for a group when given `[]`
  instead of turning it into `null`. Suggestions ("Zuletzt") the same.

### "Analysieren" in each state

| State                                | The ⋯ item                                                        | What it sends                                     |
| ------------------------------------ | ----------------------------------------------------------------- | ------------------------------------------------- |
| Own photos                           | "Neu analysieren", `ReanalyzeDialog` (unchanged)                  | All own photos plus the draft's new ones          |
| Stand-in photo                       | "Neu analysieren", the dialog says „das Foto“ (unchanged wording) | The stand-in: what the page shows is what is sent |
| No photo (never had one, or removed) | "Analysieren" opens `PhotoCaptureSheet` ("Analysieren (N Fotos)") | The photos taken; they join the draft             |

Cost: every run is one Claude call through `aiGate` (`AI_BUDGET_DAY_USD`, `AI_BUDGET_MONTH_USD`), no cost line on this
page (unchanged). Analysing a stand-in is the one case where the picture may show the meal as saved rather than as
eaten; the dialog is asked before every run, so no call happens without a tap. The rule does not add calls: today the
stand-in is analysed too, only without a way out.

### Diary row thumbnail

From `groupPicture`: the first own photo (with `PhotoCount` from 2), else the stand-in, else, for a group of a live
saved meal, the cutlery placeholder of `SavedPicture` (it says "saved"), else no picture and the title icon (camera or
meal sign) as today. The day image draws the same.

### Effort and risks

One fresh session: the helper, four call sites, `writeGroup`, clipboard and `logItems`, tests and docs. Risks: a
reader missed (search for `photoIdsOf(` and `.photoId ||` in `features/diary`, `db/clipboard.ts`, `db/suggestions.ts`,
`db/entries.ts`); old devices show the stand-in until they update; the device prune (`pruneLocalPhotos` in `db/photos.ts`)
counts every photo a meal, training or entry names, so a removed stand-in stays (the meal still names it).

### Tests

- `packages/shared` unit test of `groupPicture`: own list, `[]`, `null` with a live meal photo, deleted meal, meal
  without photo.
- `test/group-analyse.test.tsx`: a group with a stand-in shows it with an X; removing it and "Änderungen übernehmen"
  writes `photoIds: []`; the page then has the dashed add row and the ⋯ "Analysieren" (sheet), also after a remount.
- `test/group-rows-twin.test.tsx`: the meal group row and the package row take their picture from the same helper; a
  deleted saved meal or training gives neither row its photo.
- `editor-photo-twin.test.tsx`: difference 1 stays (a package has no photo area), worded with the rule.
- Clipboard: copying and pasting a photo-less group keeps `photoIds: []`.
- `apps/api/test/sync.test.ts`: round trip of `photoIds: []` (stays `[]`, not `null`).

### Open questions (recommendation first)

- **Q1. Mark the stand-in?** Recommended: no mark; it is a photo with an X like the others (the owner's rule: same
  thing, same look, no explanation). Alternative: a `PhotoBadge` "Meal" on it with its own way to hide it; a second
  look for one photo.
- **Q2. Analyse the stand-in?** Recommended: yes, what is shown is analysed; the person removes it first to choose
  another photo. Alternative: "Analysieren" always asks for a photo while only a stand-in shows (a rule the person
  cannot see).
- **Q3. A copied photo-less group.** Recommended: stays photo-less. Alternative: a paste counts as a new logging and
  the meal's photo stands in again.
- **Q4. Only a live saved meal stands in.** Recommended: yes, like the package row. Alternative: keep showing a
  deleted meal's photo (today), which the package twin does not do.
- **Q5. The package page.** Recommended: keep it without a photo area (a package has no photo field; adding one is a
  schema change nothing asks for); the difference stays listed in `editor-photo-twin.test.tsx`.
- **Q6. A group logged from a meal without a photo, the meal gets one later.** Recommended: the new photo stands in
  (the group never had a list; today's behaviour) and can be removed for good.

## Implementation blocks (one fresh session each)

**P1-1. Shared draft store and hooks, meal and training moved.** `db/editorDraft.ts`, `hooks/useEditorDraft.ts`,
`hooks/useDraftLeave.ts`; `mealDraft.ts` and `trainingDraft.ts` on the store (same keys, exported names kept),
`MealEditor` and `TrainingEditor` on the hooks. No behaviour change: every existing test stays green. New
`test/editor-draft-twin.test.tsx` with the two kinds, and a test that reads drafts written by the old code. Read
`docs/data-layer.md` first (no `@/` in `db`).

**P1-2. The own food draft.** `db/foodDraft.ts` (`FoodDraft`, `fromFood`, `startNewFood`, `isFoodDirty`,
`saveFoodDraft`), the entry route for `/custom-food/new`, `CustomFoodPage` on the store and hooks (every `setState` of
the form becomes a `commit`), `ConflictBanner`, portions through `useRemoveWithUndo`. Extend the twin test to three
kinds; adapt `custom-food-discard`, `custom-food-portions`, `name-title-twin`, `saved-lists-paste-twin`,
`editor-heads-twin` (move the discard cases into the twin test and delete the old files). Lint each file right after
writing it.

**P1-3. Docs and E2E.** `docs/features/meals-and-foods.md` (own food editor: the device draft, the entry route, copy;
the list paste), `docs/data-layer.md` (one line: editor drafts through `db/editorDraft.ts`), the lookup row "Unsaved
changes" in `docs/design-system/dialogs-and-layers.md` ("an editor of a saved thing keeps its draft on the device: `useEditorDraft`,
`useDraftLeave`"), the E2E specs named under P1 "Tests". Run the custom food E2E specs only when no other session runs
E2E.

**P2-1. One picture rule for logged groups.** `groupPicture` in `packages/shared/src/diary.ts`; `DiaryGroupPage`
(stand-in removable), `writeGroup` (`[]` on the last removal, a removed stand-in counts), `MealCard`, `DayShareImage`
and `shareDay`, `ExerciseCard` (same helper), clipboard raw `photoIds`, `logItems` keeps `[]`. Tests as listed under
P2. Docs: `docs/features/diary.md` (group row picture, group editor photos), `docs/sync.md` if it describes
`photoIds` (the meaning of `[]`), the header of `editor-photo-twin.test.tsx`. Read `docs/sync.md` and
`docs/data-layer.md` first. Independent of P1; can run before it.
