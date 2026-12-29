# Navigation: back, leaving editors, returning to the diary

Back always goes to the page before, with two exceptions: after logging or saving the app never goes back into the
finished form, and after deleting it never goes back onto the deleted page. A logging flow remembers the diary it
started on and returns there. Editors ask before unsaved changes are lost.

Paths are relative to `apps/web/src`. Where the primary action sits and how buttons are worded is in
[`../design-system.md`](../design-system.md).

## Back and returning

- A logging flow remembers the diary it started on (`lib/logFlow.ts`: `useRememberLogStart` on the taps that start
  one, `sessionStorage` `ft.logStart`). `returnToDiary` then goes back in the history to that diary (camera, search,
  forms and review are dropped from it); otherwise (started elsewhere, another day, after a reload) it replaces the
  form with the diary. `useReturnToDiary` is the hook the footers use.
- Changing or deleting an entry goes one page back (`goBackOr`, `lib/history.ts`).
- Closing the AI review (its header back arrow; there is no second X) is a step back too.
- The diary keeps its scroll position for the running app (`features/diary/diaryScroll.ts`, one place: day and
  position) and sets it once the day is loaded (the router restores too early, on the skeletons). The rows a flow
  just logged (`focus`: entry ids, `pending:<localId>`, else the meal) are scrolled into view only when they are not
  on the screen (`data-row`, `data-rows`, `data-meal` anchors).
- The calendar (`/calendar`, opened by the diary's date) is replaced by the day picked in it, so back from that day
  leads to the diary before, never into the calendar; "Jahre" goes back to the months ([`diary.md`](diary.md),
  "Calendar").
- A shopping list goes back to the overview (`/shopping`), which goes back to `/more`; a new list left empty leaves no
  record ([`shopping.md`](shopping.md)). Its food search (`/add?into=shopping:<id>`) goes back to the list.
- Report choices navigate with `resetScroll: false`.

## Editing from where you log

- Own foods (`/food/$id`) and saved meals ("Meal eintragen") have the item "Bearbeiten" in their head's ⋯ (a link) to
  `/custom-food/$id?from=food` / `/meals/$id?from=log`. Saved trainings have the same item (`from=log`,
  [`trainings.md`](trainings.md)). Two taps from the page that logs (⋯, then "Bearbeiten").
  An own sport (`/sport/$typeKey`) has it too; it opens the dialog of the sport, no page.
- Saving in the custom food and meal editors closes them (back to the page that opened them, `goBackOr`). The meal
  editor sets a `leaving` ref so its blocker does not ask.
- Deleting goes back past the page that opened the editor when `from` says so.
- The food page stashes its unsaved form (on `/entry` also the picked meal) for the way there and back
  (`features/foods/foodLogDraft.ts`, keyed by the history entry).
- "Speichern und eintragen" (with `into`: "Speichern und hinzufügen") replaces the editor with the new food's page.

## Unsaved changes

- `useBlocker`: `shouldBlockFn` goes into `useCallback`; navigate with `ignoreBlocker` after deleting.
- Forms with one way in and out share `useLeaveGuard` (`hooks/`): `useSettingsForm(dirty)` for settings forms (goals,
  profile: "Speichern" only with changes, saving closes), `useEntryForm` for the page of one stored diary entry
  (`/entry`, `/quick-add`, `/exercise-entry`, `/steps/$date`).
- `useLeaveGuard`, `useDraftLeave` (editors over a device draft) and the group and package pages stand on one blocker,
  `useLeaveBlocker`.
- An entry page asks (`DiscardDialog apply`) when a value or the picked diary meal differs from the stored one; a value
  put back to what it was is no change. Never asked: logging something new, saving, deleting, "Bearbeiten" of the own
  food (amount and picked meal are stashed) and the redirect of a pinned quick entry to `/entry`
  (`test/entry-discard-twin.test.tsx`).
- "Änderungen übernehmen" of an entry page is disabled by the same check while nothing differs; logging something new
  is possible at once.
- Pinning never takes over or drops what the form holds, as on the group and package pages: the changes stay unsaved.
  `/entry` keeps its form while the pinned food of an AI estimate loads. `/quick-add` with changes stays instead of
  redirecting, and saving then writes the values into the food entry (`saveQuickEntry`).
- `DiscardDialog` is the question (see the design system).
- "Meal eintragen" and "Training eintragen" keep what is changed there per visit (`useLogVisit`): the way through its search, a pick of the
  diary meal and a reload are no leaving, "Bearbeiten" is ([`meals-and-foods.md`](meals-and-foods.md)).
