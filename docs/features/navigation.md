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
- Coming back to the diary finds its scroll position (below). The rows a flow just logged (`setDiaryFocus`,
  `features/diary/diaryScroll.ts`: entry ids, `pending:<localId>`, else the meal) are then scrolled into view, only
  when they are not on the screen (`data-row`, `data-rows`, `data-meal` anchors).
- The calendar (`/calendar`, opened by the diary's date) is replaced by the day picked in it, so back from that day
  leads to the diary before, never into the calendar; "Jahre" goes back to the months ([`diary.md`](diary.md),
  "Calendar").
- A shopping list goes back to the overview (`/shopping`), which goes back to `/more`; a new list left empty leaves no
  record ([`shopping.md`](shopping.md)). Its food search (`/add?into=shopping:<id>`) goes back to the list.
- A choice on a page (period, filter, another photo of the day, an open dialog in the address) navigates with
  `resetScroll: false`.

## Scroll position (`lib/scrollPlaces.ts`)

One memory for every page; no page keeps a position of its own and the router's `scrollRestoration` stays off.

- Back and forward (button, swipe from the edge, browser) and a reload find the position of that history entry.
- A tab of the tab bar comes back at the position it was left at (until a reload). Only the position: the diary opens today (its position
  counts for the day it was noted on, so after another day it begins at the top), "Fortschritt" and "Berichte" open their
  usual period, and a page under a tab is not opened again.
- The diary finds its position from any page that leads to the same day, since a logging flow may end on a new entry.
- Every other new visit begins at the top, also a link in a page to a tab (the diary's review of the week to its report).
- A tap on the open tab glides to the top (at once with reduced motion) and adds nothing to the history. What the tap did
  before stays: from another day the diary opens today at its top, another period becomes the usual one.
- A page on its way back is kept as high as it was (`--page-reserve` on `Page` and `PageShell`) and the position is set before
  the first paint, so data from the device fills in without a jump. The room goes once the content fills the screen again.
  A page that is a little shorter now (an entry was deleted) keeps it until it is scrolled out of sight; with more than a
  quarter of the screen empty after 1.5 s the page ends at its end, and data up to 10 s late still finds the position.
- The person wins: a finger, the wheel, the mouse or a key before that ends the way back.
- While a sheet holds the page still (`position: fixed` on the body) nothing is noted. The box of a `Page followKeyboard`
  is noted in place of the window.
- A page whose length changes above the screen keeps its place by a card (`keepCardPlace`: the calendar).
- Another account (sign-in, sign-out) forgets every position (`clearScrollPlaces`).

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
- The entry changes while its page is open (a sync, a card beside it on a computer): `useStoredEntry` (`hooks/`), also in the
  weight dialog. Untouched, the form shows the new state; with a change of the person's own `ConflictBanner` asks. Compared is
  what the form shows, never `updatedAt`: the same content again, a pin, another field and a value that is stored by now ask
  nothing, and neither does "Rückgängig" on this device (`undoneHere`, `db/change.ts`): what was typed stays. The way through "Bearbeiten" of the
  own food keeps the state the form stood on. Deleted elsewhere, the page is `NotFoundPage` and what was typed goes with
  it, as on the group pages; a save in that moment leaves it deleted (`test/entry-discard-twin.test.tsx`).
- "Änderungen übernehmen" of an entry page is disabled by the same check while nothing differs; logging something new
  is possible at once.
- Pinning never takes over or drops what the form holds, as on the group and package pages: the changes stay unsaved.
  `/entry` keeps its form while the pinned food of an AI estimate loads. `/quick-add` with changes stays instead of
  redirecting, and saving then writes the values into the food entry (`saveQuickEntry`).
- `DiscardDialog` is the question (see the design system).
- "Meal eintragen" and "Training eintragen" keep what is changed there per visit (`useLogVisit`): the way through its search, a pick of the
  diary meal and a reload are no leaving, "Bearbeiten" is ([`meals-and-foods.md`](meals-and-foods.md)).

## Desktop

A computer with a wide window has a navigation on the left instead of the tab bar, the overview as start page, pages
of the phone app in windows, and the chosen period in the browser history ([`desktop.md`](desktop.md)). The rules
above for leaving editors hold there too.
