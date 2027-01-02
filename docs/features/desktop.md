# Desktop variant

On a computer with a wide window the app has its own frame and pages of its own (below).
It is one app, one build, one database and one set of write functions; the phone is not affected. Building blocks and
their rules: [`../design-system/desktop.md`](../design-system/desktop.md). The plan:
[stage 1](../plans/2026-12-desktop-stage-1.md), [stage 2, the diary](../plans/2026-12-desktop-stage-2.md).

## When it shows

- `useDesktop()` (`hooks/useDesktop.ts`): `(min-width: 1024px) and (hover: hover) and (pointer: fine)`, live. It sets
  `html[data-desktop]` before the first paint; every rule of `desktop.css` hangs on that.
- A phone and a tablet never match and never run the frame or a desktop page (lazy chunks). The service worker still
  fetches those files in the background with the rest of the app (about 52 KB gzip).
- `useComputer()` is decided as the page loads and kept until it loads anew: a convertible that is folded to a tablet
  keeps the frame, what was typed, and no camera (`useHasCamera`); a tablet that gets a mouse has the desktop variant
  from its next start.
- A narrow window of a computer (`useComputer()` without `useDesktop()`) has the phone's layout with the tab bar. The
  frame still stands around the page (`data-frame="narrow"`), so a form that is open keeps what was typed when the
  width changes.

## Routes and start page

- `/overview`, `/plan`, `/analysis`, `/nutrients`, `/weight`, `/photos`, `/glucose` exist on the desktop only. Without it they redirect to `/`, `/`,
  `/reports`, `/reports`, `/progress`, `/progress/photos`, `/settings/glucose` (`PHONE_TWIN`, `app/desktopPlace.ts`); widening the window again leads back.
  While a dialog is open on the page, or a blocker is registered on it, either redirect waits until that is over
  (`isPageBusy`).
- `/` stays the diary, and every flow that returns "home" keeps working. It shows `DeskDiaryPage` or the phone's
  `DiaryPage` (`swapped` in `app/router.tsx`, `SWAPPED_PATHS` and `useDeskPage` in `app/desktopPlace.ts`); while a dialog, a page of the phone's app or a field in place is in
  use, a new width waits. The overview is the start page: the first load
  of a tab at `/` without search params goes to `/overview`. A reload (`sessionStorage`, `ft.desktop.started`) and a
  link within the app stay where they lead. Signing in starts anew.

## Frame

`features/desktop/frame/Shell.tsx`, around all signed-in pages of a computer.

- Navigation on the left (`frame/navigation.ts`): Übersicht, Tagebuch, Wochenplan; Analyse, Nährstoffe, Gewicht, Training, Blutzucker
  (only with `features.bolus`: `pagesFor`), Fotos, Bedarf und Ziele (group "Auswertung"); Meals, Lebensmittel, Einkaufslisten; Einstellungen at the foot, with the light
  and dark switch and the fold button. It is narrow (icons only) below 1400 px or when folded. The sync state stands
  under the first group title; a click syncs.
- The tab bar is hidden. Toasts and the assistant stand over the page, not over the navigation; the assistant can be
  carried to either edge of the page and put aside there ([`assistant.md`](assistant.md)).
- **Areas without a desktop page** show the phone page beside the navigation (`data-phone="page"`), in its own width,
  with its 44 px controls.
- Every page that is an entry of the navigation has search and "Eintragen" at the right of its head, a phone page
  too. The entry of a page stays marked on the pages that belong to it (`also`: `/progress` marks "Gewicht").
- Keys (`frame/keys.ts`): Ctrl K or `/` search, `E` log, `G` and a letter go to a page, `,` and `.` step the period, in the diary the day, in the week plan the week (`usePager`),
  `?` lists them. Ctrl Z takes the last action back whose toast still shows "Rückgängig" (`notify.undoLast`, the toast's own
  button), pressed again the one before; in a field it belongs to the browser. While a dialog is open the letters rest. Ctrl K works over a phone window and over a dialog to read,
  not over a dialog with a field: nobody would ask before what was typed is gone.
- Opened from anywhere (`useShell()`, `frame/ShellLayers.tsx`): the command palette, "Eintragen", pages of the phone
  app in a window (`PhoneWindow`), the weight dialog of "Fortschritt" (`shared/WeightDialog.tsx`), the list of keys.
  Another phone page while a window is open closes that window first, which asks about unsaved changes; when the person
  keeps editing, the new one does not open.
  Logging takes the day the page shows (`date` in its address), else today, and the phone's rule for the meal.
- Photos can be dragged from the computer onto every place with "Aus Mediathek" or "Fotos": "Essen eintragen" and its
  preview, the photo of a saved meal or training, the photos of a logged meal or training, the review of an analysis, the
  label of an own food (also of an unknown barcode), the ingredients of a meal from a photo, a shopping list, the progress
  photos. Which place takes them: [`../design-system/desktop.md`](../design-system/desktop.md#photos-dragged-from-the-computer).
  A button that opens a step opens it with the photos in it; the analysis still waits for "Analysieren".
- No camera: a computer never offers one (`hooks/useHasCamera.ts`, also in a narrow window); a photo comes from the
  library and a barcode is typed.

- A page of the phone's app that is open is an entry of the browser history: back leads back in it and closes it at last.
  The entry goes when the page closes; one that was left standing is skipped (`frame/windowEntry.ts`).

## Period and browser history

- One period and one chosen day for all pages (`components/desktop/period.tsx`): 7, 30, 90, 180 or 365 days, an own
  range or a single day; 7 days at first. A period that ends today follows the app's day. It stays in this browser
  (`localStorage`, `ft.desktop.<account>.period`).
- "Vergleichen" (the period before of the same length, only if the data reaches back that far) and "Werte je" (hour,
  day, week, month) apply on all pages.
- Choosing a period is an entry of the browser history, paging stays one entry, back and forward restore period and
  scroll position, also after a reload (`components/desktop/trail.ts`, `keepScroll.ts`). "Vergleichen" and "Werte je"
  are not part of the history.
- **The same on all computers of the account** (`useStored`, `lib/deskStore.ts`, kept in `settings.look`,
  [`../sync.md`](../sync.md)): folded navigation, hidden cards, measure of the calendar, chosen measures and saved views of
  the analysis (at most 50), reach of the forecast, "Vergleichen", "Werte je", place of the assistant. The copy under
  `ft.desktop.<account>.*` in `localStorage` shows at once; two accounts in one browser do not share it.
- **Only in this browser**: period, chosen day, scroll positions and history: where one is, not how it looks.
- Signing out keeps the copies, signing out with the data of the device wipes them.

## Data

`features/desktop/data`: `DeskDataProvider` reads the records of the device live (days per month,
`data/deskDays.ts`), `buildDeskData` (pure) calculates, `useDesk()` returns it; `DeskGate` holds a page until all is
loaded. Verdicts, budgets, expenditure and forecast are the phone's (`@ft/shared`, the app's weight model store): never
a second calculation. While a device runs its very first sync the desktop pages wait (`frame/FirstSync.tsx`): figures from half an
account would be wrong. Once the first attempt has ended without success they show what is there, and further attempts
do not take them away. A phone page never waits. Calculations used by several
pages are in `features/desktop/shared` and take `desk` as their first argument.

## Pages

- **Overview** (`features/desktop/overview`): "Wie läuft es?" (calendar of all days, the period outlined), weight and
  goal, training, steps, the mean day of the period, its course, what deviates in the food, and "Nächste Tage": the week
  plan of the seven days after today, whatever the period, a day opens its week. "Karten" hides cards. Until
  the first food or movement it shows its start tile, and the weight tile if there is a weight. The way to the target
  weight starts at the first weigh-in since `settings.goalSince`, without it since the first goal was set, never at older (imported) weights.
- **Analysis** (`features/desktop/analysis`): measures chosen at the top (also as saved views), everything below shows
  those: course, weekdays, hours, training and rest days, what changed, days over target.
- **Weight** (`features/desktop/weight`): figures, weight with forecast, the chosen day with its photo (the pointer in
  the chart chooses the day), weeks and weigh-ins. Weighing in, changing and deleting are those of "Fortschritt".
- **Nutrients** (`features/desktop/nutrients`, `/nutrients`; without the desktop `/reports`): every nutrient as its
  mean per counted day against its target, in the fixed area on the right the chosen one (foods as eaten and per 100 g,
  course, days). "Alle … Nährstoffe" adds the other BLS components with their amounts. "Export" opens the phone's
  "Berichte" (figures of the period, CSV) in a window. A food opens its page, a quick entry the search.
  - **Targets**: own goal, the app's `targetsForDate`, and for vitamins and minerals the DGE reference values by sex and
    age (`referenceValue`, `packages/shared/src/referenceValues.ts`, with source and date of retrieval). Without sex or
    birth date, and for every other component, the amount alone.
  - **Which days** (`basisDays`): the complete ones, for the mean, its target and the foods. Without a complete day those
    with entries, as in the reports: the subtitle says so, and only "too much" is judged. The targets stand without any
    entry, too.
  - **Missing data is not zero** (`shared/nutrients.ts`): "Angaben" is the share of the eaten kcal whose entries say the
    amount. What is known can reach a minimum; below it, a day or a mean is "too little" only from 80 % of the kcal on
    (`KNOWN_ENOUGH`), else it is not judged. This also holds for "Neben dem Ziel" on the overview.
- **Training** (`features/desktop/training`, `/trainings`, the address of the phone's saved trainings; it covers
  "Eigene Sportarten" too, so `/custom-sports` and the steps pages stand under its entry of the navigation). The
  figures of the period always show their change (`PeriodControls compare="always"`); training per week from 14 days
  on, as in the overview. Then the training by sport (from 120 days on day by day as a calendar), the sports with the
  trainings per weekday, the steps against the goal of 6.000, what is logged, the saved trainings and the own sports.
  "Werte je" begins at the day here. A day in a chart opens the window of the day.
  A row opens the phone's editor in a window, an own sport the app's dialog; what one does with it (Eintragen,
  Kopieren, Anpinnen, Löschen, and Delete on the keyboard) is that of the phone, with the same toasts and undo.
  "Eintragen" takes today. The paste of the phone's lists is in the tile's ⋯ (`useListPaste`).
- **Goals** (`features/desktop/goals`, `/goals`, the address of the phone's "Ziele setzen"): body and goal, simulation,
  the phone's page in a card, the need with its course, what the goals did.
  - **"Körper und Ziel"** applies each choice at once, with "Rückgängig". A goal sets kind, rate and calories together
    from today on (`chooseGoal`, one transaction, one undo). The target is calculated as in the onboarding, from the
    measured need as soon as there is one, with the same limits, and written by the phone's `applyTargetKcal`. Without
    goals, weight or profile only the kind is saved. With something unsaved in "Ziele setzen" that is asked first.
    Choices and figures made fast are saved one after the other, none is dropped (`useInTurn`, `useSent`).
  - **"Simulation"** (`simulate`) saves nothing and has no button to apply it. It needs the measured need and a weight.
  - **"Ziele setzen"** is the phone's page in a `PhoneCard` (`frame/PhoneCard.tsx`): its fields, checks and write
    functions. It takes over what is changed beside it while nothing is unsaved (`useFollowStored`, on the phone too); "Ziel", "Aktivität im
    Alltag" (there "Körper und Ziel" has them; never written from here) and "Verlauf" ("Wirkung der Ziele" shows it) are
    left out. "Ziele neu berechnen" opens the calculator in a window, after the question.
  - **"Bedarf am Tag"** shows the measured need alone, never the value of the formula, and the suggestion of the
    phone's card (`TargetSuggestion`), which asks about unsaved goals first. "Berechnung" and the way to a creatine phase
    are the phone's (`NeedCalculation`).
- **Glucose** (`features/desktop/glucose`, `/glucose`; only with `features.bolus`): what the sensor measured beside what
  was eaten. It shows and never judges: no dose, no advice, no correction.
  - **"Übersicht"**: figures, all days on each other with the typical day, day by day. A click on a day shows it alone, with
    its meals and trainings (a training is a mark at the time it was logged, its real time is not known).
    **"Mahlzeiten"**: the same meal on different days from its beginning on, rare ones also from the 90 days before. A meal
    opens its window (`MealPanel`).
  - **The day** is the app's day (`dayStartHour`), so a meal after midnight stands in its day; the axis has the hours of
    the clock, also when the clocks change (`wallPoints`).
  - **Figures** (`readings.ts`, sources there): weighted by time, a reading stands until the next one, at most 20 minutes.
    Time without values is empty and counts nowhere. The shares in, below and above the range: only from 70 % of the time
    measured on. "Streuung" (coefficient of variation) and "Langzeitwert geschätzt" (GMI,
    Bergenstal et al. 2018, may differ from the laboratory's HbA1c): from 14 days and 70 % on. The typical day needs 5 days
    with a value at that time (own limit, no source).
  - **The range** is that of the settings (`useGlucoseRange`, `glucoseRangeOf`), each missing limit the default, 3.9 and 10.0
    mmol/l (Battelino et al. 2019). An own range is the person's choice, without a source. Band, shares, texts, legend and the
    height of the scale follow it. Readings are compared in whole mg/dl (`mmolToMgdl`), both limits included: the default is
    exactly 70 to 180. Two limits without a range between them (two devices, an undo): the default counts. It is for showing
    only: the bolus advice never reads it.
  - **Data** (`history.ts`): from the server, in memory only, asked again every minute; a year is loaded ahead, so the
    period changes without waiting. Without an answer the last state stays with its time, or the page says so.
  - The ⋯ of the page: access, the period as CSV, "Alle Werte löschen".
- A click on a day opens the window of the day (`shared/DayPanel.tsx`); "Im Tagebuch öffnen" leads to editing.

## Photos

`features/desktop/photos`, two pages. Nothing about a photo goes into an address: pose, view, A and B stay in the
browser and its history (`state.ts`, `trailed`), "Darstellung", "Tempo" and the sizes are `useStored`.

- **Fotos** (`/photos`, only on a computer; without it `/progress/photos`), the entry of the navigation: comparison
  (side by side or slider, the trend strip with A and B, arrows through the photos of a day) and time lapse of the
  head's period. The page never scrolls. A period with fewer than two photo days takes the last ones before, and its
  length counts in full also before the first day of diary and weight. The time lapse loads eight big images ahead.
- **Alle Fotos** (`/progress/photos`, the same address as the phone's "Fotos", so every link to the list stays right):
  all photos by day, newest first, thumbnails loaded as they come near. Upload (several files), the state of the
  upload ("N von M gesichert"), pose filter, size. Marking as everywhere; the card's ⋯ compares two, changes day and
  time, downloads, deletes (also Delete, once per press) and downloads the archive.
- Both pages take image files dragged from the computer anywhere onto the window, also without any photo yet
  (`ProgressDrop`, the same way as "Fotos hochladen": `takeProgressPhotos`, and on "Alle Fotos" the pose filter goes back
  to "Alle").
- A click opens a photo in a window (`shared/PhotoWindow.tsx`, also on "Gewicht"): day and time, share, download,
  delete, and its pose, each change with "Rückgängig".
- Photos are not blurred on a computer. A big image that cannot be loaded shows the thumbnail with "Nur Vorschau".

## The diary

`features/desktop/diary`. From 1280 px on three columns: calendar and week, the table of the day, the day itself
(`DiarySide`); below that the day stands under the calendar. The table and the right column end at the lower edge of the
window and scroll in themselves.

- **The day** is `?date=` as on the phone (the assistant and "Eintragen" read it), and at the same time the selected day
  of the desktop pages (`useDay()`): the navigation leads back to it. Choosing a day is an entry of the browser history,
  paging (arrows in the head, `,` and `.`) stays one. The arrows go back to the first day with data; the calendar goes
  further.
- **Pages of the phone's app** (an entry, a group, "Eintragen", a training) open over the right column, in its width, else
  as a window; it is the same page (`frame/PhoneWindow.tsx`, `components/desktop/Movable.tsx`), so a new width keeps what
  was typed. Esc closes it from any depth, saving does too. The open entry is framed in the table.
- **Another day** takes an open "Eintragen" (its first page or the search) along: it is for the new day then. An entry
  closes, after the question about unsaved changes. The same question comes before another entry, a page of the navigation
  and the browser's back (`diary/usePanelPhone.ts`).
- **The table and the open entry** (`settle`, `useFreshPhone` in `diary/usePanelPhone.ts`): every change of rows runs through
  `onChange`, every deletion (key, swipe, menu, head of a meal) through `onRemove` of `DeskDiaryPage`. An open page of the
  entry that holds nothing unsaved shows the new state, also after "Rückgängig" and a sync. With something unsaved it asks
  first, as when it closes; "Weiter bearbeiten" leaves the row as it was. An entry that is deleted closes its page.
- **Amount and name in place** are saved also when the page goes away while typing (browser back), never after Esc. An
  amount from another device that arrives meanwhile waits: what was typed stays and is saved.
- The day (`DiarySide`) moves between the right column and its place under the calendar (`Movable`), so an open dialog on
  it keeps what was typed when the window gets narrower or wider.
- What was logged is brought into view in the table; when it went to another day (at night), the diary shows that day, as
  on the phone.
- **The ⋯ above the table** acts on the marked rows, without them on the open entry: copy, save as a meal, delete. For the
  day: paste, copy the day, choose all, "Tag teilen", and what was copied with "Zwischenablage leeren".
- **Keys** (`diary/useDiaryKeys.ts`, beside those of the table): Ctrl A chooses all, Ctrl C copies the marked rows, the open
  entry or the row with the focus, Ctrl V pastes into the meal under the pointer or with the focus, else as a new one,
  Delete deletes (Backspace only on the row with the focus; a key held down deletes once). They rest in fields, menus, windows and phone pages, and Ctrl C while text is marked.
- "Noch keine Ziele", the week in review and the offer to calculate anew stand above the table (`DiaryNotices`, shared with
  the phone's page). What a meal usually gets stands below its rows, one line high.

- **The week plan** (`diary/planned.ts`, `diary/PlannedRow.tsx`, `useDiaryPlan`): what is planned for the day and not logged
  is a suggestion in the meal it would go into (`mealOfPlanned`), else under a head marked "geplant" at its usual time
  (`usualEatenAt`). It is no entry: in no sum, verdict, bolus, copy or shared day, not marked or dragged. "Eintragen" logs
  one, "Geplantes eintragen" in the ⋯ of the day all, the bin takes it out of the plan, each with "Rückgängig". Past days
  can still be logged and cleared (nothing is planned there); a coming day shows its plan without "Eintragen"; a note and
  a meal this device does not have are only shown. Delete on a suggestion's buttons is its own, and the focus moves to the
  next suggestion; when every entry made of a dish is deleted, it is suggested again.

## Meals

`/meals` (`features/desktop/meals`): the saved meals as a table (`ListTile`), the app's meal editor with the chosen one
beside it.

- **Table**: values "Werte für" 100 g, Portion or 100 kcal (`desk.meals.basis`), "Gegessen" and "Zuletzt" over all of
  the diary (a logging is its group). Pinned meals first, then by the sorted column, at first "Gegessen". Search finds
  names and ingredients; the filters are the diary meals a meal was logged into and the limits.
- **Actions** (⋯ of the card, on the marked rows, else on the shown one): copy (several as a copied diary meal), save
  as one meal (from two, at most 100 ingredients), pin, delete; choose all; paste as a new meal. A row pulled aside is
  the phone's swipe. "Planen für" puts them into the week plan of one of the next seven days, each in the meal it is mostly logged into (`planMeals`).
- **Editor** (`shared/useSideEditor`): fixed at the right from 1280 px on, never empty while there is a meal (the one it
  showed, else the top row); below that a window. One page in both places, so a new width keeps what was typed; with
  unsaved changes the desktop page also waits below 1024 px (`data-holds-page`, `useDeskPage`). Another row, a new
  meal, deleting the shown one, a page of the navigation and the browser's back ask first; while a page below the editor
  shows (the ingredient search) it goes back to the editor and asks there. A window of Ctrl K over it writes the same
  draft, and the editor reads it again when that closes.
  Per tab the address of what it shows is kept: after a reload a draft begun there, also of a new meal, stands there again
  (`resume`). A meal another device deleted over unsaved changes is named in a toast (`shared/useLeaveDeleted`).
- **Keys** (`keys` of `ListTile`): Ctrl A, Ctrl C, Ctrl V, Delete on the marked rows or the row with the focus, never on
  the shown meal alone; a key held down deletes once. Ctrl V right after Ctrl C waits for the copy (`readListPaste`).
- **All** is what search, filters and limits leave, also rows not drawn yet. Marks they hide stay, the head counts them and
  says how many are hidden. A chosen row that is hidden counts as none.
- **Missing values**: what no ingredient says is missing, not 0, in columns, limits and sorting. For 100 kcal the column of
  the calories sorts by name.

## Foods

`/custom-foods` (`features/desktop/foods`): every food as a table (`ListTile`) and the chosen one beside it. Nothing is
logged here.

- **Rows**: the own foods, the whole database, the products stored on the device and those only the diary knows, by name;
  a search text takes its matches and their order from the food search (`searchLocal`, `mergeOnline` with Open Food
  Facts). The group choice holds "Eigene", "Alle Gruppen" and the database's groups; values "Werte für" 100 g, Portion or
  100 kcal (`desk.foods.basis`); the filters are the limits, on the values shown.
- **Beside the table** (`shared/useSideEditor`): an own food in the app's editor, any other on its food page only to look
  at (`/food/$foodId?look=true`: values and an amount, without diary meal and "Eintragen"; "Werte korrigieren" only
  saves the new own food, which then shows).
- **A meal from marked foods** (`foods/pick.ts`, `usePickPanel`): from two to 100 marked the app's meal editor stands
  there over a draft of a new meal, each ingredient in the amount the food is logged with. Marking adds and removes
  ingredients, removing one in the editor takes its mark away; set amounts stay. It becomes a meal only with
  "Speichern". The draft and the marks stay over other pages and a reload; taking all marks away after something was set
  offers "Rückgängig"; a selection it takes the place of gets the same offer. Once begun the editor stays with one
  ingredient, and with none until Esc or a click on a food. Deleting marked foods and its "Rückgängig" take the meal along.
  Each tab has a draft of its own (`pickTab.ts`, a Web Lock); a new tab takes over one whose tab was closed. Below 1280 px
  the editor is a window ("Meal bearbeiten" in the ⋯); closing it, also with the browser's back, only hides it.
- **Actions** (⋯, on the marked rows, else the shown one): copy (several as a copied diary meal), save as meal, compare
  two to four (`CompareTable`), pin, delete (own foods only, with undo); "Alle auswählen" up to 100 rows; paste as a new
  food. A row pulled aside copies, pins and, for an own food, deletes. Keys as on the meals.

## The week plan

`features/desktop/plan`, at `/plan`. On the left the app's food search, on the right seven days by the meals: the four standard
ones, the own ones of the settings, then names only this week has. Data and writing: [`plan.md`](plan.md).

- **The week** is `?week=` (any day of it; none: this week), not `date`: "Eintragen" would log into a coming week. Choosing a week is
  an entry of the browser history, paging stays one. It goes about a year ahead. `useDay()` goes along.
- **The search** is `AddFoodPage` on a router of its own (`plan/FoodSearch.tsx`) with `FoodPickContext`: a click chooses a row, then a click
  in a cell plans it (Esc ends that); dragging plans it at once. Its rows have no link, no swipe and no "+". What else it leads to
  (own food, new meal) opens as a window. Arrows go between field and list, Enter in the field takes the first result once the
  list belongs to the text (`data-query`).
- **"Planen"** (`PlanAskDialog`), a click on the plus of a cell: the same search, above it the note with the typed text and what was copied.
- **Cards**: planned (white), a note (dashed), eaten (green, from the diary, the single foods of a meal as one card), planned for a past day
  and not eaten ("geplant: …"). A click opens the menu of the card, holding marks it.
- **Past days** are looked at and copied: no plus, no target, no "Ändern" or "Entfernen". What is eaten or past is dragged as a copy;
  something planned moves, with Alt or Ctrl it is copied. Several marked go together (`movePlanned`, `copyChosenTo`).
- **The sums** at the foot count what is eaten and what is still planned, and show while dragging what they would be (`plan/preview.ts`; only
  the feet listen).
- **Keys**: arrows walk from card to card, Alt with an arrow moves the card or all marked ones, + and - change portions by half, Space
  marks, Delete deletes, Ctrl A marks what is still planned (without any, everything), Ctrl C and Ctrl V copy and paste into the cell or
  day with the focus, else under the pointer. A key held down does each once, on a card, in every menu and on the free
  place of a cell. A paste waits for a copy that is still reading (`readClipboardSettled`), here and in the diary. The focus
  follows the card, also into the next week.
- **Copying** goes into the app's clipboard with days and meals (`Clipboard.plan`): the diary pastes the food of it.
- **"Geplantes eintragen"** in the menu of today logs everything still planned (`logPlanDay`); "Eintragen" one card. In the plan only
  today: a coming day is not eaten yet; a past one is logged in the diary.
- "Auf die Einkaufsliste" opens `shopping/PlanShoppingDialog.tsx` for the week that shows.

## Training plan

`/training-plan`, below the diary in the navigation, which shows the running clock beside it (`NavClock`). Desktop
only. Everything about it is in [`training-plan.md`](training-plan.md).

## Shopping lists

`features/desktop/shopping`, at `/shopping` and `/shopping/$listId`. Data, writing and what a list does:
[`shopping.md`](shopping.md); only `db/shopping.ts` writes.

- **On the left** the lists (order by dragging, several are chosen with Ctrl or Shift), **on the right** the chosen one:
  its head with the actions, the field, the entries without a group and the groups side by side (`SteadyColumns`), below
  them "Erledigt" with what "Abgehakte ausblenden" put away.
- **The field** shares the draft of the phone's (`useEntryField`, per list), so a new width or another list loses nothing.
  Enter adds, Shift Enter starts a new line; an Enter while the last one is still written waits its turn. A group chosen beside it takes the new entries. Photos are chosen as files;
  no text names a camera. "Suchen" and "Zugänge" open the phone's pages as a window.
- **Rows**: the circle ticks off, a double click turns the row into its field (an unchanged field writes nothing),
  dragging moves entries within and between groups, a photo can be dragged onto another entry. Groups are ordered by
  their heads. "aus dem Wochenplan: …" names the dishes an entry came from.
- A change a narrow window did not finish (entry, name of a group or the list) stands in its field again.
- The page is moved to an entry only once, when it was added or brought back.
- **No toasts.** One from the page before closes as this page opens. "Rückgängig" and "Wiederholen" are the history of the list (menu, Ctrl Z, Ctrl Y); after copying the
  head says "Kopiert". Ctrl A chooses all, Ctrl C copies, Delete deletes the marked entries. Delete and Backspace delete a
  list only when lists are marked or the keyboard put the focus on it, and never while something beside is marked or chosen.
- **Drucken** prints the open entries with boxes to tick (`PrintSheet`).
- **"Auf die Einkaufsliste"** (`PlanShoppingDialog`): the days with something planned, the list (also a new one, written
  only with the ingredients), the ingredients by department. What the list already has is marked and not chosen. It opens
  from the week plan, so it reports with a toast that takes it back.

## Settings

`features/desktop/settings`, address `/more`. The areas with their search on the left (`SearchNav`), the cards of the
chosen one beside them; `areas.tsx` lists areas, cards and search words and sets the columns.

- **The address** says what shows: `?at=` is an area or a card (`app/settingsPlace.ts`), none is "Person". Another area is an
  entry of the browser history, a card in the same area replaces it. Every settings address of the phone (`/settings/…`,
  `/about`, `/shopping/access`) leads to its card (`inSettings` in the router), which is scrolled to and framed for two
  seconds (`useJump`); in a narrow window `?at=` leads to the phone's page. A new settings page of the phone goes into
  `SETTINGS_TILES` and `AREAS`.
- **The phone's pages** stand as `PhoneCard` in their cards; steps and glucose as several (`tiles`). Own cards: "Profil"
  (sex, birth date), "Anrechnung" (what counts toward the goal, the ruler of the weight entry, with `features.bolus` the
  range of the glucose page), "Zugang zu Einkaufslisten",
  "Aussehen am Desktop". The height of the phone's "Profil" and goal, "Zielgewicht" and activity (on the phone on
  "Ziele") stand on "Bedarf und Ziele".
- **Everything applies at once**, with only its own fields written (`useSaveSetting` in `hooks/`, `useDraft`): a card never writes back what
  another card, tab or device changed. A typed birth date is saved when the field is left, also by leaving the page,
  a reload or a hidden tab; a date typed by half or impossible is not. The limits of the glucose range (`GlucoseRangeFields`)
  go the same way, one decimal: "Von" 3 to 7, "Bis" 5 to 15 mmol/l, "Von" below "Bis"; emptied it is the default (`null`).
- **Search words** of a part only accounts with `features.bolus` have stand in `glucoseWords` of its card.
- **An access to the shopping lists** is replaced in one step on the server (`replaces`); the new token stands in its card
  until the page is left. An access that is gone meanwhile is not replaced: the list is loaded anew with a short message.
- While a new token is on the screen (shopping lists, steps, glucose), a narrow window keeps the desktop page
  (`data-holds-page`). Another area still ends it; the token is stored nowhere.
- "Aussehen am Handy" opens the phone's page in a window: diary rows, week strip, app icon.
