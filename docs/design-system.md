# Fleisch-Teufel design system

This document is binding for every change to the user interface of the web app (`apps/web`): a page, a dialog, a
form field, a list, a mockup, a plan for a feature with UI, and the review of such a change. Read this core in full
before you start, then the area files the routing table under "Area files" names for your task (reading all of them
is only needed to review the whole system). Paths below are relative to `apps/web/src` unless they start with
`apps/` or `docs/`.

The design system **is** the component library (`apps/web/src/components`, tokens in `apps/web/src/index.css`).
This document is the lookup table for it plus the rules code cannot express; the area files under
[`design-system/`](design-system/) hold the full entries of the table and the details of each area. The gallery
`/design` (`features/design/DesignPage.tsx`, reachable in the running app) shows everything rendered, except the
three sheets that need a camera (`PhotoCaptureSheet`, `LabelCaptureSheet`, `BarcodeScanSheet`, and the camera
picture of `BarcodeScanner`). Background and the reasons behind the decisions:
[`plans/2026-12-designsystem-bestandsaufnahme.md`](plans/2026-12-designsystem-bestandsaufnahme.md) (decisions E1 to
E38) and [`plans/2026-12-designsystem-umstellung.md`](plans/2026-12-designsystem-umstellung.md) (the conversion of
every page, open points O1 to O10).

## The one rule

A page (`features/**`) is assembled from components. It never builds its own control.

1. Find the task in the table below and take that component.
2. Nothing fits: do **not** build it in the feature. See "Adding a building block" below.
3. A plan or mockup for a feature names, for every element on the screen, the component it uses. Mockups are built
   from the real components (a section of the gallery or a route), not as free HTML.

ESLint enforces part of this (see [checks](design-system/checks.md)); `pnpm lint` must be clean before a change is
done.

## Adding a building block

When no row of the lookup table fits a task:

1. Stop and say so to the owner. Propose the component: what it is for, what it looks like, which rule of this
   document it follows, and which existing component it is modelled on (every new element follows an existing
   model; nothing is invented from scratch).
2. After the owner agrees, build it in `apps/web/src/components` (never inside `features/**`), on tokens only.
3. Add it to the gallery `/design` (`features/design/DesignPage.tsx`), so the gallery checks (tap targets,
   contrast, end line, keyboard focus; see [checks](design-system/checks.md#tests)) measure it. A layer (dialog,
   menu, overlay) also goes into `LAYERS` of `apps/web/e2e/design-system.spec.ts`.
4. Add an entry to the area file it belongs to (task, component, what never to use instead) and a line to the
   lookup table below.
5. Only then use it in the feature.

`apps/web/test/design-system-coverage.test.ts` fails when an exported component of `src/components` is missing in
the lookup table (below and in the area files) or in the gallery; exemptions there need a stated reason.
`apps/web/test/lint-guards.test.ts` pins what ESLint refuses in page files.

A plan for a feature with UI starts with a table "task → existing building block or new one, and why"; its first
implementation step builds the missing building blocks in the library, before any page uses them.

## Area files

Read the core in full, then the area files for your task. A typical change needs one or two of them; a review of
the whole system reads all.

| If you work on                                                                                                                                                         | Also read                                                                        |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Dates and times, numbers and amounts, choices, switches, text fields, files, names, steps, sliders                                                                     | [`design-system/inputs.md`](design-system/inputs.md)                             |
| A page, a card, record titles and renaming, head actions and menus, the meal a page logs into, saving and pinning from a page, card buttons, text links, the app frame | [`design-system/pages-and-heads.md`](design-system/pages-and-heads.md)           |
| List and diary rows, row actions, removing parts, group rows, add buttons, suggestions, swipe, pins, row names, sorting, disclosures, badges                           | [`design-system/rows-and-lists.md`](design-system/rows-and-lists.md)             |
| Photos and thumbnails, the camera, tiles, the photo of a saved thing, logo, app icon, devil drawings                                                                   | [`design-system/photos-and-pictures.md`](design-system/photos-and-pictures.md)   |
| Dialogs, yes/no questions, unsaved changes, deleting from a dialog, full-screen layers                                                                                 | [`design-system/dialogs-and-layers.md`](design-system/dialogs-and-layers.md)     |
| Empty states, notes, banners, toasts, missing records, footnotes, conflicts, skeletons, spinners, the analysis overlay                                                 | [`design-system/messages-and-loading.md`](design-system/messages-and-loading.md) |
| Rows of figures, label and value pairs, nutrients, charts and their controls, the calorie ring                                                                         | [`design-system/figures-and-charts.md`](design-system/figures-and-charts.md)     |
| Text sizes, radii, colours, photo colours, shadows, icon sizes, spacing values                                                                                         | [`design-system/tokens-and-spacing.md`](design-system/tokens-and-spacing.md)     |
| A page or building block of the desktop variant (a computer with a wide window)                                                                                        | [`design-system/desktop.md`](design-system/desktop.md)                           |
| `eslint.config.js`, a design system test, the gallery `/design`, a lint message or a check that fails                                                                  | [`design-system/checks.md`](design-system/checks.md)                             |

## Task → component

Each line names the task and the component to take; the full entry (how to use it, what never to use instead) is in
the area file named above each group.

### Inputs and choices: [`design-system/inputs.md`](design-system/inputs.md)

- A date: `DateField`
- The days of a month and the months of a year (the diary's calendar only): `MonthGrid`, `MonthWeekdays`, `YearGrid`
- One day with what it holds (week strip, calendar): `StripDay`
- A time of day: `TimeField`, `TimeTrigger`
- A duration in minutes: `DurationField`
- A span in days: `NumberField`
- Amount of one food: `AmountEditor`
- Amount of a whole meal: `TotalAmount`
- A number: `NumberField`
- Computed value that may be typed over: `ComputedValueField`
- Body weight entry: `TapeMeasure`, `NumberField`
- One of 2 to 5 short options, also a period (7 T, 30 T; Woche, Monat; tempo; kcal per week or day): `RangeSwitch`
- One of 2 to 7 options that need more than a word, also the two ways to finish a dialog ("„…“ aktualisieren" /
  "Als neues … speichern"): `ChoiceList`
- One of 8 or more, or a choice inside a dense form row: `Select`
- Filter above a list: `ChoiceChips`
- A few frequent values next to a field (durations, factors): `ChoiceChips`
- Search scopes: `SearchScopeTabs`
- On/off with immediate effect: `SwitchRow`
- Picking several: `CheckboxRow`
- A tool that is on or off (torch, reveal); a button that opens a panel (bolus): `Button` with `aria-pressed`,
  `TorchButton`
- One line of text: `TextField`, `FieldNote`
- A label over a control without its own (RangeSwitch, chips, a Select): `Field`
- A value to copy into another app (access token, address): `CopyField`
- Several lines: `TextAreaField`, `HintField`
- One of a few options shown as a picture (app icon, assistant figure): `ChoiceTiles`
- Which weekday a form below edits: `WeekdayPicker`
- Macro split (protein per kg, fat share): `MacroPlanPicker`
- Searching a list: `SearchField`
- The field at the foot of a page that writes its texts (new entries, a changed one, the name of a group or list):
  `EntryComposer` in `Page followKeyboard`
- Suggestions for the line being typed in that field: `EntryComposer suggest` (`ActionChips oneLine`)
- A file from the device (photo library, camera app, backup, pack): `FileInput` behind a `Button`, `UsernameHint`
- A button next to a field (manual barcode): `Button size="field"`
- A name asked in a dialog: `NameDialog`, `NameField`
- The names a diary meal can get (its name picker, a new meal in the target picker): `MealNameItems`
- Where a person is in a flow of steps (onboarding): `Stepper`
- Stepping a period back and forth: `PeriodNav`
- A playback position (the time lapse): `Scrubber`, `ChartSlider`

### Pages, cards and heads: [`design-system/pages-and-heads.md`](design-system/pages-and-heads.md)

- A page: `Page`
- A card: `Section`
- A heading over a list outside a card: `ListHeading`
- A word that does something: `TextLink`, `InlineTarget`
- The meal a page logs into (camera page, search, AI review), the meal a diary group is in: `HeaderMealPicker`
- Pinning on the page of a thing (the second way beside the swipe): `HeadMenu` item `pin`
- Buttons of a card: `CardActions`
- A deleting word or icon without a box ("Alle löschen" in a card head, "Papierkorb leeren"):
  `Button variant="ghost-destructive"`, `SectionTextAction`
- Actions behind ⋯, a pick from a short list in a header: `DropdownMenu`, `DropdownMenuLabel`
- Two or more actions in a head (page head, card head): `HeadMenu`
- The X that ends a selection, beside the menu of the selection: `SelectionClose`, `useSelection`, `useSelectionBack`
- What is done with the chosen things, at the foot of the page: `SelectionActions`
- Saving for reuse: `HeadMenu` item `save` (`SaveRule`, `saveItems`)
- The day a form is for, the state of a page, marks over the content: `PageMeta`, `DayNote`
- The title of a record page (every record page, see "A page"): `RecordTitle`
- Numbered steps of a setup (shortcut, Android webhook): `StepList`, `InlineCode`
- The one access of a program that sends data (steps, glucose), with its setup: `AccessSetup`
- A record's name that is renamed by a tap on it: `NameTitle`
- The name of a list as the title of its page head, renamed by a tap: `HeadName`
- Changing a text in the page's `EntryComposer` (an entry, a list in the overview): `EditButton`
- The frame of the signed-in app: `TabBar`, `AddSheet`, `Page footer`
- The assistant put aside, a tab at the edge (only in `AssistantButton`): `AssistantTab`
- The sync state in the diary head: `SyncIndicator`

### Rows and lists: [`design-system/rows-and-lists.md`](design-system/rows-and-lists.md)

- A row that opens a page: `ItemRow to`, `diaryRowClass`
- A row that does something on the page (opens a dialog, logs, picks, expands): `ItemRow onOpen`, `RowButton`
- The row the app suggests before anything is chosen (bolus): `RowButton suggested`
- A row in a card or a list of records: `ItemRow`, `ItemList`
- A word as the action at the end of a row ("Wiederherstellen", "Abmelden"): `RowAction` in `ItemRow trailing`
- Removing a part (a second way to a swipe on a row without a page of its own): the red trash
  (`Button variant="ghost" size="icon-lg"`, `IconDelete`), the grey X `IconRemove`, `useRemoveWithUndo`
- An entry that is ticked off (a shopping list): `CheckItemRow` in `ItemList lines="all"`
- The head of a group in a list on the page ground: `SectionToggle onPage`
- How often something was logged: `Badge variant="secondary"`, `UsageSubtitle`, `UsageMeta`
- An editable list of names (poses, meal names): `EditableNamesPage`, `EditableNameList`
- A diary row for entries logged together (a meal group, a training package): `GroupRow`, `GroupPart`,
  `GroupRowBody`
- "… hinzufügen" / "… anlegen" inside an editor or list (ingredient, activity, own food, new training, a meal of
  the diary): `DashedAddButton`
- A suggestion one tap logs: `SuggestionTile`, `SuggestionRow`
- The saved things of an "Eigene" search tab (meals, trainings): `SavedSection`
- The round mark before a row that is not a food (steps, bolus), the check of a marked glucose row: `RowIcon`
- One ingredient in an editor (saved meal, diary group, AI review): `IngredientCard`, `MealItemCard`
- A row at the foot of a card, a disclosure, a collapsing card title: `FooterRow`, `DisclosureRow`, `SectionToggle`
- The content a disclosure or a foot row opens and closes: `Collapsible`, `CollapsibleContent`
- Swipe on a row (delete, leave out, copy, pin): `SwipeRow`, `useRowSwipe`
- Pinned (a food, meal, sport or training first in the searches): `PinMark`, `RowTitle`
- A small mark on a row: `Badge`
- A name too long for its line (a list row's name, a card head's title): `MarqueeText`
- The name of a list row (food, meal, ingredient, sport, training, activity, every `ItemRow`): `RowTitle`
- A row dragged into another order (a diary meal's rows, the training card's rows, the rows on `/diary-meal`):
  `SortableRows`, `SortableRow`, `SortableDndContext`
- Dragging in a list with groups (into and between groups, a group, several rows, a photo onto an entry):
  `SortableList`, `SortableHead`, `ItemRow sortKey` (an own `DndContext` hands its state on with `DragStateProvider`)

### Photos, pictures and icons: [`design-system/photos-and-pictures.md`](design-system/photos-and-pictures.md)

- A saved thing in a list (a meal, a training): `SavedPicture`
- A photo that is tapped: `PhotoButton`
- The number of photos on a thumbnail (a group with several): `PhotoCount`
- The photos of an entry in a list: `PhotoThumbsToggle`, `PhotoThumbs`
- One of several photos big: `PhotoViewerOverlay`, `PhotoStack`, `PhotoViewer`
- A photo with one or two lines under it (photo days on the progress page, the gallery): `PhotoTile`
- A big tile with an icon that starts something (plus sheet, "Foto aufnehmen" / "Aus Mediathek", "Etikett
  fotografieren"): `ActionTile`
- A button on a photo or a camera picture (library, torch, "Ändern", X on a meal photo, big photo view):
  `Button variant="on-photo"`, `variant="on-photo-destructive"`
- A pill on a photo ("Barcode … erkannt", "Neu" on a thumbnail, A/B): `PhotoBadge`
- Two photos on top of each other with a divider (history comparison): `PhotoCompare`
- The bar under a camera picture; no camera: `CameraControls`, `CameraUnavailable`
- Photos taken so far over a camera picture: `PhotoStrip tone="onPhoto"`
- Photos waiting to be sent with an entry: `PhotoStrip tone="composer"` (drawn by `EntryComposer`)
- The shutter on a camera picture: `ShutterButton`
- The photo of a saved meal or training in its editor: `DraftPhoto`, `RecordPhoto`
- Logo and app name (About, login): `BrandHeader`
- The photos of an analysis or a group (one big, all small with X and "+"): `PhotoStrip`, `MealPhoto`
- The app logo; the app icon: `AppLogo`, `AppIcon`
- A devil drawing (rows and switches of `/more`): `TeufelIcon`
- "Essen eintragen" as one icon: `ScanFoodIcon`

### Dialogs and layers: [`design-system/dialogs-and-layers.md`](design-system/dialogs-and-layers.md)

- A full-screen layer above a page (barcode scan and label photos of the custom food editor, more photos for an
  analysis): `FullscreenOverlay`, `PhotoCaptureSheet`, `LabelCaptureSheet`, `BarcodeScanSheet`
- The camera of a barcode scan, with a picture from the library as the second way: `BarcodeCamera`
- A dialog with a form: `Dialog`, `DialogHeader`, `DialogBody`, `DialogFooter`
- Something over the dimmed page without a box (the big photo): `DialogLayer`
- A yes/no question: `ConfirmDialog`
- "Neu analysieren?" before another analysis: `ReanalyzeDialog`
- Deleting the record a dialog edits (weight, creatine phase, own sport): `DialogHeader action`
- Unsaved changes: `DiscardDialog`

### Messages and loading: [`design-system/messages-and-loading.md`](design-system/messages-and-loading.md)

- Nothing here: `EmptyState`
- A period without values, a suggestion just answered, in a page that must not move: `EmptyPlace`
- A note inside a page (info, warning, failure): `Callout`
- A banner above every page (session expired, update, install): `Banner`, `BannerPlace`
- A toast: `notify`, `notifyCopied`, `Toaster`
- Taking back on a page without toasts, and doing it once more: `HeadMenu` items `undo` and `redo`
- A record this device lacks: `NotFoundPage`, `ErrorPage`
- A grey line about the data (source, model and cost, per 100 g, online state, when a day was closed): `Footnote`
- An analysis running over a photo (meal, label); without a photo under it (a typed description):
  `AnalyzingOverlay`
- A record changed (on another device, by an undo) while an editor holds unsaved changes: `ConflictBanner`
- A page waiting for a server request: `PageSkeleton`
- A placeholder block in a server-loaded part of a page: `Skeleton`
- A loading or busy sign: `Spinner`

### Figures and charts: [`design-system/figures-and-charts.md`](design-system/figures-and-charts.md)

- A row of figures (week, bolus, progress, reports, a closed day): `StatGrid`, `Stat`
- Label and value pairs: `KeyValueList`, `KeyValueRow`
- The current glucose value with its trend (bolus panel): `GlucoseValue` as the `value` of a `Stat`
- Nutrients: `NutrientBreakdown`, `NutrientsDisclosure`, `NutrientEditor`, `MacroBars`, `TargetBar`
- A chart and its legend: `Chart`, `ChartFrame`, `ChartLegend`
- The controls of an own SVG chart: `ChartSlider`, `ChartMark`, `ChartButton`
- The day's calories against the budget (diary): `CalorieRing`

### Desktop variant: [`design-system/desktop.md`](design-system/desktop.md)

- A desktop page and its grid: `DesktopPage`, `DesktopPageTools`, `DashGrid`, `DashCard`, `DashBody`, `PartsCard`
- Cards of settings, their areas: `CardColumns`, `LoneCard`, `SearchNav`
- The navigation on the left (the frame only): `SideNav`, `SideNavGroup`, `SideNavItem`, `SideNavStatus`
- One period, day or week in the page head: `PeriodProvider`, `PeriodControls`, `HeadDate`, `DateMenu`, `DayNav`,
  `WeekNav`
- A surface at a button that is no menu: `Popover`, `PopoverTrigger`, `PopoverContent`, `PopoverAnchor`
- A figure with its course, the way to a goal: `StatTile`, `GoalTile`, `Sparkline`
- Charts: `TimeChart`, `ColumnChart`, `CalendarHeatmap`, `HeatScale`, `RankBars`, `DayStrip`, `ChartTooltip`, `SwatchCheck`,
  `GlucoseChart`, `GlucoseStrip`
- A table: `DataTable`, `ListTile`, `CompareTable`; own layout: `PickTable`, `PickRow`, `WideRow`, `AddRow`, `SumRow`, `FoldButton`
- Details of an entry: `DetailPanel`, `DetailBlock`
- A new name or a rename in place: `NewName`, `InlineName`, `FieldCheck`
- A place that keeps its height, a photo in a tile: `RowBox`, `PhotoStage`
- Photos dragged from the computer: `FileInput` by itself, `FileDrop` beside a button without one, `FileDropLayer` (once)
- A phone page in a window (`PhoneWindow` only), in a card: `PhoneScreen`, `PageCard`, `PageTiles`
- Big photos, amounts in a row, dragging, a selection's menu, a search with keys, lists beside an editor, layers over the
  details: the lookup in `desktop.md`

## Rules code cannot check

- **Primary action**: in `Page footer` (`Button size="lg"`), also "Neues …" on a list page without the tab bar
  (models: `MealsPage`, `TrainingsPage`, `CreatinePage`, `CustomFoodsPage`, `CustomSportsPage`). A plus in the header only on tab pages.
  Settings that act at once have no primary action. A setting of **one** value acts at once (day start, reminder
  time, steps minimum) with a toast where the effect is not visible (a change that can be taken back `notifyChanged`, else
  `notify.success`); a form of several dependent values
  (profile, goals) keeps its footer "Speichern" and `DiscardDialog`.
- **Busy buttons** keep their word and take `Button busy` (`useSubmitting().busy`): disabled, the `Spinner` in front,
  a leading icon gives way to it; an icon button (`size="icon…"`) shows the spinner in place of its icon;
  `DashedAddButton busy` likewise. Several buttons on one guard (a footer and a trash in the head) pass a key,
  `run(fn, 'delete')`, and only the pressed one is busy (`busy={active === 'delete'}`), the others
  `disabled={busy}`. Rows, tiles, chips, menu items and text links have no busy look: they are only disabled while
  their action runs. Never "Speichere…". A disabled filled
  button is grey (`bg-muted text-muted-foreground`, built into `ui/button`), never half transparent.
- **Variants**: `Button` `default`, `outline`, `secondary` (the chips of
  `ActionChips` and `ChoiceChips`, the link in `NoteCard`), `ghost`, `destructive`
  (`ConfirmDialog destructive`, deleting the account), `destructive-outline`, `ghost-destructive`, `on-photo`, `on-photo-destructive`; sizes `default`, `sm`,
  `lg`, `icon`, `icon-sm`, `icon-lg`, `icon-xl` (48 px, the arrows of the big photo view), `field`. `Badge` without a variant is `secondary`. There is no Button `link`,
  `xs` or `icon-xs`.
- **Deleting**: what can be undone is deleted at once with an undo toast (or "Rückgängig" in the ⋯ on a page without toasts), never asked about. `ConfirmDialog` only when
  there is no way back (final deletion, access tokens, the account). A swipe needs a visible second way: the opened
  record has the red delete item in its head's ⋯ (`HeadMenu`; a lone trash where it is the head's one action); a row without a page of its own keeps a visible trash icon (with undo;
  models: `IngredientCard`, the portions of the custom food editor, `PosesPage` and `MealNamesPage` with the trash next
  to the pencil; a list whose rows are chosen as a whole, the shopping entries, has "Auswählen" in the ⋯ and then
  "Löschen" of `SelectionActions`). `EditButton`, the pencil of a text that is changed in the page's `EntryComposer`, is released the same way.
- **Chosen and focused**: the chosen option of a toggle group is its area plus a 2 px inset ring in `primary`
  (`ui/toggle.tsx`, `data-[state=on]`); keyboard focus on a row is `bg-accent` plus a 2 px inset `ring-ring`
  (`rowClass`, `rowWithLinkClass`, `SwitchRow`, `footerRowClass`). Every keyboard focus mark takes the token
  `--focus-ring` (`ring-focus-ring`, `border-focus-ring`, `outline-focus-ring`; on photos and camera pictures
  `ring-focus-ring-on-photo`) at full strength: the 3 px ring of `ui/button` and every control, the 2 px inset ring of
  rows. It reaches 3:1 against every ground in both themes (`test/contrast.test.ts`); `test/focus-ring.test.ts`
  refuses an opacity on a focus mark, another colour, `ring-ring/NN` and `focus:` rings. An invalid field keeps its
  red border and gets the same focus ring; the red action of `SwipeRow` takes `ring-destructive-foreground`. Focus marks use `focus-visible`, never `focus` (a finger sees nothing), date and time fields in `Input` also `focus-within` (newer WebKit focuses the day or hour inside the field); a `Select`, a `DropdownMenu`, every dialog and the `FullscreenOverlay` hand the focus back to their button without the ring after a tap or click (`focusBack`, `ui/focusReturn.ts`), with it after a key (`e2e/focus-return.spec.ts`). A chosen mark never takes
  the ring variable a focus mark uses (`ring-*` against `inset-ring-*`), or the focus of the chosen option vanishes.
- **Dialogs**: no X when there is "Abbrechen". Buttons are named after what they do. Titles are left-aligned.
- **Words**: "Eintragen" (new, into the diary; a footer that logs reads exactly "Eintragen", without kcal or meal
  name: camera form, food page, "Meal eintragen", "Training eintragen", sport page, AI review), "Änderungen übernehmen" (changing an entry, also in dialogs),
  "Speichern" (things kept for reuse, settings, also a new own food or sport; "anlegen" only on the link that leads
  to such a form). "Hinzufügen" only for ingredients of a meal, a diary group or an AI review and activities of a saved
  training or a logged package ("Aktivität", never "Übung"/"Teil"); a footer that adds there reads exactly
  "Hinzufügen" (no count, no noun); the one named exception is "Mahlzeit hinzufügen" under the diary's meals. A dialog that keeps something for reuse says "<Ding> speichern" ("Meal speichern", "Training speichern",
  "Portion speichern", "Lebensmittel speichern"); a form of a page or a settings dialog says "Speichern".
- **Toasts**: everything that can be taken back is `notify.undo` (on the shopping pages "Rückgängig" and "Wiederholen" in the ⋯ instead: no toasts there) (neutral, "Rückgängig", 10 s), never a success toast
  with an action; success without undo green; a mistake in a field is shown under the field, not in a toast. The name
  of the record the toast is about stands in „…“ („„Frühstück“ gelöscht“, „„Apfel“ in neue Mahlzeit „Abendessen“
  verschoben“); a target is named without „…“ („„Apfel“ zu Mittagessen verschoben“, „… in Mittagessen
  eingetragen“). Every log into the diary says „„<Name>“ eingetragen“ through `notifyLogged` (`lib/notifyLogged.ts`):
  no kcal, always with "Rückgängig", which takes back exactly those entries. A target ("in Mittagessen", "in neue
  Mahlzeit „…“") only on a one-tap log from a meal card; "von gestern" and "analysiert und eingetragen" say where the
  entries came from; a quick entry and a photo without a name say „N kcal eingetragen“. Trainings of the day before
  say "Trainings von gestern eingetragen". Every save that writes over a stored value says „„<Name>“ geändert“ (a thing
  without a name: "Ziele geändert"; one value: "Gewicht von 82 auf 81 kg geändert") with "Rückgängig" through
  `notifyChanged` (`lib/notifyChanged.ts`); a newer change stays and says "… inzwischen neu geändert". The editors of saved meals,
  saved trainings, own foods and own sports, and „„<Name>“ aktualisieren“ of the save rule, take `notifySaved` (same file): „„<Name>“ geändert“ with undo for a stored
  thing, „„<Name>“ gespeichert“ for a new one. The day's note, which saves itself, says only "Notiz geleert" (with undo).
- **Messages end without a period**: toasts, the line under a field (error, hint, `FieldNote`), a `Footnote`, a
  `Callout` warn or error, camera and microphone errors, `errorMessage`, refusals. One sentence has none; two sentences keep the period
  between them and none at the end; "?", "…" and abbreviations like "Min." stay (`test/message-periods.test.ts`).
- **Forms**: label always visible above the field; `inputMode`, `autoComplete` and `enterKeyHint` set; text in inputs
  at least 16 px.
- **Loading**: nothing (`null`) while reading from the device database; `PageSkeleton`/`Skeleton` only for server
  requests, and only after 300 ms: `useDelayed(loading)` (`hooks/useDelayed.ts`).
- **Devil drawings**: all 59 drawings are in `assets/teufel/`; they appear only on `/more` and in the pattern (no
  drawings in empty states; the pattern stands still behind the scrolling content, `docs/features/appearance.md`); show them only through `TeufelIcon` (never edited, never optimised; `docs/logo/README.md`).
- **Icons without a word**: plus, trash, search, close (X) and back are understood everywhere. Released besides them,
  each only in its place: ⋯ actions (card and page heads, `HeadMenu`: from two actions on, and always on a record page), share (photo page, big photo view; in the diary head an item of its ⋯),
  paste beside "Mahlzeit hinzufügen", syringe bolus (head of a diary meal), cloud sync (diary head), footprints steps
  (training card head, iPhone), barcode (next to the barcode field of
  an own food), library (camera bar), play (time lapse picture, a recording in the assistant's history), torch (scanner). Edit ("Bearbeiten"), pin, paste on the
  lists under "Mehr" (`ListPasteMenu`, a ⋯ only while the clipboard holds what the list takes,
  `test/saved-lists-paste-twin.test.tsx`), analyse again, save for reuse, "Fotos zeigen" / "Fotos verbergen",
  "Auswählen", "Fotos hochladen" and "Wiederherstellen" (`IconRestore`) are worded items of a ⋯; "Großansicht" is a `FooterRow` of the weight card on
  `/progress` (wide screens). "Neu berechnen" carries its word. Every other icon-only action needs the user's yes first.
- **No explanation texts**: no sentences that explain how to operate something; the UI shows
  the state instead (a badge like "geändert", a disabled button, a figure like the grey "+ 0" of the calorie card's row "Training" while training is not credited, a title, a link with the
  computed value). Allowed: consequences of an action in a dialog, limits not visible elsewhere, steps the system
  enforces (iOS install), information about the data (formulas, "Zuletzt …", "N× eingetragen").
- **Opaque surfaces**: no blur behind or over a surface (`backdrop-*`, `blur-*`): a head, a footer, the tab bar, a
  full-screen layer is `bg-background` with a full `border` line toward what scrolls under it, up to the edge of the
  screen (safe areas included). A control on a photo takes `bg-scrim/55`. The one blur is the privacy blur over the
  progress photos (`ProgressImage`; `test/no-blur.test.ts`).
- Tap targets at least 44 px, type in input fields never below 16 px.
- **Nothing is marked**: one rule on `body` in `index.css` turns text selection and the long press menu of iOS off,
  so a tap on a button or a row never marks text. On: `input`, `textarea`, `contenteditable`, and a value that is
  copied into another app, which takes `select-all` (`CopyField`, `InlineCode`); a
  page needs no `select-none` of its own and writes no other rule (`test/no-select.test.ts`, `e2e/no-select.spec.ts`).
- **No scrollbars**: no scrolling box draws a bar (the page, dialogs, menus, select lists, the sideways rows); one
  rule in the base layer of `index.css` (`*` with `scrollbar-width: none`; never `::-webkit-scrollbar`, which gives
  WebKit's scrolling boxes custom bars and let the sideways rows run out over the card on the iPhone), never a class
  or rule per box (`test/scrollbars.test.ts`; `e2e/desktop-scrollbars.spec.ts` measures it where bars take room, the
  route run reads it on `html`). A cut row or tile at the edge shows that more follows.
- **Neighbours**: hit areas reach beyond the visible box, so controls side by side keep their distance. In a head
  (`Page actions`, `Section action`, `DialogHeader action`) the controls stand in the head cluster (`.head-icons` in
  `index.css`, `data-head-cluster`): an icon button is `--head-icon-pitch` (36 px) wide, its 44 px high area reaches
  4 px past it toward a free side and stops at the border to a neighbouring icon, so two neighbours' areas touch and
  never overlap (glyph centres 36 px apart); a word or a sign beside an icon keeps 4 px. Written once in the cluster
  class, never per page. Elsewhere 40 px icon buttons (`size="icon"`, exactly 44 px to hit) `gap-1`, wrapped chip
  rows `gap-y-2.5` (as in `ChoiceChips`), wrapped small buttons `gap-y-3.5` (as in `Callout actions`). An `after:`
  area that reaches past a scrolling strip is clipped: the strip keeps that room (`PhotoStrip`).

## Lint as you write

Lint every `.ts` and `.tsx` file under `apps/web/src` right after you write it (`pnpm exec eslint <file>`; for
Claude Code a hook does it, see `CLAUDE.md`): fix what it reports before the next step, never work around a rule and
never add an `eslint-disable` comment (it does nothing in page files anyway).
