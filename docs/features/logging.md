# Logging food: the add menu, the food page, quick entry, the camera and search targets

Food is logged from one page, the camera page (`/photo`, head "Eintragen" like every logging page): a camera for plate photos and barcodes, with buttons to
type values ("Eingeben") or search ("Suchen"). The tab bar's "+" opens a sheet that decides day and meal; "Essen
eintragen" in a meal's ⋯ goes straight to the food page for that meal. The same search and editors can also add to a saved meal, an
AI review or a diary group instead of the diary ("into" targets).

Paths are relative to `apps/web/src` unless they start with `apps/`, `packages/` or `docs/`. The AI side of an
analysis is in [`ai-analysis.md`](ai-analysis.md), where a flow returns to afterwards in [`navigation.md`](navigation.md).

## Add menu (tab bar "+")

- One `AddSheetProvider` in the signed-in layout, `useAddSheet().open({ date })`; tiles "Gewicht eintragen", "Essen
  eintragen" (middle, primary), "Training eintragen".
- Without a chosen meal the sheet asks `logTargetFor` (`lib/meals.ts`, pure; the caller passes `newMealSlot` from
  `readNextMeal`) for day and meal:
  - the meal of the youngest entry while it is at most `NEW_MEAL_GAP_MS` (30 minutes) old (its current meal, also
    after a drag to another one);
  - over the start of the day (`dayStartHour`) the entry made before it for that day (the diary of yesterday opens
    afterwards);
  - else `dm: 'new'`, a new meal with the next name.
  - Waiting analyses count like entries. On another day than today the youngest entry made for that day counts.
- "Essen eintragen" of a meal (its ⋯) always wins.

## The food page `/photo`

- No other head actions. The right end of its header names the meal (`components/HeaderMealPicker.tsx`: name and time, or
  "Neu"). A tap opens a dropdown with the meals of the day (with their time), a separator and every name a new meal
  can get that the day does not have yet (`MealNameItems`, the same names in the same order as the name picker of a
  diary meal): the automatic name (`nextMealName`) first and chosen while nothing else is, the standard names, the
  own names, "Eigener Name" (a typed name is kept for the pickers, `listMealName`). The pick applies to everything
  the page does (photo, form, search, barcode), and is written into the URL of the step that shows (`replace`):
  `dm=new` and, for a name other than the automatic one, `mn=<name>`; every link of the flow carries `mn` on
  (search rows, scanner, own food, "Meal eintragen"), an analysis queued with it begins its meal with that name, and
  the review keeps a pick in its draft (`newMealName`). `readMealChoice` shows the picked name, `prepareMealTarget`
  writes it. The same picker stands at the right end of the head of the food search (`/add`), and left of
  the ⋯ on the AI review, the food page, "Meal eintragen", `/entry` and `/quick-add` (plan
  `2026-12-koepfe-ein-menue.md`, H7): on the food page and "Meal eintragen" a pick goes into the URL
  (`useMealPickInUrl`, `replace`) and changes where this log lands; on `/entry` and `/quick-add` it moves the entry
  on "Änderungen übernehmen" (`updateFoodEntry` / `saveQuickEntry` with a `MealRef`: `prepareMealTarget` before the
  transaction, `placeMovedEntry` inside; a new meal's name goes in the `MealRef`), and the toast „„…“ geändert“ takes values and
  move back together. On the diary group page the picker
  shows the meal the group is in and a pick moves the whole group at once (see [`diary-meals.md`](diary-meals.md)).
  No picker with `into`, none on the package page (trainings are in no diary meal) and none on `/entry` or
  `/quick-add` of a part of a group (a group moves only as a whole: by dragging its row or on its page).
- Every footer button that logs reads exactly "Eintragen" (camera form, food page, "Meal eintragen", the review,
  "Training eintragen", the sport page): no kcal, no meal name. Every footer that adds to a meal, a diary group, an
  analysis or a training (`into`) reads exactly "Hinzufügen". "Speichern und eintragen" (a new own food; with `into` "Speichern und hinzufügen") and the edit
  footers ("Änderungen übernehmen") stay as they are. `test/log-target-twin.test.tsx` holds them.
- Under the camera sit two buttons, "Eingeben" and "Suchen" (`/add`, pushed).
- "Offene Analysen (N)" below the buttons is collapsible (closed by default, `ft:photo:queueOpen`,
  `features/ai/QueueList.tsx`). Rows are discarded by swipe or their trash icon, with undo; a failed one has the text
  link "Wiederholen".
- Plate photos show a preview (`PhotoPreview` in `PreviewStep.tsx`: `PhotoStrip`; "+" opens `PhotoCaptureSheet` for
  further plates, courses or a label, up to `MAX_ANALYSIS_PHOTOS`; the library takes several files). They go to the AI
  only on "Analysieren (N Fotos)", in one call (`analyzePhotos`).
- The header back button in the preview drops the photos and shows the camera again (`Page onBack`). Browser or iOS
  swipe back leaves the page and loses them (accepted).
- While the analysis runs, back goes to the diary, and any way out calls `leaveAnalysis`: the item becomes `deferred`
  and is logged by itself. The review opens only while the person waits on the page (refs `waiting`/`gone` in
  `usePhotoFlow`; never navigate after an await otherwise).
- Files (`features/ai`): `PhotoPage.tsx` (route: search params, header meal, step switch, footer), `usePhotoFlow.ts`
  (shots, form entry, waiting for an analysis), `CameraStep.tsx`, `PreviewStep.tsx`, `QueueList.tsx`,
  `ReviewStep.tsx` (`ResultEditor`, `ReviewRow`), `types.ts` (`CapturedShot`, hint chips).

- `/entry` computes with the values the entry was logged with (`per100` of the entry), never with those its food has by
  now: a changed amount or meal does not bring in a changed food.

## Quick entry ("Eingeben")

- "Eingeben" opens one form (search param `form`, a history step of its own; `features/foods/QuickEntryFields.tsx`:
  "Was hast du gegessen?", calories, macros; no meal field, the header has it).
- The calories follow the macros with the EU label formula until typed over (`ComputedValueField`; "Berechneten Wert
  verwenden" resets; `quickEntryMacroKcal`/`quickEntryFrom`).
- Values alone give "Eintragen" (`logQuickEntry`: a plain entry with source `quick`, the full text in the synced
  `foodEntries.note`, the diary title its first line cut at a word boundary, `quickEntryTitle` in shared;
  "Schnelleingabe" without a text).
- A text alone gives "Analysieren" (`enqueueDescription`, `textOnly`, the same review; its hint field is labelled
  "Beschreibung der Mahlzeit").
- Both give both buttons, "Eintragen" as the main one; the typed values (kcal only when typed, never the computed
  ones) go to the AI as a clue (`AiQueueItem.typed`, form field `typed` of `/api/ai/analyze`, one line in
  `userPrompt`; the review shows what the AI found).
- "Analysieren" is missing only when the AI is off on the server; offline the description is queued. The review
  replaces the form step in the history.
- What is typed here stays as a draft on the device (`features/foods/quickDraft.ts`, `kv` `quickDraft`, one per device, never
  synced, not counted as unsaved work by `db/localOnly.ts`): back in the form, also after a reload, it shows again, and
  leaving asks nothing. Day and meal are not part of it; they come from where the form is opened now.
  - It expires like the clipboard, `CLIPBOARD_TTL_MS` (30 minutes) after its last change (`changedAt`); opening the form does
    not extend it. Reading never writes, `pruneQuickDraft` removes an expired one when the page opens. The age counts only when the
    form opens: what stands in the open form is never taken away.
  - It goes with "Eintragen", as soon as "Analysieren" has queued it (then it waits under "Offene Analysen"), when the
    fields are emptied, and with "Entwurf löschen" at the foot of the card (`CardActions`, only while something is typed):
    the form is empty at once, the toast "Entwurf gelöscht" has "Rückgängig"; something typed since stays
    (`test/quick-draft.test.tsx`).
- `/quick-add` only edits a quick entry (same fields, full text, "Änderungen übernehmen", no analysis; the head's
  picker moves it to another meal). Without `entryId` it redirects to `/photo?form=1`. Its head is [picker] [⋯
  Anpinnen, separator, "Eintrag löschen"]: the pin item (`entryPin`) saves the entry as an own food and pins it, as the diary row's swipe; an entry that
  is no quick entry any more (pinned here or elsewhere) redirects to its food page `/entry/$entryId`, unless the
  form holds changes: then it stays and saves them as the one portion of that food ([`navigation.md`](navigation.md)).
- Copies of a quick entry keep the note (`entryToItem`: clipboard, "Wie gestern", suggestions); ingredients of a meal
  or group never carry one.

## Camera

- The taps that open `/photo` (add sheet tile, "Essen eintragen" of a meal's ⋯) call `warmUpCamera()` (`components/cameraWarmup.ts`) before
  navigating, so iOS starts the camera during the page change. The scanner takes the stream with `takeWarmStream()`
  (both ask with `cameraConstraints()`); an unused stream stops after 3 s.
- Otherwise the camera never runs without a visible picture (keeping it alive was rejected).
- The video fades in on the first frame; shutters wait for `onReady`.
- An ended track restarts the camera once while the page is visible (`MAX_CAMERA_RESTARTS`); a second end shows the
  error panel; mute is ignored. The permission text depends on the platform (`permissionText`).
- `PhotoCaptureSheet` counts shots before the await (`reserved`, `taking`), so quick taps never exceed the limit.
- Focus (`components/cameraFocus.ts`, only through what the track reports, so nothing changes on the iPhone):
  `focusMode: 'continuous'` when offered; with `pointsOfInterest` a tap on the picture focuses there (`focusAt`,
  `coverPoint`, back to continuous after `FOCUS_HOLD_MS`) with a short `.focus-ring`.
- With several back cameras the scanner writes one line per camera label into the error log (source `camera-info`,
  `ft.cameraInfo`). When Chrome labels them "camera2 N, facing back" and runs another than the lowest N, it restarts
  once with that one (`pickMainCamera`), remembered in `ft.camera.main` and sent as an ideal `deviceId` by
  `cameraConstraints()`.
- No zoom button (rejected).

## Search and editors with a target ("into")

- `?into=meal:<id>` / `ai:<localId>` / `group:<groupId>` (its day is `date`) on `/add`, `/food/$foodId`, `/scan`,
  `/custom-food/$id` and `/meals/$mealId` adds to a saved meal, an AI review or a diary group draft instead of the
  diary (`lib/into.ts`; return via `rememberIntoStart`/`returnFromInto`; what each target does with the ingredients:
  `features/meals/addToTarget.ts`).
- `?into=log:<mealId>:<visit>` adds to a saved meal while it is logged, for that entry only
  ([`meals-and-foods.md`](meals-and-foods.md)); its day and diary meal stay in the URL (`date`, `meal`, `dm`).
- With one of these targets `/add` also offers "Barcode scannen" (`/scan` with the same `into`) and "Foto aufnehmen"
  (`IngredientPhotoSheet`, [`ai-analysis.md`](ai-analysis.md#ingredients-from-a-photo)), so "Zutat hinzufügen" of every
  such editor reaches both; a shopping list has neither.
- On `/meals/$mealId`, `MealAddView` adds the saved meal's kept, scaled ingredients one by one via
  `addItemsToMealDraft` / `addItemsToGroupDraft` / `addFoodsToDraft` / `addItemsToMealLog`; the meal being edited or logged is not listed.
- With a target `/food/$foodId` and `/meals/$mealId` show no picker and no "Bearbeiten"; the item "Anpinnen" of
  their ⋯ stays: it pins the food or the meal for the searches and adds nothing.
- `into=training:<id>`, `into=tlog:<id>:<visit>` and `into=tgroup:<groupId>` belong to trainings ([`trainings.md`](trainings.md)); the
  router accepts them only on `/exercise` and `/sport`, the food search parses with `parseFoodInto`.
- `into=shopping:<id>` puts names on a shopping list and exists on `/add` alone ([`shopping.md`](shopping.md)); the pages
  behind the search drop it, so nobody takes it for an AI review.
- AI review state lives in `aiQueue.draft`; the open review is `/photo?review=`.
