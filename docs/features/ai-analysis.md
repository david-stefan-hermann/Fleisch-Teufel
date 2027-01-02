# AI: meal photo analysis, review, waiting analyses, label reading, sorting a shopping list

A photo of a plate (or a typed description) is sent to Claude, which names the foods and their grams by searching
the app's own food database; nutrients always come from the database, never from the model (the one exception is
an explicit estimate for a dish that is not in the database). The person checks the result in a review before it is
logged. Analyses that could not run at once wait and are logged by themselves later.

Paths are relative to `apps/web/src` unless they start with `apps/`, `packages/` or `docs/`. Read the Claude API
documentation (for Claude Code: the `claude-api` skill) before changing anything under `apps/api/src/ai` or
`apps/api/src/assistant`.

## Server (`apps/api/src/ai/*`)

- Model `claude-opus-5-5` by default (`AI_MODEL`), structured output via `betaZodOutputFormat`,
  `fallbacks: 'default'`.
- The meal photo analysis is a tool loop (`toolRunner` with `thread: false`: no conversation is stored at Anthropic
  between the rounds; at most `MAX_ANALYSIS_ROUNDS` requests): the model searches
  the database itself with `search_foods` (`ai/foodSearch.ts`: BLS, cached OFF, the person's own foods, live OFF
  below `OFF_BELOW` local hits; marks "früher gewählt" and "oft eingetragen") and answers with `foodId` and
  `alternatives`. `candidatesFor` (`routes/ai.ts`) accepts only ids its searches returned.
- A dish that is not in the database is split into components that are. Only when that fails too, the model gives
  `estimate` (per 100 g), which becomes a food with `estimated: true`, id `est:<analysisId>:<index>` and brand
  "KI-Schätzung": the review says so, and the entry is logged without `foodId`. This is the one place where nutrients
  of a meal come from the model.
- Without a choice or estimate the older term matching runs: `matchItem` (`ai/match.ts`) pushes dry and instant
  products (`DRY_WORDS`: "Kartoffelpüree Instantpulver") down unless the name says prepared or the item is the dry
  product. The prompt asks for search terms and grams of the food as eaten, and lists invisible fats as own rows by
  default unless the hint rules them out.
- Learning: logging a review sends the rows whose food the person changed (`draftChoices`, also "Selbst suchen",
  which replaces the row's food via `searchRowKey`) to `POST /api/ai/choices`. Table `ai_food_choices` is server
  only, not synced (changes in the diary group editor and offline are not learned).
- Every Claude call (and every transcription), failed ones too (`AiCallError` carries the usage spent), is a row in
  `ai_analyses` (`status`, `error`). `ai/budget.ts` answers 429 `ai_budget` above `AI_BUDGET_DAY_USD` /
  `AI_BUDGET_MONTH_USD` (rolling 24 hours / 30 days), checked before the hourly rate limit. Cache prices per model
  live in `ai/pricing.ts`. Budget, rate limit and error mapping are shared with the assistant (`ai/admit.ts`,
  `aiGate(deps)`).
- Queue items send `requestId` (uuidv7): the server answers a repeated key with the stored `response` (or waits for
  the running call) instead of paying again. „Neu analysieren“ gets a new key, "Wiederholen" keeps it.

## Label reading

`POST /api/ai/label` (`ai/label.ts`) works differently: the model only copies the printed values and never
estimates; the barcode is kept only with a valid check digit (`cleanGtin`); the person checks the filled form before
saving. Up to `MAX_LABEL_PHOTOS` (5) photos.

## Sorting a shopping list

`POST /api/ai/shopping-sort` (session only; `ai/shoppingSort.ts`, shapes `shoppingSortRequestSchema` and
`ShoppingSortResult` in `packages/shared/src/schemas.ts`):

- The device sends the entries to sort (with a selection only those, at most `MAX_SORT_ITEMS`) and all groups of the list.
  The server reads and writes no list; the device applies the answer with `applyShoppingSort`
  ([`shopping.md`](shopping.md)).
- The model can only place entries: it sees keys (`e1`, `g1`) instead of ids, and its answer has no field for a text.
  `prepareSort().resolve` checks it: unknown entries and groups fall away, of a repeated entry the first counts, a missing
  one is not in the answer and stays where it is, a new group named like an existing one is that one. Nothing placed at
  all is `no_result`.
- Texts and names are JSON data in the user message, never part of the instructions. An entry that reads like an order is
  sorted like any other.
- `AI_SHOPPING_MODEL` (`claude-haiku-5-5`) at `AI_SHOPPING_EFFORT` (`low`): 26 entries took 5 s and $0.0007.
  `pnpm --filter @ft/api ai:eval-shopping` shows how a model groups invented lists.
- Budget, hourly limit, errors and the row in `ai_analyses` as for every AI call; the row holds counts, no texts. The server
  gives up after `SORT_BUDGET_MS` (30 s) with 504 `ai_timeout`, so the device waits longer than that.

## Images

Every image is compressed before it is stored or sent:
`compressImage(blob, IMAGE_PRESETS.analysis | mealPhoto | label)` in `features/ai/image.ts` (a pixel budget and at most 1080p, the stricter wins; size math in `fitSize`).

## The preview

- `PreviewStep.tsx`, state in `usePhotoFlow.ts`: the X of a photo says "Foto entfernt" with "Rückgängig" (`usePhotoUndo`)
  and the photo comes back at its place. The X of the last one goes back to the camera; its undo opens the preview
  again with the typed hint and the entries to replace. Back, "Analysieren" and leaving close the toast
  (`test/photo-flow-undo.test.tsx`).

## The review

- `ReviewStep.tsx`. The review shows the photos as `PhotoStrip`; "+" adds more (`addQueuePhotos`), X removes one
  with undo (`usePhotoUndo`; logging, a re-analysis and leaving close the toast);
  photos not in `analyzedPhotoIds` carry "Neu" and wait for „Neu analysieren“ (no automatic re-analysis).
- The hint stays editable (`HintField`, below). „Neu analysieren“ (⋯) calls `reanalyze` (the same queue item, all its photos, one more
  Claude call; asks first when `draftChanged`). While it runs the review stays visible but locked; a failed run keeps
  the old result.
- While no ingredient is a fat (`isFatFood`, `features/ai/fatSuggestion.ts`) the review offers "+ Öl 10 g" /
  "+ Butter 10 g" (photo apps miss about 30 g fat per meal); candidates show "N× eingetragen".
- The red trash of an ingredient removes its row with undo (`useRemoveWithUndo`, as in the meal editor): toast
  „„…“ entfernt“, undo puts the row back at its place in the current draft; logging and a finished re-analysis (the review
  remounts) close the toast. The last row can go too: the list is empty, "Zutat hinzufügen" stays, "Summe" goes, and
  "Eintragen" and the save item are disabled. The empty state "Kein Essen erkannt" (with "Neues Foto" and
  "Hinweis ergänzen") belongs to an analysis that found nothing (`result.items` empty), never to an emptied list.
- An ingredient's head swipes like every row (`useRowSwipe().reviewRow`): right copies the row at its grams (an
  estimate with its values, without food id), a rest and a pull pins the chosen food. An estimated candidate
  (`est:…`) pins by saving an own food (brand "KI-Schätzung", `pinCreating`), which replaces the candidate in the
  stored draft; the form takes that change over from the live item (`takeCandidates`), amounts stay.
- The head title is "Eintragen"; the dish name stands on the page ground as `NameTitle` ("Foto-Meal" while empty): a tap renames it in the draft (`mealName`),
  the name of the group or the saved meal it logs. Logging with an attached saved meal still renames that meal to it.
- The head is [`HeaderMealPicker`] [⋯ "Aktionen für <Name>"]; the ⋯ holds "Neu analysieren" (after a change to
  the ingredients it asks first, `ReanalyzeDialog` with the one line „Das Ergebnis ersetzt die Zutaten“) and the save item: `IconSaveForReuse` "Als Meal speichern", for
  items taken from a live meal that differ from it now `IconSaved` „„<Name>“ aktualisieren“ (the saved meal's name: the
  update acts at once, takes the ingredients and keeps that name, as on the group page, with "Rückgängig" (`notifySaved`);
  when it would move the meal's total amount by more than 15 % it asks first, with the group page's rule and dialog
  (`features/meals/useAmountCheck.tsx`); a meal deleted meanwhile gets
  a new one; "Als neues Meal speichern" beside it asks a name), none when they equal it
  (`reviewMatchesMeal`, the rule of the group pages, `test/save-offer-twin.test.tsx`); the picker is the diary meal it
  logs into, left of the ⋯ as on every page that logs (no "Mahlzeit" field in the content); a pick is written into the
  draft (`meal`, `diaryMealId`). While an analysis runs the picker and the items are disabled. The footer
  "Eintragen" (exactly the word of every footer that logs) is `logReview` (`features/ai/queue.ts`): entries, saved meal, photos and the removal of the queue
  item in one transaction (also used by `logDeferred`); it returns null when the item is gone. When the analysis was
  started to correct entries already logged (`AiQueueItem.replaces`, from the assistant), `logReview` deletes those
  entries in the same transaction, never earlier. Its toast (and "analysiert und eingetragen" of `logDeferred`) is
  `notifyLogged`: "Rückgängig" deletes the new entries and puts the replaced ones back; the analysis stays used up and
  a saved meal keeps the ingredients it took over.
- The rows whose food was changed are learned (see "Server").

## Ingredients from a photo

"Foto aufnehmen" of the food search with a target (`into`: a saved meal, a meal being logged, a diary group, a review):
`features/ai/IngredientPhotoSheet.tsx` on `PhotoCaptureSheet`, one `analyzePhotos` call, `addAnalysisToTarget`
(`features/meals/addToTarget.ts`), then back to the editor.

- What it found is added below the ingredients of the target's draft, never in place of them (unlike „Neu analysieren“).
  Name and photos of the target stay, also of one without a photo: the photos live in memory only.
- A review takes the rows with their candidates and confidence (they are not learned); every other target takes the first
  candidate at the model's grams.
- Never queued: a result that comes later could meet another draft. Offline the button is disabled.
- X ("Abbrechen") during the analysis and leaving the page drop the answer. After a failure the sheet keeps the photos;
  only the person sends them again, with the same `requestId` while they are the same photos, so an analysis the server
  finished meanwhile is not paid twice. A device that fails while adding leaves the target as it was, and once the
  ingredients are in the sheet takes no further tap.
- `test/add-photo-button.test.tsx`, `e2e/meals-unified.spec.ts`.

## Hint fields

`HintField` (`components/HintField.tsx`, on `TextAreaField compact`): label and count built in, `onChange(text)`, one
line growing to about six, Enter is a new line, at most `MAX_HINT_LENGTH` (1 000, as on the server), `HintCount` near
the limit. Used in the photo preview, the review and the group editor's „Neu analysieren“ dialog.

## Waiting analyses

- A first analysis that had to wait for a connection, was left on the photo page (`leaveAnalysis`) or was cut off by
  closing the app gets `deferred` on its `aiQueue` item.
- Every item without a result (waiting, running, failed) shows as `PendingAnalysisRow` in its diary meal (read with
  the day by `useDayMeals`; photo, hint as title, state, `NO_VALUE` instead of kcal, counts in no sum, never asks to
  review). Swipe left discards it with undo (`takeQueueItem` / `restoreQueueItem`); a failed one has the text link
  "Wiederholen" (`retryQueueItem`).
- Once analysed, `logDeferred` (`features/ai/queue.ts`, only inside the serialized queue run, so never twice) logs it
  as a normal group with all photos (first candidate, the model's grams) and removes it from the queue; changes go
  through the diary group editor.
- The diary group editor analyses too, aligned with the review, not merged with it (H3): "Analysieren" (no photo:
  the photo sheet first) or "Neu analysieren" (the photos the page shows, a saved meal's standing in only on an older group without a list of its own) in its ⋯ replace the ingredients of its draft, stored only with
  "Änderungen übernehmen"; no cost line there and no analysis in the meal editor ([`diary.md`](diary.md)).
- An analysis the person waited for still opens the review, and one without any usable item stays a normal review
  (toast: under "Analysen"; the list on the food page is "Offene Analysen").

## Device storage of photos

AI queue photos live in the `aiPhotos` table via `features/ai/queue.ts` (several per item, ordered by id; `aiImages`
of Dexie v4 is only migrated from), as `ArrayBuffer` plus type, never as Blobs (see [`AGENTS.md`](../../AGENTS.md)).
