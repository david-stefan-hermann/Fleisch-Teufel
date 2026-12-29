# Heads: one icon or one menu, one save rule, one meal page, one way to rename, one line

**Status (2026-12-21).** The owner approved the plan: every open question is decided as recommended, with one
exception: H1-b is declined, "Schritte abrufen" (the steps icon of the training card) stays outside the menu as a
visible icon next to it, like the bolus syringe on a meal card. The pencil becomes the menu item "Bearbeiten", pin and
trash of the editors go into the menu (H1-e to h as recommended). New from the iPhone test: every "Zuletzt" chip row
keeps the page margin and fades at the edge where it continues (handled by the check session of 2026-12-21).

**Status of blocks 1 and 2 (2026-12-21): implemented, not committed.** Block 1: `HeadMenu` (`HEAD_MENU_ORDER`,
pin as an item, `group`, dialog items), `NameTitle`, `data-head-indicator` on `SyncIndicator`, `BolusSyringeButton`,
`HeaderMealPicker` and the steps footprints (H1-b declined, so they are a sign too), page and card titles one line in
`MarqueeText`, the head cluster `.head-icons` with `--head-icon-pitch` 36 px in `Page`, `Section` and `DialogHeader`
(card heads keep 12 px, the last glyph centre stays on the end line), `headActionViolations`, `headLineViolations`,
`headClusterViolations` with pure tests, `e2e/head-cluster.spec.ts` (touch, both engines), the ESLint rule
`design/one-head-action` with 18 page files under `GUARD_EXCEPTIONS` `heads`, gallery pieces, `LAYERS` and lookup
rows. Nothing is converted to `HeadMenu` yet (blocks 3 to 5). Decisions beyond the plan: `HeadMenu` counts as one
action in the lint rule (the E2E check counts it too); the route run skips only `headActionViolations` on the routes in
`HEAD_ACTIONS_PENDING` (`routes.spec.ts`, the twin of `GUARD_EXCEPTIONS` `heads`, only shrinks, empty after block
5); the clipboard group's red "Zwischenablage leeren" stands in the group without its own separator. Block 2: H7 found
no cause: in the built app (Chromium and WebKit, 390 px) the picker shows on every way into `/add` (add sheet and
"Mahlzeit hinzufügen" through `/photo`, a meal card's "+", no `dm`, `dm=new`, a stale id, another day's id); it is
absent only for the instant the device read takes. Most likely the iPhone ran an older build. A guard test went into
`test/log-target-twin.test.tsx`, no code change. H2: `itemsMatchSaved` / `groupMatchesMeal` (`db/groupDraft.ts`),
`activitiesMatchSaved` / `packageMatchesTraining` (`db/trainingGroupDraft.ts`), `reviewMatchesMeal`; group page,
package page, review and sport page (which now reads its entry's template) offer nothing while equal;
`SaveMealDialog` preselects the update and hides the name for it like `SaveTrainingDialog` (an update no longer renames the meal; renaming is H4);
`test/save-offer.test.tsx`.

**Status of block 3 (2026-12-21): implemented, not committed.** H1 in the diary: the meal card, the empty meal
card and `/diary-meal` take `DiaryMealMenu`, the training card `TrainingCardMenu`, the diary head `DiaryHeadMenu`, all
on `HeadMenu` and always shown (H1-a). Heads now: meal card and meal page [syringe] [⋯], empty meal card [⋯],
training card [footprints] [⋯], diary [cloud] [⋯]. Items: add ("Essen eintragen" / "Training eintragen", a real link,
new `HeadMenu` item field `link`, preloaded on intent; the menu is controlled so the link closes it), yesterday,
paste (only while the clipboard fits), copy, save, separator, delete; the diary head: the clipboard group
("Als Meal speichern", red "Zwischenablage leeren") and "Tag teilen". `DiaryCardMenu`, `ClipboardMenu` (now
`DiaryHeadMenu.tsx`, which keeps `trainingClipboardDetail`), the head use of `PasteButton` and `IconClipboard` are
gone; the paste icon beside "Mahlzeit hinzufügen" stays (an add row). `GUARD_EXCEPTIONS` `heads` lost `MealCard`,
`ExerciseCard`, `DiaryMealPage`, `DiaryPage`; `HEAD_ACTIONS_PENDING` lost `diary`, `diary-yesterday`, `diary-meal`.
Twin test `test/head-menu-twin.test.tsx` (replaces `diary-card-menu-twin.test.tsx`), E2E helper `e2e/headMenu.ts`.
Decisions beyond the plan: "Wie gestern eintragen" stays where it was (an item while the card has records, the
"Zuletzt" chip while it has none), so it is never offered twice; the paste toasts keep their words (a meal names its
meal, the training card says „„…“ eingetragen“); the menu keeps its one order also when Radix opens it above the ⋯
(too little room below), so add is then the row farthest from the finger; a meal of waiting analyses only gets the
menu with add (and paste) too. The WebKit flake of `diary-drag-touch` ("running name") had a cause in the test: the
cards above the meals ("Noch keine Ziele", on Mondays the week review) come in after the first paint and push the
meals down, so in WebKit's 659 px screen the name was shown, then pushed off the screen, and a name that has left the
screen rests for good (`MarqueeText`, as intended). The test now lets the page settle below a low screen and scrolls
the name into view; it also gets 120 s (it took 45 to 56 s of 60).

**Status of blocks 4 and 5 (2026-12-21): implemented, not committed.** H1 on the record pages, all on `HeadMenu`
("Aktionen für <Ding>", `size="page"`): diary group page ⋯ [Neu analysieren with photos, save, Anpinnen, separator,
"Eintrag löschen"], package page and sport page ⋯ [save, Anpinnen, separator, "Training löschen"], AI review [picker]
[⋯ Neu analysieren, save], "Meal eintragen" [picker] [⋯ Bearbeiten, Anpinnen], "Training eintragen" [⋯ Bearbeiten,
Anpinnen], the three editors ⋯ [Anpinnen, separator, delete] for a stored record (nothing for a new one), food page
[picker] [⋯ Werte korrigieren (Open Food Facts) or Bearbeiten (own food), Anpinnen, separator, "Eintrag löschen" for
an entry], `/quick-add` [picker] [⋯ Anpinnen, separator, "Eintrag löschen"]. The lists under "Mehr" show a ⋯ with the
one paste item only while the clipboard fits (`ListPasteMenu` replaces `ListPasteButton`). `PinToggleButton` is gone.
H7: the picker on `/food`, "Meal eintragen" (both write the pick into the URL, `useMealPickInUrl` in `lib/logFlow.ts`),
`/entry` and `/quick-add` (a pick moves the entry on "Änderungen übernehmen": `updateFoodEntry` / `saveQuickEntry`
with a `MealRef`, `prepareMealTarget` before the transaction, `placeMovedEntry` inside); none with `into`, none on the
group page. Block 5: photos page ⋯ [Auswählen, Fotos zeigen / verbergen] (selecting: the X alone), photos card ⋯
[Fotos hochladen, Fotos zeigen], trash "Fotos" ⋯ [Fotos zeigen, red "Alle löschen"], "Großansicht" a `FooterRow` at the
foot of the card "Gewichtsverlauf" (wide screens). `GUARD_EXCEPTIONS` `heads` and `HEAD_ACTIONS_PENDING` are removed.
Decisions beyond the plan: a record page always shows its ⋯, also with one item (a database food: only "Anpinnen";
the sport page while adding into a training; the photos card), by H1-a, so a head never turns from an icon into a
menu; the pick on `/entry` stays on the page and is not carried through "Bearbeiten" to the own food editor;
`HeadMenu` keys its items by kind and position instead of label, so an open save dialog survives its item's label
changing (the review's „„…“ aktualisieren“ after saving closed the dialog). The flaky `toast-over-dialog` test had its
cause in the test: sonner slides a toast in for 400 ms from below, where the tab bar is, and the test tapped at once;
it now waits until the toast rests (`restingBox`), as a finger would.

**Status of blocks 6 and 7 (2026-12-21): implemented, not committed.** Block 6 (H4): `NameTitle` is the one way to
rename on the meal editor, the training editor, the own food editor (the brand keeps its field), the diary group
page, the package page and the AI review (the dish name, "Foto-Meal" while empty); the name fields in the content are
gone. A record without a name asks on "Speichern" in the same dialog worded "Meal speichern" / "Training speichern" /
"Lebensmittel speichern" (`NameTitle asking`, `hooks/useNameAsk.ts`); its confirm saves, "Abbrechen" stores nothing,
a pasted copy keeps its name and saves at once, the save of `DiscardDialog` is off without a name, and the own food
editor shows a refused value's error before it asks. H4-b: the new nullable synced field `exerciseEntries.groupName`
(migration `0027_training-group-name`, no Dexie version: not indexed); the package page's title writes it through
its draft (`TrainingGroupDraft.name`), null when it equals the default (`packageDefaultName`), the clipboard keeps
it, the diary row shows it first (`packageName`). Block 7 (H3): "Analysieren" is always the first item of the group
page's ⋯ (without photos it opens the photo sheet with the footer "Analysieren (N Fotos)", with photos "Neu
analysieren" as before); the result replaces the draft's ingredients, stored only with "Änderungen übernehmen";
`aiGate` for the budget, a timeout said once and never repeated. Decisions beyond the plan: logging from the review
with an attached saved meal still renames that meal to the review's name (behaviour before this plan, kept); the
name ask is the `NameTitle`'s own dialog (no second building block). Tests: `test/name-title-twin.test.tsx`,
`test/group-analyse.test.tsx`, the package name in `training-group-draft.test.ts` and `device-sync.test.ts`, the
E2E helper `e2e/rename.ts` (touch on the phone projects).

**Status of block 8 (2026-12-21): checked, not committed.** Every head of the inventory and every ⋯ driven by touch
in Chromium and WebKit at 390 px (one action or one ⋯ per head, signs beside it, 36 px pitch, one line titles, menus
open down and up, close on an outside tap with the focus back, keyboard); the flows of H2, H3, H4 and H7 by touch.
Fixed in this block: a tap outside an open menu also opened the row under the finger (both engines; `swallowNextClick`
in `ui/focusReturn.ts`, `test/menu-outside-tap.test.tsx`); the review's „„…“ aktualisieren“ named the review and
renamed the saved meal (now the saved meal's name, the update takes the ingredients only); the review's rename dialog
opened prefilled with "Foto-Meal"; `/entry` and `/quick-add` of a part of a group showed the picker and moved one part
out of its group (no picker there now); the sport page's "Als Training speichern" on `/exercise-entry` did not attach
the entry, and its update said „„…“ aktualisiert“ (now „„…“ gespeichert“ as its twins); pinning a renamed package
without a live training kept the own name on the entries (`pinTraining`); a package's own name was read from its first
entry only; a `HeadMenu` dialog whose item went away opened again by itself when the item came back; the picker of
"Meal eintragen" stayed enabled while logging; the title of an emptied `/diary-meal` was cut instead of running.

Plan of 2026-12-20 for seven points of the owner after testing the dev build on the iPhone (H1 to H7), plus a list
of bugs for a bug fix session. Paths are relative to `apps/web/src` unless they start with `apps/`, `docs/` or
`packages/`. Line numbers are the state of the uncommitted working tree on 2026-12-20 (the plans
`2026-12-zwischenablage-pins-zielmahlzeit.md` and `2026-12-tagebuch-koepfe.md` implemented). Every point names the
whole family of places and the twin tests that keep it equal. Nothing is built inside a feature: missing pieces go
into the library first (block 1). Status: proposal, waiting for the owner's answers to the open questions of each
point.

**Owner decisions of 2026-12-20, already rules in this plan:** a single action in a head stays an icon, the ⋯ menu
comes only from two actions on; what shows a state or a value is no action and stays visible next to the menu
(bolus syringe, sync cloud, `HeaderMealPicker`); pasting always lives in the ⋯ menu, never as a head icon (H1,
"Paste"); the marquee runs at 45 px/s (the bug session sets it, H5 uses it); head icons move closer (H6); the
target diary meal shows in the head of every page that logs food (H7).

## Task → existing building block or new one, and why

| Task                                                  | Building block                                                                                                                 | Why                                                                                                                             |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| H1: two or more head actions behind ⋯                 | **new** `HeadMenu` (library), the generalisation of `DiaryCardMenu` (`components/DiaryCardMenu.tsx`), which becomes its caller | `DiaryCardMenu` already fixes order, icons, one `useSubmitting`, dialogs controlled by the menu; it only knows three item kinds |
| H1: pin inside a menu                                 | `HeadMenu` item kind `pin` on `usePinAction` (`hooks/usePins.ts`), icons `IconPinned` / `IconUnpin`                            | The pin logic exists; only the control changes from `PinToggleButton` to a menu row                                             |
| H1: status signs that stay outside the menu           | existing `SyncIndicator`, `BolusSyringeButton`, `HeaderMealPicker`, marked `data-head-indicator`                               | They show a state or a value, not an action; the check needs to tell them apart                                                 |
| H1: a check that a head holds at most one action      | new check `headActionViolations` in `apps/web/e2e/tapTargets.ts` (model: `headOverlapViolations`) plus an ESLint selector      | The head overlap check is the model: pure part in a vitest, run on `/design` and every route                                    |
| H2: when "save" is offered                            | pure helpers next to `isGroupDirty` (`db/groupDraft.ts:208`) and `isTrainingGroupDirty` (`db/trainingGroupDraft.ts:198`)       | The comparison of a draft with a record exists for the editors (`isDirty`, `isTrainingDirty`); the same shape for "saved"       |
| H3: analysing a logged own meal                       | existing `DiaryGroupPage` re-analysis, `PhotoCaptureSheet`, `ReanalyzeDialog`                                                  | The group page already analyses any group with a photo; it only has to be reachable for every group                             |
| H4: tap on the name in the head opens the name dialog | **new** `NameTitle` (library): `InlineTarget twoLine` around `MarqueeText` plus `NameDialog`                                   | The model is the name on `/diary-meal` (`MealNameMenu.tsx:100` to `:105`); free names take `NameDialog` instead of the picker   |
| H5: a head title that does not fit                    | existing `MarqueeText`, drawn by `Page` and `Section` themselves                                                               | The lookup table names it for "a name too long for its line"; the diary meal head already does it                               |
| H5: a check that no head wraps                        | new check `headLineViolations` in `tapTargets.ts`                                                                              | Same place and model as the overlap check                                                                                       |
| H6: head icons closer together                        | **new** token `--head-icon-pitch` and a head cluster rule in `tapTargets.ts`, modelled on `data-tap-exempt="grid"`             | The week strip is the existing model of touching targets narrower than 44 px but 44 px high                                     |
| H7: the target diary meal in the head                 | existing `HeaderMealPicker` (`components/HeaderMealPicker.tsx`)                                                                | Already on `/photo`, `/add` and the review; it only comes back to the food page and "Meal eintragen"                            |

New: `HeadMenu`, `NameTitle`, the token `--head-icon-pitch` and the three checks. All need the owner's yes (design
system "Adding a building block").

## H1. One action icon per head, else one ⋯ menu

### Inventory (every head with actions today)

Page heads (`Page actions`):

| Place                                                  | Icons today (left to right)                                                    | File:line                                                                    | Under the rule                                                                    |
| ------------------------------------------------------ | ------------------------------------------------------------------------------ | ---------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Diary                                                  | cloud, clipboard menu (while copied), share                                    | `features/diary/DiaryPage.tsx:88`                                            | [cloud] [⋯: "Tag teilen", the clipboard items]                                    |
| Diary meal page                                        | paste (while copied), syringe (bolus), ⋯, "+"                                  | `features/diary/DiaryMealPage.tsx:96`                                        | [syringe] [⋯]: "+" and paste become items                                         |
| Logged meal (group page)                               | ↻ (with a photo), pin, save, trash                                             | `features/diary/DiaryGroupPage.tsx:352`                                      | [⋯]: the owner's trigger (four icons from an AI analysis)                         |
| Logged package                                         | pin, save, trash                                                               | `features/diary/DiaryTrainingPage.tsx:255`                                   | [⋯]                                                                               |
| Sport page, `/exercise-entry`                          | pin, save (not in a package), trash (an entry)                                 | `features/exercise/SportPage.tsx:234`                                        | [⋯]                                                                               |
| AI review                                              | ↻, save, `HeaderMealPicker`                                                    | `features/ai/ReviewStep.tsx:286`                                             | [picker] [⋯]                                                                      |
| "Meal eintragen"                                       | pin, pencil (not with `into`)                                                  | `features/meals/MealLogView.tsx:166`                                         | [⋯: "Bearbeiten", "Anpinnen"]                                                     |
| "Training eintragen"                                   | pin, pencil                                                                    | `features/exercise/TrainingLogView.tsx:178`                                  | [⋯]                                                                               |
| Meal editor, training editor, own food editor (stored) | pin, trash (a new record: none)                                                | `MealEditor.tsx:232`, `TrainingEditorPage.tsx:276`, `CustomFoodPage.tsx:278` | [⋯: "Anpinnen", separator, delete]; a new record: nothing                         |
| Food page `/food`, `/entry`                            | pin, pencil "Lebensmittel bearbeiten" or "Werte korrigieren", trash (an entry) | `features/foods/FoodLogPage.tsx:360`                                         | [⋯]                                                                               |
| `/quick-add`                                           | pin, trash                                                                     | `features/foods/QuickAddPage.tsx:96`                                         | [⋯]                                                                               |
| `/meals`, `/trainings`, `/custom-foods`                | paste `ListPasteButton` (while something fits; block 6 of the clipboard plan)  | `MealsPage.tsx:51`, `TrainingsPage.tsx:63`, `CustomFoodsPage.tsx:37`         | [⋯: „„<Name>“ als neues … einfügen“] while something fits, else nothing ("Paste") |
| `/photo`, `/add`                                       | `HeaderMealPicker` only                                                        | `ai/PhotoPage.tsx:112`, `AddFoodPage.tsx:420`                                | no action, unchanged                                                              |
| Steps page                                             | trash                                                                          | `features/steps/StepsPage.tsx:86`                                            | one icon, stays                                                                   |
| Progress (tab page)                                    | "Großansicht" (wide screens), "+" "Gewicht eintragen"                          | `features/progress/ProgressPage.tsx:211`                                     | phone: "+" alone; wide: two (open question H1-g)                                  |
| Progress photo                                         | trash                                                                          | `features/progress/photos/PhotoPage.tsx:62`                                  | stays                                                                             |
| Photos                                                 | eye `RevealButton`, word "Auswählen"; while selecting X                        | `features/progress/photos/PhotosPage.tsx:122`                                | [⋯: "Auswählen", "Fotos zeigen" / "Fotos verbergen"]; selecting: X alone          |
| Trash                                                  | red trash "Papierkorb leeren"                                                  | `features/more/TrashPage.tsx:173`                                            | stays                                                                             |
| Verlauf (wide)                                         | worded button "Fotos hochladen"                                                | `features/progress/verlauf/VerlaufPage.tsx:52`                               | stays                                                                             |

Card heads (`Section action`, `IngredientCard`):

| Place                                     | Icons today                                               | File:line                                               | Under the rule                                                 |
| ----------------------------------------- | --------------------------------------------------------- | ------------------------------------------------------- | -------------------------------------------------------------- |
| Meal card                                 | paste, syringe, ⋯ (with entries), "+"                     | `features/diary/MealCard.tsx:112`                       | [syringe] [⋯]                                                  |
| Empty meal card                           | paste, "+"                                                | `features/diary/MealCard.tsx:234`                       | [⋯] (open question H1-a)                                       |
| Training card                             | footprints (steps access), paste, ⋯ (with trainings), "+" | `features/diary/ExerciseCard.tsx:145`                   | [⋯], always shown (it always holds "Training eintragen")       |
| "Letzte Woche", "Neue Bedarfsrechnung"    | X                                                         | `WeekReviewCard.tsx:77`, `goals/RecalcGoalCard.tsx:61`  | stays                                                          |
| Photos card on `/progress`                | eye, "+" "Fotos hochladen"                                | `features/progress/photos/ProgressPhotosSection.tsx:23` | [⋯: "Fotos hochladen", "Fotos zeigen"]                         |
| Photo day cards while selecting           | word "Alle" / "Keine"                                     | `PhotosPage.tsx:272`                                    | stays                                                          |
| Trash sections                            | word "Alle löschen"; "Fotos": eye and "Alle löschen"      | `TrashPage.tsx:185` to `:250`, `:274`                   | stays; "Fotos": [⋯: "Fotos zeigen", separator, "Alle löschen"] |
| "Zutaten", "Aktivitäten" of the log views | restore (while something is left out)                     | `MealLogView.tsx:208`, `TrainingLogView.tsx:220`        | stays                                                          |
| Ingredient card                           | kcal (a value), trash                                     | `components/IngredientCard.tsx:57`                      | stays                                                          |

Dialog heads: weight (`ProgressPage.tsx:407`) and creatine phase (`CreatinePage.tsx:146`) have one trash, stays.
`FullscreenOverlay` (`components/FullscreenOverlay.tsx:90`) and the big photo view (`verlauf/Lightbox.tsx:150`,
`:157`: trash and X) count X as leaving (like back), so one action. The tab bar "+" is not a head: unchanged. The
row "Mahlzeit hinzufügen" with its paste (`diary-meals.md`) is not a head: unchanged.

### Rule

1. A head has a back button or X, a title (which may be a target: a name, a date), values and status signs, and
   actions. Status signs and values are not actions and stay visible next to the menu (owner): the cloud
   (`SyncIndicator`), the syringe (`BolusSyringeButton`) and `HeaderMealPicker`. They stand left of the actions and
   carry `data-head-indicator`.
2. At most one action stands in a head as an icon (owner: a single action stays an icon). Two or more go into one ⋯
   `HeadMenu`, last in the head on the end line.
3. Paste is always a menu item, never a head icon (owner; see "Paste").
4. Recommended addition (open question H1-a): stable per head kind. A head kind that holds two or more actions in
   any of its states always shows ⋯ (the diary head, a meal card, the empty meal card, the training card), so an
   icon never turns into a menu and back when the clipboard fills or a record appears.
5. Spacing between the head controls: H6.

### Paste (owner decision: always in ⋯)

- Places: the meal cards (filled and empty), the diary meal page, the training card, the diary head (the clipboard
  items of today's `ClipboardMenu`), and the list heads `/meals`, `/custom-foods`, `/trainings` (the paste icon of
  block 6 of the clipboard plan becomes this item; tell that session or adapt after it). Not a head, unchanged: the
  paste next to "Mahlzeit hinzufügen" under the meals (an add row of the day, `diary-meals.md`).
- The item: kind `paste`, `IconPaste`, words as today („„<Name>“ einfügen“; on the lists „„<Name>“ als neues Meal
  einfügen“ and its twins).
- Hidden, never disabled, while the clipboard is empty or holds nothing that fits the place: a disabled row would
  only say "not here" (an explanation), and every other menu leaves out a kind the place lacks (`HeadMenu` rule).
- Paste is the one exception to "a single action stays an icon": a head whose only action would be paste shows ⋯
  with that one item (the list pages, and an empty meal card if H1-a is not taken). Recommendation: yes; otherwise
  rule 3 and rule 2 contradict each other on the list pages. The ⋯ appears there only while something fits.
- How one notices that something can be pasted: the toast „„…“ kopiert“ at the moment of copying (exists); on the
  list pages the ⋯ that appears in the head; in the diary the label "Kopiert" with the name at the top of the diary
  head's menu. No dot, badge or text on ⋯ (it would be a new element and an explanation). Recommendation: accept
  this; the iPhone check says whether it is enough.

### `HeadMenu` (library, `components/HeadMenu.tsx`)

- Props: `label` (the trigger's name „Aktionen für <Ding>“), `items`, `size` card (20 px glyph) or page (24 px), as
  `DiaryCardMenu.iconClassName` today. Trigger: ghost `size="icon"` `IconMore` in `text-muted-foreground`.
- One fixed order of item kinds, whatever order the caller passes; a kind without an action is left out (never a
  disabled row for something the place lacks; an item whose action waits for something, such as save without an
  ingredient, is disabled):
  1. `add`: "Essen eintragen", "Training eintragen", "Fotos hochladen", "Gewicht eintragen" (`IconAdd`)
  2. `yesterday`: "Wie gestern eintragen" (`IconHistory`)
  3. `paste`: „„<Name>“ einfügen“ (`IconPaste`), only while the clipboard holds something that fits (hidden
     otherwise)
  4. `refresh`: "Neu analysieren" / "Analysieren" (`IconReanalyze`), "Schritte abrufen" (`IconSteps`)
  5. `edit`: "Bearbeiten", "Werte korrigieren" (`IconEdit`)
  6. `copy`: "Kopieren" (`IconCopy`)
  7. `save`: "Als Meal speichern" / "Als Training speichern" (`IconSaveForReuse`), „„<Name>“ aktualisieren“
     (`IconSaved`), H2
  8. `pin`: "Anpinnen" (`IconPinned`) / "Lösen" (`IconUnpin`), from `usePinAction`
  9. `view`: "Fotos zeigen" / "Fotos verbergen", "Auswählen", "Großansicht", "Tag teilen" (`IconShare`)
  10. separator, then `destructive` (red, `IconDelete`, last): "Mahlzeit löschen", "Eintrag löschen", "Training
      löschen", "Meal löschen", "Lebensmittel löschen", "Alle Trainings löschen", "Alle löschen",
      "Zwischenablage leeren" (`IconClipboardClear`)
- A group label (`DropdownMenuLabel overline subtitle`, exists) heads the clipboard items in the diary head:
  overline "Kopiert", subtitle the copied name, then "Als Meal speichern" and "Zwischenablage leeren" (what
  `ClipboardMenu.tsx:32` shows today).
- Behaviour, as `DiaryCardMenu`: nothing asks first; the caller's function writes and toasts (copy `notifyCopied`,
  pin the toast of every pin, yesterday and delete `notify.undo`); an item may open a dialog the menu controls
  (save, "Neu analysieren" with `ReanalyzeDialog`, share, name), as `DiaryCardSave.dialog` today; only what has no
  way back asks with `ConfirmDialog` from the caller ("Alle löschen" in the trash). One `useSubmitting` inside:
  items are disabled while one runs, menu rows have no busy look (design system "Busy buttons"); a pin that saves
  first therefore shows no spinner, its toast says when it is done.
- `DiaryCardMenu` becomes a set of `HeadMenu` items (or goes); `ClipboardMenu` and `PinToggleButton` lose their
  page users (`PinToggleButton` stays only if a head with the pin as its single action remains: none in the
  inventory, so it goes with its gallery piece and lookup row).

### Hard cases (open questions, recommendation first)

Decided and not asked again: single icon stays, status signs and values stay visible, paste in ⋯. The picker stands
right before ⋯ ([picker] [⋯], H7); the design system row "`HeaderMealPicker` last in `Page actions`" becomes "left
of the menu or the single icon".

- H1-a Stable per head kind (rule 4): the diary head, meal cards and the training card always show ⋯, so the empty
  meal card has ⋯ with "Essen eintragen" (its dashed "Essen eintragen" in the body stays) and, while something
  fits, the paste item. Recommendation: yes. Without it the empty card flips between "+" and ⋯.
- H1-b The footprints ("Schritte abrufen") are an action and go into the training card's menu; their pulse while
  the import runs goes with them (the steps row updates when the import arrives). Recommendation: yes. Alternative:
  count them as a status sign and keep them visible.
- H1-e The pencil on "Meal eintragen", "Training eintragen" and the food page becomes the item "Bearbeiten"
  ("Werte korrigieren" for an Open Food Facts food). Recommendation: yes (two actions with the pin).
- H1-f Editors: [pin] [trash] become ⋯ ("Anpinnen", separator, the delete word). The single trash stays an icon
  where it is alone (steps page, progress photo, dialogs). Recommendation: yes. This reverses the design system's
  "never a menu entry" for the pin (row "Pinning on the page of a thing") and `editor-heads-twin`.
- H1-g Progress on a wide screen: "Großansicht" leaves the head and becomes a `FooterRow` "Großansicht" at the foot
  of the weight card (only wide), so the tab page keeps its "+" alone. Recommendation: yes; alternative ⋯ only on
  wide screens.
- H1-h Training card and meal card "+": items `add` in ⋯ (owner). The training card then always shows ⋯ (it always
  has "Training eintragen"), which reverses the decision 2a of `2026-12-tagebuch-koepfe.md` (no menu on an empty
  training card). Items that need records (copy, save, delete) are left out while the card has none, on the meal
  page too (today disabled there). Recommendation: yes.

### Check

- `headActionViolations(page)` in `apps/web/e2e/tapTargets.ts`, pure part `headActions` in
  `test/head-actions.test.ts`: in the page header's action box, every `[data-section-action]` and every
  `[data-head-action]`, the visible controls that are not `[data-head-indicator]` are at most one. Run by
  `design-system.spec.ts` and `routes.spec.ts` (every route, no list of known findings).
- ESLint (`eslint.config.js`, next to `CARD_HEADS`, pinned in `lint-guards.test.ts`): a fragment passed as `actions`
  of `Page` or `action` of `Section` with two or more children that are not `HeadMenu`, `SyncIndicator`,
  `BolusSyringeButton` or `HeaderMealPicker` (conditional children count). Message: "One action per head: put them
  into HeadMenu." `PasteButton` and `ListPasteButton` disappear (paste is a `HeadMenu` item), so nothing can put a
  paste icon into a head again.
- Twin test `test/head-menu-twin.test.tsx` (replaces `diary-card-menu-twin.test.tsx`): every menu of the inventory
  renders its items in the kind order, the separator before the destructive item, the same icon per kind, pin
  "Anpinnen" / "Lösen", the same toast per kind. Pairs held equal: meal card ↔ training card ↔ meal page; group
  page ↔ package page ↔ sport page; "Meal eintragen" ↔ "Training eintragen"; the three editors; review ↔ group page.
  Paste: `test/saved-lists-paste-twin.test.tsx` and the diary cards check the item is absent with an empty or
  unfitting clipboard and present with a fitting one; a list head with only paste shows ⋯ with one item.

## H2. "Save" only where something is not saved yet

**Today.**

- Group page: the save icon is always there, enabled unless the list is empty or something runs
  (`DiaryGroupPage.tsx:368` to `:375`); `savedMeal` is any live saved meal of `mealId` (`:246`). The owner's case:
  the AI review saved as a meal (`ReviewStep.tsx:227`, `saveAsMeal`), "Eintragen" then patches that meal with
  exactly these ingredients and attaches the entries (`logReview` → `logAiMeal`, `db/entries.ts:574` to `:605`). The
  group page shows `IconSaved` „„<Name>“ aktualisieren“, enabled, with nothing to update. The same for every group
  logged by "Meal eintragen" (`MealLogView` logs with `mealId`).
- Worse: `SaveMealDialog` preselects "Als neues Meal speichern" even when it offers the update
  (`components/SaveMealDialog.tsx:61`), so tapping "aktualisieren" and confirming makes a second meal. Its twin
  `SaveTrainingDialog` preselects the update (`components/SaveTrainingDialog.tsx:56`).
- Package page: the same pattern (`DiaryTrainingPage.tsx:258` to `:266`, `savedTraining` `:220`).
- Review: after "Als Meal speichern" the icon turns into „„<Name>“ aktualisieren“ and stays enabled
  (`ReviewStep.tsx:298` to `:306`).
- Sport page: `saved` is only the state of this visit (`SportPage.tsx:155`). On `/exercise-entry` of an entry logged
  from a saved training (`template`, `:133`) it offers "Als Training speichern", a second saved training of the same
  thing. The badge „Gespeichert als „…““ (`:279`) shows only after a save on this page.

**Rule for the family** (group page, package page, sport page and `/exercise-entry`, AI review):

| State of the page's thing                           | Save item                                                                   |
| --------------------------------------------------- | --------------------------------------------------------------------------- |
| not attached to a live saved meal or training       | "Als Meal speichern" / "Als Training speichern" (dialog: new only)          |
| attached, and its parts differ from the saved thing | „„<Name>“ aktualisieren“ (dialog: update preselected, "Als neues …" second) |
| attached, and its parts equal the saved thing       | none: it is saved; the pin stays                                            |

- "Equal": the same parts in the same order (food id, else name; sport, intensity and note for activities), the
  amounts in one common proportion for food (a group logged at 50 % of a meal is still that meal; `TotalAmount` makes
  exactly such a factor), the same minutes for activities. The name does not count (a group's own name is its diary
  label; renaming the saved thing is its editor's job). Pure helpers: `groupMatchesMeal(draft, meal)` in
  `db/groupDraft.ts`, `packageMatchesTraining(draft, template)` in `db/trainingGroupDraft.ts`,
  `reviewMatchesMeal(rows, meal)` next to `takeCandidates` (`ReviewStep.tsx:492`, or `features/ai/queue.ts`), and for
  the sport page the template of the entry (`template`), not only the state of the visit.
- Both dialogs preselect the update when they offer it (the `SaveTrainingDialog` model).
- Never on pages that log or edit a saved thing (log views, editors): unchanged (D1, D3 of the clipboard plan).

**Open question H2-a.** Does a changed group name alone count as "differs"? Recommendation: no.

**Files.** `db/groupDraft.ts`, `db/trainingGroupDraft.ts`, `DiaryGroupPage.tsx`, `DiaryTrainingPage.tsx`,
`SportPage.tsx`, `ReviewStep.tsx`, `components/SaveMealDialog.tsx`; design system row "Saving for reuse"; `diary.md`
(group editor head), `trainings.md` (sport page, package), `ai-analysis.md` (review head). **Offline-sync**: read
only, no schema change.

**Tests.** `test/save-offer.test.ts` (pure helpers: same items, scaled items, one changed amount, reordered, added,
removed, activity minutes changed). Twin `test/save-offer-twin.test.tsx`: the four places show none, "Als … speichern"
or „„…“ aktualisieren“ by the table; `/exercise-entry` of an entry from a saved training shows none; both dialogs
preselect the update. Adapt `group-pages-pins.test.tsx`. E2E: `diary-training.spec.ts`, `meals-unified.spec.ts`
where they open the save icon.

## H3. Own meal and AI analysis: one logged meal page

**Today.** The logged meal page is already one component for both, `DiaryGroupPage`; the differences come from
conditions on photos and `aiAnalysisId`. The pre-log pages are two components (`ReviewStep`, `MealLogView`).

| Part        | Logged from a saved meal (`DiaryGroupPage`)                                                                               | Logged from an AI analysis (`DiaryGroupPage`)         | AI review (`ReviewStep`)                                             | "Meal eintragen" (`MealLogView`)      |
| ----------- | ------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- | -------------------------------------------------------------------- | ------------------------------------- |
| Title       | group or meal name                                                                                                        | group name (the dish)                                 | "Ergebnis prüfen" (`:272`)                                           | meal name                             |
| Head        | [↻ only with a photo] [pin] [save] [trash] (`:352`)                                                                       | [↻] [pin] [save] [trash]                              | [↻] [save] [picker] (`:286`)                                         | [pin] [pencil] (`:166`)               |
| Photos      | the meal's photo in `PhotoStrip` (copied into `photoIds` at logging), else a dashed "Foto aufnehmen oder wählen" (`:426`) | `PhotoStrip`, all analysed photos                     | `PhotoStrip` with "Neu" and the line "N Fotos noch nicht analysiert" | `SavedPicture hero`, nothing to add   |
| Analyse     | ↻ appears once a photo exists: so a saved meal's group can be analysed today, but only after adding a photo, unseen       | ↻, hint prefetched from the server (`aiHint`, `:279`) | ↻ with the hint field on the page                                    | none                                  |
| Hint        | dialog only, empty                                                                                                        | dialog only, prefilled                                | `HintField` on the page                                              | none                                  |
| Name        | `TextField` "Name" (`:453`)                                                                                               | the same                                              | none (asked by the save dialog)                                      | none (pencil to the editor)           |
| Ingredients | `MealItemCard` with trash                                                                                                 | the same                                              | `ReviewRow` (candidates, confidence badge, "Selbst suchen")          | `ItemRow` with the grey X (leave out) |
| Extras      |                                                                                                                           |                                                       | fat chips, model and cost `Footnote`                                 | restore in "Zutaten"                  |
| Sums        | one card "Gegessen gesamt" + "Summe"                                                                                      | the same                                              | the same + footnote                                                  | two cards "Nährwerte", "Menge"        |
| Footer      | "Änderungen übernehmen"                                                                                                   | the same                                              | "Eintragen"                                                          | "Eintragen"                           |
| After ↻     | ingredients replaced in the draft, the name kept (`mealId`)                                                               | ingredients replaced, the name follows the dish       | the review reloads                                                   |                                       |
| Data        | entries `mealId`, `photoIds` (meal photo)                                                                                 | entries `aiAnalysisId`, `photoIds`, `groupName`       | `aiQueue` draft (`savedMealId`, `mealName`)                          | the saved meal                        |

**Proposal: one logged meal page, whatever its origin.**

- With H1 both heads are [⋯]. Its `refresh` item is always there: "Neu analysieren" when the group has photos,
  "Analysieren" when it has none. "Analysieren" opens `PhotoCaptureSheet` (footer „Analysieren (N Fotos)“, the camera
  flow's word) and then runs the analysis with those photos; "Neu analysieren" opens `ReanalyzeDialog` as today. So
  a normal own meal is analysed the same way as an AI meal.
- What an analysis does stays today's rule: the result **replaces** the ingredients of the draft
  (`groupDraftFromAnalysis`), written only with "Änderungen übernehmen" together with the new `aiAnalysisId` and
  the photos; "Verwerfen" undoes it. A group with `mealId` keeps its name and stays attached, so the save item turns
  into „„<Name>“ aktualisieren“ (H2) when the result differs.
- The name comes from H4 (tap on the title), the same on both.
- Data model: no new field. `foodEntries.aiAnalysisId` and `photoIds` exist and are nullable (`packages/shared/src/schemas.ts:248`,
  `:270`); `meals` keeps one `photoId`. Offline-sync rules hold (writes through `saveGroupDraft`).
- Cost and budget: one Claude call per run through `analyzePhotos`; the server's `aiGate` budget answers 429
  `ai_budget`, shown by `errorMessage` as a toast; offline the item says „Offline. Neu analysieren geht nur mit
  Verbindung“ (`DiaryGroupPage.tsx:335`). No cost line on the group page (the review's footnote is about the
  analysis being checked; open question H3-c).
- What stays separate: the AI review (an unlogged analysis with candidates, learning and the queue item) and "Meal
  eintragen" (logs a saved meal without changing it, leaves out for this log only). They follow the family's parts:
  the review gets the dish name as its title (H4), ⋯ (H1); "Meal eintragen" keeps its leave out model
  (lifted: it is the meal editor in a second mode, `docs/features/meals-and-foods.md`).

**Open questions.**

- H3-a "Analysieren" on a logged group without photos opens the photo sheet and analyses at once (replace)?
  Recommendation: yes. Alternative: merge (keep the ingredients, add what the AI found): new rules for duplicates,
  not recommended.
- H3-b Merge the review into the group page (log first, check afterwards, as waiting analyses already do through
  `logDeferred`)? Recommendation: not now; candidates, learning (`draftChoices`) and `replaces` live in the queue
  item. Align the parts instead.
- H3-c A cost line after an analysis on the group page? Recommendation: no (the review keeps its footnote).
- H3-d Analysis in the saved meal's editor too? Recommendation: no (an analysis looks at a plate eaten, a saved meal
  is a recipe; the editor has one photo).

**Files.** `DiaryGroupPage.tsx`, `db/groupDraft.ts` (if the photo sheet's photos must start the run before they are
stored), `ReviewStep.tsx` (title), docs `diary.md` (group editor), `ai-analysis.md` (review, "Analysieren" on a
group).

**Tests.** Extend `test/diary-group-page*.test.tsx` or a new `test/group-analyse.test.tsx`: a group of a saved
meal without photo shows "Analysieren", which opens the sheet; with photos "Neu analysieren"; the result replaces
the draft, keeps the name with `mealId`, writes `aiAnalysisId` on "Änderungen übernehmen"; budget 429 is a toast.
Twin: the same menu items for a meal group and an AI group (`head-menu-twin`).

## H4. One way to rename: tap on the name in the head

**Today, every place a name is edited.**

| Thing             | How                                                                                                    | File:line                                                                |
| ----------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------ |
| Diary meal        | card: hold on the head link; page: tap on the name; picker of names plus "Eigener Name" (`NameDialog`) | `features/diary/MealNameMenu.tsx:73` to `:105`, `:123`                   |
| Logged group      | `TextField` "Name" in the first card                                                                   | `DiaryGroupPage.tsx:453`                                                 |
| Logged package    | none (F1: the title is the saved training's name, entries have no own name)                            | `DiaryTrainingPage.tsx` title, plan `2026-12-trainingspaket-seite.md` F1 |
| Saved meal        | `TextField` "Name" under the photo; title follows it                                                   | `features/meals/MealEditor.tsx:272`                                      |
| Saved training    | `TextField` "Name"; from "Training eintragen" only through the pencil                                  | `features/exercise/TrainingEditorPage.tsx:316`                           |
| Own food          | `TextField` "Name" (and "Marke"); title "Lebensmittel bearbeiten"                                      | `features/foods/CustomFoodPage.tsx:325`, `:264`                          |
| AI review         | none; the name is asked by "Als Meal speichern", else the model's dish name                            | `ReviewStep.tsx:207`                                                     |
| Saving for reuse  | `NameField` in `SaveMealDialog` / `SaveTrainingDialog`                                                 | `components/SaveMealDialog.tsx:99`                                       |
| Meal names, poses | rename dialog of `EditableNamesPage`                                                                   | `features/more/MealNamesPage.tsx:50`, `PosesPage.tsx:20`                 |
| Own sport         | `TextField` in `CustomTypeDialog`                                                                      | `features/exercise/TrainingFields.tsx:105`                               |

**Proposal.**

- The page head title of an own thing is its name and a target: `NameTitle` (`InlineTarget twoLine` around
  `MarqueeText`, label „<Name>, Name ändern“, the model of `/diary-meal`). A tap opens `NameDialog` titled
  "Umbenennen" (the word of `EditableNamesPage`), confirm "Übernehmen". The `TextField` "Name" goes from the meal
  editor, the training editor, the own food editor and the group page. Places: the three editors, the group page,
  the review (title becomes the dish name, "Ergebnis prüfen" goes), the package page by H4-b.
- In an editor or group page the dialog writes the draft (as the field did): nothing is stored before "Speichern" /
  "Änderungen übernehmen", "Verwerfen" drops it, the blocker counts it. The diary meal stays immediate through its
  picker (a meal has no draft).
- A new unsaved record ("Neues Meal", "Neues Training", a new own food): the head reads "Neues Meal" etc.; a tap
  names it. "Speichern" without a name opens the same dialog first and saves on its confirm (the model: the save
  dialogs, which ask the name at saving). A pasted copy keeps its name (A2). The own food's errors for the name move
  into the dialog (under its field).
- Not a target: "Training eintragen" (renaming the saved thing is "Bearbeiten"; on "Meal eintragen" a tap names this
  entry), the food page
  of a database food, the diary card titles.

**Open questions.**

- H4-a The own food editor too (title becomes the food's name, "Marke" stays a field)? Recommendation: yes.
- H4-b The package page against F1: (1) give packages an own name like groups (new nullable synced field, e.g.
  `exerciseEntries.groupName`; reverses F1); (2) the title opens the dialog that renames the saved training (affects
  every day, unlike the group); (3) the package title stays plain (F1 kept, the difference stays). Recommendation:
  (1), the only one where group and package behave the same; it needs the `offline-sync` skill (Zod schema,
  `apps/api/src/db/schema.ts`, migration, nullable).
- H4-c The review's title becomes the dish name with rename? Recommendation: yes (aligns it with the group page, H3).

**Files.** New `components/NameTitle.tsx` (gallery piece, lookup row, `LAYERS` for its dialog);
`MealEditor.tsx`, `TrainingEditorPage.tsx`, `CustomFoodPage.tsx`, `DiaryGroupPage.tsx`, `ReviewStep.tsx`,
`DiaryTrainingPage.tsx` (by H4-b); design system rows "A name asked in a dialog", "A page"; `meals-and-foods.md`,
`trainings.md`, `diary.md`, `ai-analysis.md`.

**Tests.** `test/name-title-twin.test.tsx`: every place of the list renders `NameTitle`, no `TextField` "Name"; a
tap opens "Umbenennen", confirm writes the draft (not the record), "Verwerfen" keeps the old name; a new record's
"Speichern" without a name opens the dialog and saves after it. E2E specs that fill `getByLabel('Name')` in editors
(`meals-goals.spec.ts`, `meals-unified.spec.ts`, `diary-training.spec.ts`, `market.spec.ts`; find all with
`rg "label: 'Name'|getByLabel\('Name'" apps/web/e2e`) go through a helper `rename(page, name)`.

## H5. One line heads; a long title runs

**Today.**

- Page titles: the `h1` is `truncate` (`components/Page.tsx:96`): cut with an ellipsis, not wrapped. At 390 px the
  review head leaves the title about 60 px (back 40, ↻ 40, save 40, picker up to 45vw, `HeaderMealPicker.tsx:51`),
  so "Ergebnis prüfen" shows as "Erge…". The owner saw it as wrapping; the iPhone check confirms which.
- Card titles: a plain title wraps between words and the subtitle wraps below (`Page.tsx:181`, `flex-wrap`), a
  choice of `2026-12-tagebuch-koepfe.md` block 2; names in `MarqueeText` run (meal card, diary meal page).
- Two line values: `HeaderMealPicker` (`twoLine`, name and time) and `/diary-meal` (name and grey day in one line).

**Proposal.** Every page head and card head is one line. `Page` draws a string title in `MarqueeText` (with
`replay`, it is no target), `Section` a plain title likewise; the subtitle and `meta` keep their width behind it. A
title that is a node (targets, `NameTitle`, `MealNameMenu`) brings its own `MarqueeText` as today. With H1 most heads
have room, so few titles run. They run at the app's one speed, 45 px/s (owner; set by the bug session in
`MarqueeText`). `HeaderMealPicker` stays two lines inside the 56 px header (a value with its time;
open question H5-a). Dialog titles stay as they are (they wrap; a question may be long).

**Open question H5-a.** Keep the two line `HeaderMealPicker`? Recommendation: yes.

**Files.** `components/Page.tsx`; design system rows "A page", "A card", "A name too long for its line"; note in
`2026-12-tagebuch-koepfe.md` is history, the rule goes into the design system only.

**Tests.** `headLineViolations` in `tapTargets.ts` (pure part in `test/head-overlap.test.ts`): every header `h1`
and card head `h2` is one line high; route run and gallery. `test/diary-heads-twin.test.tsx`: a long card title is a
`MarqueeText`. Gallery piece "Kartenkopf, voll" with a long plain title.

## H6. Head icons really closer together

**Today.** `size="icon"` is a 40 px box with a 44 px area (`after:-inset-0.5`, `components/ui/button.tsx:42`); the
head boxes write `gap-1` (`Page.tsx:99`, `Page.tsx:209` in `Section`, `ui/dialog.tsx:132` in `DialogHeader`). So
glyph centres are 44 px apart: 20 px card glyphs leave 24 px between them, 24 px page glyphs 20 px. The change from
`gap-1.5` to `gap-1` moved them 2 px, which nobody sees.

**What the tap rule allows.** `tapTargets.ts:18` to `:46`: a control under 44 px must be hit at its centre ± 21 px,
and no probe point may land on a neighbour's area. Two neighbours whose areas meet at the midpoint therefore need
centres at least 43 px apart (21 px plus 1 px inside each side). With the rule as it is, glyphs cannot come closer
than today; overlapping areas or negative margins only make one neighbour swallow the other's edge, which the check
reports. Real closeness needs one bounded change of the rule, on an existing model.

**Proposal: a head cluster, modelled on the week strip** (`data-tap-exempt="grid"`: 44 px high, at least 24 px
wide, cells touching).

- One token `--head-icon-pitch` (in `index.css` `@theme`, a size token: owner's decision), recommended 36 px
  (`2.25rem`, Tailwind `w-9`). The icon buttons of every head action box (page, card, dialog) are as wide as the
  pitch, `gap-0`; each keeps its 44 px height of area; between two icons the areas meet at the midpoint (each
  exactly one pitch wide, never overlapping); the outer end of the first and last icon reaches 4 px beyond its box,
  so an icon with no neighbour on that side keeps 44 px there. The pressed or hover box is the 36 by 40 px button.
- Glyph distance: centres 36 px apart, so 16 px between 20 px card glyphs and 12 px between 24 px page glyphs
  (today 24 and 20). 32 px would give 12 and 8 but a target of 32 px width; 36 is the recommendation (above the 24
  px of WCAG 2.2 target size, which the week strip already uses as the floor; Apple's 44 px stays in height).
- Applies to every pair of head icons: status sign next to ⋯ (syringe, cloud), two single actions do not exist any
  more (H1). Not to text targets: the picker next to ⋯ keeps `gap-1` (its area is wide), the back button next to the
  title keeps its 44 px (the title is no icon).
- The end line: the last glyph centre stays 30 px from the card edge; with an 18 px half box the head's right
  padding becomes 12 px (`pr-3` instead of `pr-2.5`, `Page.tsx:180`). Page headers keep `px-2`.
- Written once: the three head boxes get one class (for example `head-icons` in `index.css`, a small own block)
  that sets the pitch, `gap-0` and the outer areas; no page writes widths. `size="icon"` elsewhere (rows, fields)
  is unchanged.

**Check.** `tapTargets.ts`: controls inside a head action box (`data-head-cluster`) are checked like the grid: at
least 44 px high, at least the pitch wide, neighbouring areas touching (at most 1 px apart, never overlapping), the
centre probe ± 21 px vertically and ± (pitch / 2 − 1) horizontally toward a neighbour, ± 21 px toward a free side.
Pure part in `test/head-overlap.test.ts`; `test/lint-guards.test.ts` pins the class in `Page`, `Section` and
`DialogHeader` and the token's value. The design system "Neighbours" rule and the tap target paragraph get the
exception, like the week strip.

**Open question H6-a.** Pitch 36 px (recommended) or 32 px? And may a head cluster be narrower than 44 px per target
at all (the only way to move the glyphs)? Recommendation: yes, 36 px.

**Files.** `index.css` (small block), `components/Page.tsx`, `components/ui/dialog.tsx`, `apps/web/e2e/tapTargets.ts`,
`DesignPage.tsx` (the full card head piece), design system "Neighbours", "Tests", "Tokens".

## H7. The target diary meal in the head of every page that logs food

**Why the owner does not see it on the search.** In the working tree every way to the food search without `into`
shows the picker: `AddFoodPage.tsx:420` (`!into && <HeaderMealPicker …>`), and the only link to `/add` without
`into` is "Suchen" on the camera page (`ai/PhotoPage.tsx:200`, carries `date`, `meal`, `dm`). The ways there: the
tab bar "+" opens the add sheet, its tile "Essen eintragen" goes to `/photo` (`components/AddSheet.tsx:158`); the
"+" of a meal card or the meal page links to `/photo` with the meal (`MealCard.tsx:127`, `DiaryMealPage.tsx:114`);
the diary head has no add; the chips "Zuletzt" log at once and open no search. Routes without the picker: `/add`
with `into` ("Zutat hinzufügen" of an editor, the review or a group: no diary meal, by design), and `/exercise`
(trainings have no diary meal). Two things can still hide it:

- `HeaderMealPicker` renders nothing while `useMealChoice` reads, and nothing for good when that read fails
  (`HeaderMealPicker.tsx:37`, `hooks/data.ts:97`); a flow whose `dm` is a meal of another day or a begun meal that
  went away is the candidate.
- The iPhone may have had a build from before block 3 of the clipboard plan.

The check session reproduces each way on the iPhone with a screenshot of the head before anything is changed; a
vitest renders `/add` for `dm` new, a meal id, a stale id and no `dm`, and expects the picker each time.

**Proposal: one family rule.** `HeaderMealPicker` stands in the head of every page that logs food into the diary,
left of ⋯ or of the single icon: the camera page `/photo`, the search `/add`, the food page `/food/$foodId`, "Meal
eintragen" and the AI review (and `/scan`'s result, which is the food page). It shows the meal's name and its time,
or "Neu" for a meal this log begins (as today). Changing it changes the target of this log on that page: on
`/photo`, `/add`, `/food` and "Meal eintragen" the pick goes into the URL with `replace` (the `/add` model, so back
and the following pages keep it), on the review into the draft (as today). Nobody has to go back a step.

- `/entry/$entryId` (editing a logged entry): recommendation: the picker shows the entry's meal and a change moves
  the entry on "Änderungen übernehmen" (`placeMovedEntry` exists, `diary-meals.md` "Drag and drop"); a second way
  beside the diary's drag, which is broken right now (bug list). This reverses F1 of the clipboard plan for `/entry`.
  The same for `/quick-add` (a quick entry). The group page keeps none (a whole group moves by dragging; open
  question H7-b).
- `into` flows (adding to a saved meal, a review, a group): no picker, no diary meal involved (unchanged).
- Trainings: no picker (no diary meal).

This reverses decision F (and F1) of `2026-12-zwischenablage-pins-zielmahlzeit.md` for the food page and "Meal
eintragen": the reason then was "no room", which H1 removes.

**Open questions.** H7-a The picker on `/entry` and `/quick-add`, moving the entry on "Änderungen übernehmen"?
Recommendation: yes. H7-b On the group page too (moves all its entries)? Recommendation: no, dragging the group row
does it.

**Files.** `FoodLogPage.tsx`, `MealLogView.tsx` (search params into the URL with `replace`), `QuickAddPage.tsx`,
`db/entries.ts` or `db/diaryMeals.ts` only if `placeMovedEntry` needs a caller path (`offline-sync`: no schema
change); design system row "The meal a page logs into"; `logging.md`, `meals-and-foods.md`, `diary-meals.md`.

**Tests.** `test/log-target-twin.test.tsx` turns around: `/photo`, `/add`, `/food`, "Meal eintragen" and the review
render one button `/^Mahlzeit: /` in the head, left of ⋯ or the single icon; a pick on each changes where
"Eintragen" logs; `/entry` and `/quick-add` show the entry's meal and move it on saving; with `into` none anywhere.
E2E `log-target.spec.ts` (both iPhone engines, by touch) for every way from the tab bar "+" and the meal "+".

## Bugs recorded for the bug fix session (not planned here)

1. Entries in diary meals can no longer be dragged (`features/diary/DiaryDnd.tsx`, `GroupRow wrapHead`).
2. Multi line text on a logged meal page is cut off at top and bottom (`DiaryGroupPage`; candidates: `MarqueeText`
   in `IngredientCard` names, `HintField`, the name field).
3. "Zuletzt" chips run out over the right edge (`components/SuggestionTile.tsx`, `SuggestionRow`).
4. List rows of own meals and trainings have more space below than own foods (`MealsPage`, `TrainingsPage` against
   `CustomFoodsPage`; `SavedPicture size="row"` in `ItemRow leading`).
5. The expand toggle of saved entries opens but does not close (`components/GroupRow.tsx`, `lib/expandedGroups.ts`).
6. The marquee is too slow (28 px/s, `components/MarqueeText.tsx`, `index.css` `.marquee`); decided: 45 px/s.

## Implementation order (one fresh session per block)

1. **Library** (after the owner's yes): `HeadMenu` with the kind order, group label and dialogs; `data-head-indicator`
   on the three signs; `NameTitle`; `Page` and `Section` titles in `MarqueeText`; `headActionViolations`,
   `headLineViolations` with their pure tests; ESLint selector with today's offenders in `GUARD_EXCEPTIONS` (the list
   only shrinks); gallery pieces, `LAYERS`, lookup rows (`HeadMenu` replaces "The ⋯ of a diary card"; "Pinning on the
   page of a thing", "Saving for reuse", "Icons without a word" rewritten); the token `--head-icon-pitch` with the
   head cluster class and its tap check (H6); `design-system-coverage` green.
2. **H7 first look and H2 logic** (two small sessions, independent): H7's reproduction on the iPhone and the `/add`
   vitest (fix only a real cause found there); H2's pure "equal" helpers, `SaveMealDialog` preselecting the update,
   the sport page reading the entry's template; `save-offer.test.ts`. H2 still in today's icons, so it can ship alone.
3. **H1 diary**: meal card, empty meal card, meal page, training card, diary head on `HeadMenu` (add, yesterday,
   paste, steps, copy, save, delete; clipboard group); `DiaryCardMenu`, `ClipboardMenu` gone; `head-menu-twin` started;
   E2E: `diary-card-menus.spec.ts`, `day-meals.spec.ts`, `diary-training.spec.ts`, `ios-layout.spec.ts`,
   `routeRun.ts`; `diary.md`, `diary-meals.md`, `trainings.md`, `bolus.md`.
4. **H1 record pages**: group page, package page, sport page, review ([picker] [⋯]), both log views, three editors,
   food page, `/quick-add` with the H2 rule and the H7 picker (`/food`, "Meal eintragen", `/entry`, `/quick-add`;
   `log-target-twin`, `log-target.spec.ts`); the list pages' paste into ⋯; `PinToggleButton` removed; `editor-heads-twin`, `log-views-twin`,
   `group-pages-pins`, `save-offer-twin`; `meals-and-foods.md`, `logging.md`, `navigation.md`, `ai-analysis.md`.
5. **H1 rest**: photos page, photos card, trash "Fotos", progress "Großansicht" by H1-g; `GUARD_EXCEPTIONS` empty;
   `progress-photos.md`.
6. **H4**: `NameTitle` in the editors, group page, review, package page (by H4-b; with a synced field this block loads
   `offline-sync` and is split: schema and sync first, UI second); `name-title-twin`, E2E helper `rename`.
7. **H3**: "Analysieren" on every logged group, the photo sheet path, `group-analyse.test.ts`.
8. **Check session**: `pnpm lint && pnpm typecheck && pnpm test`, full E2E, screenshots at 390 px on both iPhone
   engines of every head of the inventory, a touch test of every ⋯ menu, of neighbouring head icons (H6), of the
   picker on every page of H7, of renaming and of analysing a saved meal's group; docs read against the code.
