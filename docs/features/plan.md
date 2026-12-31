# Week plan

What is going to be eaten: saved meals, ingredients and notes in the meals of the coming days. A planned dish is logged
into the diary with one tap, and the ingredients of the open dishes go onto a shopping list. "Wochenplan" in the UI, `planEntries` in code.

This file covers the data half: the functions a page is built with. Plan of the stage:
[`../plans/2026-12-desktop-stage-3-to-6.md`](../plans/2026-12-desktop-stage-3-to-6.md).

## Data

One synced table, `planEntries` (`planEntrySchema`), one record per planned thing:

| Field              | Meaning                                                                                                    |
| ------------------ | ---------------------------------------------------------------------------------------------------------- |
| `date`             | the day                                                                                                    |
| `slot`, `mealName` | the meal: the index of a standard meal with `mealName` null, or an own meal by its name (`OWN_PLAN_SLOT`)  |
| `mealId`, `items`  | what it is: a saved meal, or one portion of ingredients; both null: a note. With both, `items` count       |
| `name`             | the text of a note, the name of the ingredients, or the name the saved meal had, while it is not here yet  |
| `portions`         | how many portions of it; 1 for a note                                                                      |
| `position`         | the order within the meal of the day, like the entries of a shopping list                                  |
| `loggedAt`         | when it was put into the diary; null: not yet                                                              |

- A standard meal is planned by its index, so renaming it in the settings renames it in the plan. An own meal is its name.
  An own name that is a standard meal's now is that meal (`planMealOf`, `samePlanMeal`): never two rows of one name.
- A saved meal is planned by reference: changed later, the plan shows it changed. A deleted one stays readable from its
  tombstone (`mealDeleted`), also after "Endgültig löschen". Foods count as they are now (`withCurrentFood`).
- Nothing is planned before today: `addPlanned` leaves such dishes out and says how many (`skipped`), `movePlanned` refuses.
- No trash: a planned entry is taken back with "Rückgängig" or planned again.

## Interface

Writes and reads are only in `db/plan.ts`; pages never call `saveRecord` on the table. Every write is one transaction and
returns a `Change` for one toast (`notifyChanged(db, what, change, …)`), empty when nothing changed. `today` is `useToday()` / `today()`
of `lib/day.ts`.

Hooks (`hooks/plan.ts`), undefined while reading: `usePlan(from, to)`, `usePlanDay(date)`, `usePlanShopping(listId, days, today)`.

- `PlannedEntry`: `entry` (the record), `kind` (`meal`, `items`, `note`, `missing`: a saved meal this device does not have),
  `name`, `mealName`, `items` (one portion), `nutrients` (all portions), `mealDeleted`, `logged`. Helpers: `isPlanDish`,
  `isPlanOpen(p, today)`; the sum of a day is `sumPlanned(list)` (shared), without the logged ones: those are in the diary.
- `usualEatenAt(db, place)` orders a planned meal among those of the diary.
- `addPlanned(db, dishes, { today })` → `{ change, ids, skipped }`.
- `movePlanned(db, ids, { grabbed, to, before, copy }, { today })` → `{ change, ids }`, or null for the past. Several from one
  meal all go into the new one; from different meals each keeps its own and all move by the same number of days.
- `changePlannedPortions(db, id, { by } | { to })`: steps count from what is stored and stop at `MIN_PLAN_PORTIONS`. Grams:
  `to: planPortionsFor(items, grams)`.
- `renamePlanNote`, `deletePlanned`, `clearPlan(db, from, to, { today })` (only what is open).
- Copying: `copyPlanDays(db, { from, days, to }, { today })` for a day or a week. To keep a copy and place it later:
  `copyOfDays` or `copyOfChosen` → `CopiedDish[]`, then `addPlanned(db, placeCopied(dishes, date, meal?), …)`. Both take
  what was eaten as well, each in its meal; what is planned and logged is not taken twice.
- The clipboard of the app: `copyPlannedToClipboard(db, ids, name?)` (the diary pastes it as its own), `dishesOfClipboard(db, clip)`
  and `dishesOfEntries(db, entries)` for the way back. A saved meal in another amount stays that meal with its portions
  (`portionsOfMeal`); one that was changed when it was logged comes as its ingredients.

## Into the diary

`logPlanned(db, ids)` and `logPlanDay(db, date)` → `{ change, logged, entryIds }`; `logged` is empty when there was nothing to do.

- Each dish goes into the meal of its name on its day, else a new one is begun. One new meal alone is eaten now
  (`prepareMealTarget`); of several begun together each takes its usual time (`usualEatenAt`).
- A saved meal and a dish of several ingredients become one row of the diary, a single food an entry of its own. Amounts
  scale as when a meal is logged in portions (`logItems` with `factor`).
- **Never twice**: the check and the writing are in one transaction, and the diary entries have fixed ids
  (`planLogId`: `pe:<id>:<n>`), so a second click finds nothing to do and two devices that log the same dish offline
  write the same records.
- **Whether it is logged** is `isPlanLogged`, never `loggedAt` alone: when every diary entry made from it was deleted, the
  dish is planned again. A device that has none of them yet trusts `loggedAt`.
- What is logged is not moved and keeps its portions; a copy of it is planned again.

## Onto a shopping list

- `planShoppingLines` (`packages/shared/src/planShopping.ts`, pure) adds up the ingredients, one line per food: raw foods of
  the BLS under the name of the shop and, where they are bought by the piece, counted ("8 Bananen"), products in their
  packages where all dishes use the same ("3 Riegel"), everything else by weight, rounded up. A quick entry without a name is left
  out. The department comes from the BLS code and the words of the name; null when nothing fits.
- `readPlanShopping(db, listId, days, { today })` takes the open dishes of these days and adds what the list knows (`matchPlanLines`):
  `listed`, the open entry for the same food whatever its amount (`sameShoppingFood`), and the group the food had there
  last, which goes before the department. `groupPlanLines` puts the lines under their headings.
- `addPlannedShopping(db, listId, lines)` (`db/shopping.ts`) writes the chosen lines into their groups, making those that are missing, and
  returns `ids`, `undo` (for the history of the list, `remember`) and `change` (for a toast on another page, `notifyChanged`):
  offer one of the two. A ticked entry of the same text in that group is opened again.
- `shoppingItems.origin` holds the names of the dishes; the page puts "aus dem Wochenplan" in front. Typing the text again opens the
  entry without it.

## Tests

`packages/shared/test/plan.test.ts` (meals, sums, lines), `apps/web/test/plan.test.ts` (every function on one device),
`apps/api/test/device-sync.test.ts` "the week plan" (two devices, an older app, backup), `apps/api/test/sync.test.ts` (round
trip, limits), `apps/api/test/shopping-migration.test.ts`. Data to look at: `seed:year`; in a desktop spec
`seedPlan(page)` (`e2e/deskAccount.ts`).
