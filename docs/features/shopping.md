# Shopping lists

Several lists like a notebook, only for the own person: entries with a tick, groups, photos. No shops, no range of goods,
no prices, no amount field. Everything works offline and syncs like the rest of the app.

Paths are relative to `apps/web/src` unless they start with `apps/`, `packages/` or `docs/`. Plan:
`docs/plans/2026-12-einkaufsliste.md`. Records, simultaneous changes on two devices and older app versions:
[`../sync.md`](../sync.md), "Einkaufslisten".

## Pages

Reached only through the row under "Mehr". Paths `/shopping` (`features/shopping/ShoppingListsPage.tsx`) and
`/shopping/$listId` (`ShoppingListPage.tsx`, its entries in `ShoppingEntries.tsx`); both read only the device database.
`/shopping/access` (`AccessPage.tsx`), "Zugänge" in the ⋯ of the overview, needs the server.

- The list's own name is the title of the head (`HeadName`); a tap renames it.
- Lists and entries have the same rows (`lines="all"`) and gestures (`SortableList`): a swipe left deletes, holding selects,
  holding and moving on drags. Never `pressHold` here.
- A tick only greys and crosses out the entry, it stays in its place. "Abgehakte ausblenden" in the ⋯ of the list puts those ticked at
  that moment into "Erledigt" at the bottom; one ticked later stays until it is used again. Taking a tick back in "Erledigt"
  returns the entry to its place. "Alle abgehakten Einträge löschen" takes both kinds.
- Both pages are `Page followKeyboard`: they scroll in a box of their own ([`app-shell.md`](app-shell.md)), nothing on them
  can be marked but the text in the field.
- `ShoppingEntries` is memoised: the page draws itself with every letter typed. What goes into it has to be stable.
- The head of a closed group shows how many entries are still open, no number when none is.
- Closed groups and a closed "Erledigt" (`done:<listId>`) are remembered on the device (`lib/expandedGroups.ts`,
  `localStorage` `ft.shopping.closed`).
- While a list is open (`useOpenList`) it is fetched as it opens and then once a minute at most, runs for any other reason counted
  (`SyncEngine.refresh`). Outside the lists nothing asks more often.
- The screen stays on (`useWakeLock`): three minutes from opening the list, from every tick, every scroll and every return to the app.
  Never from a mere touch, it would stay on in a pocket. Needs https; iOS 18.4 in the installed app.
- A cold start of the installed app leads back into the list that was open (`lib/resumeList.ts`, `app/useResumeList.ts`,
  `localStorage` `ft.shopping.open`), when it was in front within the last hour and something is left on it: an open entry or something
  in its field. Back leads to the overview. Leaving the list ends it, whichever way. The reminder opens `/?reminder=1`, never the
  address the app starts at.
- No toasts on the overview and the lists, they were in the way. `actions.ts` keeps every write with its undo
  (`remember`), ticks and new entries too, so "the last" is always the last. Below, "undo" means this.

### Taking back and failures

- `useShoppingUndo(scope, show)` gives the ⋯ of both pages "Rückgängig" and "Wiederholen" (`HeadMenu` kinds `undo`, `redo`,
  [design system](../design-system/messages-and-loading.md)): one step with every tap, at once, never asked about, disabled when
  nothing is left. The scope is the list, or `ALL_LISTS` for the overview; a deleted list belongs to the overview. In memory
  until the app is closed, 50 steps each. No shaking, no icon in the head.
- "Wiederholen" does once more what was taken back last; anything new on the page empties it. From the first taking back on,
  each way puts back exactly what the other one wrote (`undoShoppingChange` on `undoChange`), an entry together with its
  photos: what was written since, on whatever device, stays, and the page says "Eintrag inzwischen neu geändert".
- What came back or changed is brought into sight (`rowOf`, `useKeepVisible`), out of a closed group or "Erledigt" too. What
  is typed stays as it is. The ⋯ of a selection has neither.
- Deletions alone survive an app that iOS has ended (`db/shoppingUndo.ts`, `kv` `shoppingUndo`), for one day. Only what still is
  exactly that deletion comes back, by the version kept with each record: what was written since, on whatever device, stays.
  A deletion done once more is kept again. Never keep other steps: they write old values and would overwrite newer ones.
- What the person has to know (a failed sorting, a full device, an unreadable picture) is a note over the field or buttons
  until it is closed (`ProblemNote`, `showProblem`), on the page it happened on (`scope`), also when that was left meanwhile. Only the food search, which is no shopping page, says it in a toast.
- "Zugänge" is a page about the server: errors and "kopiert" are toasts there as on the other settings.

### The one field

`useEntryField.ts`: new entries, or a change of an `entry`, a `group`, the `list` or the name of a `newGroup`
(`useShoppingChange` on the library's `useComposerChange`). No other field is on the page.

- The return key makes a line, only the arrow sends, every line is an entry. In a name (list,
  group) the return key saves.
- Every send that worked closes the keyboard: new entries, photos, a changed entry, a group or list name, a new group
  (`EntryComposer`'s `sent`). A send that does nothing (empty) or fails keeps field, text and keyboard (a failed change
  stays in the field). Right after, the arrow ignores a second tap, `finish` runs only once at a time, a `send` while
  one is written waits its turn with the text the field had (the field is free for the next), and while
  the footer moves away no click at the place of the sending tap gets through for a moment (`closeKeyboardAfterSend`). The X (cancel) is no send: the
  keyboard is as it was before the change.
- The text of a new entry is the draft in `kv`; it waits while something is changed and comes back afterwards, with the
  waiting photos.
- Changing an entry starts with its pencil (`EditButton`), never with a tap on the text: that happened by accident. A group is
  renamed in its ⋯, the list by a tap on its name in the head. The overview names a list with its pencil; its field stands in
  the place of "Neue Liste" only meanwhile.
- The first line of a changed entry stays that entry (photos, group, place, tick), every further line is an open entry right
  behind it, all with one undo.
- A change is written by the arrow, by changing something else, the start of a selection and by leaving the page. Only
  the X drops it. An emptied text changes nothing.
- A change that is not finished waits in `kv` (`shoppingDraftChange:<listId>`, with the text it began with) in case iOS ends the app.
  Never write the entry instead: with the field still open every further line would become an entry again with every write.
  `finishShoppingChange` ends the draft in the transaction of the write. After a start it stands in the field, without the
  keyboard; left untouched it waits on. Was the entry changed or deleted elsewhere meanwhile, the text becomes one for new entries.
  The name of a new group is not kept (its selection is gone), nor a name changed in the overview.
- When a change ends, the list is where it was before it (`useKeepVisible`); the keyboard is closed by a save, as it was
  before by the X. The newest entry of a send is brought into sight (`added`) after the keyboard has gone.
- A line with the text of an entry that is ticked (case and outer space aside, `shoppingTextKey`) opens that entry again, in its place, with its
  group and photos, spelled as typed (`reopenEntry`), also from the food search and the assistant (with a group named: only one that stands in it). The entry is written as well as its tick: another device may have deleted it.
- A line with the text of an open entry is not sent at first (`holdBackTwins`): that entry comes into sight, marked, the line stays in
  the field with the keyboard, the other lines go. The next send adds it. Waiting photos stay with a first line that stays. No
  words for it.
- Suggestions while new entries are typed (`useSuggestions`, `EntryComposer suggest`): three at most, for the line the cursor is in; for
  an empty one what was bought most often. Only what was ticked at least once (`knownEntries`), on any list, never what is open
  here or in the field. Read once when typing begins. Without a tick on this device there is no row.
- If sending fails, the text comes back into the field.
- An entry, group or list deleted while it is in the field gives the field back.

### Selecting

- Holding an entry chooses it while the finger still rests; from then on a tap anywhere on a row adds it or takes it out.
- `SelectionActions` take the place of the field: "Löschen" and "Abhaken", or "Haken entfernen" when every chosen entry has a
  tick ("Abhaken" ticks only the open ones). Both end the selection and have their undo. The ⋯ beside the X holds the AI,
  "Gruppieren" and "Alle auswählen". Chosen photos have "Löschen" and "Verschieben", chosen lists "Löschen". A group's head
  and "Erledigt" show "Alle" or "Keine".
- Back ends the selection while something is chosen (`useSelectionBack`), also the choice of photos and in the overview.
- "Gruppieren" makes a new group (or brings back an emptied one of that name, "What a list shows"): it brings the empty field with the keyboard inside the same tap (`toField`). Sending
  the name closes the keyboard, the X leads back into the selection. Into an existing group, or out of one, entries are
  dragged.

### Photos of entries

- The plus of the field: "Fotos", "Kamera", "Dateien" (images), "Suchen". `useWaitingPhotos` compresses and stores the
  picked files strictly one after the other, a second pick behind the first (a decoded phone photo takes 50 MB and
  more). Sending waits until all are read. What cannot be read is said, the others stay.
- Waiting photos are hidden while the field changes something and come back with the draft.
- The row shows the first photo; a tap unfolds all, for this visit, and folds those of another
  entry (`useUnfolded`). Big: `PhotoViewerOverlay`, only to look at. Photos are deleted
  by choosing them: "Fotos auswählen" in the ⋯ of the list (it unfolds all of them meanwhile) or by holding a photo.
- The photos of a ticked entry are grey like its text, in place and under "Erledigt"; big they keep their colours.
- Choosing photos ("Fotos auswählen" or a press) and choosing entries exclude each other; the rows rest meanwhile. Only
  entries in their place take photos, dragged or through "Verschieben"; from "Erledigt" they go only through the dialog.

### The food search

"Suchen" opens `/add?into=shopping:<listId>`; only that page knows the target (`searchIntoParam`, `lib/into.ts`).
`useShoppingPick`: a tap puts the food's name on the list, a second tap takes back the entry of this visit, never an older
one. A new list survives the way there: list and search both hold `useLeaveShoppingList`.

### The assistant

It adds and ticks by voice through `addShoppingEntries` and `setShoppingDone`; its toast is its answer, also here. What it did
stands in "Rückgängig" of the list too ([`assistant.md`](assistant.md), "Shopping lists").

### Accesses

One per program: name, last use, "Widerrufen" (asked, no way back). The token shows until the page is left. The list is read
again after every attempt to make one, so an access whose answer got lost can still be ended.

## Data

- Five synced tables: `shoppingLists`, `shoppingGroups`, `shoppingItems`, `shoppingChecks`, `shoppingPhotos`.
- `packages/shared/src/shopping.ts` is the pure half, used by the app and the server: `buildShoppingList` (records to
  what a list shows), `countShoppingLists`, `splitEntries`, `oneLine`, `placeRows` and `placeInOrder` (dragging),
  `normalizeSort` and `applySort` (the AI's answer), `placeBehind` (lines added to an entry).
- `db/shopping.ts` is the only place that reads and writes them. Every action is one transaction and returns
  `UndoStep[]` for `runUndo` (`db/undo.ts`), empty when nothing changed. Pages never call `saveRecord` on these tables.
- `shoppingItems.origin`: the dishes of the week plan an entry is for, null for one that was typed. Written only by
  `addPlannedShopping` ([`plan.md`](plan.md)); opening the entry again by typing it empties it (`reopenEntry`).
- The tick is a record of its own (`setShoppingDone`), so ticking never writes the entry. `hiddenAt` on it says that the entry
  was put away into "Erledigt" (`hideDoneShoppingEntries`); it counts only from its `doneAt` on (`isPutAway`), so a new tick
  always starts in place, whatever an older app left there.

## What a list shows

- Entries without a group, then the groups, open and ticked entries alike in their order (`placedEntries`), then those put
  away, the last ticked first (`hidden`). A group without an entry in its place is not shown; `allGroups` holds it too
  (targets for the AI and the API). An entry of a deleted group stands without a
  group.
- A group stays when its last entry goes, out of sight. Making a group of that name (in any case) brings it back
  (`emptiedGroup`, `createShoppingGroup`): at its old place, spelled as typed now, open even if it was closed. So the weekly
  "Kühlregal" stays one group, on two devices and for a program that adds to it by its id. Undo empties it again. While a
  group is in sight, the same name makes another.
- An entry taken back stands at its old place: group and position stay while it is put away.
- `autoNamed` marks the entry "Fotos" made for photos without a text. It is hidden while it has no photo, without a
  tombstone, and becomes an ordinary entry when its text is changed.

## Text

- `splitEntries`: one entry per line, blank lines fall away, only the space around a line goes. A line over
  `MAX_SHOPPING_TEXT` becomes several entries instead of being cut.
- Changing an entry (`editShoppingEntry`): the same split; the first line is its text, the others go right behind it
  (`placeBehind`). A name: line breaks become spaces. A blank text changes nothing.

## Order

- New rows go to the end (last position + `SHOPPING_STEP`). `placeRows` gets the keys as shown after the drop (entry ids,
  `shoppingGroupKey` of the heads) and the dragged ones. The group of an entry is the head before it; behind an open head
  it comes first, in a collapsed group last. A head moves alone in the data, its entries keep their records.
- Only dragged rows are written. Rows the page did not show (put away, collapsed, just arrived) keep their place.

## Back into its group

A new entry goes to the end of the group the same text had last in this list (`formerGroups`, in `insertEntries`, so the food
search and the assistant too; a group named by voice goes before it). The entry made last decides (`madeAfter`: one a program
made under an id of its own, like Home Assistant or the `x-` ids of the API and MCP, only while there is no other), deleted ones included, also when it stood without a group; a group that is gone counts as none.
Dragging is learned by itself, the record holds the group. The page opens a closed group for it. The API does not do this: a
program names the group. What it adds without an id of its own gets one that is no UUID v7 (`x-<uuid v7>`, `outsideId` in
`apps/api/src/shopping/service.ts`), so it counts like the entries of Home Assistant: only the app teaches, an entry from
outside never makes the app forget the group it learned (MCP, list API alike).

## A new list

`startNewShoppingList` writes only the draft (`kv` `shoppingDraft:<listId>` with `isNew`). The record comes with the first
entry or name; `leaveShoppingList` removes a draft without either, with what waited in its field. The page calls it a
moment after it is gone (`useLeaveShoppingList`), wherever the way leads. For an id with neither
record nor draft `readShoppingList` and `readShoppingDraft` both return null. `pruneShoppingDrafts` (after every sync)
removes drafts whose page never left (the app was ended on a new list, after a week) or whose list was removed for good.

## Photos

- Waiting photos are bytes in `kv` under `shoppingDraftPhotosKey(listId)`, added one by one
  with `addShoppingDraftPhoto` (a new list left meanwhile takes none). `sendShoppingDraft`
  stores them in `photos` in the same transaction as the entries: visible at once, uploaded before the records.
- A picture stays on the server and the device while its record in `shoppingPhotos` lives, and for 30 days after its
  deletion (`cleanupPhotos`, `pruneLocalPhotos`).

## Deleting

- Entries: undo, never in the trash. Lists: into the trash, only the list gets a tombstone
  ([`account-and-data.md`](account-and-data.md), "Trash").
- `purgeRecords` deletes a list's groups, entries and photo records with it, otherwise its pictures would stay for good.

## Sorting with the AI

"Mit KI gruppieren und sortieren" (`sortWithAi.ts`) for all entries in their place, ticked ones too (else they
would gather at the top of their groups), or in a selection for the chosen ones; entries
"Fotos" are never sent. It waits with "Offline" without a connection, is missing when the server has no AI, and at most
`MAX_SORT_ITEMS` go at once. Meanwhile the list works on and the ⋯ is the spinner; when the page is left the answer is still
applied. An error changes nothing and is never repeated by itself; its words are those of a list, not of a photo.

`applyShoppingSort` applies an answer to the list as it is then. `sent` holds `updatedAt` of the entries as they were sent:
what was changed, put away or deleted since stays, and so does everything when the list itself was deleted. Existing groups keep name and place, new ones come behind them in the order
of the answer; the sorted entries of a group follow those that stay. Nothing in an answer can change a text.
