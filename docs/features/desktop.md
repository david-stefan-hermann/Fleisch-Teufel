# Desktop variant

On a computer with a wide window the app has its own frame and three pages of its own: overview, analysis and weight.
It is one app, one build, one database and one set of write functions; the phone is not affected. Building blocks and
their rules: [`../design-system/desktop.md`](../design-system/desktop.md). The plan:
[`../plans/2026-12-desktop-stage-1.md`](../plans/2026-12-desktop-stage-1.md).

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

- `/overview`, `/analysis`, `/weight` exist on the desktop only. Without it they redirect to `/`, `/reports`,
  `/progress` (`PHONE_TWIN`, `app/desktopPlace.ts`); widening the window again leads back.
  While a dialog is open on the page, or a blocker is registered on it, either redirect waits until that is over
  (`isPageBusy`).
- `/` stays the diary, and every flow that returns "home" keeps working. The overview is the start page: the first load
  of a tab at `/` without search params goes to `/overview`. A reload (`sessionStorage`, `ft.desktop.started`) and a
  link within the app stay where they lead. Signing in starts anew.

## Frame

`features/desktop/frame/Shell.tsx`, around all signed-in pages of a computer.

- Navigation on the left (`frame/navigation.ts`): Übersicht, Tagebuch; Analyse, Nährstoffe, Gewicht, Training, Fotos,
  Bedarf und Ziele (group "Auswertung"); Meals, Lebensmittel, Einkaufslisten; Einstellungen at the foot, with the light
  and dark switch and the fold button. It is narrow (icons only) below 1400 px or when folded. The sync state stands
  under the first group title; a click syncs.
- The tab bar is hidden. Toasts and the assistant stand over the page, not over the navigation; the assistant can be
  carried to either edge of the page and put aside there ([`assistant.md`](assistant.md)).
- **Areas without a desktop page** show the phone page beside the navigation (`data-phone="page"`), in its own width,
  with its 44 px controls.
- Every page that is an entry of the navigation has search and "Eintragen" at the right of its head, a phone page
  too. The entry of a page stays marked on the pages that belong to it (`also`: `/progress` marks "Gewicht").
- Keys (`frame/keys.ts`): Ctrl K or `/` search, `E` log, `G` and a letter go to a page, `,` and `.` step the period,
  `?` lists them. While a dialog is open the letters rest. Ctrl K works over a phone window and over a dialog to read,
  not over a dialog with a field: nobody would ask before what was typed is gone.
- Opened from anywhere (`useShell()`, `frame/ShellLayers.tsx`): the command palette, "Eintragen", pages of the phone
  app in a window (`PhoneWindow`), the weight dialog of "Fortschritt" (`shared/WeightDialog.tsx`), the list of keys.
  Another phone page while a window is open closes that window first, which asks about unsaved changes; when the person
  keeps editing, the new one does not open.
  Logging takes the day the page shows (`date` in its address), else today, and the phone's rule for the meal.
- No camera: a computer never offers one (`hooks/useHasCamera.ts`, also in a narrow window); a photo comes from the
  library and a barcode is typed.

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
  goal, training, steps, the mean day of the period, its course, what deviates in the food. "Karten" hides cards. Until
  the first food or movement it shows its start tile, and the weight tile if there is a weight.
- **Analysis** (`features/desktop/analysis`): measures chosen at the top (also as saved views), everything below shows
  those: course, weekdays, hours, training and rest days, what changed, days over target.
- **Weight** (`features/desktop/weight`): figures, weight with forecast, the chosen day with its photo (the pointer in
  the chart chooses the day), weeks and weigh-ins. Weighing in, changing and deleting are those of "Fortschritt".
- A click on a day opens the window of the day (`shared/DayPanel.tsx`); "Im Tagebuch öffnen" leads to editing.

## Not built yet

Later stages bring desktop pages for diary, week plan, nutrients, goals, training, glucose, photos, meals, foods,
shopping lists and settings; until then their phone pages show. Week plan and glucose also need entries in the
navigation.
