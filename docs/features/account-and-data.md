# Account, data and sync page, backup, error log, trash

What the person sees about their own data: the page "Daten & Sync" (backup, error log, refused records), the account
page (devices, password, deletion) and the trash for deleted records. How sync itself works is in
[`../sync.md`](../sync.md) and [`../data-layer.md`](../data-layer.md).

Paths are relative to `apps/web/src` unless they start with `apps/`.

## "Daten & Sync"

- Records the server refuses for good are listed there (`features/more/rejectedRecords.ts`), with a warning on the
  sync cloud.
- A server restore is detected by the sync epoch ([`../sync.md`](../sync.md), "Epoche"): devices re-upload everything
  by themselves, without a dialog.
- JSON backup restore (`db/backup.ts`): syncs first, then `importRecord` keeps each record's `updatedAt`, so LWW
  against device and server brings back only what is missing. It writes `RESTORE_CHUNK` (500) records per
  transaction, never one each: every commit makes the live queries of the open page read again.
- The earlier values of a weight are part of its record: the JSON backup and its restore carry them, the weight CSV names
  them in the column "Frühere Werte (kg)", deleting the account deletes them. A backup that replaces a weight keeps the
  replaced value among them.
- The restore and every action of the page that syncs, writes or deletes share one guard (`useSharedSubmitting(db)`):
  while one runs the others are disabled, and a restore does not start beside another. The guard hangs on the running
  action, not on the page: after leaving and coming back the page is still locked and the running button still spins,
  until the action ended, with or without an error. It holds per tab.
- The device error log (`lib/errorLog.ts`, `localStorage`): unhandled errors and rejections; call
  `recordError(e, source)` for anything worth keeping. "Protokoll leeren" with undo (`restoreErrorLog`);
  "Kopieren" uses `copyText` (`lib/copyText.ts`), so it also works over plain http.

## Account page

- Lists the signed-in devices (`GET`/`DELETE /api/auth/sessions`; "Abmelden" of another device asks first).
- Changes the password in a dialog (row "Passwort ändern").
- Deletes the account (`DELETE /api/auth/account`, with the password). While it runs the dialog cannot be closed; after a
  failure it stays open and usable.
- Signing out removes the device's push subscription ([`server.md`](server.md), "Reminder").

## Trash (`/settings/trash`, `db/trash.ts`)

- Covers weights, steps, own foods, meals, own sports, saved trainings, shopping lists and progress photos; search via
  `matchesTrash`. Nothing in it expires: a tombstone keeps its content on server and devices until "Endgültig löschen".
- The section "Trainingsplan" (changes of finished trainings, deleted trainings and plans) shows only when there is
  something ([`training-plan.md`](training-plan.md)).
- An own food comes back with everything: values, brand, barcode, its portions (also those added on the food page) and its
  pin; an own sport with its MET value and pin. Entries, meals and trainings that name them never change. One with the
  same name or barcode made meanwhile stays beside it, and the scan finds the one created last (`lookupBarcode`).
- Only whole shopping lists are here, never single entries. The row says what the list holds (`fmtShoppingCounts`);
  restoring brings everything back, "Endgültig löschen" also deletes its groups, entries and photos
  ([`shopping.md`](shopping.md)).
- "Endgültig löschen" ("Alle löschen" per section, header "Papierkorb leeren", `ConfirmDialog`) only hides tombstones
  with the synced `purgedAt` (`purgeRecords`); own foods and own sports are emptied instead ([`../sync.md`](../sync.md)). An
  undo toast of their deletion that is still there then says „„<Name>“ ist endgültig gelöscht“ (`notifyDeleted`).
- A weight restored from the trash has its earlier values again; after "Endgültig löschen" a new weight on that day starts
  without them.
- A trash row (`TrashLines`) has two grey lines: what the record held (cut off when too long), then "gelöscht am
  <Tag>" (`deletedOn`, the year only when not this year's) on a line of its own. A photo's title is only its day; its
  time stands in the first line beside the pose. An own food says its kcal per 100 g and brand, an own sport its MET value. Photos are blurred until revealed.
- Meal and saved training rows show their `SavedPicture` (photo or placeholder); saved training rows use
  `trainingSummary`.
- Pins are never in the trash (unpinning tombstones the pin record). A meal, saved training or own food a pin saved
  is purged when that pin is undone, so it never shows here; a pin that restores a deleted meal or training takes it
  out of the trash.
