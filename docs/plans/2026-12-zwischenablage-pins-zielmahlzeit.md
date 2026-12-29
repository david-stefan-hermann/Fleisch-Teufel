# Clipboard on the lists, pin mark first, running names, save icons, restore, target meal, pin in the editors

Plan of 2026-12-20 for seven points of the owner (A to G). Paths are relative to `apps/web/src` unless they start
with `apps/`, `docs/` or `packages/`. Line numbers are the state of the working tree on 2026-12-20 (uncommitted design
system change included). Every point names the model it follows, the whole family it applies to and the twin tests
that keep the family equal. Nothing is built inside a feature: missing pieces go into the library first (block 1).

Owner decisions already taken on 2026-12-20: C is a running name (marquee) in rows, not wrapping; F removes the
diary meal picker from "Meal eintragen" without a replacement there, the target is chosen on the camera and search
level; G puts the header pin into the editors.

**Status (2026-12-20, not committed).** Blocks 1 and 2 done. Block 3 (F) done: `HeaderMealPicker` last in the head
of `/add` (title "Suchen", a pick goes into the URL with `replace`, every row links on with it) and of the AI review
([↻] [save] [picker]); `MealTargetSelect` left "Meal eintragen", the food page (`/food`, `/entry`; an entry no longer
moves from its page, the diary's drag does that) and the review, and is deleted; the food page draft keeps only
portion and amount. Every footer that logs reads "Eintragen" (food page, "Meal eintragen", "Training eintragen",
sport page, review, camera form); "Training eintragen" shows its sum as `meta` of "Aktivitäten" instead. Every
`into` footer reads "Hinzufügen" (owner's veto pending): food page into meal, group, analysis (were „Zum Meal
hinzufügen“, „Zum Eintrag hinzufügen“, „Zur Analyse hinzufügen“), `MealLogView` into (was „N Zutaten hinzufügen“),
sport page into (already "Hinzufügen"). Left as they are: the photo sheet footers „Hinzufügen (N Fotos)“ of the
group page and the review (twins of „Analysieren (N Fotos)“ of the camera flow, a photo count, not an `into`
footer) and "Speichern und eintragen". Tests: `test/log-target-twin.test.tsx`, `e2e/log-target.spec.ts` (both
iPhone engines, by touch), E2E specs adapted. Block 4 (D, G) done: "Als Lebensmittel speichern" is an outline
button in `CardActions` at the foot of "Rezept" (disabled without an ingredient), `IconSaveAsFood` is gone (icons,
gallery, the icons without a word); "Training eintragen" lost its save icon and its `SaveTrainingDialog`; the group
page and the package page show `IconSaved` „„<Name>“ aktualisieren“ while attached to a live saved meal or training,
else "Als Meal speichern" / "Als Training speichern"; the AI review dropped its green and takes the same name
pattern; the sport page's saved state is `IconSaved` „„<Name>“ aktualisieren“ too, now active: it opens
`SaveTrainingDialog` (update preselected, or another training) instead of the disabled "Gespeichert als" and the
`NameDialog`. Header pin in the three editors ([pin] [trash], stored records only); every pin write of a saved
training goes through `patchTemplatePin` (`db/pins.ts`), which moves an open editor draft's base along in the same
transaction (`followTrainingDraft`, `formBase` keeps the form mounted), and the training editor reads record, draft
and photo in one transaction. Block 5 (E) done: `IconRestore` in the head of "Zutaten" / "Aktivitäten"
(`useRemoveWithUndo().restore`), the footnote „Ohne …“ is gone; a restored activity comes back with its saved
values. Tests: `test/editor-heads-twin.test.tsx`, `test/log-views-twin.test.tsx`, the save icon twin in
`test/group-pages-pins.test.tsx`; `saved-lists-twin`, `training-pins`, `diary-training-page` adapted. Block 6 (A) done:
`ListPasteButton` (`features/more/ListPasteButton.tsx`, one piece for the three lists) last in the head of
`/meals`, `/custom-foods`, `/trainings`, shown only while `mealSource` / `ownFoodSource` / `trainingClipboard`
(`db/clipboard.ts`) take the clipboard; a tap opens `startNewMeal(db, mealPaste(clip))`, `/custom-food/new?copy=`,
`startNewTraining(db, await trainingPaste(db, clip))`. The new drafts carry `pasted` (what they started with):
"Speichern" is ready at once, an untouched copy leaves without a question and leaves no draft (`newMealPlaceholder`
and `newTrainingPlaceholder` take it, `isNewTrainingDirty`), and `photo: 'keep'` saves the copied photo id. The own
food editor's badge reads „Kopie von „<Name>““ for any source. Tests: `test/clipboard-targets.test.ts`,
`test/saved-lists-paste-twin.test.tsx`, `e2e/lists-paste.spec.ts` (Chromium by touch, WebKit by the row's keyboard
button and a tap). Block 7 (the check session) ran on 2026-12-21. Open: the iPhone check.

## Task → existing building block or new one, and why

| Task                                                                                 | Building block                                                                                                                                                                                   | Why                                                                                                                                                         |
| ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A: show that something fitting is copied, on `/meals`, `/custom-foods`, `/trainings` | existing `IconPaste` ghost icon button in `Page actions`, the twin of `PasteButton` (`features/diary/MealCard.tsx:348`) and of the training card's paste (`features/diary/ExerciseCard.tsx:116`) | The diary shows "you can paste here" as the paste icon in the head of the place it goes to; on a list page the list is the place, its head is the page head |
| A: duplicate a meal, an own food, a training                                         | existing "new" editors, prefilled: `startNewMeal` (`db/mealDraft.ts:127`), `startNewTraining` (`db/trainingDraft.ts:124`), `/custom-food/new?copy=` (`features/foods/CustomFoodPage.tsx:63`)     | "Neues Meal" / "Neues Training" are drafts that store nothing until "Speichern"; "Werte korrigieren" already opens an own food prefilled from another food  |
| A: which clipboard a list takes                                                      | existing `foodClipboard` / `trainingClipboard` (`db/clipboard.ts:123`, `:127`) plus two new pure helpers there                                                                                   | Type safety stays where it is today, one function per target                                                                                                |
| B and C: a row's name with its pin mark                                              | **new** `RowTitle` (library), built from `PinMark` and `MarqueeText`                                                                                                                             | Six places draw "name plus `PinMark`" by hand; one piece decides the order (B) and the running name (C) for every list at once                              |
| C: a name too long for its row                                                       | existing `MarqueeText` (`components/MarqueeText.tsx`), extended (in-view start, shared observers, copy without DOM text)                                                                         | The lookup table already names it for "a name too long for its line"; rows get the same motion as the diary meal head                                       |
| D: "Als Lebensmittel speichern"                                                      | existing `CardActions` with `Button variant="outline"` in the "Rezept" card                                                                                                                      | A worded action of one card; the salad icon goes                                                                                                            |
| D: save for reuse in page heads                                                      | existing `IconSaveForReuse` / `IconSaved`                                                                                                                                                        | Already the rule (design system line 141), applied to every member                                                                                          |
| E: restore the left out parts                                                        | existing `Section action` (40 px ghost `size="icon"`) with a **new icon** `IconRestore`                                                                                                          | A card head action is where an action on the card's list goes; no restore icon exists                                                                       |
| F: the diary meal the search logs into                                               | existing `HeaderMealPicker` (`components/HeaderMealPicker.tsx`) in `Page actions` of `/add`                                                                                                      | The camera page's model; the lookup table already names it for the search (line 122)                                                                        |
| G: pinning in the editors                                                            | existing `PinToggleButton` (`components/PinToggleButton.tsx`) in `Page actions`                                                                                                                  | The header pin of every page that can pin (plan `2026-12-anpinnen-wischen-suche.md`, D11)                                                                   |

New: `RowTitle` (B, C) and `IconRestore` (E), both approved by the owner on 2026-12-20.

## Already decided (record as rules)

- Removing the last part leaves an empty list; only the submit actions are disabled (design system line 98).
- A meal with 0 kcal that has parts stays loggable (`MealLogView` disables only on `empty`, `MealLogView.tsx:126`).
- The footer button of "Meal eintragen" and "Training eintragen" reads exactly "Eintragen" (F4): no kcal number, no
  target, written identically on both, also while disabled.
- "Training eintragen" gets no add button; the pencil leads to the editor. (Lifted for "Meal eintragen", which is the
  meal editor in a second mode: `docs/features/meals-and-foods.md`.)
- "Meal eintragen" has no diary meal picker (F).

They go into `docs/features/meals-and-foods.md` and `trainings.md` in block 5, each with a vitest in the log views
twin test.

## A. Clipboard on the lists under "Mehr"

**Today.**

- One snapshot in `kv` key `clipboard` (`db/clipboard.ts`, not synced): kinds `entry`, `group`, `meal` (food) and
  `training`. It lives 30 minutes after copying (`CLIPBOARD_TTL_MS`, `:100`), stays after pasting; `useClipboard`
  (`hooks/data.ts:237`) prunes it.
- Copying is the right swipe through `useRowSwipe` (`hooks/useRowSwipe.ts`): `/meals` copies a saved meal at 1× as a
  `group` with `mealId` and photo (`copySavedMealToClipboard`, `db/clipboard.ts:367`); `/custom-foods` an own food at
  its default portion as an `entry` (`copyFoodToClipboard`, `:335`); `/trainings` a saved training as `training`
  (`copySavedTrainingToClipboard`, `:439`). Every copy says `notifyCopied(name)`.
- The diary shows it twice: `ClipboardMenu` in the diary head (`features/diary/ClipboardMenu.tsx:32`: "Kopiert",
  "Als Meal speichern" for `group`/`meal`, "Zwischenablage leeren"; `DiaryPage.tsx:92`) and a paste icon in the head
  of every place it can go (`MealCard.tsx:348`, `ExerciseCard.tsx:116`). Meals take only food, the training card
  only trainings.
- The three list pages have no header actions.

**Proposal.**

- Each list page shows the paste icon in its head while the clipboard holds something it can take, as a meal card
  does: ghost `size="icon"`, `IconPaste` in `text-primary`, hidden otherwise. Names „„<Name>“ als neues Meal
  einfügen“, „„<Name>“ als neues Lebensmittel einfügen“, „„<Name>“ als neues Training einfügen“.
- A tap opens the list's "new" editor prefilled from the snapshot; nothing is stored before "Speichern", and an
  untouched prefilled draft is dropped without a question (as a prefilled own food form today):
  - `/meals`: `startNewMeal(db, { name, items, photoId })`, the snapshot's first photo id shared (photos are
    immutable, the clipboard shares them already), then `/meals/$mealId`.
  - `/custom-foods`: `/custom-food/new?copy=<foodId>`. The badge "Kopie von Open Food Facts"
    (`CustomFoodPage.tsx:305`) becomes "Kopie von „<Name>“" for any source; a copy of an own food takes no barcode.
  - `/trainings`: `startNewTraining(db, { name, items })` from the parts, with the saved training's photo when all
    parts carry the same `templateId`.
- Type safety in `db/clipboard.ts`, pure: `mealSource(clip)` = food of kind `group` or `meal` (the rule of the diary's
  "Als Meal speichern"); `ownFoodSource(clip)` = kind `entry` with a `foodId`; `trainingClipboard(clip)`. A training
  never reaches `/meals` or `/custom-foods`, food never `/trainings`, a single ingredient never becomes a meal.
- The diary's `ClipboardMenu` stays the diary's.

**Family.** `/meals` ↔ `/trainings` ↔ `/custom-foods`, and the diary cards' paste icons (same look, same visibility).

**Decided (2026-12-20).** A1: paste opens the prefilled "new" editor; a stray tap writes nothing. A2: the copy keeps
the name. A3: `/custom-foods` also takes a copied BLS or Open Food Facts food, the same route as "Werte korrigieren".
A4: only the paste icon in the list head, the `ClipboardMenu` stays the diary's.

**Files.** `db/clipboard.ts`, `db/mealDraft.ts`, `db/trainingDraft.ts` (load the `offline-sync` skill; device drafts
only, no synced schema change), `MealsPage.tsx`, `CustomFoodsPage.tsx`, `TrainingsPage.tsx`, `CustomFoodPage.tsx`,
design system line 255 (paste also in the heads of the three lists), `meals-and-foods.md`, `trainings.md`,
`diary.md`.

**Tests.** `test/trainingClipboard.test.ts` or a new `clipboard-targets.test.ts`: the helpers over every kind. New
`test/saved-lists-paste-twin.test.tsx`: each page shows the icon only for its kind, one name pattern; a tap opens
the editor with name and items; the tables stay unchanged until "Speichern". E2E: swipe a meal right on `/meals`,
paste, save, two rows.

## B. Pin mark before the name

**Today.** `PinMark` stands after the name in six places: `ItemRow` (`components/ItemRow.tsx:192`), `GroupRowBody`
(`components/GroupRow.tsx:154`), `IngredientCard` (`components/IngredientCard.tsx:50`), `TrainingRow`
(`features/exercise/TrainingRow.tsx:69`), `ExerciseRowBody` (`features/diary/ExerciseCard.tsx:394`), `DiaryRowBody`
(`features/diary/MealCard.tsx:700`); gallery `DesignPage.tsx:1082`. The rule "right after the title" is design system
line 124 and in `diary.md`, `trainings.md`, `food-search.md`.

**Proposal.** `RowTitle` is a flex line: `PinMark` (`shrink-0`, fixed) then the name box (`min-w-0 flex-1`), so the
pin never moves while the name runs (C). A group row with `titleIcon`: [titleIcon] [pin] [name]. Spoken order stays
name first: the mark is `aria-hidden`, the name gets `sr-only` ", angepinnt" after it (the model: the lock's ", kann
nicht gelöscht werden", design system line 96), so accessible names still start with the name. The six places use
`RowTitle`; none renders `PinMark` itself.

**Family.** Search rows (`AddFoodPage`, `TrainingSearchPage`), `/meals`, `/custom-foods`, `/trainings`, diary rows,
groups and opened parts, ingredient cards (meal editor, group page, AI review), activity rows (training editor,
"Training eintragen", package page).

**Decided (2026-12-20).** B1: spoken name first, "Haferflocken, angepinnt".

**Files.** `PinMark.tsx`, new `components/RowTitle.tsx`, `ItemRow.tsx`, `GroupRow.tsx`, `IngredientCard.tsx`,
`TrainingRow.tsx`, `ExerciseCard.tsx`, `MealCard.tsx`, `DesignPage.tsx`, design system lines 96 and 124, the notes
that say "after".

**Tests.** Extend `test/pin-library.test.tsx`: in all six bodies the mark precedes the name in the DOM and the
accessible name starts with the name. `group-rows-twin.test.tsx`, `saved-lists-twin.test.tsx` assert it per pair.

## C. Running names in rows (decided: marquee)

**Today.**

- Cut with an ellipsis: `ItemRow` titles by default (`ItemRow.tsx:187`), `GroupRow` titles (`GroupRow.tsx:80`, a
  stretched link), `ExerciseRowBody`, `DiaryRowBody`, `TrainingRow` (`TrainingRow.tsx:68`).
- Two lines then cut: `ItemRow wrapTitle` (`AddFoodPage.tsx:633`, `:692`, `:789`, `:801`,
  `TrainingSearchPage.tsx:427`, `:439`, `MealLogView.tsx:210`).
- Wrapped fully: `IngredientCard` names.
- `MarqueeText` runs only the diary meal name (`MealCard.tsx:118`, `MealNameMenu.tsx:59`): measured by a
  `ResizeObserver` per instance; when the text overflows it runs twice (pause in the first 22 % of a round, 28 px/s,
  seamless with a second copy, `index.css:1031`), then stands cut off; a tap runs it once more; reduced motion only
  cuts. The motion is a CSS `transform` (compositor only).

**Proposal.**

- `RowTitle`'s name box is `MarqueeText` in one line; `ItemRow` (default and `wrapTitle`, which goes), `GroupRow`,
  `TrainingRow` and both diary row bodies take it, so every list gets it at once. Headers, page titles,
  `HeaderMealPicker`, editor fields and the diary meal head keep what they have.
- Only an overflowing name runs; a name that fits is plain text, the same element (no extra node, no motion).
- No layout shift: one line at the row's text height, `overflow: hidden`, the running copy inside the same track;
  rows keep `min-h-14` and today's heights (search rows get shorter, since `wrapTitle` drops).
- Accessible name and tests: the visible copy that follows the text is drawn as a pseudo element
  (`content: attr(data-text)`), not as a DOM text node. Today it is an `aria-hidden` span: screen readers skip it,
  but `getByText` and Playwright text locators would find the name twice while it runs. The full text stays in the
  DOM once, so the accessible name is the whole name.
- `prefers-reduced-motion`: no motion, cut off with an ellipsis (today's rule).
- `SwipeRow`: the swipe moves the whole row with a transform, the name runs inside it; nothing to coordinate. A tap
  on a row opens the row (the link or button around it), so rows drop the marquee's "a tap runs it again"; a press
  that becomes a swipe is swallowed by `SwipeRow` as today. Tap targets do not change (the name is no control).
- `GroupRow`: the title is the stretched link (`after:absolute after:inset-0`); the marquee goes inside the link's
  text, the `after:` area stays on the link.
- Many rows at once (iPhone): one shared `ResizeObserver` and one `IntersectionObserver` in the marquee module
  instead of one each; a row runs only while it is on the screen, measures only on resize, and sets `will-change:
transform` only while running. A list of 50 rows then costs two observers and the few running transforms.
- The day image (`DayShareImage` through `GroupRowBody`) and a dragged row in `DiaryDnd` never run: `RowTitle still`.
- The end of a run follows the existing check: `design-keyboard.spec.ts` refuses endless animations.

**Decided (2026-12-20).**

- C1: a name starts about 1 s after its row comes into view.
- C2: 45 px/s with a pause of 1 s before each round (the owner, 2026-12-20; first 28 px/s), the same as the diary
  meal head.
- C3: the seamless loop (the text runs out at the left, its copy follows), two rounds, then it rests cut off.
- C4: only rows on the screen run, all at once, and only on their first appearance in this visit; scrolled away and
  back a name stays still.
- C5: the pin stands fixed before the name; the ingredient card and the activity row both run their name through
  `RowTitle` (`IngredientCard` stops wrapping).

**Files.** `components/MarqueeText.tsx`, `index.css` (the `.marquee` block only, small edits), `RowTitle.tsx`,
`ItemRow.tsx` (drop `wrapTitle`), `GroupRow.tsx`, `TrainingRow.tsx`, `ExerciseCard.tsx`, `MealCard.tsx`,
`IngredientCard.tsx` (C5), the callers of `wrapTitle`, `DayShareImage.tsx`, `DesignPage.tsx` (a long name in every row
piece), design system lines 96 and 157.

**Tests.** New `test/row-title-twin.test.tsx`: the six bodies render `RowTitle`; a fitting name has no running state;
an overflowing one (mocked sizes) runs, has one text node and the full accessible name; reduced motion never runs;
`still` never runs. `test/marquee.test.tsx` (or the existing marquee test): one shared observer for many instances,
no run off screen. E2E: `design-keyboard` (runs end), `design-system` and `routes` with a seeded long meal, food and
training name (tap targets, nothing wider than the screen); the strict text locators of the specs keep working
because the copy is no DOM text.

## D. The salad button in the meal editor, and save icons as one family

**Today.** The button is "Als Lebensmittel speichern" in the head of `MealEditor` (`features/meals/MealEditor.tsx:228`),
icon `IconSaveAsFood` = lucide `Salad`, the same picture as `IconOwnFood` (`components/icons.ts:88`, `:89`). It saves
the meal per 100 g as an own food with the portion "Ganzes Rezept" (`NameDialog`, `MealEditor.tsx:341`). It has no
word, so the owner guessed its meaning. The training editor's head has only the trash (`TrainingEditorPage.tsx:246`).

| Place                                          | Icon                                   | Name                                                             | When                                       |
| ---------------------------------------------- | -------------------------------------- | ---------------------------------------------------------------- | ------------------------------------------ |
| `DiaryGroupPage.tsx:367`                       | `IconSaveForReuse`                     | "Als Meal speichern"                                             | always, also when logged from a saved meal |
| `DiaryTrainingPage.tsx:263`                    | `IconSaveForReuse`                     | "Als Training speichern"                                         | always                                     |
| `TrainingLogView.tsx:189`                      | `IconSaveForReuse`                     | "Als Training speichern"                                         | once something differs                     |
| `MealLogView`                                  | none                                   |                                                                  | the twin of the row above has nothing      |
| `ReviewStep.tsx:305`                           | `IconSaved` green / `IconSaveForReuse` | „Als Meal „…“ gespeichert, aktualisieren“ / "Als Meal speichern" | switches once saved                        |
| `SportPage.tsx:245`                            | `IconSaved` / `IconSaveForReuse`       | „Gespeichert als „…““ (disabled) / "Als Training speichern"      | switches once saved                        |
| `ClipboardMenu.tsx:52`, `DiaryMealMenu.tsx:69` | menu item with word                    | "Als Meal speichern"                                             |                                            |

**Proposal.**

- "Als Lebensmittel speichern" leaves the head and becomes a worded outline button at the foot of the "Rezept" card
  (`CardActions`), disabled while the meal has no ingredient. With G both editor heads are then [pin] [trash].
  `IconSaveAsFood` goes from `icons.ts`, the gallery and the icons without a word.
- Save for reuse in page heads: `IconSaveForReuse` "Als Meal speichern" / "Als Training speichern"; when the page's
  thing is attached to a live saved meal or training, `IconSaved` with „„<Name>“ aktualisieren“, no colour of its own
  (the green of `ReviewStep` goes). `DiaryGroupPage` and `DiaryTrainingPage` then follow `ReviewStep` and `SportPage`.
- `TrainingLogView` drops its save icon, so it equals `MealLogView` ([pin] [pencil]): a change for this log stays
  one-off, changing the saved training is the pencil. This is the owner's "it is already saved" where it really
  happens.

**Decided (2026-12-20).** D1: the save icon leaves the head of "Training eintragen". Rule: "save as" exists only
where the thing is not saved yet; on both log pages the pencil is the way to change the saved record. D2: "Als
Lebensmittel speichern" leaves the head of the meal editor and becomes a worded button at the foot of the "Rezept"
card. D3: where an entry is attached to a saved meal or training the head action is `IconSaved` with „„<Name>“
aktualisieren“; "Als Meal speichern" / "Als Training speichern" only for things not saved yet.

**Files.** `MealEditor.tsx`, `TrainingLogView.tsx`, `DiaryGroupPage.tsx`, `DiaryTrainingPage.tsx`, `ReviewStep.tsx`,
`SportPage.tsx` (name pattern), `icons.ts`, `DesignPage.tsx:2523`, design system lines 141 and 258,
`meals-and-foods.md`, `trainings.md`, `diary.md`.

**Tests.** New `test/editor-heads-twin.test.tsx` (with G): meal, training and own food editor heads are [pin] [trash]
for a stored record and empty for a new one; "Als Lebensmittel speichern" is a button in "Rezept".
`saved-lists-twin.test.tsx` (log views pair): both heads [pin] [pencil]. `group-pages-pins.test.tsx`: `IconSaved`
with „„…“ aktualisieren“ when attached, the same pattern as `ReviewStep`. E2E: `meals-goals.spec.ts` (recipe as
food), `diary-training.spec.ts` (save icon on "Training eintragen").

## E. Restore on "Meal eintragen" and "Training eintragen"

**Today.** Leaving out is `useRemoveWithUndo` with the grey X and the left swipe: `MealLogView` keeps `excluded`
positions (`MealLogView.tsx:75`, `:116`), `TrainingLogView` removes rows from its state (`:131`). The only way back is
the toast's "Rückgängig" (10 s). `MealLogView` writes a footnote „Ohne …. Das gespeicherte Meal bleibt unverändert“
(`:247`); the twin has none. The cards are `Section title="Zutaten"` (`:202`) and `Section title="Aktivitäten"`
(`TrainingLogView.tsx:236`). No icon means restore: `IconReanalyze` (`RotateCcw`) is "Neu analysieren", `IconRefresh`
sync and steps, `IconHistory` "Wie gestern"; the installed lucide has no `ListRestore`.

**Proposal.**

- `Section action` of "Zutaten" and "Aktivitäten": ghost `size="icon"` with `IconRestore`, named "Zutaten
  wiederherstellen" / "Aktivitäten wiederherstellen", shown only while a part is left out (the paste icon's
  visibility rule), also on an emptied list.
- It brings every left out part back at its place and restores the list only: the meal's total amount and the
  changed values of kept activities stay. It closes the open „„…“ entfernt“ toasts and gives one undo toast „Zutaten
  wiederhergestellt“ / „Aktivitäten wiederhergestellt“.
- The footnote „Ohne …“ goes (the twin has none; the head icon shows the state).
- Only these two pages: the family "left out for this log only" (grey X), where the list is a view of a stored
  record. Editors and group pages delete from a draft and keep their undo toast.
- `IconRestore`: lucide `Undo2`, the undo arrow (a third circular arrow beside "Neu analysieren" and sync would give
  one look three meanings). Added to the icons without a word.

**Decided (2026-12-20).** E1: `Undo2`. E2: visible only while something is left out. E3: restores only the list,
amount and changed values stay. E4: the footnote „Ohne …“ goes.

**Files.** `icons.ts`, `MealLogView.tsx`, `TrainingLogView.tsx`, `hooks/useRemoveWithUndo.ts` (only if a `restoreAll`
is cleaner than page code), `DesignPage.tsx`, design system lines 98 and 258, `meals-and-foods.md`, `trainings.md`.

**Tests.** New `test/log-views-twin.test.tsx` (or the log views pair of `saved-lists-twin.test.tsx`): no restore at
first; leave out two, it appears in the card head with the same name pattern; a tap brings both back in order, the
amount or changed value stays, the button goes, "Rückgängig" leaves them out again; the same from an emptied list;
the decided rules (0 kcal loggable, the footer "Eintragen" on both). E2E: `routes` on both pages (end line).

## F. The target diary meal: chosen on the camera and search level

**Today.**

- `/photo` (`features/ai/PhotoPage.tsx:112`): `HeaderMealPicker` in `Page actions`, also for the quick entry form.
  The design system names it for "food page, search, forms" (line 122).
- `/add` (`features/foods/AddFoodPage.tsx:408`): title „Zu <Mahlzeit>“, nothing to change it; its rows link on with
  `date`, `meal`, `dm` (`linkSearch`, `:96`).
- "Meal eintragen" (`MealLogView.tsx:272`), the food page `/food/$foodId` and `/entry/$entryId`
  (`FoodLogPage.tsx:458`) and the AI review (`ReviewStep.tsx:462`) carry a `MealTargetSelect` in a card.
- `/quick-add` has no target. With `into` no page shows one. Trainings have no diary meal (no twin).

**Proposal (decided part).** `MealLogView` loses `MealTargetSelect` with no replacement: the card "Menge" keeps
only `TotalAmount`, the page logs into the `date`/`meal`/`dm` of its URL. `/add` shows `HeaderMealPicker` at the
right end of its head as `/photo` does, writes the choice into its URL with `replace`, and its rows carry it on.
Its title loses the meal.

**Every way into "Meal eintragen".** `MealPage` (`features/meals/MealPage.tsx:27`) shows the log view only with
`date` and `meal` in the URL, and the only link that sets them is the meal row of the food search
(`AddFoodPage.tsx:630`):

- diary "+" of a meal → `/photo?dm=<meal>` → "Suchen" → `/add` (picker on both) → meal row: keeps the choice;
- tab bar "+" → add sheet (`logTargetFor`) → `/photo` → `/add`: keeps it;
- pinned meals in "Häufig", "Eigene", typed results: all rows of `/add`: keep it;
- the "+" of a meal row on `/add` logs at once into the picker's meal: keeps it;
- Mehr → Meals opens the editor (no `date`), never the log view; the pencil from the log view and back keeps the
  URL;
- `into` flows (`MealLogView` adds to a meal, review or group): no diary meal involved.
  No path loses the choice. What changes: once on "Meal eintragen", the target is changed by going back one step to
  `/add`, where the picker still shows it.

**Decided (2026-12-20).**

- F1: the food page (`/food/$foodId` and `/entry/$entryId`) loses the select too; the target comes from `/photo`,
  `/add`, `/scan`, "Speichern und eintragen", all of which carry `dm`. Moving an entry to another meal is the diary's
  drag.
- F2: the AI review gets `HeaderMealPicker` in its head instead of the select ([↻] [save] [picker]).
- F3: the title of `/add` is "Suchen".
- F4 (owner, not the plan's proposal): the footer button reads exactly "Eintragen" on "Meal eintragen" and on
  "Training eintragen" ("one knows it is a meal"): no kcal number, no target, written identically on both. A twin
  test compares the two footer labels.
- F5 (owner): the rule holds for the whole family. Every footer button that logs (food, meal, training, the AI
  review, the camera flow) reads exactly "Eintragen": no target meal name, no kcal. Footer labels today (state
  2026-12-20):
  - food page `features/foods/FoodLogPage.tsx:376` „Zu <Mahlzeit> eintragen“ → "Eintragen";
  - "Meal eintragen" `features/meals/MealLogView.tsx:186` „N kcal eintragen“ → "Eintragen";
  - "Training eintragen" `features/exercise/TrainingLogView.tsx:209` "Eintragen · N kcal" → "Eintragen";
  - sport page `features/exercise/SportPage.tsx:273` "Eintragen · N kcal" → "Eintragen";
  - AI review `features/ai/ReviewStep.tsx:283` "Meal eintragen" → "Eintragen";
  - camera level "Eingeben" `features/ai/PhotoPage.tsx:138`, `:147` "Eintragen" (already the word);
  - own food editor `features/foods/CustomFoodPage.tsx:268` "Speichern und eintragen" (stores and logs: not a pure
    log button; flag to the owner, do not change by guessing).

  The `into` variants (adding to a meal, a diary group or an analysis, not into the diary) use another verb today
  and are not logging: `FoodLogPage.tsx:372` to `:375` „Zum Meal hinzufügen“, „Zum Eintrag hinzufügen“, „Zur
  Analyse hinzufügen“; `MealLogView.tsx:182` „N Zutaten hinzufügen“; `SportPage.tsx:273` "Hinzufügen"; the photo
  footer of `features/diary/DiaryGroupPage.tsx:438` „Hinzufügen (N Fotos)“. The block 3 session lists these to the
  owner (one word "Hinzufügen" for all, or as today) instead of guessing. Edit footers ("Änderungen übernehmen")
  stay. The twin test compares every log footer label (all exactly "Eintragen").

- `MealTargetSelect` (`features/diary/MealTargetSelect.tsx`) is deleted once its last user goes.

**Files.** `AddFoodPage.tsx`, `MealLogView.tsx`, `FoodLogPage.tsx` (F1), `ReviewStep.tsx` (F2), delete
`MealTargetSelect.tsx`, design system line 122, `logging.md`, `food-search.md`, `meals-and-foods.md`,
`ai-analysis.md`.

**Tests.** New `test/log-target-twin.test.tsx`: `/photo` and `/add` render one button `/^Mahlzeit: /` in the header;
"Meal eintragen" and (F1) the food page render none and no "Mahlzeit" field, and log into the URL's meal; with `into`
none anywhere; a pick on `/add` reaches the meal row's link; every log footer of F5 (food page, "Meal eintragen",
"Training eintragen", sport page, AI review, camera level) is exactly "Eintragen". E2E to adapt: `market.spec.ts:227`,
`:274`, `meals-goals.spec.ts:462`, `:990`, `diary-training.spec.ts:656`, `day-meals.spec.ts` (picker helper),
`routeRun.ts:285`; `meals-goals.spec.ts:167`, `:181` and `meals-unified.spec.ts:157` stay valid.

## G. Header pin in the editors

**Today.** No editor has a header pin: the meal editor head is [salad] [trash] (`MealEditor.tsx:228`), the training
editor [trash] (`TrainingEditorPage.tsx:246`), the own food editor [trash] (`CustomFoodPage.tsx:271`), each trash only
for a stored record. The pin plan states "Not on editors of saved things (`MealEditor`, `TrainingEditorPage`, custom
food editor): pinning happens where one logs and on the list rows (D10)" (`docs/plans/2026-12-anpinnen-wischen-suche.md`,
"Header pin (D11)"), and the notes repeat it (`meals-and-foods.md`: "no header pin"; `trainings.md`: "No pin switch
and no header pin"). The owner's earlier complaint was the training editor's `SwitchRow "Anpinnen"`: a pin written
into the draft and saved with "Speichern", so it could be undone by leaving and sat in the form like a field (D10
removed it, `pinned` left the draft).

**Rule that holds from now on.**

- All three editors of the family (meal, training, own food: the editors of what the searches pin) show
  `PinToggleButton` first in the head, before the trash: [pin] [trash] (with D the meal editor's salad is gone), the
  order of every head with a pin (pin first, trash last).
- It acts at once through `usePinAction` with the same toast as the swipe, never through the draft or "Speichern";
  leaving with "Verwerfen" keeps the pin. No switch in the form, ever (D10 stays).
- A record not saved yet ("Neues Meal", "Neues Training", a new own food) shows no pin, as it shows no trash:
  pinning would have to store a half made record behind the person's back (`pinCreating` is for things that exist
  in the diary).
- Pitfall: a saved training's pin is the field `exerciseTemplates.pinned` (`setPinned`, `db/pins.ts:143`, patches the
  record), so pinning from the training editor changes `updatedAt` and its own draft would show `ConflictBanner`. The
  editor's pin must move the draft's `baseUpdatedAt` along (the model: `followGroupDraft` for group drafts).
  Meals and own foods are pinned as records of `pins` and do not touch their record.

**Decided (2026-12-20).** G1 and the rule above: [pin] [trash] in the three editors, only for stored records,
acting at once with the toast.

**Header pin table (D11), added by this plan.** `MealEditor` (`mealPin`), `TrainingEditorPage` (`trainingPin`),
`CustomFoodPage` (`foodPin`): first in the head before the trash, for stored records only.

**Files.** `MealEditor.tsx`, `TrainingEditorPage.tsx`, `CustomFoodPage.tsx`, `db/trainingDraft.ts` or `db/pins.ts`
(base follows the pin; `offline-sync` skill), the plan's D11 table gets the three editors (a line in this plan's
block, not an edit of the other plan by another session), `meals-and-foods.md`, `trainings.md`, `navigation.md` if
it lists heads, design system line 125.

**Tests.** `editor-heads-twin.test.tsx` (with D): [pin] [trash] on all three for a stored record, nothing for a new
one; pinning in the editor writes the pin at once, the draft stays unchanged, no `ConflictBanner` appears in the
training editor afterwards, "Verwerfen" keeps the pin. `training-pins.test.tsx`: the editor's pin and the list row
agree. E2E: `saved-lists` or `pins` spec, pin in the editor, back, the row shows the mark first.

## Implementation order (one fresh session per block)

1. **Library**: `MarqueeText` with shared observers, in-view
   start, the copy as a pseudo element and `still`; `components/RowTitle.tsx` (pin fixed first, spoken after, running
   name); `IconRestore`; gallery pieces, lookup table rows, `design-system-coverage` green.
2. **B and C in the rows**: the six bodies (and `IngredientCard` per C5) on `RowTitle`, `wrapTitle` removed, the day
   image `still`; pin order and row title tests; notes "after" → "before".
3. **F**: picker on `/add`, `MealTargetSelect` off "Meal eintragen" (and per F1, F2 the food page and the review),
   footer wording per F4, component deleted; `log-target-twin` test; E2E specs under F.
4. **D and G**: "Als Lebensmittel speichern" into "Rezept", `IconSaveAsFood` gone, header pin in the three editors
   with the training draft following its pin, save icon off "Training eintragen", `IconSaved` rule on the group
   pages; `editor-heads-twin` test.
5. **E**: restore in both log views, footnote gone, `log-views-twin` test with the decided rules.
6. **A**: clipboard helpers, prefilled new drafts (`offline-sync`), paste icon on the three lists, copy badge in the
   own food editor, paste twin test, E2E duplicate run.
7. **Check session**: `pnpm lint && pnpm typecheck && pnpm test`, full E2E, screenshots of all points on both iPhone
   engines, a touch test of paste, restore, the pin in the editors, the running names while swiping, and the picker
   on `/add`; docs read against the code.
