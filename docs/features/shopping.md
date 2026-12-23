# Shopping lists

Several lists like a notebook, only for the own person: entries with a tick, groups, photos. No shops, no range of goods,
no prices, no amount field. Everything works offline and syncs like the rest of the app.

Paths are relative to `apps/web/src` unless they start with `apps/`, `packages/` or `docs/`. Plan:
`docs/plans/2026-12-einkaufsliste.md`. Records, simultaneous changes on two devices and older app versions:
[`../sync.md`](../sync.md), "Einkaufslisten".

## Data

- Five synced tables: `shoppingLists`, `shoppingGroups`, `shoppingItems`, `shoppingChecks`, `shoppingPhotos`.
- `packages/shared/src/shopping.ts` is the pure half, used by the app and the server: `buildShoppingList` (records to
  what a list shows), `countShoppingLists`, `splitEntries`, `oneLine`, `placeRows` and `placeInOrder` (dragging),
  `normalizeSort` and `applySort` (the AI's answer).
- `db/shopping.ts` is the only place that reads and writes them. Every action is one transaction and returns
  `UndoStep[]` for `runUndo` (`db/undo.ts`), empty when nothing changed. Pages never call `saveRecord` on these tables.
- The tick is a record of its own (`setShoppingDone`), so ticking never writes the entry.

## What a list shows

- Entries without a group, the groups with an open entry, then the ticked ones, the last ticked first. `allGroups` also
  holds the groups without an open entry (targets for "Gruppieren", the AI). An entry of a deleted group stands without a
  group.
- An entry taken back stands at its old place: group and position stay while it is ticked.
- `autoNamed` marks the entry "Fotos" made for photos without a text. It is hidden while it has no photo, without a
  tombstone, and becomes an ordinary entry when its text is changed.

## Text

- `splitEntries`: one entry per line, blank lines fall away, only the space around a line goes. A line over
  `MAX_SHOPPING_TEXT` becomes several entries instead of being cut.
- Changing a text (`editShoppingEntry`) or a name: line breaks become spaces, a blank text changes nothing, a text that is
  too long is refused as a whole (the Zod error becomes a toast through `errorMessage`).

## Order

- New rows go to the end (last position + `SHOPPING_STEP`). `placeRows` gets the keys as shown after the drop (entry ids,
  `shoppingGroupKey` of the heads) and the dragged ones. The group of an entry is the head before it; behind an open head
  it comes first, in a collapsed group last. A head moves alone in the data, its entries keep their records.
- Only dragged rows are written. Rows the page did not show (ticked, collapsed, just arrived) keep their place.

## A new list

`startNewShoppingList` writes only the draft (`kv` `shoppingDraft:<listId>` with `isNew`). The record comes with the first
entry or name; `leaveShoppingList` removes a draft without either, with what waited in its field. For an id with neither
record nor draft `readShoppingList` and `readShoppingDraft` both return null.

## Photos

- Waiting photos are bytes in `kv` under `shoppingDraftPhotosKey(listId)`, through `db/draftPhotos.ts`. `sendShoppingDraft`
  stores them in `photos` in the same transaction as the entries: visible at once, uploaded before the records.
- A picture stays on the server and the device while its record in `shoppingPhotos` lives, and for 30 days after its
  deletion (`cleanupPhotos`, `pruneLocalPhotos`).

## Deleting

- Entries: undo toast, never in the trash. Lists: into the trash, only the list gets a tombstone
  ([`account-and-data.md`](account-and-data.md), "Trash").
- `purgeRecords` deletes a list's groups, entries and photo records with it, otherwise its pictures would stay for good.

## Sorting with the AI

`applyShoppingSort` applies an answer to the list as it is then. `sent` holds `updatedAt` of the entries as they were sent:
what was changed, ticked or deleted since stays. Existing groups keep name and place, new ones come behind them in the order
of the answer; the sorted entries of a group follow those that stay. Nothing in an answer can change a text.
