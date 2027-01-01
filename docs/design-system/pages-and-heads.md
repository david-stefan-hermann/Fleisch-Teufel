# Design system: pages, cards and heads

Part of the design system. Read [the core](../design-system.md) in full first; this file holds the full entries of
its lookup table for this area: what to use, how, and what never to use instead. Paths are relative to
`apps/web/src` unless they start with `apps/` or `docs/`.

## Task → component

### A page

`Page` (title, `back`, `actions`, `footer`, `headerExtra`; a text title is one line and runs in `MarqueeText` when
it is too long, never wraps; the actions stand in the head cluster `head-icons`, see "Neighbours" in [the
core](../design-system.md#rules-code-cannot-check)). A record page (a food, an entry, "Meal eintragen", "Training
eintragen", a sport, the diary group, package and meal pages, the three editors, the AI review) names only its kind
in the head, worded like its footer: "Eintragen" (logs), "Hinzufügen" (adds into a meal, review or group), "Eintrag
bearbeiten" (changes logged entries: an entry, a group, a package), "Meal", "Training", "Eigenes Lebensmittel" (the
editors), "Mahlzeit" (`/diary-meal`). The ways into logging are worded the same: the camera page (`/photo`) and the
training search (`/exercise`) are "Eintragen", the food search "Suchen", a search that adds into a meal or a
training "Zutat hinzufügen" / "Aktivität hinzufügen"; the record page's name stands on the page ground above the
first card (`RecordTitle`), never in the head and never with a day line above it. The one exception is a page that is
one list on the page ground (a shopping list): its own name is the title of the head (`HeadName`)

### A page with a text field in its footer

`Page followKeyboard` with an `EntryComposer` as `footer`: the page scrolls inside a box of its own (`PageShell`) that
ends at the iOS keyboard, never the document, so iOS has nothing to push away and the head stands still
([app shell](../features/app-shell.md#the-ios-keyboard-libkeyboardts)). A pull downwards ends typing: when the finger
reaches the keyboard, or from the top of the list. Nothing in it can be marked but the text in the field. The list ends at
the footer without a gap; while the whole page fits on the screen the footer draws no line, so none stands close under
the last line of the list. While the field is typed into the footer keeps only 4 px under it, and its ground (`FOOT_GROUND`)
goes on below the page, behind the see-through bar iOS lays over the keyboard. The first block, rows or a group's head,
starts at the head's line. What scrolls or measures such a page takes `pageShell()` (`lib/pageShell.ts`), never `window`
(`e2e/composer-keyboard.spec.ts`, `e2e/keyboard.ts` plays the keyboard).
`rubberBand` lets the list give way beyond its ends as iOS does it: only the page of a shopping list has it (`docs/features/app-shell.md`)

### A card

`Section` (`title`, `subtitle` a grey figure behind the title ("75 Min.", "3 Fotos"), `meta` grey figures and
badges at the right of the title ("520 kcal"), `link` the head row opens a page (the diary meal card: `meta` and a
forward arrow become the link, its area covers the head row, the title's controls and the action stand above it,
the rows below are no part of it), `action` (icon buttons `size="icon"`, the only size in a card head, passed as a
fragment): the head keeps 12 px, the action box is the head cluster `head-icons` (`data-section-action`, 36 px per
icon, see "Neighbours" in [the core](../design-system.md#rules-code-cannot-check)), so the glyph centre of the last
button lies 30 px inside the border, on the end line of the rows (`RowEnd`); a word is `SectionTextAction` (ends 8
px from the edge, exempt from the end line)). The card head is assembled in `Section` only: the title column takes
the room the action leaves, the title is one line (a text title runs in `MarqueeText`, the `subtitle` stays whole
behind it), `meta` and the action box keep their width, a head with an action is 44 px plus its top space; title,
meta and icons never lie on each other (`headOverlapViolations`) and no title wraps (`headLineViolations`). A page
never writes a box around the icons or a title box with its own height (lint; `test/diary-heads-twin.test.tsx`
holds the meal card, the empty meal card and the training card to it); its content in `SectionBody` (`px-4 pb-4`,
`pt-4` by itself when the card has no title, `gap-4`; `divided` a second part with a line above). Lists
(`ItemList`) stand edge to edge in the card without `SectionBody`; a chart in `ChartFrame` (`px-2 pb-4`,
`as="figure"`). A whole card as one tap target: `RowButton` inside (`CalorieCard`). Never a hand-written
`rounded-lg border bg-card`

### A heading over a list outside a card

`ListHeading` (`components/Page.tsx`): starts on the page edge, where the text of `ItemList onPage` rows starts; no
capitals, no action; an `h2`, inside a card's content `inset` (drops its top space, an `h3` under the card's title)

### A word that does something

`TextLink` (alone: 44 px area built in, no height overrides; inside a sentence `inline`, also `asChild` for an
`<a>` or `Link`; `tone="quiet"` grey); a line of small text under a name on the desktop `InlineTarget small`; in a header `InlineTarget` (no arrow: darkening while pressed is its one
sign of being tappable, like `TimeTrigger`; the diary's date is one, a link to the calendar; a target that needs an arrow brings its own (`RowArrow icon="down"` behind the calendar's year):
`HeaderMealPicker` its dropdown arrow, a card head that opens a page (`Section link`) the forward arrow; `twoLine`:
a value with a second line in a header row; `inTitle` for a name that is a record's title in the content
(`RecordTitle` through `NameTitle`, the name of `/diary-meal`): a block as wide as its words that wraps, its press
mark 8 px around the words on every side by negative margins, so its words start at the x of a plain title;
`onPhoto` on the dark big photo view)

### The meal a page logs into (camera page, search, AI review), the meal a diary group is in

`HeaderMealPicker` in `Page actions`, left of the menu or the single icon (`data-head-indicator`: a value, no
action) (name and time or "Neu"; a menu of the day's meals with their time, a separator, then the names a new
meal can get that the day does not have yet through `MealNameItems adds`: the automatic name first and chosen
while nothing else is, the standard names, the own names, "Eigener Name"; no submenu, no explanation); on every
page that logs food (`/photo`, `/add`, the review, the food page, "Meal eintragen", `/entry`, `/quick-add`): a
pick goes into the URL (`useMealPickInUrl`: `meal`, `dm`, `mn` the picked name of a new meal) or the draft and
changes where this log lands; on `/entry` and `/quick-add` it moves the entry on "Änderungen übernehmen"
(`placeMovedEntry`). On the diary group page it shows the meal the group is in and a pick moves the whole group at
once, with the undo toast of a drag (`moveRowWithUndo`). None while adding into an editor (`into`), none on the
package page (trainings are in no diary meal) and none on `/entry` or `/quick-add` of a part of a group (a group
moves only as a whole); never a "Mahlzeit" select in a card (`test/log-target-twin.test.tsx`,
`test/meal-name-items-twin.test.tsx`)

### Pinning on the page of a thing (the second way beside the swipe)

The `HeadMenu` item `pin` ("Anpinnen" / "Lösen") with the `pin` of `usePinAction` (`hooks/usePins.ts`) in the ⋯ of
the page head: food page, "Meal eintragen", "Training eintragen", diary group page, package page, sport page,
`/quick-add` and the three editors (meal, training, own food: ⋯ [Anpinnen, separator, delete], only for a stored
record, `test/editor-heads-twin.test.tsx`; the meal editor has "Als Lebensmittel speichern" above the pin, row
"Saving for reuse"). It acts at once with the usual toast, never through the draft, so
"Verwerfen" keeps it. A record page always shows its ⋯, also when the pin is its only item (a database food), so
the head never turns from an icon into a menu

**Never:** a `SwitchRow "Anpinnen"`, a menu entry

### Buttons of a card

`CardActions` (`components/CardActions.tsx`): under each other, full width, `gap-2 px-4 pb-4`; `outline`, `default`
only when the card is the page's main thing, deleting ones `Button variant="destructive-outline"`

### A deleting word or icon without a box ("Alle löschen" in a card head, "Papierkorb leeren")

`Button variant="ghost-destructive"` (never `text-destructive` on a `Button`); a word in a card head is
`SectionTextAction` (`components/Page.tsx`, `variant` ghost or ghost-destructive): its word ends on the edge of the
`RowAction` boxes below, no margin class on the page; its focus ring is inset (the card clips an outer one)

### Actions behind ⋯, a pick from a short list in a header

`DropdownMenu`: no width class (one width: at least 256 px, at most the screen), rows 44 px, the chosen row
`bg-accent`; a head with what the menu is about `DropdownMenuLabel` (`overline`, `subtitle`); a finger outside
closes it and nothing else (the click of that tap does not reach the row below, `swallowNextClick` in
`ui/focusReturn.ts`); it lies above the toasts; a menu near the bottom stays above the tab bar and the safe area (`collisionPadding` from
`bottomBarsInset()`, `lib/bottomBars.ts`, the same bars toasts keep clear of)

### Two or more actions in a head (page head, card head)

`HeadMenu` (`components/HeadMenu.tsx`; `size="row"` is the 28 px ⋯ beside a line of a table, `open` with `onOpenChange` lets a right click open it): one ⋯ with the items in one kind order (`HEAD_MENU_ORDER`: undo, redo, add, yesterday, paste, restore, refresh, edit, copy, save, pin, ai, arrange, view, then a separator and the red destructive item last), one icon
per kind, pin as an item ("Anpinnen" / "Lösen" from a `SwipePin`), an item with `dialog` opens it (`NameDialog`,
`ReanalyzeDialog`, `ConfirmDialog`), an item with `link` is a real link to a page (preloaded on intent; the add
items of the diary heads), `{ kind: 'save', save: SaveRule }` becomes the save items of the one save rule
(`saveItems`, row "Saving for reuse"), `note` one word under the label that says why an item waits
("Offline"), `undo` and `redo` "Rückgängig" and "Wiederholen" on a page without toasts (`note`: the step; [messages](messages-and-loading.md)), `ai` lets Claude work on the content, `arrange` groups or moves what is chosen, `group` puts a labelled part after the plain items behind a separator (the
clipboard: overline, title, subtitle, its items), so a red item stays last; one `useSubmitting` inside, items
disabled while one runs; "Einfügen" is passed only while the clipboard holds what fits. Confirmations and undo
toasts stay with the callers. `working`: an item runs for a while and the page goes on (sorting with the AI): the ⋯ is
the `Spinner`, the menu still opens and the item says it runs (`disabled`, `note`). `size` "card" (20 px glyph) or "page" (24 px). A head holds one action: a single
action stays an icon, from two on they go into `HeadMenu`; status signs and values (`SyncIndicator`,
`BolusSyringeButton`, `HeaderMealPicker`, the steps footprints) carry `data-head-indicator` and stand visible left
of it (lint `design/one-head-action`, `headActionViolations`)

### The X that ends a selection

`SelectionClose` (`components/SelectionClose.tsx`) last in `Page actions`, right of the `HeadMenu` with the actions of the
selection: it ends a state and does not count as an action (`data-head-indicator`). The state is `useSelection`
(`hooks/useSelection.ts`: `active`, `chosen`, `start`, `end`, `toggle(ids, on)`), the rows `ItemRow select`.
`useSelectionBack(chosen, end)` (`hooks/useSelectionBack.ts`, its result as `Page onBack`): back only ends the selection
while something is chosen, by the head's arrow, the browser and the swipe from the edge alike; with nothing chosen it
leaves at once. With nothing to choose the item "Auswählen" is left out, never shown disabled

### What is done with the chosen things

`SelectionActions` (`components/SelectionActions.tsx`) as the `Page footer` while a selection runs, in place of what stands
there otherwise: "Löschen" (outline) and, where there is one, the main action right of it (`main`: "Abhaken", "Verschieben",
"Datum ändern (3)"). It stands there from the start of the selection, `disabled` until something is chosen. Deleting can
be taken back. Rarer actions ("Gruppieren", "Alle auswählen") stay in the `HeadMenu`

**Never:** more than two buttons, a red "Löschen" (it can be undone), the same action in the menu as well

### Saving for reuse

The `HeadMenu` item `save` (`IconSaveForReuse`) "Als Meal speichern" / "Als Training speichern" in the ⋯ of a page
whose thing is not saved yet; when it came from a live saved meal or training and differs from it now two items:
`IconSaved` „„<Name>“ aktualisieren“ acts at once (keeps the saved name, toast „„<Name>“ geändert“ with undo, `notifySaved`;
only an update that changes the total amount of a meal by more than 15 % asks first,
`ConfirmDialog`) and "Als neues Meal speichern" / "Als neues Training speichern" asks the name (`NameDialog`);
one rule for every place (`SaveRule`, `saveItems` in `components/HeadMenu.tsx`), the diary card menus included;
when it equals that meal or training (same parts in the same order, amounts in one proportion within 1 % or 0.5 g;
activities with the same minutes, intensity and note: `itemsMatchSaved`, `activitiesMatchSaved` in
`db/groupDraft.ts`, `db/trainingGroupDraft.ts`) and no photo was added to the logged thing (`addedPhotoId`) nothing
is offered. No colour of its own (diary group page, package
page, AI review, sport page, which reads the template of its entry; `test/save-offer.test.tsx`,
`test/save-offer-twin.test.tsx`, `test/group-pages-pins.test.tsx`); never on a page that logs or edits a saved
thing ("Meal eintragen", "Training eintragen", the editors: "Bearbeiten" or "Speichern" changes it). "Als
Lebensmittel speichern" (a meal as a food) is an item of kind `save` in the ⋯ of the meal editor, with a `NameDialog`;
on a new meal it is the menu's only item

### The day a form is for, the state of a page, marks over the content

`PageMeta` (`components/Page.tsx`, `badges`, `live` for a running count); `DayNote` renders through it

### The title of a record page (every record page, see "A page")

`RecordTitle` (`components/RecordTitle.tsx`: on the page ground above the first card, name 20 px that wraps to as
many lines as it needs, never a marquee; a grey line under it with `detail` (a brand, the day of a diary meal),
source badge, group); a name renamed by a tap is `NameTitle`, another target there an `InlineTarget inTitle` as
`name`

### Numbered steps of a setup (shortcut, Android webhook)

`StepList` (`components/StepList.tsx`: `steps` with `title` and `detail`), code words in `InlineCode`

### The one access of a program that sends data to the app (steps, glucose)

`AccessSetup` (`components/AccessSetup.tsx`) as the content of the settings page: the card with the state ("Zuletzt
empfangen", "Eingerichtet" or "nicht eingerichtet") and "Zugang erstellen", "Zugang ersetzen", "Zugang löschen"; right
after creating the token and the address in `CopyField`s ("Nur jetzt sichtbar"); below it the card "Einrichten" with
the numbered steps, open while there is no access or its token is on the screen. The page gives the words of the program
(`title`, `tokenFields` labelled like the program's own fields, `replaceNote`, `deleteNote`, `steps`), the calls to the
server and, where there is more, an `action` above the buttons and `details` cards. Creating asks the server first and
replaces only after a question; the status is asked again when the device is online again and when the app comes back to
the foreground; without any known status "Nur online verfügbar"

**Never:** an own page part with these buttons, the token kept or stored by the page. Several named accesses of one
account are a list (`features/shopping/AccessPage.tsx`)

### A record's name that is renamed by a tap on it

`NameTitle` (`components/NameTitle.tsx`): the name (or `empty`) as an `InlineTarget inTitle` in `RecordTitle` on
the page ground (it wraps), labelled „<Name>, Name ändern“; the tap opens `NameDialog` "Umbenennen" with
"Übernehmen". The one way to rename a meal, a training (while logging only this entry), an own food, a diary group, a package and the AI review's
dish (no name field in the content, `test/name-title-twin.test.tsx`); "Speichern" of a record without a name opens
the same dialog worded "<Ding> speichern" (`asking`, from `useNameAsk` in `hooks/useNameAsk.ts`), whose confirm
saves

### The name of a list as the title of its page head

`HeadName` (`components/HeadName.tsx`) as `Page title`, with `docTitle`: the name on one line, cut at its end, labelled
„<Name>, Name ändern“ like `NameTitle`; the tap brings it into the page's `EntryComposer` (`editing` marks it meanwhile).
While the page selects it is only the text (no `onRename`)

**Never:** the name once more in the content, a pencil beside it

### Changing a text in the page's `EntryComposer`

`EditButton` (`components/EditButton.tsx`, `name` the text): the grey pencil of an entry (`CheckItemRow`) and of a
list in the overview (`ItemRow trailing`). It opens the change (`useComposerChange`); a tap on the text itself does nothing.
While selecting it is gone. A group is renamed in its `HeadMenu` ("Umbenennen", `kind: 'edit'`, `toField`), an open list by
its name in the head (`HeadName`)

**Never:** a dialog for the name where the page has the field, a tap on the text

### The frame of the signed-in app

`TabBar` (the five places, the "+" in the middle opens the `AddSheet`; drawn by the signed-in layout on the four
tab pages only; a page without it sets `Page withTabBar={false}`; a tap on the open tab glides to the top, each tab keeps its scroll position,
[`navigation.md`](../features/navigation.md)); `AddSheet` through
`useAddSheet().open({ date, meal })` (the one sheet of `AddSheetProvider`: "Gewicht eintragen", "Essen eintragen",
"Training eintragen" as `ActionTile`s); the primary action of a page `Page footer` (renders `PageFooter`, sticky,
`data-page-footer`)

### The assistant put aside

`AssistantTab` (the tab at the edge of the screen, about 16 by 63 px, with the microphone or the number of waiting utterances;
`tone="card"` for a figure, `"red"` for the round button). Only the look: `AssistantButton` puts it into a button of 18 by
104 px with its name ([`../features/assistant.md`](../features/assistant.md), "Put aside")

**Never:** as a control of its own, another tab at the edge

### The sync state in the diary head

`SyncIndicator` (the cloud; a tap syncs, spins at least `MIN_SPIN_MS`)
