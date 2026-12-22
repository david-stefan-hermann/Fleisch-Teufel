# Calendar view of the diary: concept

Status: variant A chosen by the owner and built, 2026-12-22 (see "Decisions" and "Implementation" at the end; where they
differ from the text above them, they count). Mockup:
[`2026-12-kalenderansicht-mockup.html`](2026-12-kalenderansicht-mockup.html) (invented data; "Heute" is fixed at
2026-12-22, the first logged day is 2025-09-08). Paths are relative to `apps/web/src`.

Wish: a tap on the date in the diary head opens an overview of months, every day with the marks of the week strip,
instead of the iOS date picker. A tap on a day opens it.

## Variants

- **A, "Seite"** (recommended): a page of its own, `/calendar`. All months below each other, one card per month, the
  weekday row stays in the head. The year in the head opens "Jahre": a small picture of every month, a tap goes to it.
- **B, "Ausklappen"**: the month unfolds under the diary's head, over the week strip, the diary stays dimmed below. One
  month at a time, swiped sideways or moved with arrows. The month's name opens a choice of month and year.

Why A: the wish is an overview "mit den Monaten", and only A shows several months at once (two whole ones on a 390 by
844 px screen) and whole years as pictures. For a near day the week strip is already faster than either variant. B is
the better date picker, A the better calendar. A also has no sideways gesture and does not change the diary itself.

## Task → existing building block or new one, and why

| Task                               | Building block                                                      | Why                                                                                                  |
| ---------------------------------- | ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| The date in the diary head         | `InlineTarget` (A as a `Link`, B with `aria-expanded`)              | Same look and place as `DateTrigger` today; the fitting long and short date stays (`useFittingDate`) |
| Marks of one day                   | `StripDay` (`features/diary`), unchanged except an optional weekday | One place draws a day; all six looks come with it                                                    |
| Days of one month                  | **New** `MonthGrid`                                                 | No calendar exists. Models: the grid of `WeekStrip`, `StripDay`                                      |
| A: page, back                      | `Page back`, weekday row in `headerExtra`, `withTabBar={false}`     | Like every page that is no tab                                                                       |
| A: one month                       | `Section` (title "Dezember", subtitle "2026")                       | The one card                                                                                         |
| A: year in the head                | `InlineTarget` with its own arrow                                   | Like `HeaderMealPicker`                                                                              |
| Back to today                      | `Button variant="ghost" size="sm"` with the word "Heute"            | The head's one action, worded, so no new icon                                                        |
| A: months of a year as pictures    | **New** `YearGrid` in a `Section` per year                          | Nothing shows a month small. Chosen month: area plus 2 px ring, like every choice                    |
| A: a date outside the calendar     | `DateField` "Datum" at the end of "Jahre" (`max={null}`)            | The platform's picker, visible under its label. Needs a commit on leaving the field (see below)      |
| B: the unfolded month              | **New** `MonthSheet`                                                | Models: `Drawer` from the top (radius, scrim, focus). Hangs under the head instead of covering it    |
| B: previous and next month or year | `PeriodNav`, with a label that can be a control and own arrow names | Exists; its names are fixed to "Zeitraum" today                                                      |
| B: choice of the month             | **New** option of `MonthSheet`: 12 toggles in 3 columns             | `RangeSwitch` ends at 5 options, `ChoiceTiles` needs pictures, a `Select` hides the year             |

A needs `MonthGrid` and `YearGrid`, B needs `MonthGrid` and `MonthSheet`. `MonthGrid` cannot import from
`features/diary`: `StripDay` moves to `components/` with it. New blocks go into the gallery and the lookup table first.

The rule "A date: never a calendar of our own" ([`inputs.md`](../design-system/inputs.md)) stays for forms. It gets one
exception: moving through the diary. A form asks for a date, the calendar shows what the days hold. `DateTrigger` has
the diary head as its only user and would go.

## Behaviour (both variants unless marked)

- **Opening**: at the month of the shown day; the day is marked like in the strip. A: that month ends at the lower edge,
  so the months before it fill the screen, not empty future days. A month chosen under "Jahre" stands right under the
  head.
- **Range**: A starts with the month of the first food entry or training (not `earliestDate`: a weight draws nothing)
  and ends with next month, or with the last month that has a planned entry. B pages any month. A gap in the data is
  shown as empty days, never skipped. Without any entry: this month and the next.
- **Days without marks**: future days and days before the first entry have a grey number and can be tapped (planning and
  entering later work today, too). A future day with entries is drawn like any other.
- **Today** is `today()` of `lib/day.ts`: until `dayStartHour` the day before is still "Heute". An open calendar follows
  `useToday()`.
- **Looks**: the setting `ft.weekMarks` applies, all six looks. The small pictures under "Jahre" have one dot a day:
  green, red, blue for training alone; in "Punkte" the red dot means food, as in the strip.
- **Start of the week**: always Monday. `ft.weekStrip` ("Letzte Tage") does not matter here.
- **"Heute"** moves the calendar to this month and does not leave it; disabled while today is on the screen.
- **A day** opens the diary at its top. In the history it replaces the calendar, so back leads to the day shown before,
  exactly as with the date picker. A tap on the day already shown just closes. Closing without a choice changes nothing
  and the diary keeps its scroll position.
- **B** closes by a tap on a day, on the date, on the dimmed diary, or with Escape. It is no step in the history. While
  it is open the date is written out ("Di., 22. Dez."), since "Heute" is the jump then; cloud and ⋯ give way to it.
- **A commit on leaving** for the date field: iOS reports every turn of the wheel, and the page would leave on the first
  one. `TimeTrigger` already works this way.

## Week strip

It stays as it is: the fast way to the days around the shown one. No swipe on it opens the calendar (it would be a
hidden gesture). In B the open month covers it.

## Accessibility

- Every day is at least 44 px wide and 48 px high from 320 px on. For that the side space of the calendar gives way below
  342 px, `max(4px, min(16px, (100vw - 310px) / 2))`. The strip's exemption `data-tap-exempt="grid"` is not needed.
- `role="grid"` per month, named by month and year, a row per week, `aria-selected` for the shown day,
  `aria-current="date"` for today. The day's name is `stripDayLabel`: "Montag, 14. Dezember, Essen eingetragen, im Ziel,
  Training eingetragen"; today starts with "Heute". A month under "Jahre" says its figures: "März 2026, 22 Tage im Ziel,
  7 über dem Ziel".
- One tab stop per month. Arrow keys move by day and week, also into the next month, Home and End inside the week, Page
  Up and Down by month, Escape goes back.
- Focus: B puts it on the shown day and gives it back to the date (`ui/focusReturn.ts`); the diary below is `inert`.
- Contrast is that of the strip's tokens. The light red ring alone is about 2:1 as today; the dark arc on it (at least
  3.4:1) carries the meaning. The dots under "Jahre" take `--over` (at least 4.4:1).
- With reduced motion nothing scrolls or unfolds visibly.

## Data and performance

`date` is indexed in `foodEntries` and `exerciseEntries`, so no change of the schema, the sync or the server is needed.
Reading is the cost: a food entry carries its whole nutrient map. Measured with plain IndexedDB on this server (14
entries a day with 35 nutrients; headless Chromium / WebKit; an iPhone was not measured):

| Range read at once | Chromium | WebKit   |
| ------------------ | -------- | -------- |
| 1 month            | 21 ms    | 33 ms    |
| 3 months           | 67 ms    | 115 ms   |
| 1 year             | 213 ms   | 490 ms   |
| 3 years            | 469 ms   | 1 680 ms |

- **One query per month**, never one per day and never everything at once. A reads the months on the screen and one on
  each side, B the shown one and its neighbours. The grids stand at their final height at once with bare numbers, so
  nothing jumps when the marks arrive.
- **Keep sums, not entries**: a month becomes a small record per day (entry count, kcal eaten, kcal of trainings and of
  steps), kept in memory while the app runs. Budget and verdict are worked out from it with the goals and settings, so a
  new goal needs no new reading. A live query per mounted month refreshes it; a month changed while it is not mounted
  is read again when it returns.
- `useStripMarks` cannot simply get a longer range: `summarizeDay` filters the whole list for every day (days times
  entries; 50 to 200 ms for a year) and works out all micronutrient targets. The entries are grouped by day first, and
  `stripMark` gets the sums. Strip and calendar use the same function, so they can never disagree.
- **"Jahre"** needs every month: the pictures fill in month by month, newest first, from the same memory. If that is too
  slow on the iPhone after some years, a local table of day sums is the next step (device only, rebuilt from the
  entries).

## Decisions (owner, 2026-12-22)

1. **Variant A**, the page.
2. **No date field**: "Jahre" shows two whole years back and two ahead of the current year, also empty ones, and more
   back when there are older entries. The months cover the same range. The native picker is dropped.
3. **"Heute" also under "Jahre"**, same place, look and rule: faded while today is in view.
4. **Closed days** are not marked, as in the strip.
5. The calendar is an approved exception to "never a calendar of our own", for these two pages only. `MonthGrid` and
   `YearGrid` are approved library components.
6. **Future days look as in the strip** (the mockup drew them grey): one drawing, no second rule.

## Implementation

**Files**

- `packages/shared/src/diary.ts`: `daySums` (groups a list of entries and trainings by day into `DaySums`) and
  `stripMarkOf` (sums, goals and settings of a day to its `StripMark`); the verdict stays in `stripMark`.
- `lib/calendar.ts`: months as `YYYY-MM` (`addMonths`, `monthDays`, `monthRows`), the range (`calendarYears`), the days
  the arrow keys reach (`moveDay`). Pure, on calendar dates only, so daylight saving cannot touch it.
- `db/calendar.ts`: `readMonthSums` (one month), `firstMarkedDay` (first live food entry or training that is no steps).
- `hooks/calendarData.ts`: `useMonthMarks`, `useMonthSums` with the memory of months read (per database).
- `components/StripDay.tsx` (moved from `features/diary`, drawing unchanged): `weekday` optional.
- `components/MonthGrid.tsx`: `MonthGrid`, `MonthWeekdays`; `components/YearGrid.tsx`: `YearGrid`.
- `features/diary/calendar/`: `CalendarPage` (`/calendar?date=`), `YearsPage` (`/calendar/years?date=&month=`),
  `calendarScroll.ts` (position per history entry, the month picked under "Jahre"), `TodayButton`.
- `features/diary/DiaryPage.tsx`: the date is an `InlineTarget` link. `DateTrigger` is deleted.

**Reading**: one live query per month near the view (the months on the screen and those within one screen of it), which
reduces the entries to sums. The sums stay in memory, so a month that comes back shows its marks at once and is
checked again. "Jahre" uses the same query and memory for the years near the view. The usual range stands at once; older years are put on top as soon as the first marked day is known (one index
lookup), and the month at the head keeps its place.

**Layout**: every month of the range has its card, title and final height (rows times 48 px) from the first paint; only
months near the view hold days (the first paint only those on the screen). Every card is a stacking context of its
own: over the fixed page pattern WebKit gave each day its own layer, half a second for every month that came in. The heights come from the dates alone, so nothing moves, also when scrolling up in
WebKit, which has no scroll anchoring.

**History**: the diary's date pushes `/calendar`, its year pushes `/calendar/years`. A month goes back to the months,
a day replaces the calendar with the diary. The position belongs to the history entry: going back finds it, opening
anew begins at the shown day.

**Today** in the months: the red number of the strip; on a tinted field, where the strip only sets the weekday in bold, a
circle around the number.

**Measured** (two years, 14 entries a day with 35 nutrients; headless on this server, Chromium plain / 4 times slowed /
WebKit in software; an iPhone was not measured): the months stand after 75 / 130 / 250 to 450 ms, their marks after 160 / 450 / 600 ms and
more (while the diary still reads); this year's pictures under "Jahre" after 235 ms / 1 to 2 s / 700 ms. Scrolling up
180 steps of 40 px: 95 % of the frames within 25 / 48 / 121 ms (the gallery in the same WebKit: 130 ms), no empty month
on the screen, no jump.

**Tests**: `packages/shared/test/strip-mark.test.ts` (sums equal `summarizeDay`), `apps/web/test/calendar.test.ts`
(months, leap years, range, keys), `apps/web/test/calendar-page.test.tsx` (grids, labels, keyboard, both pages),
`e2e/calendar.spec.ts` (touch, both engines), routes `calendar` and `calendar-years` in `e2e/routeList.ts`.
