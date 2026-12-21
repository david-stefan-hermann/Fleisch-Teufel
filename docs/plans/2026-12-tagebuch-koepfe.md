# Diary heads: one card head, one card menu, tighter icons, no "nicht angerechnet", name tap, no scrollbars

**Status (2026-12-20).** The owner approved the plan: every open question (2a, 2b, 2c, 3a, 4a, 5a, 5b, 5c, 6a) is
decided as recommended, and the new building blocks `DiaryCardMenu`, `useHold` and `InlineTarget onHold` are approved.

**Implemented (2026-12-20, not committed):** point 6 (scrollbars), block 1 (library), block 2 (points 1, 3, 4),
block 3 (point 2) and block 4 (point 5); the check session (block 6) ran on 2026-12-21. Open: the iPhone check.

- Point 6: the global rule in the base layer of `index.css`, the `.wheel` lines gone; `test/scrollbars.test.ts`,
  `e2e/desktop-scrollbars.spec.ts` (page, scrolling boxes and a scrolling dialog body on a computer), the route run
  reads `scrollbar-width: none` on `html` in both iPhone engines.
- Block 1: `components/DiaryCardMenu.tsx` (gallery piece "Aktionen für Frühstück"; the generic `DropdownMenu` piece's
  trigger is now "Zwischenablage"), `components/hold.ts` (`pressHold`, `useHold`, `LONG_PRESS_MS`; `usePressSelect`
  runs on `pressHold`), `InlineTarget onHold` (gallery piece), `SaveTrainingDialog` moved to `components/` with the
  required `count` line (callers pass their activities; gallery piece "Als Training speichern", the `NameDialog`
  piece is now "Eigener Name"), `test/hold.test.tsx`, lookup rows (wired by blocks 3 and 4).
- Block 2: one card head in `Section` (title column `flex-1`, `h2` `min-w-0` without clipping (a clip would cut the name menu's hit area), a plain title wraps instead of
  truncating so a long settings title is never cut on a narrow phone, action box `shrink-0 gap-1` with
  `data-section-action`, head `min-h-13` with an action); `titleClassName` removed; `ExerciseCard`, `MealCard`,
  `EmptyMealCard`, `ProgressPhotosSection`, `TrashPage` pass fragments; the day image's meal title is
  `MarqueeText still`. ESLint `CARD_HEADS` refuses a hand-built action box or title box (`lint-guards.test.ts`),
  `test/diary-heads-twin.test.tsx` holds the three diary heads, `headOverlapViolations` (pure part
  `test/head-overlap.test.ts`) runs in the gallery and the route run, `ios-layout.spec.ts` checks both diary heads at
  390 px with every icon. Point 3: `gap-1` in `Section`, `Page` and `DialogHeader`, `size="icon"` exactly 44 px to
  hit. Point 4: the badge is gone at all seven places (and the gallery), `StepsRow`, `ExerciseCard`, `DayShareImage`
  and `ShareDayDialog` lost their crediting props; the calorie card's grey "+ 0" stays.
- Block 3 (point 2): `DiaryMealMenu` and `TrainingCardMenu` are thin callers of `DiaryCardMenu` (no menu markup of
  their own). The training menu: "Kopieren", "Als Training speichern" (`trainingItemsFromEntries`,
  `saveTrainingFromEntries`, `MAX_TRAINING_ITEMS` in `db/entries.ts`; `SaveTrainingDialog` with the count line),
  "Wie gestern eintragen", separator, "Alle Trainings löschen"; shown only while the card has a training that is not
  steps. `test/diary-card-menu-twin.test.tsx` (meal card, meal page and training card: items, order, icons,
  separator, disabled states, toasts, undo, no menu without own records; the old `TrainingCardMenu` block of
  `components.test.tsx` moved here), `test/training-save-from-day.test.ts`, `e2e/diary-card-menus.spec.ts`
  ("Wie gestern" with the weight of the day, "Als Training speichern" with a package, no menu on steps only).
  Copy names stay as they were: the meal under its name, the training under "Training <Datum>" (a card title alone
  would say nothing).
- Block 4 (point 5): the meal card head is one link (name, kcal, chevron) in `MealNameMenu kcal`, `meta` empty; a hold
  (or `contextmenu`) opens the controlled picker, anchored on an `aria-hidden` mark inside the link, named by the link
  (`aria-labelledby`), so the focus returns to the link through `DropdownMenuContent`. On `/diary-meal` the title's
  name is the picker's button (a tap), an `InlineTarget twoLine` (44 px box: the header title clips an area beyond its box). The 12/20 px title gap special case of `Section` is gone (no title control
  next to a `meta` link any more). Tests: `diary-heads-twin.test.tsx` (link and search, hold opens without
  navigating, a choice renames, a tap navigates, `contextmenu`, the page's tap, the training head stays plain),
  `e2e/meal-name-hold.spec.ts` (real touch in Chromium: tap, hold, scroll; pointer events and the callout style in
  WebKit, added to the `webkit-iphone` project), E2E rename paths through `e2e/mealName.ts`.

Plan of 2026-12-20 for the owner's points on the diary heads (screenshots of the production iPhone app, diary of a
past day). Paths are relative to `apps/web/src` unless they start with `apps/`, `docs/` or `packages/`. Line numbers
are the state of the working tree on 2026-12-20 (uncommitted design system change included; the head code of point 1
is the same in `HEAD`). Every point names the model it follows, the family of places it applies to and the twin tests
that keep the family equal. Nothing is built inside a feature: the missing pieces go into the library first (block 1).

Owner decisions of 2026-12-20 already in this plan: the ⋯ menus **stay** in the meal card, on the meal page and in
the training card, and the training card's menu becomes the twin of the meal's (point 2); the icons in card heads
move a little closer (point 3); the badge "nicht angerechnet" goes (point 4).

This plan runs after the plan `2026-12-zwischenablage-pins-zielmahlzeit.md` (its blocks 1, 2 and 4 change
`MarqueeText`, `RowTitle` and the save icon family D, which this plan uses). It does not touch what that plan owns.

## Task → existing building block or new one, and why

| Task                                                   | Building block                                                                                                                                | Why                                                                                                                                            |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| 1: the head of the meal card and the training card     | existing `Section` (`components/Page.tsx`), its head made safe for every card                                                                 | Both heads are `Section`; the bug is that each card fills its head by hand. One fix in the library fixes every card head                       |
| 1: a long name in a card head                          | existing `MarqueeText` (through the meal name, as today)                                                                                      | The lookup table names it for "a name too long for its line"                                                                                   |
| 2: the ⋯ menu of a diary meal and of the training card | **new** `DiaryCardMenu` (library), built from `DropdownMenu`, the two menus of today become thin callers                                      | Two menus are built twice today (`DiaryMealMenu`, `TrainingCardMenu`) and already differ; one piece fixes order, icons, words and behaviour    |
| 2: the dialog of "Als Training speichern"              | existing `SaveTrainingDialog`, moved from `features/exercise` into the library next to `SaveMealDialog`, with the same `count` line           | The menu is a library piece and may not import a feature; the two save dialogs are twins                                                       |
| 3: the gap between head icons                          | existing `gap-1.5` of `Section action`, `Page actions`, `DialogHeader action`, one smaller value for all, and the 46 px area of `size="icon"` | One rule ("Neighbours") holds every icon group of a head                                                                                       |
| 4: the credit state without the badge                  | existing `KeyValueRow tone="muted"` of the calorie card's row "Training" (`CalorieCard.tsx:100`)                                              | The calorie card already shows what is credited as a number; that is the state, not a sentence                                                 |
| 5: the meal name in its card head opens the page       | existing `InlineTarget asChild` around a `Link`, as the kcal link today (`MealCard.tsx:124`)                                                  | The head target that opens the meal's page exists; it grows to take the name                                                                   |
| 5: a long press on the name opens the name picker      | **new** prop `onHold` of `InlineTarget` plus a library hook `useHold` (`components/hold.ts`), taken out of `usePressSelect`                   | The app's press and hold model is the photo selection (`features/progress/photos/pressSelect.ts`); it moves into the library, it is not copied |
| 6: no scrollbar anywhere                               | one rule in the base layer of `index.css`; the local rule of `.wheel` goes                                                                    | One rule instead of a class per scrolling box                                                                                                  |

New: `DiaryCardMenu`, `useHold` and `InlineTarget onHold` (block 1). All need the owner's yes (design system "Adding
a building block"); the models are the two menus of today and `usePressSelect`.

## 1. The head of the training card

**Cause.** Both heads are `Section` heads, but each card fills them by hand, and the training card leaves out what
keeps the parts apart:

- `Section` head (`components/Page.tsx:172` to `:203`): `justify-between`; the title column is
  `flex min-w-0 items-center gap-x-5` without `flex-1` (`:180`), the `h2` is `min-w-0` without `overflow-hidden`
  (`:181`), `meta` is `shrink-0` (`:191`), the action is a `contents` box (`:199`).
- Training card (`features/diary/ExerciseCard.tsx:147` to `:174`): title a plain `span` "Training" (`:149`), meta
  kcal plus `Badge` "nicht angerechnet" (`:150` to `:157`), action `div.flex items-center gap-1.5` (`:159`) with
  footprints (`:160`), paste (`:161`, built at `:116`), ⋯ (`:162`) and "+" (`:163`).
- Meal card (`features/diary/MealCard.tsx:109` to `:157`): `titleClassName="min-w-0"` (`:114`), the name inside
  `MarqueeText`, which clips (`:118`), the action box `shrink-0` (`:133`).

At 390 px the card is 356 px inside. The head keeps 34 px (16 left, 10 right, 8 gap); four icon buttons take 178 px
(buttons are `shrink-0`, `ui/button.tsx:11`); 144 px stay for title and meta. The training card needs about 270 px
("Training" 66, gap 20, "255 kcal" 58, gap 8, badge 118). The title column may shrink below its content
(`min-w-0`), so the `h2` gets 0 px and "Training" overflows visibly under "255 kcal", and the meta (`shrink-0`, 184
px) overflows the column by about 40 px and is painted over the first icons: the badge over the footprints, and with
the paste icon shown one more icon is covered. The meal card does not break because its name clips and its meta is
only "320 kcal ›".

Not reproduced in a browser: it needs a seeded account with crediting off and the steps access, and a build while
other sessions run E2E. The arithmetic and the class difference are the evidence; block 2 adds the E2E check that
reproduces it first.

**Two builds, one building block.** Both cards are `Section`, but each writes its own title wrapper and action box
(`MealCard.tsx:116`, `:133`; `ExerciseCard.tsx:149`, `:159`) and the empty meal card a third (`MealCard.tsx:253`,
`:256`). That is the defect behind the bug.

**Proposal: one safe head in `Section`.**

- Title column `min-w-0 flex-1`, the `h2` `min-w-0 overflow-hidden`; a plain title truncates, a name passes
  `MarqueeText` (as now). `meta` stays `shrink-0`; the action becomes a real box of `Section`:
  `flex shrink-0 items-center` with the gap of point 3 and `data-section-action` (the end line check reads its last
  control, as today). Pages pass their icons as a fragment; the hand-written boxes at `MealCard.tsx:133`, `:256` and
  `ExerciseCard.tsx:159` go, and so do the `min-h-11` spans (`ExerciseCard.tsx:149`, `MealCard.tsx:116`): the head
  height of a card with an action goes into `Section`.
- With the badge gone (point 4) and the gap of point 3 both heads have the same shape: title, kcal, four icons
  (meal [paste] [syringe] [⋯] [+], training [footprints] [paste] [⋯] [+]). At 390 px: 356 − 34 − 172 = 150 px for
  title and meta; "Training" plus "255 kcal" need 144, a long meal name runs.
- The day image (`DayShareImage.tsx:89`, `:146`) uses the same `Section` and needs no change.

**Family.** Every `Section` head with an action: meal card, empty meal card, training card, "Aktivitäten" of
`DiaryTrainingPage` (`:296`), the editors' cards, the gallery.

**Files.** `components/Page.tsx`, `features/diary/ExerciseCard.tsx`, `features/diary/MealCard.tsx`,
`features/design/DesignPage.tsx` (a piece "Kartenkopf, voll": long name, kcal link, four icons), design system line
93 (`Section`), `trainings.md` ("Diary training card").

**Tests.** New check `headOverlapViolations` in `apps/web/e2e/tapTargets.ts` (title text, meta and every control of
a `section` head do not intersect and stay inside the card), pure part in `test/head-overlap.test.ts`, run by
`design-system.spec.ts` and `routes.spec.ts` on every route, so the whole family is held. `ios-layout.spec.ts:110`
gets the training card next to the meal card at 390 px with the clipboard filled. New `test/diary-heads-twin.test.tsx`:
meal card, empty meal card and training card render one action box of `Section`, no hand-written one, the same order
rule (paste before ⋯, "+" last).

## 2. One ⋯ menu for a diary meal and the training card

**Today.**

| Action                  | Meal: `DiaryMealMenu` (`features/diary/DiaryMealMenu.tsx`, in `MealCard.tsx:137`, `DiaryMealPage.tsx:97`)                                                                                               | Training: `TrainingCardMenu` (`features/diary/TrainingCardMenu.tsx`, in `ExerciseCard.tsx:162`)                                                  |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Trigger                 | `IconMore`, „Aktionen für <Mahlzeit>“ (`:56`); in the card only while the meal has entries (`MealCard.tsx:136`), on the page always                                                                     | `IconMore`, "Aktionen für Training" (`:38`); always, also on an empty card                                                                       |
| "Kopieren"              | `IconCopy`; `copyMealWithToast` (`MealCard.tsx:390`): kind `meal` under the meal's name, `notifyCopied`                                                                                                 | `IconCopy`; `copyTrainingToClipboard` (`db/clipboard.ts:150`) under "Training <Datum>", steps left out (`trainingParts`, `:131`), `notifyCopied` |
| "Als Meal speichern"    | `IconSaveForReuse`; `SaveMealDialog` (name „<Mahlzeit> <Datum>“, line „Alle N Zutaten werden einzeln …“), `saveMealFromEntries` (`db/entries.ts:728`), toast „„…“ gespeichert“; entries stay unattached | missing                                                                                                                                          |
| "Wie gestern eintragen" | `IconHistory`; only while a fitting meal of yesterday exists; `copyYesterdayWithToast` (`MealSuggestions.tsx:26`), undo toast                                                                           | `IconHistory`; only while yesterday has trainings; `logCopiesWithUndo` (`ExerciseCard.tsx:346`), undo toast „Trainings von gestern eingetragen“  |
| Delete                  | separator, red `IconDelete` "Mahlzeit löschen": `removeEntriesWithUndo` at once, toast „„<Mahlzeit>“ gelöscht“ with undo, then `onDeleted` (the page leaves)                                            | separator, red `IconDelete` "Alle Trainings löschen": `removeTrainingsWithUndo` at once, toast „Alle Trainings gelöscht“ with undo               |

No action asks first; everything that can be undone is done at once with an undo toast (design system "Deleting").

**Proposal: `DiaryCardMenu` (library, `components/DiaryCardMenu.tsx`).**

- One menu, fixed order, fixed icons: [`IconCopy` "Kopieren"] [`IconSaveForReuse` "Als Meal speichern" / "Als
  Training speichern"] [`IconHistory` "Wie gestern eintragen", only when given] separator [red `IconDelete` the
  delete word]. Props: `label` (the trigger's „Aktionen für …“), `onCopy`, `save` (the word and the dialog to open),
  `yesterday` (an action or null), `deleteLabel` and `onDelete`, `iconClassName` (card 20 px, page 24 px), `busy`
  through one `useSubmitting` inside, as today. The trigger stays `IconMore` (released for card and page heads).
- Shown in both cards only while the card has something of its own (a meal entry, a training that is not steps): the
  meal card's rule (`MealCard.tsx:136`). An empty training card has no menu; its "Wie gestern" is the chip
  (`ExerciseCard.tsx:128`), as on an empty meal. The meal page keeps its menu while it shows the meal (emptied: the
  entries actions disabled, as today).
- `DiaryMealMenu` and `TrainingCardMenu` become callers that pass their actions (or are inlined into the cards); the
  menu markup exists once.
- Training actions:
  - "Kopieren": as today (all trainings of the day without steps, a package keeps its mark, name "Training <Datum>").
  - "Als Training speichern": `SaveTrainingDialog` (moved to `components/`, new mode only, name "Training <Datum>"
    as the copy, a `count` line „1 Aktivität wird als wiederverwendbares Training gespeichert“ / „Alle N Aktivitäten
    werden als wiederverwendbares Training gespeichert“, the twin of `SaveMealDialog`), then `saveTraining`
    (`db/entries.ts:357`) and the toast „„…“ gespeichert“. What it saves:
    - the activities are every training of the day in diary order, packages taken apart into their activities (the
      meal takes groups apart into ingredients the same way); each keeps sport, minutes, intensity and note;
    - one activity gives a saved training of one activity (what the sport page's save gives), several give one saved
      training with all of them as activities;
    - steps are never an activity (`trainingParts` drops them); a card with only steps has no menu;
    - kcal are not saved: a saved training always computes with the weight of the day it is logged (typed kcal of an
      entry are not kept, as a saved training has no kcal field);
    - the entries stay as they are (not attached), as "Als Meal speichern" leaves its entries; the new training is
      not pinned;
    - the photo: the first live saved training among the rows that has one shares it (the meal shares the first
      group photo); else none;
    - more than 20 activities (the schema's limit, `extraItems` max 19) disable the item; no message.
  - "Wie gestern eintragen": as today. Computed kcal are computed again with the weight of **this** day
    (`logCopiesWithUndo` reads `readTrainingWeight(db, date)` inside, `copiesOf` recomputes from MET and minutes);
    typed kcal stay as typed; without any weight the standard 75 kg (mark "Standardgewicht" on the entry's page).
    So 255 kcal yesterday at 80 kg become about 249 kcal today at 78 kg. The rule is the existing one
    (`trainings.md`, "Weight of the day"); nothing new.
  - "Alle Trainings löschen": as today, at once with undo, steps stay.

**Wording twins.** "Mahlzeit löschen" names the card's thing; the training card holds several trainings, and
"Training löschen" would read as one entry (the package page uses "Training löschen" for one package,
`DiaryTrainingPage`). Recommendation: keep "Alle Trainings löschen" and make the toast its twin: „Alle Trainings
gelöscht“ (today's) next to „„Abendessen“ gelöscht“. Copy and save names: meal „<Mahlzeit> <Datum>“, training
„Training <Datum>“ (the card's title plus the date, the same rule).

**Family.** The meal card, the meal page and the training card (one menu); the save dialogs `SaveMealDialog` and
`SaveTrainingDialog` (one look and line).

**Open questions.** 2a: no menu on an empty training card, "Wie gestern" by the chip only (as the meal)?
Recommendation: yes. 2b: "Als Training speichern" leaves the entries unattached (as the meal)? Recommendation: yes;
attaching is what the package page's save does. 2c: the toast and word "Alle Trainings löschen" kept? Recommendation:
yes.

**Files.** New `components/DiaryCardMenu.tsx`; move `features/exercise/SaveTrainingDialog.tsx` to `components/`
(callers `DiaryTrainingPage.tsx`, `TrainingLogView.tsx`, `db/trainingGroupDraft.ts` type import) with `count`;
`DiaryMealMenu.tsx`, `TrainingCardMenu.tsx`, `MealCard.tsx`, `ExerciseCard.tsx`, `DiaryMealPage.tsx`; a pure helper
`trainingItemsFromEntries` in `db/entries.ts` (from `trainingParts`); `DesignPage.tsx` (the `DropdownMenu` piece at
`:2411` becomes `DiaryCardMenu`, `LAYERS` in `e2e/design-system.spec.ts:48`); lookup table rows "⋯ of a diary card"
and the save dialogs; `diary.md` (line 78), `diary-meals.md` (lines 83 to 85), `trainings.md` (lines 208 to 210,
234).

**Tests.** New `test/diary-card-menu-twin.test.tsx`: meal card, meal page and training card open the same item
order, icons and separator; "Wie gestern" only when given; copy, save, yesterday and delete each with the same
toast kind (copy `notifyCopied`, save success, yesterday and delete undo, nothing asked); no menu on an empty
training card or a meal of waiting analyses only. `test/training-save-from-day.test.ts`: one activity, a package and
a single training mixed, steps left out, no kcal saved, entries unchanged, 21 activities disabled. `components.test.tsx:1888`
(the `TrainingCardMenu` block) moves into the twin test. `design-system-coverage` green for the new piece. E2E:
`diary-training.spec.ts:115`, `:639` to `:650` (the training menu now has "Als Training speichern", none on an empty
card); `routeRun.ts:265`.

## 3. A smaller gap between head icons

**Today.** Card heads: the pages write `gap-1.5` (6 px) in their action box (`MealCard.tsx:133`, `:256`,
`ExerciseCard.tsx:159`); page headers `gap-1.5` (`Page.tsx:98`), the header row itself `gap-1` (`:85`);
`DialogHeader action` `gap-1.5` (`ui/dialog.tsx:131`). The design system's "Neighbours" rule asks `gap-1.5` for 40 px
icon buttons (line 268). The reason: `size="icon"` is 40 px with an `after:-inset-[3px]` area (`ui/button.tsx:41`), 46
px to hit, so 6 px is where two areas touch.

**Proposal.** `gap-1` (4 px) for every icon group of a head (card, page, dialog), written once: in the action box of
`Section` (point 1), in `Page` and in `DialogHeader`. To keep areas from overlapping, `size="icon"` gets an exactly
44 px area (`after:-inset-0.5`): the minimum of the design system, still 21 px around the centre, and the areas of two
neighbours touch at 4 px. Centres move from 46 to 44 px apart; a card head of four icons is 6 px narrower. The end
line (glyph centre 30 px from the edge) does not change: the head keeps `pr-2.5`.

**Family.** `Section action`, `Page actions`, `DialogHeader action`, `IngredientCard` head; design system lines 93 and 268.

**Open question 3a.** 4 px with 44 px areas, or 5 px (`gap-1.25`, not on the scale) with the 46 px area overlapping
by 1 px? Recommendation: 4 px and 44 px (on the scale, no overlap; the tap check stays as strict).

**Files.** `components/Page.tsx`, `components/ui/dialog.tsx`, `components/ui/button.tsx` (`icon` area), design
system lines 93 and 268.

**Tests.** `tapTargets` checks on `/design` and every route (21 px around each centre, no point on a neighbour's
area) catch a wrong value; `test/lint-guards.test.ts` or a new vitest pins `gap-1` in the three head boxes and the
44 px area of `size="icon"`.

## 4. "nicht angerechnet" goes

**Today, every place.**

| Place                                                            | What                                                                                          |
| ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Training card head `ExerciseCard.tsx:154`                        | `Badge secondary` while trainings are not credited                                            |
| Steps row `features/steps/StepsRow.tsx:35`                       | `Badge muted` under the steps (diary and day image, `DayShareImage.tsx:93`)                   |
| Calorie card `features/diary/CalorieCard.tsx:96`                 | `Badge muted` next to "Training" while nothing is credited; the value "+ 0" in `tone="muted"` |
| Sport page `features/exercise/SportPage.tsx:170`                 | mark of `TrainingKcal` at the kcal box                                                        |
| Package page `features/diary/DiaryTrainingPage.tsx:249`          | the same mark                                                                                 |
| "Training eintragen" `features/exercise/TrainingLogView.tsx:175` | the same mark                                                                                 |
| Steps page `features/steps/StepsPage.tsx:142`                    | the same mark for steps                                                                       |
| Gallery `DesignPage.tsx:1168`, `:2259`                           | examples                                                                                      |

Reports have no such badge (the expenditure card says "Am Tag, ohne/mit Training", `ExpenditureCard.tsx:100`, a label
of a figure, which stays).

**Proposal.** It goes everywhere: the owner's reason (one chose the setting oneself) holds on every page, and a badge
left on the training pages but not in the diary would make the same state look different. What still shows the state
without a sentence: the calorie card's row "Training" adds exactly the credited kcal ("+ 0", grey, while nothing
counts; the steps alone while only steps count), and the budget ring follows it. Rows and pages keep showing the kcal
burned, in their colour: they say what was burned, the calorie card says what counts. No new styling of the kcal
numbers.

**Open question 4a.** Everywhere, or only in the diary (card head and steps row)? Recommendation: everywhere,
including the calorie card's badge (its grey "+ 0" stays).

**Files.** `ExerciseCard.tsx` (also the prop `credited` if nothing else needs it), `StepsRow.tsx` (prop `credited`
and the day image's `stepsCredited`, `ShareDayDialog.tsx:32`), `CalorieCard.tsx`, `SportPage.tsx`,
`DiaryTrainingPage.tsx`, `TrainingLogView.tsx`, `StepsPage.tsx`, `DesignPage.tsx`; docs: `trainings.md` (line 95,
185), `steps.md` (line 44), design system line 264 (the example "nicht angerechnet" in "No explanation texts" becomes
"geändert" alone).

**Tests.** `components.test.tsx:2232` (the steps row text without the badge); a vitest that no page renders the text
"nicht angerechnet" with both settings off (diary, the four pages); the calorie card row "+ 0" grey with crediting
off.

## 5. Tap on the meal name opens its page, a long press the name picker

**Today.**

- The name is `MealNameMenu` (`features/diary/MealNameMenu.tsx:52` to `:61`): an `InlineTarget` as
  `DropdownMenuTrigger` around `MarqueeText`, label „<Name>, Name ändern“; a tap opens the four standard names, own
  names and "Eigener Name" (`NameDialog`). It is not `HeaderMealPicker` (that one picks the meal a page logs into).
- kcal and chevron are a second target, `InlineTarget asChild` around a `Link` to `/diary-meal`
  (`MealCard.tsx:124` to `:129`).
- The meal page title is plain text with the relative day (`DiaryMealPage.tsx:81` to `:87`).
- Training card: the title "Training" is plain text; there is no page of the training card and no name to pick.
- Press and hold in the app: the photo selection `usePressSelect` (`features/progress/photos/pressSelect.ts`:
  `PRESS_SELECT_MS` 400, `SLOP_PX` 8, `pointercancel` ends it, `contextmenu` prevented, the click after the hold
  swallowed) with `[-webkit-touch-callout:none] select-none` on the row (`PhotosPage.tsx:206`). `HOLD_MS` in
  `components/swipe.ts:22` is not a long press: it is the 200 ms rest of a right swipe before the pin. The diary drag
  waits 300 ms (`DiaryDnd.tsx:48`), the assistant figure 450 ms (`features/assistant/machine.ts:20`).

**Proposal.**

- Library (block 1): `components/hold.ts` `useHold({ onHold })` is the timer part of `usePressSelect` (400 ms as
  `LONG_PRESS_MS`, not to be confused with the swipe's `HOLD_MS`; 8 px slop; ends on `pointercancel` and
  `pointerup`; swallows the click after a hold; prevents `contextmenu` during the press); `usePressSelect` builds on
  it. `InlineTarget onHold` spreads it and adds `select-none [-webkit-touch-callout:none]`; a `contextmenu` event
  (right click, Shift+F10, the menu key) also calls `onHold`.
- Meal card head: name, kcal and chevron become **one** `InlineTarget asChild` `Link` to `/diary-meal` (name in
  `MarqueeText`, kcal and chevron `shrink-0` behind it), label „<Name>, <N> kcal“. `onHold` opens the name menu
  (`MealNameMenu` becomes a controlled menu: `open` state, anchored on the link, focus back to the link through
  `focusBack`). The meal card's `meta` is then empty.
- The chevron stays: it is the sign that the head opens a page (design system line 121: "the meal's kcal link its
  forward arrow"); the training card's head has none because it opens nothing.
- Meal page: the name in the title becomes the name menu's trigger (`InlineTarget`, a tap opens it, `onHold` too),
  the relative day stays grey behind it. This is the way in for the keyboard and screen readers, which have no long
  press (VoiceOver's double tap and hold is not reliable).
- An empty meal card and a meal of waiting analyses only keep the plain name (nothing to open, no record to rename).

**Reliable on iOS.**

- No callout or link preview: `-webkit-touch-callout: none` on the link (an `<a href>` gets the iOS preview menu
  otherwise); `user-select: none`, so the hold selects no text.
- No context menu: `contextmenu` prevented during the press (Android, desktop).
- Scroll does not trigger it: 8 px of movement end the timer, and iOS sends `pointercancel` once it scrolls.
- A tap still opens: a press under 400 ms is a normal click; after a hold the click is swallowed, so the page does not
  open behind the menu.
- `MarqueeText` without `replay` inside the link (a tap opens, as in rows).
- Swipe and drag do not reach the head: rows are dragged, the head is in no `DraggableRow`.

**Family.** Meal card head, meal page head, training card head (plain, unchanged), the gallery piece of the name
menu.

**Open questions.** 5a: name, kcal and chevron as one link, the chevron kept? Recommendation: yes. 5b: on the meal
page a tap on the name opens the picker (the page cannot open itself)? Recommendation: yes, it is also the keyboard
way. 5c: a long press anywhere on the link (also on the kcal) opens the picker? Recommendation: yes, one target, one
gesture.

**Files.** New `components/hold.ts`; `components/tappable.tsx` (`InlineTarget onHold`);
`features/progress/photos/pressSelect.ts` (on `useHold`); `MealNameMenu.tsx`, `MealCard.tsx`, `DiaryMealPage.tsx`,
`DesignPage.tsx` (the name menu piece at `:2433` with `onHold`, its `LAYERS` entry), design system line 121
(`InlineTarget onHold`) and a lookup row "a second action of a header target: long press", `diary-meals.md` (lines
79 to 82).

**Tests.** New `test/hold.test.ts` (fake timers: 399 ms is a click, 400 ms a hold and the click is swallowed, 9 px of
movement and `pointercancel` cancel, `contextmenu` calls `onHold`). `diary-heads-twin.test.tsx`: the card name is a
link to `/diary-meal` with the meal's search; a hold opens the menu with the standard names and the link does not
navigate; on the page a click opens the same menu; a choice renames (`chooseMealName`). E2E to adapt
(`day-meals.spec.ts:509`, `:548`, `:581`; `ios-layout.spec.ts:97`, `:114`; `routeRun.ts:257`;
`design-system.spec.ts:49`): rename through the page or a held touch; one WebKit touch test that a tap opens the page
and a hold opens the menu without the iOS callout.

## 6. No scrollbars

**Today.** Only the wheel hides its bar (`index.css:310` to `:319`, `.wheel`: `scrollbar-width: none` and
`::-webkit-scrollbar { display: none }`). Every other scrolling box draws the platform bar: the page,
`SuggestionRow` (`components/SuggestionTile.tsx:71`), `PhotoStrip` (`:85`, `:175`), `DialogBody`
(`components/ui/dialog.tsx:171`), `DropdownMenuContent` (`ui/dropdown-menu.tsx:57`), `SelectContent`
(`ui/select.tsx:82`), `FullscreenOverlay` (`:82`), the photo strips of `/progress` (`ProgressPhotosSection.tsx:33`,
`PhotoPage.tsx:104`) and the big photo view (`Lightbox.tsx:132`, `:224`). No other local hack exists (no
`scrollbar-*` class, no other `::-webkit-scrollbar`).

**Proposal.**

```css
@layer base {
  /* No scrollbar anywhere (owner, 2026-12-20); scrolling by touch, wheel and keys stays. */
  * {
    scrollbar-width: none;
  }
  *::-webkit-scrollbar {
    display: none;
  }
}
```

- `*` includes `html`, so the page bar goes too. The `.wheel` lines `scrollbar-width` and `::-webkit-scrollbar` go;
  its mask and touch rules stay.
- Keyboard: hiding the bar changes no scroll behaviour. The page scrolls with Space and the arrows; a focused chip,
  menu row or field is scrolled into view by the browser (`DialogBody` also by `scrollIntoBody`); `SelectContent`
  moves with the arrows.
- Where a hidden bar could hide that more follows: a long `DropdownMenu` (the name menu with many own names,
  `HeaderMealPicker` on a day with many meals), a long `DialogBody`, `SelectContent`, the horizontal rows. Existing
  cues: `SelectContent` has Radix's scroll buttons (`ui/select.tsx:99`, `:109`); the horizontal rows bleed to the card
  edge (`-mx-4`), so the next chip or photo is cut at the edge; menus and dialogs end at the available height, so a
  row cut at the bottom shows more. No fade exists except the wheel's mask.

**Open question 6a.** Is the cut item enough as the cue, or should menus and dialog bodies get a fade at the bottom
edge while more follows (the wheel's mask as the model)? Recommendation: the cut item is enough; add a fade only if
the iPhone check finds a list that ends exactly on a row boundary.

**Files.** `index.css` (small targeted edits only: other sessions edit it), design system "Rules code cannot check"
(one line: no scrollbars, the global rule), `app-shell.md`.

**Tests.** New `test/scrollbars.test.ts` (reads `index.css` like `contrast.test.ts`): the `*` rule with
`scrollbar-width: none` and `*::-webkit-scrollbar { display: none }` exists, no other `scrollbar-width` or
`::-webkit-scrollbar` in `index.css`, no `scrollbar-` class in `src`. E2E in `routes.spec.ts` (`chromium-desktop`,
where bars take room): on a long page `window.innerWidth === document.documentElement.clientWidth`, and in an open
dialog and the diary's "Zuletzt" row `offsetWidth − clientWidth === 0` and `offsetHeight − clientHeight === 0`; a
computed `scrollbarWidth` of `none` on `html` in both iPhone engines.

## Implementation order (one fresh session per block)

1. **Library** (after the owner's yes to `DiaryCardMenu`, `useHold`, `InlineTarget onHold`): `Section` head safe
   (title column, `overflow-hidden`, action box `shrink-0` with `data-section-action` and `gap-1`, head height),
   `gap-1` in `Page` and `DialogHeader`, the 44 px area of `size="icon"`; `DiaryCardMenu`; `SaveTrainingDialog`
   moved with `count`; `components/hold.ts`, `InlineTarget onHold`, `usePressSelect` on `useHold`; gallery pieces
   ("Kartenkopf, voll", the menu, the name menu with hold), `LAYERS`; `headOverlapViolations` with
   `head-overlap.test.ts`, `hold.test.ts`; lookup table rows and "Neighbours"; `design-system-coverage` green.
2. **Points 1 and 4**: hand-written head boxes out of `ExerciseCard` and `MealCard`, "nicht angerechnet" gone from
   all seven places; `diary-heads-twin.test.tsx` started; `ios-layout` training head at 390 px; `trainings.md`,
   `steps.md`, design system line 264.
3. **Point 2**: both cards and the meal page on `DiaryCardMenu`, "Als Training speichern" with
   `trainingItemsFromEntries`, no menu on an empty training card; `diary-card-menu-twin.test.tsx`,
   `training-save-from-day.test.ts`; E2E of the training menu; `diary.md`, `diary-meals.md`, `trainings.md`.
4. **Point 5**: one head link per meal card, controlled `MealNameMenu` on hold, the page title as the picker; twin
   test, E2E rename paths, WebKit touch test; `diary-meals.md`, design system line 121.
5. **Point 6**: the global rule, `.wheel` cleaned, `scrollbars.test.ts`, the E2E checks; `app-shell.md`. Independent
   of 1 to 4; may run first.
6. **Check session**: `pnpm lint && pnpm typecheck && pnpm test`, full E2E, screenshots of both diary cards and the
   meal page at 390 px on both iPhone engines with every head icon shown, a touch test of both menus, of tap and hold
   on the name and of scrolling every list without a bar; docs read against the code.
