# Design system: rows and lists

Part of the design system. Read [the core](../design-system.md) in full first; this file holds the full entries of
its lookup table for this area: what to use, how, and what never to use instead. Paths are relative to
`apps/web/src` unless they start with `apps/` or `docs/`.

## Task → component

### A row that opens a page

`ItemRow to` (the row up to its action is the link; `openIcon={<RowArrow />}` only where every row goes on,
`/more`). In the diary every row of the meal and training cards is the one diary row `diaryRowClass`
(`components/tappable.tsx`: 64 px, content centred, 8 px above and below the tallest content, one height for food
entry, meal group, single training, package, steps and a waiting analysis; the drag preview and the day image take
it too): a single entry is a `Link` with it around `EntryRowBody` or `ExerciseRowBody`, a group is `GroupRow`
(below), `StepsRow` and `PendingAnalysisRow` a row with a stretched link and a second target; the lists under
"Mehr" keep `rowClass` (56 px)

### A row that does something on the page (opens a dialog, logs, picks, expands)

`ItemRow onOpen` (`expanded`, `controls`, `details` for a row that opens its parts); a row of its own make that is
no `ItemRow` takes `RowButton` (`components/tappable.tsx`): a lone action row (bolus), `TrainingRow`; `suggested`: the one row the app thinks fits now, on
`bg-bolus/15` with bolder text and an addition in its label, not a choice (nothing is chosen before the tap); never a
`RowButton` that opens the parts of a group (`GroupRow`)

### A row in a card or a list of records

`ItemRow` in an `ItemList` (`components/ItemRow.tsx`): at least 56 px, `px-4` (`pr-2` before an action); `title` (a
`RowTitle`: one line, a long name runs; `multiline` wraps), `subtitle` (`multiline` wraps), `badges`, `leading`
(icon in a 28 px place, `MealPhoto size-12` or `SavedPicture`, which hang 4 px into the padding so the row stays 56
px like a row of text, photo 48 x 64), `value` (number 16 px, unit small behind it, `delta` a small grey change
behind the unit, `sub` under it), `lines` (log lines with an icon per tone), `below` (text links), `trailing` (one
action), `trailingSign` (a passive sign in the 44 px place of a `trailing` icon button, inside the link or button,
its glyph centred on the end line, `data-row-end-reserved`, so the `openIcon` stands in the column of the rows that
have the button; no tap target of its own, a tap opens like the row; today the lock
`IconLocked size-5 text-muted-foreground` of a name that cannot be deleted, with ", kann nicht gelöscht werden" in
`sr-only` after the name), `onDelete` (swipe left, `leftKind`), `onCopy` and `pin` (swipe right, `SwipeRow`),
`pinned` (`PinMark` before the title), `select` (a selection: checkbox before `leading`, the row toggles except on
its `trailing` (`data-row-trailing`), the link stays the same element, swipe rests). End line: every sign at the
end of a row (the `openIcon` in its 28 px `RowEnd`, a 44 px icon button in `trailing`, the arrow of `FooterRow`,
`DisclosureRow`, `SectionToggle`, the check of a `ChoiceList`, the `trailing` of a `KeyValueRow` in its 44 px
place) has its glyph centre 30 px from the row's edge; a `RowAction` ends where the icon buttons end (8 px before
the edge), a `value` on the 16 px padding; a glyph of its own at a row's end goes into `RowEnd`
(`components/tappable.tsx`), never a margin. The trash in the head of `IngredientCard` (`-mr-2`) and
`DialogHeader action` (`-mr-1.5`: 38 px inside the dialog's border, where the check of a `ChoiceList` in
`DialogBody -mx-4` stands) are on the line too; both carry `data-head-action`, which the end line check
(`e2e/rowEnds.ts`) reads like `data-section-action`. `ItemList` (a `ul` with `role="list"`, as the parts list of
`GroupRow`, `EditableNameList` and `SuggestionRow`: Safari drops the list role of a `ul` without bullets; a new
list of the library does the same): `onPage` edge to edge on the page ground (as the first thing of a page it starts at the head's line: `Page` drops its
top space for a list with rows, so the first row's own space is the only one, as in every other row; a page with tab
panels marks the one wrapper `data-flush-host`; cards, headings and empty states keep the space), `empty` the grey line, `lines="all"` a line under every row (`CheckItemRow`), `more` "Ältere
laden" / "N ältere", `listRef` the `ul` for a page that measures its rows, `data-*` passed to the `ul`

### A word as the action at the end of a row ("Wiederherstellen", "Abmelden")

`RowAction` (`Button outline`, 40 px to see, 44 to hit) in `ItemRow trailing`

### Removing a part (a second way to a swipe on a row without a page of its own)

In an editor the red trash (in the editor's draft through `useRemoveWithUndo`, `hooks/useRemoveWithUndo.ts`):
`Button variant="ghost" size="icon-lg"` with `IconDelete className="size-5 text-destructive"` (`IngredientCard`,
`TrainingRow`, the portions of the custom food editor), also on "Meal eintragen" and "Training eintragen", the editors
for one entry. An ingredient left out of a saved meal added to something: the grey
X `IconRemove` ("„…“ weglassen"; `MealAddView`, also through `useRemoveWithUndo`); while a part is removed, the page ⋯ holds the item `restore` "Wiederherstellen"
(`IconRestore`, `useRemoveWithUndo().restore`, the card head stays empty): on "Meal eintragen" and "Training
eintragen" every missing part of the saved thing, on the diary group page and the package page every logged part removed in the open
draft since the last "Änderungen übernehmen" (not after an analysis replaced the ingredients; `restoreInto`), each
back at its place, the total amount and changed values stay, one undo toast „Zutaten wiederhergestellt“ /
„Aktivitäten wiederhergestellt“ (`test/log-views-twin.test.tsx`, `test/group-pages-pins.test.tsx`). Both in
`ItemRow trailing` or the card head, both with the undo toast „„…“ entfernt“. Every part can be removed, the last
one too, in all seven places (meal and training editor, "Meal eintragen" and "Training eintragen", the two group
pages, the AI review): the list is then empty and nothing else happens (no message, nothing deleted, the page
stays); the add button (`DashedAddButton`) stays where it is and no `EmptyState` is shown (the model: a new meal or
training, which starts empty); the sums of the parts and the total amount go (they come back with a part), and only
the actions that need a part are disabled: the footer action, a head "save as …" and the save of `DiscardDialog`
(`canSave`). An emptied group or package is not deleted by "Änderungen übernehmen" (disabled); deleting it is its
head trash

**Never:** a disabled trash or X on the last part, a message "Mindestens eine Zutat bleibt", deleting or leaving on
the last part

### An entry that is ticked off (a shopping list)

`CheckItemRow` (`components/CheckItemRow.tsx`, on `ItemRow`): the whole `text` (it wraps), a round check on the end
line (`done`, `onDone`; done a tick on a ground in `primary`, the text grey and crossed out, `ItemRow struck`, its photos grey too), left of it the pencil (`onEdit`, `EditButton`) that
brings the text into the `EntryComposer`; `editing` marks the row
meanwhile like a chosen one (`bg-accent`, `editingClass`), `leading` a
control of its own before the text (`ItemRow leadingAction`: the photo, `PhotoThumbsToggle`), `details`, `select`,
`onDelete`, `sortKey` as in `ItemRow` (the second way beside the
swipe is the selection: "Auswählen" in the page's ⋯, then "Löschen"; no trash on the row); `resting` while the photos of the entries are chosen (no pencil, no circle, no
swipe). While selecting a tap anywhere on the row chooses, also on the photo; the text keeps its width, so no row changes
its height under a finger that rests on it.
A done row changes only its look, it stays where it is: the page moves nothing by itself.
Rows stand in `ItemList onPage lines="all"`: a line under every row, the last one too; the line above the first is that of
what stands before it (`SectionToggle onPage`, the page head), and at the end of the page the last
one lies under the line of the footer (`Page followKeyboard`), so two lines never stand side by side

**Never:** a `Checkbox` for "done" (the square means chosen), the circle while selecting, a margin between such lists

### The head of a group in a list on the page ground

`SectionToggle onPage` (`components/tappable.tsx`) in a `Collapsible`, the group's name as text: edge to edge, with
its own line below, on a red that comes in from nothing at its top to `--group-head` at its line (`plain`, grey and without it, for
what is no group of the person's: "Erledigt"). A press (`bg-accent`) covers the red; lifted, the head keeps it. The whole row is the switch, from the line above to its own line (a press darkens all of it); above
it stand `count` behind the arrow, the `action` on the end line (a `HeadMenu`; "Alle" / "Keine" as
a `TextLink` while selecting); `editing` while the name is changed in the field (grey, without the red)

**Never:** a margin above the head (its room is its own padding), a button inside the switch, a colour per group

### How often something was logged

"N× eingetragen": `Badge variant="secondary"`; in both search lists (food `/add`, training `/exercise`)
`UsageSubtitle` (`components/UsageSubtitle.tsx`): the badge at the start of the subline, then the parts; parts
break only between each other, an amount or duration is never cut. On "Meal eintragen" and "Training eintragen"
`UsageMeta` (same file): a `PageMeta` with the badge and "Zuletzt heute" / "Zuletzt gestern" / "Zuletzt vor N
Tagen" (`lastLoggedLabel`, `lib/format.ts`), nothing when not logged within `SUGGESTION_DAYS`

### An editable list of names (poses, meal names)

A settings page: `EditableNamesPage` (one card titled like the page, one list, `reset` a quiet text link under it,
"… hinzufügen" at the foot); a list inside another card: `EditableNameList` in a `Section`. Every row is the row
button with the pencil and opens the rename dialog, titled "Umbenennen" (a refused name, `RenameAnswer` string,
stands under the field; an undo function gives the toast "Umbenannt" with "Rückgängig"); a name that can be deleted
has the red trash right of the pencil (`ItemRow trailing`, at once with undo) and swipes away (`ItemRow onDelete`).
Two columns: the trash on the end line, the pencil one column left of it on every row; a standard name shows the
grey lock in the trash's place (`ItemRow trailingSign`: a sign, not a button, a tap renames; screen readers hear
"<Name>, kann nicht gelöscht werden"; no swipe); a list that deletes nothing has its pencils on the end line;
`fixed` N: the first N rows are standard names (rename only), the rest the person's own (rename and delete). Each
change saved at once. Adding uses the same form as renaming: a refusal of `onAdd` (`Refusal`) stands under the
field (the dialog stays open, typing clears it); a refused undo is an error toast

### A diary row for entries logged together (a meal group, a training package)

`GroupRow` (`components/GroupRow.tsx`): a tap on the row opens the group's page (`to`, the title is a stretched
link), only the parts line (`partsText`, "3 Zutaten ⌄") expands and collapses the parts (`children`, each a
`GroupPart`: a 48 px indented link that swipes, to the part's page); the diary row (`diaryRowClass`, 64 px: the 24
px title and the 24 px parts line fill it between its 8 px paddings), the toggle's box is the upper 20 px of the
parts line and its area reaches 11 px above it (1 px short of the middle of the title, so a tap on the name opens
the row) and down to the row's bottom, so 21 px around its middle hit it open and closed, inside the row, as wide
as its words and at least 72 px; the open state per session (`lib/expandedGroups.ts`); `leading` picture (48 px) or
`titleIcon` before the title, `pinned`, `value` the right column (the title a `RowTitle` inside the stretched
link), `swipe` the `SwipeRow` props of the head; a sorted row is the whole `li` with its opened parts
(`SortableRow`, meal card and training card alike). Users: the meal group (`MealCard`, "N Zutaten") and the
training package (`ExerciseCard`, "N Aktivitäten · 75 Min."), also with one part ("1 Zutat", "1 Aktivität · 30
Min."): a thing logged from a saved meal or training is a group however many parts it has, held to one anatomy by
`test/group-rows-twin.test.tsx`. The toggle and the parts list are internals of `GroupRow.tsx` (no export). The day
image draws `GroupRowBody` (same file, `still`) for both. Never a `RowButton` that toggles, a hand-placed chevron
(`IconExpand`, `IconCollapse` in a page file: lint)

### "… hinzufügen" / "… anlegen" inside an editor or list (ingredient, activity, own food, new training, a meal of the diary)

`DashedAddButton` (44 px dashed area, plus unless `icon`; `asChild` for a `Link`, which stays a link; `size="lg"`
64 px for the drop area); never an outline button for it

### A suggestion one tap logs

`SuggestionTile` (`components/SuggestionTile.tsx`) in a `SuggestionRow` (same file: caption as `ListHeading inset`;
keeps the side margin of its card or of the page, also outside a card, and scrolls sideways inside it; an end where
more follows fades out over 24 px, a mask, nothing over the tiles; a mouse grabs the row and drags it, `components/dragScroll.ts`;
children are `li`). Caption "Zuletzt" (meal
card, training card), "Zuletzt · <Mahlzeit>" below "Mahlzeit hinzufügen". `picture` (`SavedPicture size="tile"`,
`alt=""`: the title names the tile) only for a thing with a photo, at the start over both lines; the tile stays 44 px
high and grows from at most 192 to 224 px wide, so the title keeps its room. `icon` (history, check, pin, bookmark)
stays before the title beside the picture, never on the photo. The sign comes from `suggestionIcon` (same file),
the same for meals and trainings: check (chosen), history ("Wie gestern"), pin (pinned food, sport, meal or
training), bookmark (saved meal or training), else none

**Never:** a placeholder or a free space in a tile without a photo, a mark on the picture, a second photo or
`PhotoCount` in a tile

### The saved things of an "Eigene" search tab (meals, trainings)

`SavedSection` (`components/SavedSection.tsx`): a disclosure row "Meals (N)" / "Trainings (N)", inside it the
`DashedAddButton` "Neues …" (not while adding to something else) and the list; open at first, remembered per
device. The own foods or sports follow below it under their `ListHeading`. Food search and training search are
built this way alike

**Never:** a section of one search that the other builds by hand

### The round mark before a row that is not a food (steps, bolus), the check of a marked glucose row

`RowIcon` (`components/RowIcon.tsx`: `tone` exercise or bolus, 32 px; `filled` the full colour, `empty` keeps the
place)

### One ingredient in an editor (saved meal, diary group, AI review)

`IngredientCard` (`components/IngredientCard.tsx`: name (`RowTitle`), `brand`, `badge` under the name, kcal and
trash in the head, `children` below; `onCopy`, `pin`, `pinned` give the head alone the swipe of every row); meals
and groups through `MealItemCard` (`features/meals/IngredientCard.tsx`)

### A row at the foot of a card, a disclosure, a collapsing card title

`FooterRow`, `DisclosureRow`, `SectionToggle` (its button inside the card's `h2`); a list of switches: each
`SwitchRow` in an `li` of an `ItemList`

### The content a disclosure or a foot row opens and closes

`Collapsible` with `CollapsibleContent` (`components/ui/collapsible.tsx`), the trigger is `DisclosureRow` or
`SectionToggle` inside the same `Collapsible` (both are `CollapsibleTrigger`s); never a hand-built open state with
conditional markup and an own arrow

### Swipe on a row (delete, leave out, copy, pin)

`SwipeRow` (`components/SwipeRow.tsx`, the decisions pure in `components/swipe.ts`), directly around a diary row
body or through `ItemRow` / `IngredientCard` (`onDelete` + `deleteLabel`, `leftKind` delete or leaveOut, `onCopy` +
`copyLabel`, `pin` from `usePinAction`; a food, meal, ingredient, sport, saved training or activity row takes all
three plus `pinned` from one maker of `useRowSwipe` (`hooks/useRowSwipe.ts`: `food`, `recent`, `meal`, `item`,
`reviewRow`, `sport`, `training`, `activity`; the option `weightKg` is the weight of the page's day,
`useTrainingWeight(date)?.kg`, which a copied training's kcal say); an activity row is `TrainingRow` with the same
props (`onCopy`, `copyLabel`, `pin`, `pinned`; `onSwipe` its left side); a list orders by the pins as it opened,
`usePinSnapshot`). Left: released beyond 44 px the red button opens at 88 px and waits for a tap (always with an
undo toast). Right: released from 44 px on it copies and springs back, nothing stays open; a rest of `HOLD_MS` 200
ms from 44 px on makes the pin available (a 16 px edge in `primary`), pulled `PIN_ARM_AT` 40 px beyond `pinStart`
(at least `COPY_ZONE_END` 80 px) it arms, released there it pins or unpins; where the finger lifts decides (plan
`2026-12-anpinnen-wischen-suche.md`, "Release outcomes"). Swipe or scroll: decided once after `SLOP_PX` 8 px of
finger distance, horizontal when `abs(dx) > abs(dy) * AXIS_BIAS` (0.8) and the row can move that way, then claimed
for good (touch events, a non-passive `touchmove` prevents every move from the lock on; the mouse through pointer
events). The left screen edge is the system's: a finger that begins within `BACK_EDGE_PX` 24 px of it (screen, not row)
never moves, copies or pins a row and is never prevented, so iOS can take it as "back"; tap and vertical scroll work
there as everywhere. No own back gesture. Nothing renders while the finger is down (refs, one frame writes transforms only). Keyboard and screen
readers: visually hidden buttons „„…“ kopieren“ and the pin's label after the row, a focus shows the pose. `onPage`
see-through at rest, `bg-background` while moved; `disabled` during a diary drag or a selection. Every row that
stands for food or training has copy and pin; the exceptions (steps row, pending analysis, bolus row: left only;
trash, weights, photos, names: no copy) are listed in the plan

**Never:** another gesture, `onPointerMove` with React state, a second implementation, a tappable copy or pin
button on the row

### Pinned (a food, meal, sport or training first in the searches)

`PinMark` (`components/PinMark.tsx`) fixed before the name, only through `RowTitle` (`ItemRow pinned`,
`GroupRow pinned`, `IngredientCard pinned`, `TrainingRow pinned`, the diary row bodies); hidden from screen
readers, which hear ", angepinnt" after the name; no end sign of its row

**Never:** `IconPinned` as `leading`, a badge "Angepinnt"

### A small mark on a row

`Badge` (no variant = `secondary`) in its default size (no 11 px overrides); a mark with a meaning: `variant`
`exercise`, `good`, `warn`, `bolus`, `muted`; `outline` (one use) (never colour classes on a `Badge`)

### A name too long for its line (a list row's name, a card head's title)

`MarqueeText` (on its first appearance on the screen it runs through twice at 45 px/s, each round after 1 s, then
stands cut off; scrolled away it stops and stays still; a tap runs it once more (`replay`); `still` and reduced
motion only cut it off; its copy is CSS text, so the name is in the DOM once; one shared `ResizeObserver` and
`IntersectionObserver` for all)

### The name of a list row (food, meal, ingredient, sport, training, activity, every `ItemRow`)

`RowTitle` (`components/RowTitle.tsx`): one line, `icon` (a group's sign), `PinMark` fixed before the name when
`pinned`, the name a `MarqueeText` without `replay` (a tap opens the row); `still` in the day image and a dragged
row; `wrap` puts the name into the row's stretched link (`GroupRow`, `PendingAnalysisRow`); `lines` wraps (error
log, assistant turns). Every row draws its name through it (`test/row-title-twin.test.tsx`); never a hand-made
`truncate` name or a `PinMark` of its own

### A row dragged into another order (a diary meal's rows, the training card's rows, the rows on `/diary-meal`)

`SortableRows` with `SortableRow` (`components/Sortable.tsx`, one implementation for meals and trainings:
`reorder(keys)` writes and returns the old order, the new order shows at once until the data follows, toast
"Reihenfolge geändert" with "Rückgängig"; a group or package moves as one `li` with its opened parts;
`test/diary-sort-twin.test.tsx`). Inside the diary's `DiaryDnd` (the same drag moves a row to another meal) the
lifted row is the overlay (`Section` with `DiaryRowBody still`) and the row stays as its pale place; a list alone
(training card, `/diary-meal`) takes `SortableDndContext` and the row itself lifts with `liftedRowClass`
(`components/tappable.tsx`: opaque card with a shadow, no text selection or iOS magnifier). The dragged row gives
its names `namesHeld` (`components/MarqueeText.tsx`): a running name stops at once and rests after the drop, so no
copy of it shows

### Dragging in a list with groups (entries into and between groups, a group, several chosen rows, a photo onto an entry)

`SortableList` (`components/Sortable.tsx`, the arithmetic in `components/sortOrder.ts`) around the lists of a page:
`sections` (the rows without a group first, `head: null`; then each group with the key of its head, `closed` when folded),
`children` draws the sections it hands back (after a drop at once the new ones, until the data follows; a group without
rows draws nothing). Entries are `ItemRow` / `CheckItemRow` with `sortKey`, the heads `SortableHead` around
`SectionToggle onPage`; a list without groups is one section. `onMove({ order, moved, head })` writes and can be taken
back; `order` is the flat sequence on the screen, a row belongs to the head before it.

- Swipe and scroll right away as in the diary. A resting finger (250 ms) is `onHold`: the page chooses the row at once, still
  under the finger, and nothing is lifted yet. Moving on drags: then the function `onHold` returned takes back a selection
  this press began. A row pressed while others are chosen joins them and all go along. Never `pressHold` on such a row, never
  a sweep over the boxes (it would take the scrolling away). What the page changes at `onHold` must not move the rows.
- The lifted row hangs on the finger, opaque; its pale place and the rows around it show where it will stand. Over a closed
  group nothing makes room: the head gets the frame (`dropTargetClass`, tint and 2 px inset ring in `primary`), the row
  goes to the end of the group. A group moves with its rows. One of the `chosen` rows takes all along, their number stands
  on the lifted one.
- `photos` for `PhotoThumbs draggable`: only another entry takes a photo and gets the frame; no place shows for it, and
  anywhere else it flies back. A chosen photo takes all chosen ones along. `disabled` keeps the rows still while photos are
  being chosen.
- Near the edge the page scrolls; a cancelled touch (or Escape) puts everything back.

**Never:** a second `DndContext` for such a list, an insertion line, a photo dropped between entries
