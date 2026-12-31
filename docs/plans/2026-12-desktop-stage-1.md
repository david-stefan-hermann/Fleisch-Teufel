# Desktop variant, stage 1: frame, overview, analysis, weight

Approved by the owner on 2026-12-31 (mockup version 8). The mockup's source is the model for look, wording and behaviour;
this file says how it becomes part of the app. Later stages: diary, week plan, nutrients, goals, training, glucose,
photos, meals, foods, shopping lists, settings.

`MOCK` below is `/home/dev/entwuerfe/desktop-variante/app/apps/web/desktop-mockup` (read only, on the development machine).

## Rules

- One app, one build, one database, one set of write functions. A desktop page reads through the hooks of the app and
  writes through the same functions and dialogs as the phone (`saveRecord`, `db/weights.ts`, `notifyWeight`, …). No
  second calculation: verdicts, budgets, expenditure and forecast come from `@ft/shared` and the hooks the phone uses.
- Nothing changes on a phone: no pixel, no behaviour. Every desktop rule in CSS is scoped to `html[data-desktop]`; every
  seam in a shared component keeps today's behaviour as its default.
- No change of the database schema, no new synced field. What the desktop remembers (folded navigation, hidden cards,
  period, saved views) stays in the browser, as `localStorage` under `ft.desktop.*`.
- Everything the mockup fakes is real: no `TODAY` constant, no sample records, live queries, loading and empty states
  (new account, no weights, no goal, a single day of data), years of data without a noticeable wait.
- UI in German, code and comments in English. No explanation texts. No mockup numbers (`numbers/`), no "About" window.

## When the desktop variant shows

`useDesktop()` (`src/hooks/useDesktop.ts`): `(min-width: 1024px) and (hover: hover) and (pointer: fine)`, live. It sets
`html[data-desktop]`. A phone and a tablet never match; a narrow browser window on a computer gets the phone layout.

## Routes

- `/` stays the diary: every flow of the app that returns "home" keeps working.
- New: `/overview`, `/analysis`, `/weight` (lazy chunks, a phone never loads them). Without the desktop variant they
  redirect to `/`, `/reports`, `/progress`.
- The overview is the start page: the first load of a tab at `/` without search params goes to `/overview` (remembered in
  `sessionStorage`, so a reload of the diary stays in the diary).
- Areas without a desktop page yet show today's phone page beside the navigation, in its own width, with its 44 px
  controls (`data-phone`); the tab bar is hidden, fixed bars are centred over the page, not over the window.
- Navigation: Übersicht, Tagebuch `/` | Analyse, Nährstoffe `/reports`, Gewicht, Training `/trainings`, Fotos
  `/progress/photos`, Bedarf und Ziele `/goals` | Meals, Lebensmittel `/custom-foods`, Einkaufslisten `/shopping` |
  Einstellungen `/more`. Week plan and glucose follow with their stages.

## Where things live

| Folder                                             | Content                                                                |
| -------------------------------------------------- | ---------------------------------------------------------------------- |
| `src/components/desktop/`                          | the desktop building blocks (library: lookup table, gallery `/design`) |
| `src/features/desktop/frame/`                      | shell, navigation, command palette, log windows, phone window          |
| `src/features/desktop/data/`                       | `DeskData`: everything calculated, from live records                   |
| `src/features/desktop/shared/`                     | measures, nutrients, chart panels used by more than one page           |
| `src/features/desktop/{overview,analysis,weight}/` | the pages                                                              |
| `src/desktop.css`                                  | desktop rules, all below `html[data-desktop]`, imported by `index.css` |

## Contracts between the packages

- **`DeskData`** (`features/desktop/data/deskData.ts`): `buildDeskData(input)` is pure, `DeskDataProvider` loads live and
  provides, `useDesk()` returns it. Same names and meaning as `MOCK/data/index.ts`, as members instead of module exports:
  `today, now, firstDay, settings, goals, rows, rowByDate, rowsIn, credit, budgetOf, isComplete, nutrientOf, statsIn,
dayOf, entriesOf, exercisesOf, mealsOf, entriesOfMeal, noteOf, verdictOf, dayVerdictOf, dayMarks, weightEntries,
weights, trend, trendOn, formulaOn, expenditureOn, expenditureNow, forecast, energyIn, foodUse, weekdayMeans,
weeklyMeans, blocksOf`. Expenditure and forecast come from the app's weight model store (`lib/weightModelStore.ts`,
  `hooks/useExpenditure.ts`), never from a second model.
- **Period** (`components/desktop/period.tsx`): `PeriodProvider({ firstDay, today, children })`, `usePeriod()`, `useDay()`,
  `useStored(key, initial)` with the fields of `MOCK/components/state.tsx`.
- **Shell API** (`features/desktop/frame/shellContext.ts`): `useShell()` with `openPalette, openLog, openWeight,
openTraining, openPhone, openShortcuts`.
- Library blocks take data as props, never `useDesk()`; blocks that need today take `today` or call `lib/day.ts`.

## Task → building block

| Task                                            | Building block                                                                                                                | Exists                                   |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| frame of a desktop page, tiles in a grid        | `DesktopPage`, `DashGrid`, `DashCard` (on `Section`)                                                                          | new: several tiles side by side          |
| navigation                                      | `Shell`                                                                                                                       | new: the tab bar is a phone's            |
| period, calendar, hour to month                 | `PeriodControls`, `HeadDate`, `DateMenu`, `GrainSwitch` (on `RangeSwitch`, `MonthGrid`, `DateField`)                          | new: one period for all pages            |
| log from anywhere                               | `LogMenu` (on `ActionTile`)                                                                                                   | new: opens on hover                      |
| something that opens at a button and is no menu | `Popover`                                                                                                                     | new                                      |
| a page of the phone app in a window             | `PhoneWindow`                                                                                                                 | new: a second router on the app's routes |
| weigh in                                        | `WeightDialog`: the same parts and write functions as "Fortschritt"                                                           | check what the phone has first           |
| figure with small chart                         | `StatTile`, `GoalTile`, `Sparkline` (on `Stat`)                                                                               | new: comparison with the period before   |
| charts over time, columns, calendar             | `TimeChart`, `ColumnChart`, `CalendarHeatmap`, `ChartTooltip`                                                                 | new: pointer, comparison, shared scale   |
| table                                           | `DataTable`                                                                                                                   | new: columns                             |
| new or changed name in place                    | `NewName`, `InlineName`, `FieldCheck`                                                                                         | new: no window for a name                |
| details of a day                                | `DayPanel`, `DetailPanel`                                                                                                     | new                                      |
| everything else                                 | `Button`, `Section`, `KeyValueList`, `Stat`, `MacroBars`, `CalorieRing`, `EmptyState`, `HeadMenu`, `ChoiceChips`, `notify`, … | yes                                      |

## Left out in this stage, and why

- "Nächste Tage" on the overview and everything about plans: the week plan needs a table of its own.
- Glucose as a measure: values are not stored permanently.
- Folded ingredients and inline renaming inside phone pages: they come with the pages for meals, foods and settings.

## Decisions taken without the owner

Collected in the pull request.
