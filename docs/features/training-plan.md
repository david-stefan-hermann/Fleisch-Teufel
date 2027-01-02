# Training plan

A plan of training units done in turn, filled in while training: one column per date, the values of the last time
already standing in today's. "Trainingsplan" in the UI, right below the diary; a desktop page (`/training-plan`,
`g p`). The trainings of the diary and the page "Training" are another thing ([`trainings.md`](trainings.md)).

## Data

Four synced tables ([`../sync.md`](../sync.md), "Trainingsplan"; [`../data-layer.md`](../data-layer.md)).

| Table              | One record per                   | Holds                                                                                                                                            |
| ------------------ | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `trainingPlans`    | plan                             | `units` (code "A1", name, exercises), `cycle` (unit ids and `rest`)                                                                              |
| `trainingSessions` | training of a unit, open or done | `date`, `state`, `log` (clock events), `baseMs`, `minutes`, `logged`                                                                             |
| `trainingRows`     | training and exercise            | `sets` (`W1`.. warm ups, `1`.. working sets; per set load `l`, reps `r`, `done`, `at`, `open`), `skipped`, `by` (done instead), `added`, `extra` |
| `trainingChanges`  | change of a finished training    | `place`, `before`, `after`, `at`; `lost`: a value that gave way when two devices were merged                                                     |

- A row per exercise, not per training, so ticks of two devices do not overwrite each other. Sessions and rows are
  merged, never replaced (`trainingMerge.ts`); a plan is one record, the last write wins.
- Loads and reps are text: a number, "20+Alex", a band "violett", `x` for a set not done. No total weight is ever
  computed from an addition.
- The exercise is known by its id within its unit and by its name across units.

## Rules

Pure functions in `packages/shared` (`trainingPlan.ts`, `trainingClock.ts`, `trainingEntry.ts`).

- A finished training disappears only when exactly it is deleted. Changing, removing or replacing exercises and units,
  or deleting the plan, changes no finished training. An exercise that comes back under its name has its values again.
- Nothing is written until something is done: today's column is computed from plan and past. The first value, tick or
  "Starten" creates the session.
- Suggested per set: what was done the last time the exercise was done, in any unit of the plan (`lastValues`). The
  unit offered is the one after the one done last (`nextUnit`). "mehr Gewicht" stands when every working set reached
  the upper end last time.
- A tick writes the suggestion down. An exercise whose sets are all `x` is left out without saying so (`isLeftOut`);
  "Doch machen" brings the fields back.
- The note of an exercise contains "je Seite" while it is done per side (`exerciseNote`): the switch in the plan puts it in
  front or takes it out (`noteWithoutSide`) and leaves the rest; a note emptied or deleted leaves "je Seite".
- "Beenden" is one transaction: every exercise gets its row, open sets are taken over or left as `x` (what was typed is
  kept in `open`), the session is done, the diary entry is written.
- "Weiter trainieren" works for every finished training, also old ones: same date, all values and ticks, open sets
  open again. On the same day the time in between counts as a pause; an older one keeps its duration. An open,
  untouched training of the unit gives way; one with ticks or time is asked about first.
- One clock runs at a time. A clock time before the start of the day belongs to the next calendar day.
- The app's day comes from `useToday()`: a page left open goes over to the new day.

## Diary entry

A finished training with at least one minute is a package with one activity in the diary: id `te:<session>`,
`groupName` the unit, sport "Krafttraining", kcal as everywhere. It is written in the same transaction as the session
and never twice. The session owns sets, duration and date; typed kcal, intensity and note belong to the entry. A change
or deletion on the diary or the phone is taken into the session (`settleSession`); a deleted entry leaves the training
and its values in the plan. Trainings taken over from elsewhere (`logged` null) have none until they are finished anew.

## Writing (`db/trainingPlan.ts`)

Every action of the page is one function here that returns a `Change` for "Rückgängig" (`notifyChanged`). A change of a
finished training also writes `trainingChanges`; without a difference nothing is written. Reading: `usePlanSessions`
(`hooks/trainingPlan.ts`) reads finished and open sessions apart, so a tick reads none of the past again, and what the
page derives from the past is cached per list of it (`once` in `sheetModel.ts`).

## Page (`features/desktop/trainingPlan`)

- Head: the plan's menu (switch, new, rename, duplicate, delete) and "Training" / "Plan". Which plan is shown and which
  body the 3D figure has are the same on all computers (`useStored`); view and unit are part of the browser history.
- "Training": `StepTabs` of the cycle, the clock with "Verlauf" (the events, editable, pauses added afterwards), and
  the `SheetGrid` ([`../design-system/desktop.md`](../design-system/desktop.md), "A training sheet"): fixed columns up to
  today, earlier days to the right, newest first. Left column of a date: tap opens the app's calendar, ⋯ and right click
  give go on and delete; a tap on the duration at the foot opens duration and clock. Earlier values are changed in place; a changed cell has a corner.
- Below the name of an exercise stands its note, a click changes it in place, an empty one deletes it. With one set the
  exercise gets a second line for it.
- An exercise of one day only ("nur heute") stands on later days in the line "Weitere", right above "Übung nur heute
  hinzufügen": its name in the column of its day, a tap opens its values. Exercises the plan lost are in "Frühere Übungen".
- A set is added in the ⋯ of an exercise (with "Rückgängig"), never removed there: one that is not done is `x`.
- "Plan": units as columns, exercises and units moved by dragging, a dialog per exercise, removed units come back.
- Windows of an exercise: figure in 3D left, right the history of working sets (the last eight) and the best weight,
  or the search of the collection. Centred (`place="center"`).
- Trash: a section "Trainingsplan" on `/settings/trash`, shown only when there is something: changes ("Rückgängig"
  takes newer ones of the same place with it), deleted trainings with all rows and their entry, deleted plans. A
  deleted plan with finished trainings cannot be removed for good.
- Duplicating a plan copies its trainings, without diary entries.

## 3D exercises

The player is vendored (`vendor/exercise-player`, it never turns the view by itself), the files are served by the
server ([`server.md`](server.md), "3D exercise files") and loaded only in an open window
([`app-shell.md`](app-shell.md), "Not precached"). Without WebGL or files the window has no picture. Sources and
licences are on "Über Fleisch-Teufel".
