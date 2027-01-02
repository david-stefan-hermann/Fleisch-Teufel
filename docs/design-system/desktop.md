# Design system: desktop

Part of the design system. Read [the core](../design-system.md) in full first; this file holds what a computer has in
addition and what behaves differently there. Everything else comes unchanged from `apps/web/src/components`. Paths are
relative to `apps/web/src` unless they start with `apps/` or `docs/`. When the desktop variant shows and how its pages
are built: [`../features/desktop.md`](../features/desktop.md).

A desktop page is assembled from these building blocks and those of the app. It never builds its own control. The
blocks take data as props and never call `useDesk()`; a block that needs today takes `today` or reads `lib/day.ts`.
They are in the gallery `/design`, in a section "Desktop" that only a computer shows (`features/design/DesktopGallery.tsx`,
a chunk of its own), so the iPhone checks of the gallery never see them.

## Rules

- **Scope.** Every desktop rule in CSS is in `desktop.css` below `html[data-desktop]`. A seam in a shared component keeps
  the phone's behaviour as its default.
- **Density.** Buttons, fields and table rows are 36 px high (`--row-h`). Write `h-11`, `min-h-11`, `size-10` as
  everywhere; `desktop.css` sets them down inside the frame, the navigation and windows. A phone page shown beside the
  navigation or in a window (`data-phone`) keeps its 44 px. The 44 px tap rule does not hold for the mouse.
- **Measures.** `--page-gap` 16 px (around the page and between cards), `--topbar-h` 64 px, `--page-fill` for a card
  down to the lower edge, `--phone-w` 428 px for a phone page in a window (19 rem in the right area below 1280 px).
  Never `min-h-[…rem]` or `h-[…rem]` on a page: a place that keeps its height is a `RowBox`.
- **Figures.** The value of a tile is 20 px (`Stat`), also with `size="lg"`; the figure in the calorie ring is 18 % of
  its diameter. `desktop.css` does this.
- **Averages** are "Ø" with what they refer to: "Ø am Tag" (the header's period), "Ø 7 Tage" (moving), after a name
  with a comma ("Kalorien, Ø am Tag"). The texts come from `components/desktop/words.ts`. Never "Mittel",
  "Durchschnitt" or "im Schnitt".
- **Verdicts** (in the goal, over, under) come from the same functions and limits as the phone (`@ft/shared`), never
  from a limit of the page.
- **Comparison** with the period before: what is compared with stands once on a page, in the header
  (`PeriodControls`: "vorherigen 30 Tagen", one day "Vortag"). At a figure, in legend, tooltip and table only "davor
  2.429". The change is never red or green. In columns the period before stands pale and wider behind the own bars,
  which keep place, size and colour; it counts for the scale also while off.
- **Buttons in a card** are as wide as their words and stand left.
- **What applies at once** (a choice, a field that is left) goes through `useInTurn` (`hooks/useInTurn.ts`), one after the
  other; `useSubmitting` would drop the second.
- **One heading per card**: the card's head names it, nothing below repeats it.
- **A new name** is made in place (`NewName`), a rename too (`InlineName`); no window for a name.
- **No camera**: nothing on a desktop page says "aufnehmen", "fotografieren" or "scannen".
- **Nothing jumps**: what appears and disappears has its place from the start (`invisible`), and a tile stays as high
  from one period to the next.
- **A choice the person makes like a view** (period, view) is part of the browser history: `trailed()` in
  `components/desktop/trail.ts` (`pick` a new entry, `step` paging stays one entry, `undo` the same click again goes
  back). Never `useState` for it, never `history.pushState` on a page. How a page
  looks (folded navigation, hidden cards, compare) is `useStored`: the same on all computers of the account, and it may change
  from outside at any time. A new key gets its check in `KNOWN` (`packages/shared/src/look.ts`).
- **Scroll places**: a box that scrolls in itself and keeps its place carries `data-keep-scroll="Name"`
  (`keepScroll.ts`); `steadyScroll.ts` keeps the page from being pulled up when a period changes heights.
- **Esc** goes through `useEscape` (`escape.ts`): menu, window, input in place, last the selection. No own `keydown`
  listener for Esc.
- **Firefox** is checked with every change.

## Task → component

### The frame of a page

`DesktopPage` (`components/desktop/DesktopPage.tsx`): head with `title`, `period` (`'single'` without "Vergleichen")
or `controls`, `actions`, search and "Eintragen" (`DesktopPageTools`, brought by the frame), below it the content, on
the right `panel`. No click changes width or place of the content. Cards side by side: `DashGrid` (12 columns) with
`DashCard span` and `DashBody` (`DashGrid.tsx`), cards of a row equally high. Never a grid of the page's own.

### The navigation

`SideNav`, `SideNavGroup`, `SideNavItem`, `SideNavStatus` (`SideNav.tsx`): used by the frame alone.

### One period for the page

`PeriodControls` (`PeriodControls.tsx`, through `DesktopPage period`): length (`RangeSwitch`), date (`HeadDate`) and
"Vergleichen". The state is `PeriodProvider` / `usePeriod()` / `useDay()` (`period.tsx`), shared by all pages. Never a
second period picker on a page.

### A day, a week or a range in the header

`HeadDate` (arrows, date button, "Heute"), used by `PeriodControls`, `DayNav` and `WeekNav` (`DayNav.tsx`). The button
opens `DateMenu`: the app's `MonthGrid` with `DateField`; range: two clicks, day and week: one. In forms the date stays
`DateField`.

### The step of a chart

`GrainSwitch` in a card's `action`: hour up to 14 days, day always, week from 14 days, month from 60 (`grain.ts`,
which also builds the series; weeks and months are blocks counted back from the end, `blocks.ts`).

### Something that opens at a button and is no menu

`Popover`, `PopoverTrigger`, `PopoverContent`, `PopoverAnchor` (`Popover.tsx`), looks of the dropdown menu. Actions
belong in a `HeadMenu`, forms in a `Dialog`.

`DropButton` (`DropButton.tsx`): words and a chevron, the trigger of a `DropdownMenu` (a pick with actions, as the
plan of the training plan) or a `Popover`. Never a chevron put together on a page.

### A figure with its course

`StatTile` (`StatTile.tsx`): value, change and value before, small chart; the whole tile opens its page. A goal with
the way to it is one `GoalTile` over two columns, never state and goal of the same quantity in two tiles. The small
chart alone is `Sparkline`.

### Charts

`TimeChart` (quantities over one time axis, one crosshair and tooltip), `ColumnChart` (per category), `CalendarHeatmap`
with `HeatScale` (a field per day), `RankBars` (ranking), `ChartTooltip` (all series at one spot), `SwatchCheck` (what a
chart shows, in the series' colour). Never an own SVG or own colours on a page. From 120 days on a day chart shows a
line instead of columns (`HAIR_DAYS`).

### Glucose over the hours of a day

`GlucoseChart` (`GlucoseChart.tsx`): one curve, or many pale ones on each other with the typical one (`look: 'median'`)
and the middle half (`band`), over minutes from the beginning of the day or of a meal; meals as columns with their
carbohydrates, a mark for a training, the target range as a surface. `GlucoseStrip`: a day in a row of a list, all with
the same axes. After 20 minutes without a value the line breaks (`glucoseScale.ts`): what was not measured is never
drawn. The scale goes from 2 to at least 14 mmol/l. No colour for good or bad.

### A table

`DataTable` (sort, choose, mark, swipe, subheadings, `steady`). With few rows in the period `withEarlier`
(`earlier.tsx`) puts the rows before it below, grey; sums count the period alone. Never a `<table>` on a page.

### A collection (meals, foods)

`ListTile` (`ListTile.tsx`): the card with the count and ⋯, `SearchField`, a `group` slot, the folded filters (own
limits, the page's `chips`), the plus and a `DataTable` with "Gegessen" and "Zuletzt", pinned rows first. Numeric
columns are `numberColumn` (`listColumns.ts`); which show follows from the card's width. Search and the page's filters
belong to the page. `rowDetail` puts a word after the name that tells equal names apart (a brand), `maxAll` limits "Alle
auswählen", Ctrl A and a range with Shift, `keys` brings Ctrl C, Ctrl V and Delete. Only the card knows what "all" is:
the rows left after its limits; marks that are hidden are counted in the head. `resetKey` names what the page's own
filters are set to. Long collections are drawn in steps (`DataTable chunk`; End goes on with the last ones), and another
search or filter starts at the top again. A row is drawn again only when what it shows changes, so `columns`, `rowKey`,
`rowName`, `pinned` and `usage` keep their identity between renders. Never a second list card of a page's own.

### A few things side by side

`CompareTable` (`CompareTable.tsx`): one column per thing, one line per value with a bar against the line's highest, a
line nobody has a value for left out, `foot` for lines of words.

### The app's editor beside a list

`SidePlace` (`SidePlace.tsx`): the area at the right, `--phone-w` wide, in `panel` with `panelStays`. A page takes it
through `useSideEditor` (`features/desktop/shared/useSideEditor.tsx`), which also brings the window below 1280 px and
the questions about unsaved changes. The keys of the list are `keys` of `ListTile` (`useListKeys`).

### A table with a layout of its own

`PickTable` (`PickTable.tsx`): only where `DataTable` cannot do it (heads between the rows, rows that unfold, places to
drop on). It fills its card, scrolls in itself and keeps its place under `place`. In `tbody` and `tfoot`:

- `PickRow`: a row that is chosen, marked (`usePick`), dragged and walked through with the keyboard. It holds one
  `SwipeRow` with `contentClassName={cn(pickRowContent, …)}`, a grid with the widths of `columns` and 2.75 rem for the
  actions.
- `WideRow`: something with a layout of its own over all columns.
- `FoldButton`: unfolds a `PickRow`; right and left on the row do the same.
- `AddRow`: the button that begins the next block; while rows are dragged it is the place for a new one. Last `tbody`.
- `SumRow`: sums at the foot, the first `strong`.

### An amount changed in a row

`AmountField` (`AmountField.tsx`): text until pointer or focus is on it, a `NumberField` below. Enter or leaving takes
it over, and so does a page that goes away; Esc, empty or nought bring the old amount back. In a form an amount stays `AmountEditor` or `NumberField`.

### A training sheet

`SheetGrid` (`SheetGrid.tsx`): leading columns and today stay at the left with a red frame around today, earlier days
roll under them; head and foot stay at the top and bottom. Data in `blocks` (an exercise: `lead` cells over all its
`lines`, `today` and `past` per line, or one merged text). Load and repetitions of a day are equally wide, as wide
as the longest content of the two. Arrows at both ends of the head of the earlier days roll one day on, shown only where
there is one. It
takes the height of its place (`min-h-0` in a `FillCard`). In its cells only `SheetCell` and `SheetTick`; `SheetCell`
behaves like a spreadsheet (reached, the first digit replaces; second click sets the cursor; arrows walk; Enter or
leaving saves and so does a window that closes, Esc takes back; `readOnly` shows a value in the same place and width). The date of a day is a `SheetDate` (the trigger of a `Popover` with `DateMenu`, `marked`
for the days with a training; `was` draws the corner of a changed date), its ⋯ a `HeadMenu` in `menu`. `fold` puts
blocks away below, behind a line with title and number. A merged text of an earlier day that can be acted on is a
`SheetNote` (tap: a menu with `items`, or a window with `onOpen`). A figure with a unit in a window is a `SheetCell` with `suffix`; the duration at the foot is a `SheetDate` too (tap: its
window); the cells of one
block in a window stand in `SheetValues`. Only the newest days are drawn, more as the sheet is
rolled towards the older ones; a tick shows at once, before it is saved. No icons in
the cells. The dot of a band stands at the left: today as far from the red frame as the tick at the right, in an earlier
day as far from the edge as the number at the right. `BandDot` also shows a band in a text. Never a `<table>`, an `input` or a round tick of a page's own.

`StepTabs` (`StepTabs.tsx`): a cycle, each step with title, a small `meta`, a second line `sub`, an optional `mark`
("Heute"), pauses between them; the arrow keys choose the neighbour. Not for a view or a period (`RangeSwitch`).

`DateMenu marked` puts a dot on days. `SideNavItem end` is a short running text at the end of an entry.
`<DialogContent place="center">` is the one exception to "a window opens at the click": only the 3D exercise windows of
the training plan; it can still be moved by its head.

### Something dragged

`DragLayer` (`DragLayer.tsx`), the card at the pointer with name, detail, count and target: once, in the frame, never
on a page. `drag.ts` fills it: `dragStart`, `dragOver`, `dragCopy`, `dragEnd` for `dnd-kit`, `dragRows` for rows of a
list or table (several go together, a `<tr>` cannot be lifted). Its options: `grip` for what is a button itself, `rests` where
nothing is marked by holding, `scroller: document.scrollingElement` with `covered` where the page scrolls, `copy` (`key`: Alt or
Ctrl makes a copy, `always`), `onAim` for a preview. Marks: `data-drag-source` on what goes, `data-drop` on
the target, `data-insert="before" | "end"` at the place. Never an own drag picture or overlay. Where the place is a line between two
columns or rows and nothing may move, `dropLine.ts`: `startDropDrag` with `betweenColumns`, `betweenRows`, `staysPut`.

### Photos dragged from the computer

Every place where a photo can be picked from the library takes image files dragged from the computer too, the same way as
its button: same function, same limit, same errors. A `FileInput` for images is such a place by itself. A button without
one gets a `FileDrop` (`components/FileDrop.tsx`) beside it: `onFiles`, or `opens` when the button only opens a step (a
page, a sheet); the first library field that appears in that step gets the files. `PhotoStrip` has one for its "+".
`disabled` is that of the button.

One rule decides who takes a drop (`components/dropPlaces.ts`); it is the same on every page:

1. Only the topmost window, dialog or sheet counts, without one the page (with a phone page beside it). If it has no
   place, nothing is taken, and nothing below takes it. A `Popover` is no window.
2. Its one place takes files dropped anywhere on the window. Of several the one under the pointer takes them (its area is
   the element around the `FileInput` or `FileDrop`), beside them none does.
3. A place for one photo takes the first image. What is no image is refused in one toast (`lib/imageFiles.ts`), the images
   of the same drop are taken. A place whose button is locked takes nothing.

`FileDropLayer` (`FileDropLayer.tsx`) listens, once in the app and only in the desktop variant, and draws the drop state:
primary tint and frame around what takes the files, "Foto hier ablegen" or "Fotos hier ablegen". No dropped file opens in
the browser, also where nothing takes it. Dropping never starts an analysis that picking would not start.

**Never:** `onDrop` or `dataTransfer` for files in a page, a second listener, a drop without a button for the same files

### A calendar that rolls in a tile

`CalendarRoll` (`CalendarRoll.tsx`): months (`MonthGrid`) or years (`YearGrid`) below each other, the head names the
one at the top. It takes the free height of a flex column. A week is `ROLL_ROW` high; `height` says how high a part not
drawn is. Arrow keys that leave a part go on through `useRollFocus()`.

### A page that is one card

`FillCard` (`FillCard.tsx`): a `Section` exactly as high as the window leaves below the head; the page never scrolls,
only what scrolls inside does.

### Big photos

`PhotoPanes` (`PhotoPanes.tsx`): one or two equal panes; a photo bigger than its pane scrolls and is dragged there, both
panes together. `SizeSlider` ("Größe", with "Einpassen" back to what fits). `PhotoArrows`: the pictures of one day on a
photo ("2 von 4"), with `useArrowKeys` (`arrowKeys.ts`) for the keyboard. `TrendStrip`: the weight trend with the
photo days, marks dragged or moved with the arrow keys (comparison and time lapse, also in the history view).

### Chosen and marked

Two states, never a third, drawn by `desktop.css` through `pickState` (`pick.ts`): chosen (one, after a plain click:
accent and 2 px frame), marked (several: accent, filled strip with a check, cards and photos in the corner). `usePick`:
hold, Ctrl, Shift, Space, Ctrl A mark. What one does with them is `SelectionMenu` in the card's head: the count stands
where the title is, nothing moves.

### Cards of different heights beside each other

`SteadyColumns` (`SteadyColumns.tsx`): each card keeps its column, so one that grows only moves what is below it. Never
CSS columns for cards that change.

### Pointer and keys for rows of the app

`PickArea` (`PickArea.tsx`) around rows with `data-pick` (or the head of a card, `match`): press, click, double click
and keys of the focused row, for `usePick` and `dragRows`. Never a handler on a `div` in a page.

### Details of an entry

`DetailPanel` with `DetailBlock` (`DetailPanel.tsx`): with `onClose` a window (the app's `Dialog`), without it the
fixed area on the right (`panelStays`). Never a third form.

### Something new by its name, a rename in place

`NewName` (button that becomes the field) and `InlineName` (the name becomes the field; `clearable`: a text that may go, as a note, is saved empty too; `draft`: it begins with a change waiting from before). Both confirm with Enter, the
`FieldCheck` in the field, or a click beside, and are saved when the page goes away; Esc cancels, empty changes nothing.

### A place that keeps its height

`RowBox` (`rows` times `--row-h`; `fill` takes the rest of the card and scrolls inside). A photo in a tile stands in a
`PhotoStage`.

### An exercise in 3D

- An exercise as a moving 3D figure (muscles, common mistakes): `Exercise3D`

`Exercise3D` with `clip` and the `entry` of the collection (`useCatalog`, `lib/exerciseCatalog.ts`): `full` (a fixed
height, with play, half speed, body, muscles and common mistakes) or `mini` (the picture only). It loads the player
and the files itself, only once there is a clip. Without them or without WebGL it stays an empty place with no
message; where `useCatalog` gives `null`, leave it out. Never an own canvas, never the player outside this block.

### The screen of a phone page in a window

`PhoneScreen` (`PhoneScreen.tsx`): the box a page of the phone app stands on inside `PhoneWindow`, as high as its
content and scrolling in itself; `desktop.css` knows it by `data-phone`. With `enterSaves` Enter in a field presses the
last button of the page's footer. Used by the frame alone.

With `fills` it is as high as the place it stands in.

### The app's food search to choose from

`PickScreen` (`PickScreen.tsx`) around `/add` with `FoodPickContext` (`features/foods/foodPick.tsx`), as `plan/FoodSearch.tsx`
does it: in a card or a window that has the title, rows of 48 px, a click or a drag hands the dish over. Never a second search
for foods and meals.

### A week with things in it

`DayStrip` (`DayStrip.tsx`): a few days side by side in a card, each a button with lines of equal height and a figure
against its goal ("Nächste Tage"). Four in a row below 960 px.

`WeekGrid` (`WeekGrid.tsx`): seven days beside each other, a row per meal. `WeekGridBand` holds the heads (`WeekGridHead`), the
feet (`WeekGridFoot`) and a wide line; `WeekGridRow` a meal with its `WeekGridCell`; in it `WeekGridCard` (planned, eaten, note,
missed) with its menu and, while something of it is changed, a field (`WeekGridAmount`, `InlineName`), and `WeekGridAdd`, the free
place. Its `Section` needs `overflow-clip`, so the heads stay. The arrows walk from card to card. Dragging is `dragRows`,
marking `usePick`.

### An amount that is partly planned

`PlanBar` (`PlanBar.tsx`): eaten full, planned pale, what a drag would add on top, the goal as a mark. No verdict and no other
colour beyond the goal; a budget with a verdict is the app's calorie bar.

### A card of several parts

`PartsCard` (`PartsCard.tsx`): a card whose head stays at the top while its parts scroll by; each part is a `Section` of
the app, divided by a line. `layout` puts the parts side by side in a wide card (`@min-[…]:` classes). A card with one
content stays `DashCard`. Rows of the app in it are as dense as every list of a computer, and the buttons of `CardActions`
stand side by side (`desktop.css`, `data-card-parts`).

### Cards of different heights, areas

- `CardColumns` (`CardColumns.tsx`): cards as high as their content in columns set by hand, one list per number of
  columns. Another width moves the cards with everything typed in them. `data-column-card` names each, for a jump.
- `LoneCard` (same file): a card alone on its page, as wide as two of three columns.
- `SearchNav` (`SearchNav.tsx`): the areas of a page beside their cards, with a search on top; it stays in sight. The page
  decides what the search finds. The area shown has the red frame of everything chosen. For areas of one page only; pages
  are `SideNav`.

### A phone page fixed in a card

`PhoneCard` (`features/desktop/frame/PhoneCard.tsx`) shows a page of the phone's app by its address, with its own
router, and asks before unsaved changes are lost. `settle()` asks from outside, before something beside it writes the
same data. It stands on `PageCard` (`PageCard.tsx`), which draws the `Page`: its footer button stands in the card's head,
beside "Nicht gespeichert" and "Verwerfen". The card shows this one page: a page further in opens in a window
(`openPhone`), after the question about unsaved changes, so nothing beside the card changes what it has read. After
saving, the page is built anew without a jump (`holdStill.ts`). Never rebuild a form of the phone for a card.

- `tiles`: each section of the page is a card of its own (`PageTiles`, `PageTiles.tsx`), for a page of several things.
- No title twice: a section titled like its card leaves its head out by itself (`SaidTitleContext` in `lib/pageFrame.ts`);
  `bare` leaves it out also when the page says the same in other words.
- `keeps(next)`: at which addresses of its page the card stays; leaving for another one asks. Without it, all of the path.

A form shown this way calls `useFollowStored` (`hooks/useFollowStored.ts`), so that it takes over what is changed beside
it, or on another device, while nothing is unsaved (a call for each part that is saved on its own). What the desktop page shows better elsewhere is left out with `useInPageCard()`
(`lib/pageFrame.ts`).

### A phone page over the details

`PanelStack` (`PanelStack.tsx`): the fixed area on the right with a `place` over it in the same size; while `covered`
the details below stay as they were and are out of the keyboard's reach. `Movable` (`Movable.tsx`) puts its content
into that place (`host`), or without one into a window (`frame`), and moves the elements themselves, so nothing typed is
lost when the window gets narrower. Used by the frame and the diary.

### The units of a plan beside each other

- The columns of a plan and their exercises: `PlanBoard`, `PlanColumn`, `PauseColumn`, `PlanRow`

`PlanBoard` (`PlanColumn.tsx`) scrolls sideways; `end` follows the last column. A `PlanColumn` holds `PlanRow`s, a
`PauseColumn` is a day without training. `onGrab` starts the drag (`dropLine.ts`), the ⋯ is a `HeadMenu` in `menu`,
`field` is the `InlineName` while the name is changed. The name of the unit is the title, "Einheit A1" the line below it. While
a column is dragged all of it is marked (`startDropDrag` with `lifted`).

### A search with matches for the keyboard

`PickList`: the focus stays in the field, arrows go through the matches. For "Suchen oder springen" and for searching
an exercise (`initial` marks the present choice, `onActive` feeds a preview); a filter over a list is `SearchField`.

### Keys

`Kbd`, with `MOD` for the command key of this computer.

## Layers

The frame opens these from anywhere (`useShell()`, `features/desktop/frame/shellContext.ts`); no page builds its own.

- **Windows** stand beside the click, not in the middle (`components/desktop/nearClick.ts`, by itself for every
  `DialogContent`): the upper left corner 12 px to the right, at its height, moved only as far as needed to stay on the
  screen; with the keyboard beside the focused element. Every window is moved by its head, so every one has a
  `DialogHeader` (or the head of the phone page in it), and is as high as its content. Never an own position.
- **"Eintragen"** (`frame/LogMenu.tsx`), at the right of every head: the three tiles of the phone's add sheet
  (`ActionTile`, same order). It opens on hover (after 80 ms, closes 300 ms after the mouse left), a click or `E` keeps
  it open; `E` `G` `T` choose. Never an own button for weight or training in a head.
- **A page of the phone app** over a desktop page is `PhoneWindow` (`frame/PhoneWindow.tsx`), a second router on the
  app's own routes: its forms, their rules and their write functions, never rebuilt. It asks before unsaved changes are
  lost, and the browser's back button goes back inside the window first.
- **"Suchen oder springen"** (`frame/CommandPalette.tsx`, Ctrl K or `/`): pages, days, meals, foods and actions, on
  `PickList`.
- **Keys** are listed in the window of `?` (`frame/ShortcutsDialog.tsx`); a new key is added there and in
  `frame/keys.ts`.
- **Amount wheels** (`components/desktop/wheels.ts`): the mouse wheel scrolls the page until a wheel is clicked; then a
  notch is a row, until a click elsewhere or Esc. With the button held a wheel always turns.
