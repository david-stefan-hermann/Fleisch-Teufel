# A page for a logged training package, one group row for meals and trainings

Status 2026-12-20: plan; blocks 1 to 6 done. The owner decided the four open questions the same day (section "Decisions"); F3 adds
the block "Weight of the day". Block 2 (weight of the day) done 2026-12-20; deviations: the chips "Zuletzt" and
`logCopiesWithUndo` (paste, "Wie gestern" from the card and the ⋯ menu) read `readTrainingWeight(db, date)` at the
moment of logging instead of taking `useTrainingWeight` as a parameter (no 75 kg while the weights still load;
`TrainingCardMenu` lost its `weightKg` prop); `SportPage` and `TrainingLogView` render nothing until the day's
weight is read; an unchanged entry on `/exercise-entry` also keeps its stored MET (a typed value reset to the
computed one uses the stored weight and MET). The pin plan's copy functions have no caller yet, so nothing to swap.
Block 1 (library `GroupRow`, meal row on it) done 2026-12-20: `components/GroupRow.tsx` (`GroupRow`, `GroupPart`,
`GroupRowBody`), `lib/expandedGroups.ts`, `SwipeRowProps` exported, gallery piece, lookup row,
`test/group-row.test.tsx`; the meal group row of `MealCard.tsx` and the day image use it with the same DOM except
the toggle's tap area (`relative` on the toggle, `before:right-0 before:min-w-18` instead of `before:w-18`: as wide
as its words, at least 72 px); the list id stays `group-items-<id>` (not `group-parts-`, nothing reads it).
Block 3 (package data) done 2026-12-20: `db/trainingGroupDraft.ts`, `renumberTrainingDay` and `liveTrainings`
extracted in `db/entries.ts` (`reorderTrainings` runs on them), `groupVersion` takes `{ updatedAt }`,
`entryTypeOption` in `features/exercise/training.ts`, `test/training-group-draft.test.ts` (30 cases). Deviations:
`stored` also holds the entry's `minutes`, `intensity` and `met` (so `itemKcal` stays pure and a typed value reset
on an unchanged activity computes from the stored MET and weight, as `/exercise-entry`); the save compares each
item with the entry as it is now (a rebased draft keeps its values, as `saveGroupDraft`); a typed kcal only change
writes `kcal` alone; `templateId` is written only by "Als Training speichern"; an `update` keeps the training's
name (the dialog passes it). `SportPage` does not use `entryTypeOption` yet (a parallel session edits page files):
block 4 swaps its lines 74 to 79 for it. "Delete with undo" stays the page's `clearTrainingGroupDraft` plus
`removeTrainingsWithUndo` (no new function).
Block 4 (the page) done 2026-12-20: `features/diary/DiaryTrainingPage.tsx` (`DiaryTrainingPage`,
`DiaryTrainingForm`), route `diaryTraining` in `app/router.tsx`, `routeList.ts` entry `diary-training` with the
new seed ref `trainingGroupId` (`seed-xg-1`, `routeSeed.ts`), `SportPage` on `entryTypeOption`,
`test/diary-training-page.test.tsx` (17 cases); `routes.spec.ts` "route diary-training" green on
`chromium-iphone`. Deviations: the head buttons and the footer follow the design system's busy rule
(`run(fn, 'delete')` / `run(fn, 'save')`, `busy={active === …}`), where `DiaryGroupPage` still runs the trash
without `busy`; the trash label of an activity is `TrainingRow`'s default "<Sport> entfernen" (as the ingredient
trash on `/diary-group` and the training editor), not „„<Sport>“ entfernen“; "Als Training speichern" is disabled
while an activity holds no valid duration (the save would throw); the blocker has no `into` exception yet (block 6
adds the way to the training search).
Block 5 (the training row) done 2026-12-20: `ExerciseCard.tsx` renders a package as `GroupRow` (`to`
`/diary-training/$groupId?date`, `partsText` `activitiesLabel`, `partsNoun` "Aktivitäten", `value`
`TrainingGroupKcal`, no `wrapHead`, `SortableRow` around the `li`), parts `GroupPart` with `ExerciseRowBody`;
`TrainingGroupRow` and `TrainingGroupRowBody` gone, the day image uses `GroupRowBody`. `RowToggle` left
`tappable.tsx`, `SubRows.tsx` deleted: toggle (`PartsToggle`, its fixed classes inside), parts list and part class are
unexported internals of `GroupRow.tsx`; gallery pieces "RowToggle" and "SubRows, SubRow" removed (the `GroupRow`
piece shows both). Lint guard `groups`: `IconExpand` and `IconCollapse` in page files (named, renamed or
`icons.IconExpand`), pinned in `lint-guards.test.ts`; `DIARY_ROWS` now gives each file only the row class it uses
(`rowClass` for `MealCard`, `ExerciseCard`, `DiaryDnd`, `DayShareImage`; `rowWithLinkClass` for `StepsRow`,
`PendingAnalysisRow`). `SportPage` offers the save icon for a part once no other live activity shares its group. New
`test/group-rows-twin.test.tsx` holds the meal group row and the package row to one anatomy. Deviation: the
activities inside an opened package now also copy on a swipe right (as a meal group's ingredients and single
trainings do); pins stay with the pin plan's blocks 2 and 4.
Block 6 ("Aktivität hinzufügen") done 2026-12-20: `lib/into.ts` kind `trainingGroup` (`tgroup:<id>`, type
`TrainingInto`; `trainingTarget` now returns the target, not an id; food helpers drop it), `openTarget` opens
`/diary-training/$groupId?date`; `addActivityToTrainingGroup(db, groupId, date, activity)` in
`db/trainingGroupDraft.ts`; `TrainingSearchPage` titles the package like its page and lists only sports;
`SportPage` "Hinzufügen" appends and returns with `returnFromInto`; the page has the `DashedAddButton` under the
rows in the section (as `TrainingEditorPage`) and its blocker lets `/exercise` and `/sport/*` with its `into`
through; `test/diary-training-add.test.tsx` (10 cases), E2E steps at the end of "X lässt eine Aktivität weg" in
`diary-training.spec.ts`. Deviations: the function reads no weight (an added activity has `stored: null` and
computed kcal, so `itemKcal` on the page and `readTrainingWeight` in the save apply the day's weight, nothing to
keep in the draft); the activity opened on return is the last one only when it has no entry yet (the editor opens
the last for any draft: here a draft that only changed durations opens the first, as at the start); the sport page
shows no kcal field with this target (as with `training:`; own kcal are typed on the package page).

Written for implementation by fresh Opus 5.5 sessions, one block each (see "Blocks"). Paths are relative to
`apps/web/src` unless they start with `apps/`, `packages/` or `docs/`. Builds on
[`2026-12-anpinnen-wischen-suche.md`](2026-12-anpinnen-wischen-suche.md) (called "the pin plan" below): its block 1
(`SwipeRow`, `PinMark`, `SavedPicture`, `RecordPhoto`, pins) is being implemented while this plan is written; the
diary rows already use `SwipeRow` in the working tree.

## What the owner decided (2026-12-20)

He found that a logged saved training in the diary behaves differently from a logged saved meal:

1. A logged training package (several activities logged together from a saved training, one group row in the
   diary's training card) gets its own page, modelled on the page of a logged meal group (`DiaryGroupPage`,
   `/diary-group/$groupId`): title is the training's name; in the head the red trash (deletes all its activities,
   with undo) and "save as training"; below the activities with their fields; at the bottom "Änderungen
   übernehmen".
2. One library building block "group row" that the meal group row and the training group row both use: a tap on
   the name opens the page, only the area at the chevron ("N Zutaten" / "N Aktivitäten · 75 Min.") expands and
   collapses the parts; same hit areas, same anatomy, so that a second assembly cannot exist.

His rule: the same kind of thing looks and behaves the same; nothing is built twice; every new element follows an
existing model.

## Decisions (owner, 2026-12-20)

| Nr. | Topic                              | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| --- | ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F1  | Name field on the package page     | None. The title stays the saved training's name (else the sports); no new synced field.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| F2  | "Aktivität hinzufügen" on the page | Yes, block 6 (no longer optional), the flow of the saved training editor through the training search with only sports.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| F3  | Weight for computed burned kcal    | Always the weight of the **entry's day**: the latest weight entry on or before that date; before the first weighing the earliest one after it (as today); the standard weight (75 kg) only when no weight exists at all. On every write path (section "Weight of the day"). Stored on the entry as today (`weightKg`, `kcal`) and fixed from then on: a weight entered or corrected later recomputes nothing; only editing the entry does. Typed kcal stay untouched. The same training logged on another day computes with that day's weight. (Against this plan's first recommendation, the entry's stored weight.) |
| F4  | Undo when an ingredient is removed | Yes, on the meal group page, in the meal editor and in the AI review (`ReviewStep.tsx`), as a small own block after the training row (block 7).                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |

## Read before starting

`AGENTS.md`, `docs/design-system.md` (the core, in full) with `docs/design-system/rows-and-lists.md`, the skills `design-system` and `offline-sync`,
`docs/features/trainings.md`, `diary.md`, `diary-meals.md`, `docs/data-layer.md`, `docs/sync.md`, the pin plan
(sections "SwipeRow", "Element → component", "Blocks"), and the files named in "How it works today".

## How it works today (checked in the code, 2026-12-20)

### Meal side

**Storage.** Entries logged together share `foodEntries.groupId` (uuidv7, new on every logging): from a saved meal
(`mealId`), or as a named group without one (`groupName`, an AI analysis logged with "Meal eintragen"). Photos on
every entry (`photoIds`, `photoId` the first). `groupDiaryEntries` (shared) builds the rows; a group with one live
entry shows as a plain entry, except one with `aiAnalysisId`.

**`GroupRow`** (local function in `features/diary/MealCard.tsx`):

- `MaybeDraggable` (the long press moves the whole group to another meal, `DraggableRow`) around `SwipeRow`
  (`deleteLabel` "<Name> löschen", `onDelete` all entries through `removeEntriesWithUndo`, `onCopy` the group
  through `copyWithToast` kind `group`, `disabled` while a drag runs) around the row.
- The row: `div` with `rowWithLinkClass` plus `relative min-h-19 w-full items-start select-none` (76 px, content
  at the top). Inside `GroupRowBody` (exported, also used by the day image): the photo (`MealPhoto size-12
rounded-md placeholder` with `PhotoCount` in a `relative size-12` box) or, without one, a 16 px icon before the
  name (`IconCamera` "aus Foto" when an entry has `source: 'ai'`, else `IconMealGroup` "Meal"); the name; the
  detail line; `NutrientSummary` (`MacroSummary` in the appearance setting's form).
- The name is a `Link` to `/diary-group/$groupId?date=` with `truncate after:absolute after:inset-0`: the whole
  row is that link.
- The detail line is `span.pointer-events-none.relative.block` holding `RowToggle` ("N Zutaten ⌄", label "N
  Zutaten von <Name>", `aria-expanded`, `aria-controls` "group-items-<groupId>") with `pointer-events-auto` and a
  `before:` area from the line's top to the row's bottom (`before:top-0 before:-bottom-7`), 72 px wide from the
  line's start (`before:w-18`), above the stretched link (`before:z-10`). `RowToggle` stops the click from
  reaching the link.
- Open state: `readExpanded().has(groupId)` / `setGroupExpanded` (`features/diary/expandedGroups.ts`,
  `sessionStorage`, survives a visit to an entry page, a fresh start begins closed).
- Open: `SubRows` (label "Zutaten von <Name>") with one `SubRow` per entry, each an `EntryRow` with `subRowClass`
  (its own `SwipeRow`: delete one entry, copy one entry; link `/entry/$id`, or `/quick-add` for a quick entry).

**`DiaryGroupPage`** (`features/diary/DiaryGroupPage.tsx`, route `/diary-group/$groupId`, search `{ date }`,
validator `dateParam(s.date) ?? today()`):

- Loading: three live queries (entries of the group on its day through `groupEntries`, name through `groupName`,
  saved meal; the draft; the count of draft photos). `null` while any reads (device, no skeleton).
- No live entry: `NotFoundPage title="Eintrag" what="Eintrag nicht gefunden"`.
- Draft `db/groupDraft.ts` (`kv` `groupDraft:<groupId>`, photos under `groupDraftPhotos:<groupId>`):
  `baseUpdatedAt` = `groupVersion(entries)` (the sum of the live entries' `updatedAt`, so an entry leaving or
  joining moves it too). Stale draft without own changes: dropped in an effect, nothing rendered meanwhile. Stale
  with changes: `ConflictBanner` ("Neu laden" clears the draft; "Meine Änderungen behalten" rebases it). The form
  is keyed by the base, mounted with `initial = draft ?? draftFromEntries(...)`, writes through to `kv` on every
  change (`commit`).
- Head (`Page actions`): [↻ "Neu analysieren", only with photos] [`IconSaveForReuse` "Als Meal speichern"] [red
  `IconDelete` "Eintrag löschen"]. `back="/"`, `withTabBar={false}`.
- Delete: `clearGroupDraft`, then `removeEntriesWithUndo(db, entries, „„<Name>“ gelöscht“)` (one transaction,
  undo restores exactly these), then `goBackOr`.
- "Als Meal speichern": `SaveMealDialog` (`existing` only while the meal exists and is not deleted, so "„…“
  aktualisieren" is preselected; else only a new meal with a name). `saveGroupAsMeal`: in one transaction the
  draft becomes the meal (update keeps photo and cooked weight; update of a meal deleted meanwhile creates a new
  one, a deletion is never undone from a draft), the entries take over the draft and get `mealId`, the draft goes.
  Toast „„…“ gespeichert“, the page closes.
- Body: photo strip or "Foto aufnehmen oder wählen", `Section` with the name `TextField`, one `MealItemCard` per
  ingredient (removable while more than one is left; removing has no undo today), "Zutat hinzufügen"
  (`/add?into=group:<id>`), `Section` with `TotalAmount` and `NutrientBreakdown "Summe"`.
- Footer "Änderungen übernehmen" (disabled while not dirty, busy or saving): `saveGroupDraft` (one transaction:
  kept entries patched only when changed, removed ones soft deleted, added ones new entries of the same group after
  the last `loggedAt`, an entry deleted meanwhile is not revived, the draft goes); false when the group is gone
  (error toast „Den Eintrag gibt es nicht mehr“); success toast „Änderungen übernommen“; closes.
- Leaving with changes: `useBlocker` plus `DiscardDialog apply` ("Übernehmen"); the way to the food search with
  its own `into` is let through.
- Fewer parts: removing down to one is allowed; the diary then shows a plain entry (not for an AI group), the
  page still opens for it.

### Training side

**Storage.** `logTrainings` (`db/entries.ts`) gives rows with the same `group` mark one fresh
`exerciseEntries.groupId`; every entry of a package carries the saved training's `templateId`. There is no own
name field on exercise entries: the title is the saved training's current name (`useTrainingNames` includes
deleted ones), else the sports (`trainingGroupTitle`). Each entry stores `met`, `weightKg` (the weight used at
logging) and `kcal`; typed kcal are recognised by `isAutoTrainingKcal` (no flag). `groupTrainingEntries` needs two
live entries for a package; with one left it is a single row. Steps (`s:<date>`) never have a `groupId`.

**`TrainingGroupRow`** (local in `features/diary/ExerciseCard.tsx`): `SwipeRow` (delete the package through
`removeTrainingsWithUndo`, copy through `copyTrainingToClipboard`) around a `RowButton` (`rowClass`, 56 px,
centred) with `aria-expanded`/`aria-controls`: a tap anywhere toggles; there is no link. Body
`TrainingGroupRowBody` (exported, day image): title, "N Aktivitäten · 75 Min." with a 16 px `IconExpand`, "+N"
in `text-exercise`. Open state is local `useState` (closed again after a visit to an activity). Open: `SubRows`
"Aktivitäten von <Titel>", each part a `SwipeRow` (delete one) around `EntryLink` (`/exercise-entry/$id`,
`subRowClass`). The whole `li` is a `SortableRow` (long press sorts the card, `reorderTrainings` on `loggedAt`).

**`/exercise-entry/$entryId`** (`SportPage`): edits one entry: `DurationField`, intensity (locked for an own
sport), `TrainingKcal` with the entry's own `weightKg` and the MET of the chosen intensity, note; "Änderungen
übernehmen" through `saveExercise` (keeps day, group, saved training); red trash with undo. No save icon for a
part of a package (`canSave = !into && !entry?.groupId`), also when it is the last part left.

**`TrainingLogView`** (`/trainings/$id?date`): rows of `TrainingRow` (one open at a time, `TrainingFields` plus
`TrainingKcal` with the day's weight), X "weglassen" with undo (the last one stays), save icon (active once
something differs) with `SaveTrainingDialog` ("„…“ aktualisieren" preselected or "Als neues Training
speichern"), footer "Eintragen · N kcal".

**`TrainingEditorPage`** (`/trainings/$id`): draft `db/trainingDraft.ts` (`kv` `trainingDraft:<id>`,
`baseUpdatedAt` = the template's `updatedAt`, the same stale and conflict handling as the meal group), name,
`Section "Aktivitäten"` (subtitle total duration) with `TrainingRow removeKind="delete"` (red trash, undo through a
toast whose id is dismissed when the page goes; the last one disabled), "Aktivität hinzufügen" (search with
`into=training:<id>`, only sports listed), "Verbrauch beim aktuellen Gewicht", `DiscardDialog`.

**Weight for burned kcal today.** `useCurrentWeight(date)` (`hooks/data.ts`) is `weightForDay(weights, date)`
(shared `forecast.ts`): the latest weight on or before the date (`weightOn`), but **before the first weigh-in the
earliest weight, i.e. one logged after the day**, undefined without any (callers then take `DEFAULT_WEIGHT_KG`,
75). The write paths:

| Path                                                                                                              | Weight today                                                                                           |
| ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Single activity `/sport/$typeKey?date` (`SportPage`, also a past day)                                             | `useCurrentWeight(date)` ?? 75: the day's weight, with the "earliest after" fallback                   |
| Saved training `/trainings/$id?date` (`TrainingLogView`)                                                          | the same                                                                                               |
| Chips "Zuletzt" (`TrainingSuggestions`)                                                                           | the same                                                                                               |
| Paste and the chip "Wie gestern" (`ExerciseCard` → `logCopiesWithUndo` → `copiesOf`)                              | the same, for the target day; typed kcal kept (`auto`)                                                 |
| "Wie gestern" in the ⋯ menu (`TrainingCardMenu`, weight from `ExerciseCard`)                                      | the same                                                                                               |
| Assistant `logTraining` (`features/assistant/execute.ts`)                                                         | `weightForDay(weights, op.date)` ?? 75, the same rule (a weight set earlier in the turn counts)        |
| Editing `/exercise-entry/$id` (`SportPage`)                                                                       | **the weight stored on the entry** (`entry.weightKg`), not the day's                                   |
| Copy into the clipboard (pin plan block 1 `copySportToClipboard` and friends)                                     | a weight at copy time, but pasting recomputes computed parts with the target day's weight (`copiesOf`) |
| Display only: training search rows, `/trainings` (today), the editor's "Verbrauch beim aktuellen Gewicht" (today) | `useCurrentWeight`, same rule                                                                          |

The mark "Standardgewicht" shows only while logging and only when no weight exists at all
(`currentWeight === undefined` in `SportPage` and `TrainingLogView`). Steps (server import, `/steps/$date`) have
their own rule and are not part of this decision.

**Not involved.** The 20 minute rule only picks the day the add sheet's "Training eintragen" opens; it does not
touch a logged package. Steps stay outside packages and outside the new page.

## Task → building block

| Task                                                     | Building block                                                                                                      | Why                                                                                                                  |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| A diary row that stands for a group and opens its parts  | **new** `GroupRow` (`components/GroupRow.tsx`), from today's meal `GroupRow`                                        | the owner's decision 2: one assembly for both; modelled on the meal row, which already has the wanted behaviour      |
| One opened part of a group                               | **new** `GroupPart` (same file), from `EntryRow` with `subRowClass` and `EntryLink`                                 | both parts lists are the same `SwipeRow` plus a link in `SubRow`; built once, the callers pass the link and the body |
| The closed group row in the day image                    | **new** `GroupRowBody` (same file), the static anatomy `GroupRow` renders                                           | the day image draws the same row (rule "change them there, never in a copy")                                         |
| The remembered open state                                | `lib/expandedGroups.ts` (moved from `features/diary/expandedGroups.ts`)                                             | both rows remember it the same way; a library component may not import a feature                                     |
| "N Zutaten ⌄", the opened list                           | `RowToggle`, `SubRows`, `SubRow`, `subRowClass`: become internals of `GroupRow.tsx` in block 5                      | after that no page can assemble a group row by hand                                                                  |
| The swipe of the row and its parts                       | `SwipeRow` (pin plan block 1), props passed through                                                                 | the one swipe of the app                                                                                             |
| Picture before a package; pin mark                       | `SavedPicture`, `PinMark` (pin plan block 1) through `leading` and `pinned`                                         | already in the library; the pin plan's block 2 sets them                                                             |
| The package page                                         | `Page` (title, back, actions, footer)                                                                               | as `DiaryGroupPage`                                                                                                  |
| Head: trash, save for reuse                              | `Button variant="ghost" size="icon"` with `IconDelete className="text-destructive"`, `IconSaveForReuse`             | as `DiaryGroupPage`, `SportPage`                                                                                     |
| Activities with their fields                             | `Section title="Aktivitäten"` (subtitle duration, `meta` kcal), `TrainingRow` with `TrainingFields`, `TrainingKcal` | the model of `TrainingEditorPage` and `TrainingLogView`; `Section meta` "N kcal" as the training card                |
| Removing an activity                                     | `TrainingRow removeKind="delete"` (red trash, `notify.undo`, last one disabled)                                     | as `TrainingEditorPage`                                                                                              |
| "Aktivität hinzufügen" (F2)                              | `DashedAddButton`                                                                                                   | as `TrainingEditorPage`, "Zutat hinzufügen"                                                                          |
| "Als Training speichern"                                 | `SaveTrainingDialog`                                                                                                | as `TrainingLogView`                                                                                                 |
| Changed on another device; leaving with changes; missing | `ConflictBanner`, `DiscardDialog apply`, `NotFoundPage`                                                             | as `DiaryGroupPage`                                                                                                  |
| Toasts                                                   | `notify.undo`, `notify.success`, `notify.error`                                                                     |                                                                                                                      |

No mockup: the page is the head and footer of `DiaryGroupPage` around the "Aktivitäten" card of
`TrainingEditorPage`; every part has a model in the app. The row is today's meal group row.

## The library building block `GroupRow`

### API

```tsx
/** components/GroupRow.tsx */
export function GroupRow(props: {
  /** The group's id: list ids and the remembered open state (`lib/expandedGroups`). */
  id: string;
  /** The group's page: the name, and the row outside the toggle, is this link. */
  to: LinkProps;
  title: string;
  /** Picture before the title (`MealPhoto` with `PhotoCount`, `SavedPicture size="row"`), 48 px. */
  leading?: ReactNode;
  /** A 16 px sign before the title when there is no picture (`IconCamera` "aus Foto", `IconMealGroup` "Meal"). */
  titleIcon?: ReactNode;
  /** `PinMark` after the title (pin plan block 2). */
  pinned?: boolean;
  /** The toggle's visible words ("3 Zutaten", "2 Aktivitäten · 1 Std. 15 Min."). */
  partsText: string;
  /** What the opened list is called ("Zutaten", "Aktivitäten"): list "Zutaten von Bowl". */
  partsNoun: string;
  /** Right column: `MacroSummary` (food) or the kcal "+420" (training). */
  value: ReactNode;
  /** `SwipeRow` props of the head (delete the group, copy it, pin it, `disabled` while a drag runs). */
  swipe: Omit<SwipeRowProps, 'children'>;
  /** Wraps the head only (the meal's `DraggableRow`); the training card wraps the whole `li` itself. */
  wrapHead?: (head: ReactNode) => ReactNode;
  /** The parts, each a `GroupPart`. */
  children: ReactNode;
}): JSX.Element;

/** One opened part: `SubRow` > `SwipeRow` > link with `rowClass` and `subRowClass`. */
export function GroupPart(props: {
  to: LinkProps;
  swipe: Omit<SwipeRowProps, 'children'>;
  children: ReactNode; // EntryRowBody, ExerciseRowBody
}): JSX.Element;

/** The anatomy without links and toggle (day image, `GroupRow` itself). */
export function GroupRowBody(props: {
  leading?: ReactNode;
  titleIcon?: ReactNode;
  title: ReactNode;
  pinned?: boolean;
  parts: ReactNode;
  value: ReactNode;
}): JSX.Element;
```

`SwipeRowProps` is exported from `components/SwipeRow.tsx` (block 1 adds the export if the pin plan has not).

### Anatomy (today's meal row, unchanged for meals)

- Row: `rowWithLinkClass relative min-h-19 w-full items-start select-none` (76 px, content at the top: the
  toggle's area needs the room under the line). A package becomes 76 px high as well (today 56 px).
- `leading` (48 px) or `titleIcon` before the title; the title is the `Link` with `truncate after:absolute
after:inset-0 focus-visible:outline-none`; `PinMark` after it when `pinned`.
- Parts line: `RowToggle` with `partsText` and the turning `IconExpand size-3.5`, label "<partsText> von
  <title>", `aria-controls` "group-parts-<id>". Its tap area (`before:`) runs from the line's top to the row's
  bottom and is as wide as the toggle's words, at least 72 px (today `w-18` from the line's start; "2 Aktivitäten
  · 1 Std. 15 Min." is wider than 72 px, so the area follows the words: the owner's "only the area at the
  chevron"). Everything else of the row, the picture included, is the link.
- `value` in the right column, top aligned like today.
- Open: `SubRows` (`id` "group-parts-<id>", label "<partsNoun> von <title>") with the `GroupPart` children.
- Open state inside the component: `useState(() => readExpanded().has(id))`, `setGroupExpanded` on toggle. Both
  rows now remember it per session (today only meals).

### Users

- Meal (`MealCard.tsx` `DiaryRows`): `to` `/diary-group/$groupId?date`, `leading` photo or `titleIcon`, `partsText`
  `fmtIngredients(n)`, `partsNoun` "Zutaten", `value` `NutrientSummary`, `wrapHead` `MaybeDraggable`, parts
  `GroupPart` with `EntryRowBody` (link `/entry/$id` or `/quick-add`). Accessible names stay exactly as today ("2
  Zutaten von Bowl", list "Zutaten von Bowl", "Bowl löschen"), so the meal E2E specs pass unchanged.
- Training (`ExerciseCard.tsx`): `to` `/diary-training/$groupId?date`, `title` `trainingGroupTitle`, `partsText`
  `activitiesLabel(entries)`, `partsNoun` "Aktivitäten", `value` the "+N" kcal span (`tabular font-semibold
text-exercise`), no `wrapHead` (`SortableRow` stays around the `li`), parts `GroupPart` with `ExerciseRowBody`
  (link `/exercise-entry/$id`).
- Day image (`share/DayShareImage.tsx`): `GroupRowBody` for both (closed, its `parts` the plain text).

### Gallery, lookup table, tests

- Gallery `/design`, section of the rows: piece "GroupRow, GroupPart" with a meal example (placeholder photo,
  "Bowl", "3 Zutaten", macros) and a training example ("Push Day", "2 Aktivitäten · 1 Std. 15 Min.", "+420"), both
  with two parts, swipe delete and copy (`notify`), links to `/design`. The pieces "RowToggle" and "SubRows,
  SubRow" go in block 5 (internals then). `GroupRowBody` shown static under them.
- Lookup table (`docs/design-system/rows-and-lists.md`, index in `docs/design-system.md`): a new row "A diary row for entries logged together (a meal
  group, a training package)": `GroupRow` with `GroupPart`; the day image `GroupRowBody`; never a `RowButton` that
  toggles, a hand-placed chevron, `RowToggle`/`SubRows` in a page. Row "N Zutaten ⌄ inside a row" goes (block 5).
- `test/group-row.test.tsx` (new): the title is a link to `to`; a click on the toggle opens and closes without
  following the link (`aria-expanded`, list name "<noun> von <title>"); the open state survives a remount
  (`sessionStorage`) and is per id; `PinMark` only with `pinned`; `wrapHead` wraps the head and not the parts;
  `swipe` props reach `SwipeRow` (labels of the hidden copy button); `GroupPart` links its body with
  `subRowClass`.
- `test/design-system-coverage.test.ts`: passes once the lookup row and the gallery piece exist.

### Lint consequence

- Block 5 moves `RowToggle`, `SubRows`, `SubRow` and `subRowClass` into `GroupRow.tsx` without exporting them
  (`SubRows.tsx` is deleted, `RowToggle` leaves `tappable.tsx`). No page can import the parts of a group row any
  more.
- New guard in page files (block 5): importing `IconExpand` from `components/icons` ("A row that opens its parts
  is GroupRow; a row that opens its fields ItemRow expanded or RowArrow. See docs/design-system.md"). After block
  4 no page file uses it; a `RowButton` with a hand-placed chevron is then impossible without breaking a rule.
  Pinned in `test/lint-guards.test.ts`.
- Not guarded: the stretched link (`after:absolute after:inset-0`), because `StepsRow` and `PendingAnalysisRow`
  use it for rows that are no groups; `RowButton` with `aria-expanded`, because `TrainingRow` (rows that open their
  fields) needs it.
- `MealCard.tsx` keeps `rowClass` for `EntryRow` (single entries), `ExerciseCard.tsx` for `EntryLink` (single
  trainings); the `rowWithLinkClass` exception of both goes once neither uses it (check in block 5 and shrink
  `DIARY_ROWS` in `eslint.config.js` accordingly).

## Weight of the day (F3, block 2)

### One function

- Shared, pure (`packages/shared/src/exercise.ts`, next to `trainingKcal`):
  `trainingWeight(weights: readonly WeightPoint[], date: ISODate): { kg: number; standard: boolean }` =
  `weightOn(weights, date)` (latest on or before the date); none: the earliest weighing after the day (as
  `weightForDay` today, closer to the truth than 75 kg), `standard: false`; only without any weighing
  `{ kg: DEFAULT_WEIGHT_KG, standard: true }`. Built on `weightForDay`. The callers pass live weights only (`weightEntries` without tombstones).
- Its two doors, both thin: `useTrainingWeight(date)` in `hooks/data.ts` (on `useWeights`; undefined while
  reading) for pages, and `readTrainingWeight(db, date)` in `db/entries.ts` (no `@/`; reads `weightEntries` inside
  the caller's transaction) for write functions that compute themselves (the package save).
- `weightForDay` and `useCurrentWeight` stay for what is not training kcal (profile, goals, `CompleteDayPage`,
  forecasts), unchanged.

### Every path uses it

| Path                                                                                         | Change                                                                                                                                                                                                                                   |
| -------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SportPage` logging (`/sport/$typeKey?date`)                                                 | `useTrainingWeight(date)` instead of `useCurrentWeight(date)`                                                                                                                                                                            |
| `SportPage` editing (`/exercise-entry/$id`)                                                  | while duration and intensity equal the entry's, the entry's stored `weightKg` and `kcal` show and stay; once one of them changes, `trainingWeight` of the entry's day; saving without such a change writes neither `weightKg` nor `kcal` |
| `TrainingLogView`, `TrainingSuggestions`                                                     | `useTrainingWeight(date)`                                                                                                                                                                                                                |
| `ExerciseCard` (paste, chip "Wie gestern"), `TrainingCardMenu`                               | `useTrainingWeight(date)` passed as `weightKg` (target day)                                                                                                                                                                              |
| Assistant `logTraining` (`execute.ts`)                                                       | `trainingWeight(weights, op.date).kg` instead of `weightForDay(...) ?? DEFAULT_WEIGHT_KG`                                                                                                                                                |
| Package page "Änderungen übernehmen"                                                         | `saveTrainingGroupDraft` reads `readTrainingWeight(db, draft.date)` in its transaction for changed activities                                                                                                                            |
| Package page "Aktivität hinzufügen" (block 6)                                                | the same day's weight for the added activity                                                                                                                                                                                             |
| Display: training search rows, `/trainings`, the editor's "Verbrauch beim aktuellen Gewicht" | `useTrainingWeight` (of the shown day, or today), so a displayed number is what logging would write                                                                                                                                      |

"Editing the entry" means changing duration or intensity (the inputs of the computation). A note only edit keeps
`weightKg` and `kcal`; typed kcal are never recomputed. Nothing recomputes existing entries when a weight is added,
changed or deleted later (no migration, no background job): their stored `weightKg` and `kcal` are final until the
entry itself is edited.

### "Standardgewicht"

- The mark sits at `TrainingKcal` exactly when no weight exists at all (`standard`), as today: while logging
  (single activity, saved training) and, new, on the two edit pages for an activity whose duration or intensity
  was changed.
- An entry logged before the first weighing stores that later weighing; editing it recomputes with the same rule,
  so with the earliest weighing after its day (or one logged meanwhile on or before it), never with 75 kg while any
  weight exists. Nothing is recomputed when the first weight is logged later.

### Behaviour change in `docs/features/trainings.md` terms

- "Calories come from MET values and the current body weight" becomes: from MET values and the weight of the
  entry's day (the latest weight on or before it; before the first weighing the earliest one after it; without
  any weight the standard 75 kg with the mark "Standardgewicht"), fixed when the entry is written.
- `/exercise-entry`: a changed duration or intensity computes with the weight of the entry's day, no longer with
  the weight stored at logging; an unchanged entry keeps its kcal.
- A weight entered or corrected later never changes logged trainings.
- Logging, pasting, "Wie gestern", chips and the assistant compute as before (the same rule); "Standardgewicht"
  now also shows on `/exercise-entry` and the package page for a changed activity when no weight exists at all.

### Tests (block 2)

- shared `trainingWeight`: a weight on the day (that one, `standard` false); only earlier ones (the latest of
  them); one earlier and one later (the earlier); only later ones (the earliest of them, `standard` false); none
  (75, `standard` true); two on the same date resolved like `weightOn`. `weightForDay` tests unchanged.
- `readTrainingWeight` with a tombstone weight (ignored) and inside a transaction.
- `SportPage` editing (vitest with fake db): unchanged duration and intensity, saving keeps `weightKg` and `kcal`;
  a changed duration with a weight logged on the entry's day after logging computes with it; typed kcal stay; a changed
  duration on a day before the first weighing computes with that weighing, not 75 kg; the mark shows for an edited
  entry only when no weight exists at all.
- `logCopiesWithUndo` on a past day with a weight before it and one after it: the earlier one is stored.
- `assistant-execute.test.ts` (unchanged behaviour, now through `trainingWeight`): a training on a day before the
  first weighing stores that weighing; without any weight 75 kg.

## The package page

### Route

`/diary-training/$groupId`, search `{ date }`, in `app/router.tsx` next to `diaryGroup`, with the same validator:
`{ date: dateParam(s.date) ?? today() }`. The date is always present, so there is no optional key and no
`clean()`; an optional key added later goes through `clean()` like every other route. Component
`DiaryTrainingPage` in `features/diary/DiaryTrainingPage.tsx` (beside `DiaryGroupPage`), lazy like it. Added to
`apps/web/e2e/routeList.ts` (`/diary-training/seed-xg-1?date=<today>`, the seeded package of `routeSeed.ts`).

### States

- Reading: live queries for the package's entries (`trainingGroupEntries`), the saved training (`templateId` of
  the first entry, also a deleted one), the draft, the own sports (`exerciseTypes`), the settings. `null` while any
  reads.
- No live entry: `NotFoundPage title="Training" what="Eintrag nicht gefunden"` (deleted here or elsewhere).
- One entry left: the page still edits it (as the meal page does); the diary shows it as a single row.
- Stale draft without own changes: dropped (effect), nothing rendered meanwhile. Stale with changes:
  `ConflictBanner` above the card ("Neu laden" clears the draft, "Meine Änderungen behalten" rebases
  `baseUpdatedAt`). The form is keyed `${groupId}:${draft ? draft.baseUpdatedAt : version}` and mounted with
  `initial` (React Compiler rule).

### Layout and actions

- `Page title` = `trainingGroupTitle(templateId, entries, names)` (the saved training's current name, else the
  sports); `back="/"`, `withTabBar={false}`.
- Head: [`IconSaveForReuse` "Als Training speichern"] [red `IconDelete` "Training löschen"]. The pin plan's block
  2 adds the header pin here (see "For the pin plan").
- `Section title="Aktivitäten"`, `subtitle` the total duration (`formatDuration`), `meta` the total "N kcal" of the
  draft. Inside, one `TrainingRow` per activity (`removeKind="delete"`, label „„<Sport>“ entfernen“, disabled while
  one is left), one open at a time, the first open at the start (after "Aktivität hinzufügen" the new one); in it
  `TrainingFields` (duration, intensity locked for an own sport or a deleted one, note) and `TrainingKcal`
  (an unchanged activity shows its stored kcal; a changed one computes from its MET and the weight of the
  package's day, `useTrainingWeight(date)`; typed kcal kept; marks "Standardgewicht" for a changed activity
  computed with the standard weight and "nicht angerechnet" when the setting is off).
  `changed` is not shown (no saved values to compare with on a logged entry, as on `/exercise-entry`).
- Under the rows "Aktivität hinzufügen" (`DashedAddButton`, block 6).
- Footer "Änderungen übernehmen" (`Button size="lg"`, disabled while not dirty, not valid (a duration field without
  a valid value, a refused own kcal) or busy; `useSubmitting`).
- Removing an activity: from the draft, `notify.undo(„„<Sport>“ entfernt“)` puts it back at its place; the toast
  id is dismissed when the page goes (as `TrainingEditorPage`).
- Delete (trash): `clearTrainingGroupDraft`, `removeTrainingsWithUndo(db, entries, „„<Titel>““)` (one transaction,
  undo restores exactly these), `goBackOr` to the diary of `date`.
- "Als Training speichern": `SaveTrainingDialog`, `existing` only while the saved training exists and is not
  deleted (then "„…“ aktualisieren" preselected), `defaultName` the title. `saveTrainingGroupAsTraining`, toast
  „„…“ gespeichert“ (as the meal group page), the page closes.
- "Änderungen übernehmen": `saveTrainingGroupDraft`, false gives `notify.error('Den Eintrag gibt es nicht mehr')`,
  else `notify.success('Änderungen übernommen')`, the page closes (`goBackOr`).
- Leaving with changes: `useBlocker` with `DiscardDialog apply` (`canSave` = valid); the way to the training search
  with this package's `into` passes (block 6).

### Data functions (`db/trainingGroupDraft.ts`, no `@/` imports)

```ts
export interface TrainingGroupDraftItem {
  /** The entry it edits; null for an activity added on the page. */
  entryId: string | null;
  typeKey: string;
  /** The sport's name as the entry stores it (`ExerciseEntry.name`). */
  name: string;
  minutes: number | null; // null while the field holds no valid duration
  intensity: Intensity;
  /** MET of sport and intensity; set by the page when the intensity changes (a deleted sport keeps the entry's). */
  met: number;
  /** The entry's stored `weightKg` and `kcal` (null for an added activity): kept while minutes and intensity are unchanged. */
  stored: { weightKg: number; kcal: number } | null;
  note: string;
  /** Typed kcal (`isAutoTrainingKcal` false at the start); null = computed. */
  own: number | null;
}
export interface TrainingGroupDraft {
  groupId: string;
  date: ISODate;
  items: TrainingGroupDraftItem[];
  /** `groupVersion` of the entries the draft started from. */
  baseUpdatedAt?: number;
}
```

- `trainingGroupEntries(db, groupId, date)`: live, non-steps entries of the group on its day, by `loggedAt`.
- `draftFromTrainingEntries(entries)`, `isTrainingGroupDirty(draft, entries)`,
  `isTrainingGroupDraftStale(draft, entries)` (with `groupVersion` from `db/groupDraft.ts`, its parameter widened
  to `{ updatedAt: number }`), `read`/`write`/`clearTrainingGroupDraft` (`kv` `trainingGroupDraft:<groupId>`).
- `itemKcal(item, dayKg)`: `own` when typed; the stored kcal while minutes and intensity equal the entry's;
  else `trainingKcal(met, dayKg, minutes)` (pure, shared by page and save; `dayKg` from `trainingWeight`).
- `saveTrainingGroupDraft(db, draft): Promise<boolean>`: one transaction over `exerciseEntries`, `outbox`, `kv`.
  The transaction also reads `weightEntries` (`readTrainingWeight(db, draft.date)`, F3). Kept entries:
  `patchRecord` only when minutes, intensity, note or the typed kcal differ. A changed duration or intensity
  writes `minutes`, `intensity`, `met`, `weightKg` (the day's) and `kcal: itemKcal(item, dayKg)`; a note only
  change writes the note alone; an unchanged entry is not written (no rounding drift, F3: fixed once written). An item whose entry was deleted meanwhile is skipped (a deletion is never undone from a draft).
  Entries missing from the draft: `deleteRecord`. Added items (block 6): `saveRecord` with the day's weight, the group's
  `groupId`, `templateId`, `date`, `loggedAt` right after the package, then the day's order renumbered like
  `reorderTrainings` (extract its renumbering into a function both use). Clears the draft. False when no live
  entry is left. Throws for an empty draft.
- `saveTrainingGroupAsTraining(db, draft, { mode, name }): Promise<string | null>`: the same transaction plus
  `exerciseTemplates`. `update` while the saved training exists and is live: `updateTraining` with the draft's
  items (name kept, pin and photo untouched); `new`, or `update` of one deleted meanwhile: `saveTraining` (unpinned,
  no photo) and every entry of the package gets the new `templateId`. Items as `TrainingItem` (`typeKey`,
  `typeName` = `name`, `minutes`, `intensity`, `note`). Returns the saved training's id, null when the package is
  gone.
- Shared with `SportPage`: the type of an entry (built-in, own sport, or a deleted own sport from the entry's name
  and MET) moves from `SportPage` into `features/exercise/training.ts` as `entryTypeOption(entry, customTypes)`; the
  page uses it to resolve each row's `TypeOption` and the MET on an intensity change.

Only `saveRecord`, `patchRecord`, `deleteRecord` write; each action is one Dexie transaction; no schema change, no
new synced field, nothing for `docs/sync.md`.

### What "Änderungen übernehmen" recomputes

For each activity whose duration or intensity changed and whose kcal are computed: `trainingKcal(met, kg,
minutes)` with the MET of the chosen intensity and `kg` the weight of the package's day (`trainingWeight`, F3; the
same rule as `/exercise-entry` after block 2); `weightKg` is stored with it. Typed kcal stay as typed. Untouched
activities and note only changes keep `weightKg` and `kcal`. The day's totals, the week strip and the
reports follow through the live queries as after any edit.

### Saved training deleted or changed meanwhile, another device

- The package lives on its entries: it stays editable when its saved training was changed or deleted. The title
  follows the training's current name (deleted ones included).
- Changed meanwhile: no effect on the page; "aktualisieren" replaces the training's activities with the page's.
- Deleted meanwhile: the dialog offers only a new training (no "aktualisieren"); a deletion is never undone from
  the page. A sport deleted meanwhile: the activity keeps its name and MET (intensity locked), as on
  `/exercise-entry`; saved into a training it stays an activity of that sport (the log view already leaves out and
  names missing sports).
- Another device changes, deletes or adds an entry of the package: `groupVersion` moves; an untouched draft is
  dropped and the page shows the new values; one with changes shows `ConflictBanner`. The whole package deleted
  elsewhere: `NotFoundPage`; saving a draft then answers "Den Eintrag gibt es nicht mehr".

## Meals and trainings: what differs and why

### Inherent (stays)

1. The parts: an ingredient is a `MealItemCard` with the amount editor; an activity is a `TrainingRow` with
   duration, intensity and kcal, one open at a time. Each is the model its log view and editor already use.
2. The value column: macros in the appearance setting's form against the blue "+N" kcal.
3. The parts line: "N Zutaten" against "N Aktivitäten · 75 Min." (duration is what a package is about).
4. No name field on the package page: exercise entries have no own name; the title is the saved training's name
   (F1).
5. No photos, no "Neu analysieren", no total amount, no nutrient summary on the package page; instead the card's
   subtitle (duration) and meta (kcal).
6. kcal follow MET, minutes and the weight of the day (food follows grams and values per 100 g).
7. Dragging: a meal group moves to another meal (only its head is dragged); a package sorts within the training
   card (the whole `li` with its parts). Hence `wrapHead`.
8. A group of one AI entry stays a group (photo, name); a package of one activity is a single row (no own name or
   photo to keep).
9. The dialogs: `SaveMealDialog` against `SaveTrainingDialog` (same choice, own words).
10. The picture: meal photo or the small sign before the name; a package shows the saved training's picture once
    the pin plan's block 2 sets it, else nothing.

### Accidental (goes)

1. A tap on the package row expands it; on a meal group it opens the page. Both open the page; only the toggle
   expands.
2. The package has no page; its activities can only be changed one by one on `/exercise-entry`.
3. Two anatomies: 56 px `RowButton` centred with a 16 px inline chevron against 76 px top aligned with `RowToggle`.
   One anatomy (the meal's).
4. The open state: kept per session for meals, lost after every visit for packages. Both kept.
5. A package can be deleted only by the swipe (no visible second way, against the design system's rule); the meal
   group has the trash on its page. The package page brings the trash.
6. A logged package cannot be saved as a training; a logged meal group can be saved as a meal.
7. A lone part left of a package (displayed as a single row) still has no save icon on `/exercise-entry`
   (`canSave = !entry.groupId`). Block 5 changes it to "no other live entry of its group".
8. Docs: `docs/design-system.md` names `TrainingGroupRow` as a `RowButton` row and "Alle N Aktivitäten löschen" as a
   lone action row (the row was removed before this plan); decision V12 of
   `docs/plans/2026-12-designsystem-umstellung.md` still lists that row.

9. Removing an ingredient on the meal group page, in the meal editor and in the AI review (`ReviewStep.tsx`, the
   ingredient's trash) has no undo, while the training editor (and this page) gives one; the design system asks for
   undo on both. Block 7 (F4).
10. Two weight rules for one training: logging takes the day's weight (or the earliest later one before the first
    weighing), editing on `/exercise-entry` the stored one. Block 2 (F3): one rule, the weight of the entry's day.

Left as it is: the meal group page says „„…“ gespeichert“ for both save modes, `TrainingLogView` says
„„…“ aktualisiert“ for an update; this page follows the meal group page.

## For the pin plan (to be taken over by whoever runs its blocks 2 and 4)

Not edited here (another session owns that plan); its block sessions should read this list:

- Block 2 (diary): `pin`, `pinned` and `leading` (`SavedPicture`) go through `GroupRow`/`GroupPart` props once for
  both rows; the header pin (`PinToggleButton`) also on `/diary-training` (pins the package's saved training; a
  deleted one: the `PinSource` that restores it), next to the one on `/diary-group`.
- Block 4 (training): the activity rows of `/diary-training` are `TrainingRow`s like the editor's: they get copy and
  pin (the sport) the same way; add the page to its table "Every list of the app".
- Its copy functions that take a `weightKg` (`copySportToClipboard`, `copySavedTrainingToClipboard`,
  `copyActivityToClipboard`) get it from `useTrainingWeight` (F3); pasting already recomputes computed parts with
  the target day's weight.

## Tests and checks

- vitest, block 2 (weight of the day): as listed in "Weight of the day", "Tests (block 2)".
- vitest, new: `test/group-row.test.tsx` (block 1), `test/training-group-draft.test.ts` (block 3: draft from
  entries with own kcal and stored values detected; dirty and stale; save patches only changed entries, recomputes
  computed kcal of an activity with changed duration or intensity with the weight of the package's day (a weight
  logged on that day after the package counts; with an earlier one, a later one does not; only a later one: that
  one; none: 75 kg) and the new MET and
  stores that `weightKg`; a note only change keeps `weightKg` and `kcal`; keeps typed kcal, tombstones removed
  ones, skips an entry deleted meanwhile, returns false for a gone package, writes nothing when it throws; save as
  training: update of a live one (pin and photo untouched), update of a deleted one creates a new one, new one
  attaches `templateId` to every entry; `entryTypeOption`), `test/diary-training-page.test.tsx` (block 4: not
  found, conflict banner and stale drop, button states, trash with undo, dialog with and without `existing`,
  removal with undo, last row not removable, "Standardgewicht" at a changed row only when no weight exists at all).
- vitest, changed: `test/diary-training-group-row.test.tsx` (block 5: the title is a link to
  `/diary-training/$groupId` with the date; the toggle "2 Aktivitäten · 1 Std. von Krafttraining · Dehnen" opens the
  list; the row itself is no button any more; parts still link to `/exercise-entry`), `test/lint-guards.test.ts`
  (the `IconExpand` guard), `test/design-system-coverage.test.ts` (rows and pieces), tests that render
  `MealCard`/`ExerciseCard` and query the old row.
- vitest, block 6: into parsing of `tgroup:`, `addActivityToTrainingGroup` (day's weight, draft started from the
  entries, false for a gone package), the day renumbered after saving an added activity.
- vitest, block 7: removing an ingredient on the meal group page, in the meal editor and in the AI review gives
  „„<Name>“ entfernt“ with "Rückgängig", which puts it back at its place in the newest draft (also after further
  edits); a toast that outlives the page writes nothing.
- E2E: `e2e/diary-training.spec.ts` lines 249 to 253 (`pkg` button with `aria-expanded`): the toggle by its new
  name, then a tap on the title opens `/diary-training`; new steps there: change a duration, "Änderungen übernehmen",
  the row shows the new total; trash and "Rückgängig"; "Als Training speichern" with "„Gym-Besuch“ aktualisieren";
  block 6: "Aktivität hinzufügen" adds one, the package shows 3 Aktivitäten. The swipe delete of the package (lines
  258 to 266) stays. Block 2: a training logged on a past day before the first weighing computes with that weighing
  (no "Standardgewicht"); editing its duration on `/exercise-entry` keeps that weight. Meal specs that use "N Zutaten von …" (`meals-unified`, `meals-goals`, `day-meals`,
  `diary-training` lines 600 to 670) pass unchanged after block 1. `routes.spec.ts` covers the new route through
  `routeList.ts`; `design-system.spec.ts` measures the gallery piece; `share-day.spec.ts` still passes with
  `GroupRowBody`.
- Every block: `pnpm lint`, `pnpm typecheck`, `pnpm test`, the named E2E specs (`pnpm --filter @ft/web e2e -- …`),
  and a touch test of the row on the phone width before the owner's acceptance.

## Docs to update (with the block that changes the behaviour)

- `docs/design-system/rows-and-lists.md` (and the index of `docs/design-system.md`): new lookup row
  `GroupRow`/`GroupPart`/`GroupRowBody` (block 1); in block 5 the row "N Zutaten ⌄ inside a row" goes, the entry "A
  row that opens a page" ("A `Link` with `rowWithLinkClass` only for diary rows…") names `GroupRow`
  for group rows, the entry "A row that does something on the page" loses "Alle N Aktivitäten löschen" and `TrainingGroupRow`, the `ItemList` note ("as
  `SubRows`") names `GroupRow`, "Enforced" (`docs/design-system/checks.md`) gets the `IconExpand` guard and the shrunk exceptions; "Words": adding
  activities also on a logged package (block 6); row "Removing a part": the meal editors' trash with undo (block 7).
- `.claude/skills/design-system/SKILL.md`: the same rows.
- `docs/features/diary.md` "Rows and groups": the group row is the library's `GroupRow` (meals and packages alike);
  the day image line names `GroupRowBody` (blocks 1 and 5); "Diary group editor": removing an ingredient with undo
  (block 7).
- `docs/features/trainings.md`: the intro sentence and "Own kcal" with the weight of the day, the behaviour
  changes of "Weight of the day" and the mark "Standardgewicht" (block 2); "Diary training card": a package opens its
  page, the toggle opens the parts; new section "Logged package `/diary-training/$groupId?date`" (blocks 4 and 5);
  `/exercise-entry` save icon for a lone part and recomputation only on a changed duration or intensity (blocks 2
  and 5); "Aktivität hinzufügen" with `into=tgroup:<id>` (block 6).
- `docs/features/meals-and-foods.md` and `docs/features/ai-analysis.md`: removing an ingredient with undo (block 7).
- `docs/plans/2026-12-designsystem-umstellung.md`: V12 and the row `ExerciseCard.tsx:276` marked "superseded
  2026-12-20 by `2026-12-trainingspaket-seite.md`: the package's second way is the trash on its page" (block 5).
- Status line of this plan after each block.

## Blocks

Order relative to the pin plan: **after its block 1, before its block 2** (and not in parallel with its block 4).
Block 1 of the pin plan builds `SwipeRow`, `PinMark` and `SavedPicture`, which `GroupRow` passes through, and moves
the diary rows onto `SwipeRow`; starting earlier would rewrite the same two files twice in parallel. Its block 2
puts pins, pin marks and pictures on exactly these rows and a header pin on both group pages: after these blocks it
does that once in `GroupRow` and finds the package page in place, instead of changing two local rows that are about
to disappear. Its block 4 changes `TrainingRow`, `SportPage` and `TrainingLogView`, which blocks 2 to 6 here touch.
Blocks 1 and 2 here are independent of each other (either may go first); block 3 needs block 2.

Each block is one fresh session, ends with its checks, a docs update of its area and one commit (only when the owner
asks for commits).

1. **Library `GroupRow`, meal row on it.** `components/GroupRow.tsx` (`GroupRow`, `GroupPart`, `GroupRowBody`),
   `lib/expandedGroups.ts` (moved), `SwipeRowProps` export, gallery piece, lookup row, `test/group-row.test.tsx`.
   `MealCard.tsx`: the local `GroupRow` and the part rows of a group go, `DiaryRows` uses the library; the exported
   `GroupRowBody` of `MealCard.tsx` goes, `DayShareImage` uses the library's. Behaviour, sizes and accessible names
   of the meal row identical (check with the meal E2E specs and a screenshot before and after at 390 px).
   Training row untouched (`RowToggle`, `SubRows` stay exported for it). Checks: lint, typecheck, test,
   `e2e -- design-system meals-unified meals-goals day-meals diary-training share-day`.
2. **Weight of the day (F3).** Shared `trainingWeight`, `useTrainingWeight` (`hooks/data.ts`),
   `readTrainingWeight` (`db/entries.ts`); every path of the table "Every path uses it" switched (`SportPage`
   logging and editing, `TrainingLogView`, `TrainingSuggestions`, `ExerciseCard`, `TrainingCardMenu`,
   `execute.ts`, the display rows of search, `/trainings` and the editor); `SportPage` editing keeps `weightKg`
   and `kcal` without a changed duration or intensity; the mark "Standardgewicht" from `standard`. Tests of
   "Tests (block 2)". Docs `trainings.md`. Checks: lint, typecheck, test, `e2e -- diary-training assistant`.
3. **Package data.** `db/trainingGroupDraft.ts` (on `readTrainingWeight`), `groupVersion` widened,
   `entryTypeOption` in `features/exercise/training.ts` (used by `SportPage`), the renumbering helper extracted
   from `reorderTrainings`, `test/training-group-draft.test.ts`. Checks: lint, typecheck, test.
4. **The page.** `features/diary/DiaryTrainingPage.tsx`, route in `app/router.tsx`, `routeList.ts` entry,
   `test/diary-training-page.test.tsx`, `docs/features/trainings.md` section. Reachable by URL only until block 5.
   Checks: lint, typecheck, test, `e2e -- routes`.
5. **The training row.** `ExerciseCard.tsx` on `GroupRow`/`GroupPart` (title link to the page, toggle at the
   chevron), `TrainingGroupRow` and `TrainingGroupRowBody` go, `DayShareImage` uses `GroupRowBody`; `RowToggle`,
   `SubRows`, `SubRow`, `subRowClass` become internals of `GroupRow.tsx` (gallery pieces and lookup rows replaced),
   the `IconExpand` guard and its pin in `lint-guards.test.ts`, `DIARY_ROWS` shrunk where possible; `SportPage`
   save icon for a lone part; tests and `diary-training.spec.ts` as above; docs (design system, skill, diary,
   trainings, V12 superseded). Checks: lint, typecheck, test, `e2e -- diary-training design-system routes
share-day`.
6. **"Aktivität hinzufügen" (F2).** `lib/into.ts` kind `{ kind: 'trainingGroup'; groupId }` (`tgroup:<id>`),
   `trainingIntoParam`/`trainingTarget` accept it, `openTarget` opens the page; the training search lists only
   sports with the title "Zu „<Titel>“ hinzufügen"; `SportPage` "Hinzufügen" appends through
   `addActivityToTrainingGroup(db, groupId, date, item)` (the day's weight through `trainingWeight`, starting a
   draft from the entries when there is none; false when the package is gone) and returns with `returnFromInto`;
   the page's `DashedAddButton` and its blocker let that way through; save writes added entries and renumbers the
   day. Tests as above, E2E one added activity. Docs: trainings, design system "Words".
7. **Undo when an ingredient is removed (F4).** The meal group page (`DiaryGroupPage`), the meal editor
   (`MealEditor`) and the AI review (`features/ai/ReviewStep.tsx`, the trash of `ReviewRow`, today
   `commitRows(...filter)` without undo) remove through `notify.undo(„„<Name>“ entfernt“)`, as
   `TrainingEditorPage` does: the newest draft in a ref, the item put back at its index on undo, the toast id
   dismissed when the page goes (no write after leaving). Tests of block 7 above; docs as listed. Checks: lint,
   typecheck, test, `e2e -- meals-goals meals-unified`.

## Open questions for the owner

None. F1 to F4 were decided on 2026-12-20 (section "Decisions").
